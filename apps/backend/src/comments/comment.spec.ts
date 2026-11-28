import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CommentController, CommentService } from '../../dist/src/comments/comment.module.js';
import { ImageUploadCapacity } from '../../dist/src/comments/image-upload.js';
import { CreateCommentDto } from '../../dist/src/common/dto.js';
const actor = {
  id: 'actor',
  name: 'Agent',
  email: 'agent@example.com',
  role: 'IT_SUPPORT' as const,
  isActive: true,
};
function fixture() {
  const comment = {
    id: 'comment',
    ticketId: 'ticket',
    body: 'Reply',
    author: actor,
    attachments: [],
    quotedComment: null,
    hasQuote: false,
  };
  const tx = {
    $queryRaw: vi.fn(),
    comment: {
      findFirst: vi.fn().mockResolvedValue({ id: 'source' }),
      create: vi.fn().mockResolvedValue(comment),
    },
    ticket: { update: vi.fn().mockResolvedValue({ version: 1 }) },
    ticketRead: { updateMany: vi.fn(), upsert: vi.fn() },
    ticketActivity: { create: vi.fn() },
    teamGroup: { findUnique: vi.fn() },
    ticketParticipant: { createMany: vi.fn() },
    user: { findMany: vi.fn().mockResolvedValue([]) },
    notification: { createMany: vi.fn() },
  };
  const db = {
    comment: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([comment]),
    },
    commentAttachment: { findFirst: vi.fn() },
    $transaction: vi.fn(async (fn) => fn(tx)),
  };
  const tickets = { authorized: vi.fn().mockResolvedValue({ requesterId: actor.id }) };
  const images = { prepare: vi.fn().mockResolvedValue([]), remove: vi.fn(), read: vi.fn() };
  const config = { getOrThrow: () => 'test-only-comment-secret' };
  const service = new CommentService(
    db as never,
    tickets as never,
    config as never,
    images as never,
  );
  return { service, db, tx, images, tickets, comment };
}
describe('Conversation rules', () => {
  it('rejects empty comments without images, while accepting an image-only body', async () => {
    const f = fixture();
    await expect(f.service.create('ticket', { body: '' }, actor)).rejects.toThrow('Tulis balasan');
    expect(f.images.prepare).not.toHaveBeenCalled();
    await f.service.create('ticket', { body: '' }, actor, [
      { buffer: Buffer.from('test'), size: 4, mimetype: 'image/png', originalname: 'image.png' },
    ]);
    expect(f.tx.comment.create).toHaveBeenCalled();
  });
  it('stores quote source as a reference and keeps the original comment flow', async () => {
    const f = fixture();
    await f.service.create('ticket', { body: 'Reply', quoted_comment_id: 'source' }, actor);
    expect(f.tx.comment.findFirst).toHaveBeenCalledWith({
      where: { id: 'source', ticketId: 'ticket' },
      select: { id: true },
    });
    expect(f.tx.comment.create.mock.calls[0][0].data).toMatchObject({
      quotedCommentId: 'source',
      hasQuote: true,
      body: 'Reply',
    });
    expect(f.tx.ticketActivity.create).toHaveBeenCalled();
  });
  it('rolls back file objects if quote is missing or belongs to another ticket', async () => {
    const f = fixture();
    f.images.prepare.mockResolvedValue([{ storageKey: 'new-file' }] as never);
    f.tx.comment.findFirst.mockResolvedValue(null as never);
    await expect(
      f.service.create('ticket', { body: 'Reply', quoted_comment_id: 'foreign' }, actor),
    ).rejects.toThrow('tidak tersedia di tiket ini');
    expect(f.images.remove).toHaveBeenCalledWith(['new-file']);
    expect(f.tx.comment.create).not.toHaveBeenCalled();
  });
  it('cleans saved files if the database transaction fails', async () => {
    const f = fixture();
    f.images.prepare.mockResolvedValue([{ storageKey: 'new-file' }] as never);
    f.db.$transaction.mockRejectedValue(new Error('database error'));
    await expect(f.service.create('ticket', { body: 'Reply' }, actor)).rejects.toThrow();
    expect(f.images.remove).toHaveBeenCalledWith(['new-file']);
  });
  it('retries the same client request without repeating activity or file writes', async () => {
    const f = fixture();
    f.db.comment.findUnique.mockResolvedValue(f.comment as never);
    expect(
      await f.service.create('ticket', { body: 'Reply', client_request_id: 'request' }, actor),
    ).toMatchObject({ id: 'comment' });
    expect(f.images.prepare).not.toHaveBeenCalled();
    expect(f.db.$transaction).not.toHaveBeenCalled();
  });
  it('enforces ticket access before writing or reading attachments', async () => {
    const f = fixture();
    f.tickets.authorized.mockRejectedValue(new Error('forbidden'));
    await expect(f.service.create('ticket', { body: 'Reply' }, actor)).rejects.toThrow('forbidden');
    await expect(
      f.service.attachment('ticket', 'comment', 'attachment', actor, false),
    ).rejects.toThrow('forbidden');
    expect(f.images.prepare).not.toHaveBeenCalled();
    expect(f.images.read).not.toHaveBeenCalled();
  });
  it('returns an informative quote fallback after source deletion', async () => {
    const f = fixture();
    f.db.comment.findMany.mockResolvedValue([
      { ...f.comment, hasQuote: true, quotedComment: null },
    ] as never);
    expect(await f.service.list('ticket', actor)).toMatchObject([
      { hasQuote: true, quotedComment: null },
    ]);
  });
  it('does not return a source accidentally linked across tickets', async () => {
    const f = fixture();
    f.db.comment.findMany.mockResolvedValue([
      { ...f.comment, hasQuote: true, quotedComment: { ticketId: 'foreign', body: 'private' } },
    ] as never);
    expect(await f.service.list('ticket', actor)).toMatchObject([{ quotedComment: null }]);
  });
  it('looks up each mentioned group only once even when the token casing differs', async () => {
    const f = fixture();
    const id = '94dd7c02-1be5-4be0-9dce-7c921ff595f5';
    f.tx.teamGroup.findUnique.mockResolvedValue({ name: 'Support', members: [{ userId: 'member' }] });
    await f.service.create('ticket', {
      body: '@Support Please help',
      mentions: [`group:${id}`, `GROUP:${id.toUpperCase()}`],
    }, actor);
    expect(f.tx.teamGroup.findUnique).toHaveBeenCalledTimes(1);
    expect(f.tx.ticketParticipant.createMany).not.toHaveBeenCalled();
    expect(f.tx.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ recipientId: 'member', kind: 'MENTION' })],
    });
  });
});

describe('Comment upload capacity', () => {
  const Access = Reflect.getMetadata('__guards__', CommentController.prototype.create)[0];
  const connection = () => {
    const req = { params: { id: 'ticket' }, is: () => true, authUser: actor };
    const res = Object.assign(new EventEmitter(), { destroyed: false });
    return {
      req: req as never,
      context: { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) },
      close: () => { res.destroyed = true; res.emit('close'); },
    };
  };

  it('does not take a slot when the connection closes during authorization', async () => {
    let authorize!: () => void;
    const authorization = new Promise<void>((resolve) => { authorize = resolve; });
    const access = new Access({ authorized: () => authorization });
    const capacity = new ImageUploadCapacity();
    const abandoned = [connection(), connection()];
    const checks = abandoned.map(c => expect(
      access.canActivate(c.context).then(() => capacity.canActivate(c.context as never)),
    ).rejects.toMatchObject({ status: 400 }));
    abandoned.forEach(c => c.close());
    authorize();
    await Promise.all(checks);
    const next = connection();
    expect(capacity.canActivate(next.context as never)).toBe(true);
    next.close();
  });

  it('keeps both slots occupied until disconnected image processing settles', async () => {
    let finish!: () => void;
    const processing = new Promise<void>((resolve) => { finish = resolve; });
    const capacity = new ImageUploadCapacity();
    const controller = new CommentController({ create: () => processing } as never);
    const pending = [];
    for (const c of [connection(), connection()]) {
      capacity.canActivate(c.context as never);
      pending.push(controller.create('ticket', { body: 'Reply' }, c.req));
      c.close();
    }
    expect(() => new ImageUploadCapacity().canActivate(connection().context as never)).toThrow(
      'Unggahan sedang penuh',
    );
    finish();
    await Promise.all(pending);
    const next = connection();
    expect(capacity.canActivate(next.context as never)).toBe(true);
    next.close();
  });
});

describe('Comment multipart DTO compatibility', () => {
  it('parses mention arrays from multipart and keeps JSON arrays compatible', () => {
    const mention = 'user:94dd7c02-1be5-4be0-9dce-7c921ff595f5';
    for (const mentions of [[mention], JSON.stringify([mention])]) {
      const dto = plainToInstance(CreateCommentDto, { body: '@Agent Hi', mentions });
      expect(validateSync(dto)).toHaveLength(0);
      expect(dto.mentions).toEqual([mention]);
    }
  });
  it('rejects malformed mentions and quote identifiers', () => {
    for (const fields of [
      { mentions: 'invalid' },
      { quoted_comment_id: 'invalid' },
      { client_request_id: 'invalid' },
    ])
      expect(
        validateSync(plainToInstance(CreateCommentDto, { body: 'Reply', ...fields })).length,
      ).toBeGreaterThan(0);
  });
});
