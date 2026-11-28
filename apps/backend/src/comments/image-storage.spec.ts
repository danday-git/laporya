import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { ConfigService } from '@nestjs/config';
import {
  ImageStorageService,
  MAX_IMAGE_BYTES,
} from '../../dist/src/comments/image-storage.service.js';
import type { PrismaService } from '../database/prisma.service.js';

let root: string;
let service: ImageStorageService;
const db = {
  commentAttachment: { findMany: vi.fn().mockResolvedValue([]) },
  ticketAttachment: { findMany: vi.fn().mockResolvedValue([]) },
};
const image = async (format: 'png' | 'jpeg' | 'webp' = 'png') => ({
  buffer: await sharp({ create: { width: 120, height: 80, channels: 3, background: '#345DCE' } })
    .toFormat(format)
    .toBuffer(),
  mimetype: `image/${format}`,
  originalname: `screenshot.${format}`,
  size: 100,
});
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'storage-unit-'));
  service = new ImageStorageService(
    new ConfigService({ ATTACHMENT_STORAGE_DIR: root }),
    db as unknown as PrismaService,
  );
  db.commentAttachment.findMany.mockReset().mockResolvedValue([]);
  db.ticketAttachment.findMany.mockReset().mockResolvedValue([]);
});
afterEach(async () => {
  service.onModuleDestroy();
  await rm(root, { recursive: true, force: true });
});
describe('Private comment image storage', () => {
  for (const format of ['png', 'jpeg', 'webp'] as const)
    it(`fully decodes ${format}, normalizes WebP and produces a private thumbnail`, async () => {
      const stored = await service.prepare([await image(format)]);
      expect(stored[0]).toMatchObject({
        width: 120,
        height: 80,
        position: 0,
        mimeType: 'image/webp',
      });
      const names = await readdir(root);
      expect(names).toHaveLength(2);
      const metadata = await sharp(join(root, `${stored[0].storageKey}.webp`)).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.exif).toBeUndefined();
      const result = await service.read(stored[0].storageKey, true);
      expect(result.size).toBeGreaterThan(0);
      result.stream.destroy();
    });
  it('rejects eleven files before touching storage', async () => {
    const file = await image();
    await expect(service.prepare(Array(11).fill(file))).rejects.toThrow('Maksimal 10');
    expect(await readdir(root)).toEqual([]);
  });
  it('accepts ten files with stable positions', async () => {
    const stored = await service.prepare(Array(10).fill(await image()));
    expect(stored.map((item) => item.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(await readdir(root)).toHaveLength(20);
  });
  it('rejects a file over 5 MB even when client size lies', async () => {
    await expect(
      service.prepare([{ ...(await image()), buffer: Buffer.alloc(MAX_IMAGE_BYTES + 1), size: 1 }]),
    ).rejects.toThrow('5 MB');
  });
  it('rejects invalid bytes disguised as PNG', async () => {
    await expect(
      service.prepare([
        {
          buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
          size: 30,
          mimetype: 'image/png',
          originalname: 'safe.png',
        },
      ]),
    ).rejects.toThrow('tidak dapat dibaca');
  });
  it('rejects actual format and declared MIME mismatch', async () => {
    await expect(
      service.prepare([{ ...(await image('jpeg')), mimetype: 'image/png' }]),
    ).rejects.toThrow('tidak dapat dibaca');
  });
  it('rejects unsupported MIME before decoding', async () => {
    await expect(
      service.prepare([{ ...(await image()), mimetype: 'image/svg+xml' }]),
    ).rejects.toThrow('PNG, JPEG');
  });
  it('rejects truncated image content', async () => {
    const file = await image('jpeg');
    await expect(
      service.prepare([{ ...file, buffer: file.buffer.subarray(0, file.buffer.length - 60) }]),
    ).rejects.toThrow('tidak dapat dibaca');
  });
  it('rejects decompression dimensions above 25 megapixels', async () => {
    const buffer = await sharp({
      create: { width: 6000, height: 5000, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer();
    await expect(
      service.prepare([
        { buffer, size: buffer.length, mimetype: 'image/png', originalname: 'large.png' },
      ]),
    ).rejects.toThrow('25 megapiksel');
  });
  it('removes earlier images when a later image fails validation', async () => {
    await expect(
      service.prepare([
        await image(),
        { buffer: Buffer.from('broken'), size: 6, mimetype: 'image/png', originalname: 'bad.png' },
      ]),
    ).rejects.toThrow();
    expect(await readdir(root)).toEqual([]);
  });
  it('sanitizes filename metadata and rejects path traversal on reads', async () => {
    const stored = await service.prepare([
      { ...(await image()), originalname: '../../unsafe\n.png' },
    ]);
    expect(stored[0].originalName).not.toMatch(/[\/\n]/);
    await expect(service.read('../outside')).rejects.toThrow('Gambar sudah tidak tersedia');
  });
  it('reports missing objects safely', async () => {
    await expect(service.read(randomUUID())).rejects.toThrow('File mungkin sudah tidak tersedia');
  });
  it('reconciles only old unreferenced files, preserving referenced and in-flight objects', async () => {
    const old = randomUUID(),
      kept = randomUUID(),
      ticketImage = randomUUID(),
      active = randomUUID();
    for (const key of [old, kept, ticketImage, active]) await writeFile(join(root, `${key}.webp`), 'test');
    const yesterday = new Date(Date.now() - 48 * 3600000);
    for (const key of [old, kept, ticketImage]) await utimes(join(root, `${key}.webp`), yesterday, yesterday);
    db.commentAttachment.findMany.mockResolvedValue([{ storageKey: kept }] as never);
    db.ticketAttachment.findMany.mockResolvedValue([{ storageKey: ticketImage }] as never);
    await service.reconcile();
    expect(db.commentAttachment.findMany).toHaveBeenCalledTimes(1);
    expect((await readdir(root)).sort()).toEqual([`${active}.webp`, `${kept}.webp`, `${ticketImage}.webp`].sort());
  });
  it('does not expose filesystem details when disk writes fail', async () => {
    const invalidRoot = join(root, 'file');
    await writeFile(invalidRoot, 'not a directory');
    const broken = new ImageStorageService(
      new ConfigService({ ATTACHMENT_STORAGE_DIR: invalidRoot }),
      db as unknown as PrismaService,
    );
    await expect(broken.prepare([await image()])).rejects.toThrow(
      'penyimpanan sedang tidak tersedia',
    );
  });
});
