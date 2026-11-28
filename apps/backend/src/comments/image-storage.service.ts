import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, mkdir, open, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { PrismaService } from '../database/prisma.service.js';

export const MAX_COMMENT_IMAGES = 10;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const publicImage = {
  id: true, originalName: true, mimeType: true, size: true, width: true, height: true, position: true,
} as const;
const MAX_PIXELS = 25_000_000;
const accepted = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpeg'],
  ['image/webp', 'webp'],
]);
export interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}
export interface StoredImage {
  storageKey: string;
  originalName: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  position: number;
}
const invalid = (message: string) => new UnprocessableEntityException(message);
const unavailable = () =>
  new ServiceUnavailableException(
    'Gambar belum dapat disimpan karena penyimpanan sedang tidak tersedia. Teks dan gambar Anda tetap ada; coba kirim kembali beberapa saat lagi.',
  );

@Injectable()
export class ImageStorageService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImageStorageService.name);
  private readonly root: string;
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    config: ConfigService,
    private readonly db: PrismaService,
  ) {
    // Deliberately outside any static/public directory. Deployment mounts a private persistent volume.
    this.root = resolve(config.get<string>('ATTACHMENT_STORAGE_DIR') ?? './var/comment-images');
  }
  async onModuleInit() {
    try {
      await mkdir(this.root, { recursive: true, mode: 0o700 });
    } catch {
      throw unavailable();
    }
    await this.reconcile();
    this.timer = setInterval(
      () => {
        void this.reconcile();
      },
      60 * 60 * 1000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async checkWritable() {
    if (!(await stat(this.root)).isDirectory()) throw unavailable();
    await access(this.root, constants.R_OK | constants.W_OK | constants.X_OK);
  }
  async prepare(files: UploadedImage[]): Promise<StoredImage[]> {
    if (files.length > MAX_COMMENT_IMAGES)
      throw invalid('Maksimal 10 gambar per pengiriman. Hapus gambar tambahan, lalu kirim kembali.');
    const stored: StoredImage[] = [];
    const createdKeys: string[] = [];
    try {
      // Decode sequentially to bound peak memory for a request containing ten large images.
      for (const [position, file] of files.entries()) {
        if (
          !file.buffer?.length ||
          file.size > MAX_IMAGE_BYTES ||
          file.buffer.length > MAX_IMAGE_BYTES
        )
          throw invalid(
            'Setiap gambar maksimal 5 MB dan tidak boleh kosong. Pilih file yang lebih kecil.',
          );
        if (!accepted.has(file.mimetype))
          throw invalid('Format gambar belum didukung. Gunakan PNG, JPEG, atau WebP statis.');
        let image: Buffer, thumbnail: Buffer, width: number, height: number;
        try {
          const decoder = sharp(file.buffer, { limitInputPixels: MAX_PIXELS, failOn: 'warning' });
          const metadata = await decoder.metadata();
          if (metadata.format !== accepted.get(file.mimetype) || (metadata.pages ?? 1) > 1)
            throw new Error('Invalid format');
          // Complete decoding + re-encoding strips metadata and any appended/active content.
          const normalized = await decoder
            .rotate()
            .webp({ quality: 90 })
            .toBuffer({ resolveWithObject: true });
          image = normalized.data;
          width = normalized.info.width;
          height = normalized.info.height;
          if (image.length > 10 * 1024 * 1024) throw new Error('Decoded image too large');
          thumbnail = await sharp(image)
            .resize({ width: 360, height: 260, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 80 })
            .toBuffer();
        } catch {
          throw invalid(
            'Gambar tidak dapat dibaca atau isinya tidak sesuai format. Gunakan PNG, JPEG, atau WebP statis yang valid, maksimal 25 megapiksel.',
          );
        }
        const storageKey = randomUUID();
        createdKeys.push(storageKey);
        try {
          await writeFile(join(this.root, `${storageKey}.webp`), image, {
            flag: 'wx',
            mode: 0o600,
          });
          await writeFile(join(this.root, `${storageKey}.thumb.webp`), thumbnail, {
            flag: 'wx',
            mode: 0o600,
          });
        } catch {
          throw unavailable();
        }
        stored.push({
          storageKey,
          originalName:
            file.originalname.replace(/[\\/\x00-\x1f\x7f]/g, '_').slice(0, 180) || 'Gambar',
          mimeType: 'image/webp',
          size: image.length,
          width,
          height,
          position,
        });
      }
      return stored;
    } catch (error) {
      await this.remove(createdKeys);
      throw error;
    }
  }
  async remove(keys: string[]) {
    await Promise.all(
      keys
        .flatMap((key) => [`${key}.webp`, `${key}.thumb.webp`])
        .map(async (name) => {
          try {
            await unlink(join(this.root, name));
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
              this.logger.error('Attachment cleanup deferred to reconciliation.');
          }
        }),
    );
  }
  async read(storageKey: string, thumbnail = false) {
    // Never accept a user-supplied filesystem path, including a corrupted database key.
    if (!/^[0-9a-f-]{36}$/.test(storageKey))
      throw new NotFoundException('Gambar sudah tidak tersedia.');
    try {
      const handle = await open(
        join(this.root, `${storageKey}${thumbnail ? '.thumb' : ''}.webp`),
        'r',
      );
      const info = await handle.stat();
      return { stream: handle.createReadStream(), size: info.size };
    } catch {
      throw new NotFoundException(
        'Gambar tidak dapat dimuat. File mungkin sudah tidak tersedia; hubungi tim support jika masih diperlukan.',
      );
    }
  }
  /** Crash recovery: only remove unreferenced objects older than 24h, never active requests. */
  async reconcile() {
    try {
      const names = await readdir(this.root);
      const filesByKey = new Map<string, string[]>();
      for (const name of names) {
        if (!/^[0-9a-f-]{36}(\.thumb)?\.webp$/.test(name)) continue;
        const key = name.slice(0, 36);
        filesByKey.set(key, [...(filesByKey.get(key) ?? []), name]);
      }
      const groups = [...filesByKey];
      for (let start = 0; start < groups.length; start += 100) {
        const stale = (await Promise.all(groups.slice(start, start + 100).map(async ([key, files]) => {
          const times = await Promise.all(files.map((name) => stat(join(this.root, name))));
          return times.every((item) => Date.now() - item.mtimeMs >= 24 * 60 * 60 * 1000) ? key : null;
        }))).filter((key): key is string => key !== null);
        if (!stale.length) continue;
        const query = {
          where: { storageKey: { in: stale } }, select: { storageKey: true },
        } as const;
        const [comments, tickets] = await Promise.all([
          this.db.commentAttachment.findMany(query),
          this.db.ticketAttachment.findMany(query),
        ]);
        const referenced = new Set([...comments, ...tickets].map((item) => item.storageKey));
        await this.remove(stale.filter((key) => !referenced.has(key)));
      }
    } catch {
      this.logger.error(
        'Attachment reconciliation could not complete; retrying on the next interval.',
      );
    }
  }
}
