import { describe, expect, it, vi } from 'vitest';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import type { Request } from 'express';
import { UserController, UserService } from '../../dist/src/users/user.module.js';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../../dist/src/auth/auth.service.js';

const actorId = 'admin-actor';
const password = 'Fixture password 123';
const profile = (overrides = {}) => ({
  id: 'user-target',
  name: 'Pengguna Uji',
  email: 'user@example.com',
  role: Role.EMPLOYEE,
  isActive: true,
  ...overrides,
});

function fixture(before = profile()) {
  const tx = {
    user: {
      findMany: vi.fn().mockResolvedValue([before]),
      findFirst: vi.fn().mockResolvedValue(before),
      create: vi.fn().mockResolvedValue(before),
      update: vi.fn().mockResolvedValue(before),
      count: vi.fn().mockResolvedValue(1),
    },
    authSession: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    authAccount: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    teamGroupMember: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    ticket: {
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'ticket-active', version: 8 }),
    },
    ticketRead: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      upsert: vi.fn().mockResolvedValue({}),
    },
    ticketActivity: { create: vi.fn().mockResolvedValue({}) },
    $executeRaw: vi.fn().mockResolvedValue(1),
  };
  const db = {
    ...tx,
    $transaction: vi.fn(async (action: (transaction: typeof tx) => unknown) => action(tx)),
  };
  const notifications = { create: vi.fn().mockResolvedValue({}) };
  const service = new UserService(
    db as unknown as ConstructorParameters<typeof UserService>[0],
    notifications as unknown as ConstructorParameters<typeof UserService>[1],
  );
  const sessionDeletes = () => tx.authSession.deleteMany.mock.calls;
  return { service, tx, db, notifications, sessionDeletes };
}

const duplicateEmail = () =>
  new Prisma.PrismaClientKnownRequestError('Unique email conflict', {
    code: 'P2002',
    clientVersion: 'unit-test',
  });

describe('User profiles and creation', () => {
  it('hides deleted users and requests only public profile fields', async () => {
    const { service, tx } = fixture();
    expect(await service.list()).toEqual([profile()]);
    const selection = tx.user.findMany.mock.calls[0][0];
    expect(selection.where).toEqual({ deletedAt: null });
    expect(selection.select).not.toHaveProperty('passwordHash');
    expect(selection.select).not.toHaveProperty('deletedAt');
  });
  it('does not return a profile for a missing or deleted identity', async () => {
    const { service, tx } = fixture();
    tx.user.findFirst.mockResolvedValue(null);
    await expect(service.get('missing')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('stores an Argon2id hash that verifies the original password and keeps audit/profile free of credentials', async () => {
    const { service, tx } = fixture();
    const result = await service.create(
      { name: profile().name, email: profile().email, role: Role.EMPLOYEE, password },
      actorId,
    );
    const stored = tx.user.create.mock.calls[0][0].data;
    expect(tx.user.create.mock.calls[0][0].select).not.toHaveProperty('passwordHash');
    expect(stored.passwordHash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
    expect(await argon2.verify(stored.passwordHash, password)).toBe(true);
    expect(await argon2.verify(stored.passwordHash, 'wrong fixture password')).toBe(false);
    expect(result).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(tx.auditLog.create.mock.calls)).not.toContain(password);
    expect(JSON.stringify(tx.auditLog.create.mock.calls)).not.toContain(stored.passwordHash);
  });
  it('turns duplicate email at creation into a conflict with a usable recovery message', async () => {
    const { service, tx } = fixture();
    tx.user.create.mockRejectedValue(duplicateEmail());
    await expect(service.create({ ...profile(), password }, actorId)).rejects.toMatchObject({
      message: 'Email tersebut sudah digunakan. Silakan gunakan email lain yang belum terdaftar.',
    });
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
  it('does not report success when account audit persistence fails', async () => {
    const { service, tx } = fixture();
    const failure = new Error('Fixture audit failure');
    tx.auditLog.create.mockRejectedValue(failure);
    await expect(service.create({ ...profile(), password }, actorId)).rejects.toBe(failure);
  });
});

describe('User updates and session access', () => {
  it('keeps password and sessions when only the display name changes', async () => {
    const { service, tx, sessionDeletes } = fixture();
    await service.update(profile().id, { name: 'Nama Baru' }, actorId);
    expect(tx.user.update.mock.calls[0][0].data).not.toHaveProperty('passwordHash');
    expect(tx.user.update.mock.calls[0][0].data).not.toHaveProperty('authVersion');
    expect(sessionDeletes()).toHaveLength(0);
    expect(tx.auditLog.create.mock.calls[0][0].data.details.passwordChanged).toBe(false);
  });
  it.each([{ email: 'changed@example.com' }, { role: Role.IT_SUPPORT }, { is_active: false }])(
    'invalidates previous sessions for access/credential change %j',
    async (change) => {
      const { service, sessionDeletes } = fixture();
      await service.update(profile().id, change, actorId);
      expect(sessionDeletes()).toHaveLength(1);
      expect(sessionDeletes()[0][0]).toEqual({ where: { userId: profile().id } });
    },
  );
  it('does not invalidate sessions when email and role are unchanged', async () => {
    const { service, sessionDeletes } = fixture();
    await service.update(
      profile().id,
      { email: profile().email, role: Role.EMPLOYEE, is_active: true },
      actorId,
    );
    expect(sessionDeletes()).toHaveLength(0);
  });
  it('hashes a replacement password, revokes sessions and records only a password-changed flag', async () => {
    const { service, tx, sessionDeletes } = fixture();
    await service.update(profile().id, { password }, actorId);
    const hash = tx.user.update.mock.calls[0][0].data.passwordHash;
    expect(await argon2.verify(hash, password)).toBe(true);
    expect(sessionDeletes()).toHaveLength(1);
    expect(tx.user.update.mock.calls[0][0].data.authVersion).toEqual({ increment: 1 });
    const audit = tx.auditLog.create.mock.calls[0][0].data.details;
    expect(audit.passwordChanged).toBe(true);
    expect(JSON.stringify(audit)).not.toContain(password);
    expect(JSON.stringify(audit)).not.toContain(hash);
  });
  it('rejects a session issued with an older access version and returns only the current public profile', async () => {
    const previous = {
      ...profile(), passwordHash: await argon2.hash(password), authVersion: 0,
      emailVerified: false, image: null, deletedAt: null, createdAt: new Date(), updatedAt: new Date(),
    };
    let current = previous;
    let stored: Record<string, unknown>;
    const db = {
      user: {
        findUnique: vi.fn().mockResolvedValue(previous),
        findFirst: vi.fn(async () => current),
      },
      authSession: {
        deleteMany: vi.fn(),
        create: vi.fn(async ({ data }) => {
          current = { ...previous, name: 'Nama baru', authVersion: 1 };
          stored = data;
          return data;
        }),
        findFirst: vi.fn(async () => ({ ...stored, user: current })),
      },
    } as never;
    const service = new AuthService(db, new ConfigService({
      SESSION_SECRET: 'unit-test-only-long-random-value-7baa205b',
      FRONTEND_URL: 'http://localhost:5173',
      NODE_ENV: 'test',
    }));
    const login = await service.login({ email: previous.email, password }, new Headers());
    expect(login.user).toEqual(profile());
    const headers = new Headers({ cookie: login.cookies[0].split(';')[0] });
    expect(stored!).toMatchObject({ authVersion: 0 });
    await expect(service.getSession(headers)).resolves.toBeNull();
    stored!.authVersion = current.authVersion;
    await expect(service.getSession(headers)).resolves.toEqual({
      user: profile({ name: current.name }), csrfToken: login.csrfToken, expiresAt: expect.any(Date),
    });
  });
  it.each([{ is_active: false }, { role: Role.EMPLOYEE }])(
    'protects the last active admin from %j without changing access',
    async (change) => {
      const { service, tx, sessionDeletes } = fixture(profile({ role: Role.ADMIN }));
      await expect(service.update(profile().id, change, actorId)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(sessionDeletes()).toHaveLength(0);
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    },
  );
  it('allows deactivation when another active admin remains', async () => {
    const { service, tx } = fixture(profile({ role: Role.ADMIN }));
    tx.user.count.mockResolvedValue(2);
    await expect(
      service.update(profile().id, { is_active: false }, actorId),
    ).resolves.toBeDefined();
    expect(tx.user.update).toHaveBeenCalled();
  });
  it('does not edit a deleted or missing user', async () => {
    const { service, tx, sessionDeletes } = fixture();
    tx.user.findFirst.mockResolvedValue(null);
    await expect(service.update('deleted', { is_active: true }, actorId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(sessionDeletes()).toHaveLength(0);
  });
  it('rejects a duplicate email edit without revoking valid sessions or recording success', async () => {
    const { service, tx, sessionDeletes } = fixture();
    tx.user.update.mockRejectedValue(duplicateEmail());
    await expect(
      service.update(profile().id, { email: 'taken@example.com' }, actorId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(sessionDeletes()).toHaveLength(0);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
});

describe('User deletion and ticket continuity', () => {
  it('rejects deleting the actor before starting any database transaction', async () => {
    const { service, db } = fixture();
    await expect(service.delete(actorId, actorId)).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('protects the last active admin without disabling it or removing its memberships', async () => {
    const { service, tx } = fixture(profile({ role: Role.ADMIN }));
    await expect(service.delete(profile().id, actorId)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.teamGroupMember.deleteMany).not.toHaveBeenCalled();
  });
  it('returns not found for repeat deletion rather than reporting another success', async () => {
    const { service, tx } = fixture();
    tx.user.findFirst.mockResolvedValue(null);
    await expect(service.delete('deleted', actorId)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });
  it('disables access and frees email while retaining the identity used by ticket/comment history', async () => {
    const { service, tx, sessionDeletes } = fixture();
    await expect(service.delete(profile().id, actorId)).resolves.toEqual({ ok: true });
    const change = tx.user.update.mock.calls[0][0];
    expect(change.where.id).toBe(profile().id);
    expect(change.data).toMatchObject({ isActive: false, deletedAt: expect.any(Date) });
    expect(change.data.email).not.toBe(profile().email);
    expect(change.data).not.toHaveProperty('name');
    expect(sessionDeletes()).toHaveLength(1);
    expect(tx.teamGroupMember.deleteMany).toHaveBeenCalledWith({ where: { userId: profile().id } });
    expect(tx.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'DELETED',
      entityId: profile().id,
      details: { before: profile(), historyPreserved: true },
    });
  });
  it('releases active assignments and tells other readers/owners about the change', async () => {
    const { service, tx, notifications } = fixture(profile({ role: Role.IT_SUPPORT }));
    tx.ticket.findMany.mockResolvedValue([
      { id: 'ticket-active', requesterId: 'owner', ticketNumber: 'HD-1001' },
    ]);
    await service.delete(profile().id, actorId);
    expect(tx.ticket.findMany.mock.calls[0][0].where.status.in).toEqual(['OPEN', 'IN_PROGRESS']);
    expect(tx.ticket.updateMany.mock.calls[0][0].data).toMatchObject({
      assigneeId: null,
      version: { increment: 1 },
    });
    expect(tx.ticketRead.updateMany).toHaveBeenCalledWith({
      where: { ticketId: 'ticket-active', userId: { not: actorId } },
      data: { isUnread: true },
    });
    expect(tx.ticketRead.upsert.mock.calls[0][0].update.version).toBe(8);
    expect(tx.ticketActivity.create.mock.calls[0][0].data).toMatchObject({
      ticketId: 'ticket-active',
      fieldName: 'assignee_id',
      oldValue: profile().id,
      newValue: null,
    });
    expect(notifications.create.mock.calls[0][1]).toMatchObject({
      recipientId: 'owner',
      ticketId: 'ticket-active',
      kind: 'TICKET_UPDATED',
    });
  });
  it('does not clear or notify an assignment that changed concurrently', async () => {
    const { service, tx, notifications } = fixture();
    tx.ticket.findMany.mockResolvedValue([
      { id: 'ticket-active', requesterId: 'owner', ticketNumber: 'HD-1001' },
    ]);
    tx.ticket.updateMany.mockResolvedValue({ count: 0 });
    await service.delete(profile().id, actorId);
    expect(tx.ticket.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(tx.ticketRead.updateMany).not.toHaveBeenCalled();
    expect(tx.ticketActivity.create).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });
  it('does not send a notification to the actor for their own ticket', async () => {
    const { service, tx, notifications } = fixture();
    tx.ticket.findMany.mockResolvedValue([
      { id: 'ticket-active', requesterId: actorId, ticketNumber: 'HD-1001' },
    ]);
    await service.delete(profile().id, actorId);
    expect(tx.ticketActivity.create).toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });
  it('propagates transaction failure rather than returning a successful deletion', async () => {
    const { service, tx } = fixture();
    const failure = new Error('Fixture audit failure');
    tx.auditLog.create.mockRejectedValue(failure);
    await expect(service.delete(profile().id, actorId)).rejects.toBe(failure);
  });
});

describe('User controller session revocation', () => {
  function controllerFixture() {
    const { service, tx } = fixture(profile({ id: actorId, role: Role.ADMIN }));
    tx.user.count.mockResolvedValue(2);
    const request = { authUser: profile({ id: actorId, role: Role.ADMIN }) } as unknown as Request;
    return { controller: new UserController(service), request, tx };
  }
  it('keeps the current session for a self name edit', async () => {
    const { controller, request, tx } = controllerFixture();
    await controller.update(actorId, { name: 'Nama Baru' }, request);
    expect(tx.authSession.deleteMany).not.toHaveBeenCalled();
  });
  it.each([{ role: Role.IT_SUPPORT }, { email: 'changed@example.com' }, { is_active: false }, { password }])(
    'revokes the current session atomically when self access changes %j',
    async (change) => {
      const { controller, request, tx } = controllerFixture();
      await controller.update(actorId, change, request);
      expect(tx.authSession.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { userId: actorId } });
    },
  );
  it('revokes only the target sessions when another account is edited', async () => {
    const { controller, request, tx } = controllerFixture();
    await controller.update('another-user', { password }, request);
    expect(tx.authSession.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { userId: 'another-user' } });
  });
  it('preserves the current session when the update is rejected', async () => {
    const { controller, request, tx } = controllerFixture();
    tx.user.update.mockRejectedValue(new ConflictException('Fixture conflict'));
    await expect(controller.update(actorId, { password }, request)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.authSession.deleteMany).not.toHaveBeenCalled();
  });
});
