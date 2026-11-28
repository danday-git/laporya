import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { TaskPriority, TaskStatus } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { TasksService } from '../../dist/src/tasks/tasks.module.js';

const user = { id: 'user-1', email: 'user@example.com', name: 'User', role: 'EMPLOYEE', isActive: true };
const task = (overrides = {}) => ({
  id: 'task-1',
  userId: user.id,
  title: 'Follow up',
  sourceUrl: null,
  scheduledStart: null,
  scheduledEnd: null,
  reminderMinutes: null,
  reminderNotifiedAt: null,
  status: TaskStatus.TODO,
  priority: TaskPriority.MEDIUM,
  actualDurationSeconds: 0,
  timerStartedAt: null,
  completedAt: null,
  createdAt: new Date('2026-11-17T00:00:00Z'),
  updatedAt: new Date('2026-11-17T00:00:00Z'),
  ...overrides,
});

function fixture() {
  const tx = {
    personalTask: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(task()),
      create: vi.fn().mockResolvedValue(task()),
      update: vi.fn().mockResolvedValue(task()),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      count: vi.fn().mockResolvedValue(0),
      groupBy: vi.fn().mockResolvedValue([]),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
  };
  const db = {
    ...tx,
    $transaction: vi.fn((action: (client: typeof tx) => unknown) => action(tx)),
  };
  const service = new TasksService(db as never);
  return { service, tx, db };
}

describe('Personal task ownership and filters', () => {
  it('scopes list, summary, timer, and due count to the signed-in owner', async () => {
    const { service, tx, db } = fixture();
    tx.personalTask.groupBy.mockResolvedValue([
      { status: TaskStatus.TODO, _count: { _all: 2 } },
      { status: TaskStatus.IN_PROGRESS, _count: { _all: 1 } },
      { status: TaskStatus.DONE, _count: { _all: 3 } },
    ]);
    tx.personalTask.count.mockResolvedValue(6);
    db.$queryRaw.mockResolvedValue([{ count: 2n }]);
    const result = await service.list(user, { page: 1, limit: 20, status: undefined, priority: undefined, from: undefined, to: undefined });
    expect(tx.personalTask.findMany.mock.calls[0][0].where).toEqual({ userId: user.id });
    expect(tx.personalTask.findFirst.mock.calls[0][0].where).toEqual({ userId: user.id, timerStartedAt: { not: null } });
    expect(result.summary).toEqual({ unfinished: 3, inProgress: 1, done: 3 });
    expect(result.dueCount).toBe(2);
  });

  it('filters by WIB calendar days and rejects reversed ranges', async () => {
    const { service, tx } = fixture();
    await service.list(user, { page: 1, limit: 20, from: '2026-11-17', to: '2026-11-17' });
    expect(tx.personalTask.findMany.mock.calls[0][0].where.scheduledStart).toEqual({
      gte: new Date('2026-11-16T17:00:00.000Z'),
      lt: new Date('2026-11-17T17:00:00.000Z'),
    });
    await expect(service.list(user, { page: 1, limit: 20, from: '2026-11-18', to: '2026-11-17' })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('requires a complete and ordered schedule when creating a task', async () => {
    const { service, tx } = fixture();
    await expect(service.create({ title: 'Task', scheduled_start: '2026-11-18T09:00:00Z' }, user)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(service.create({ title: 'Task', scheduled_start: '2026-11-18T10:00:00Z', scheduled_end: '2026-11-18T09:00:00Z' }, user)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await service.create({ title: 'Task' }, user);
    expect(tx.personalTask.create.mock.calls[0][0].data).toMatchObject({ userId: user.id, priority: TaskPriority.MEDIUM });
  });
});

describe('Task timers and reminders', () => {
  it('asks before pausing the user’s existing timer', async () => {
    const { service, tx } = fixture();
    const current = task({ id: 'task-2', status: TaskStatus.IN_PROGRESS, timerStartedAt: new Date(Date.now() - 60000) });
    tx.personalTask.findFirst.mockResolvedValueOnce(task()).mockResolvedValueOnce(current);
    await expect(service.startTimer('task-1', { pause_current: false }, user)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.personalTask.update).not.toHaveBeenCalled();
  });

  it('pauses the previous timer and starts the next one atomically after confirmation', async () => {
    const { service, tx } = fixture();
    const current = task({ id: 'task-2', status: TaskStatus.IN_PROGRESS, timerStartedAt: new Date(Date.now() - 60000) });
    tx.personalTask.findFirst.mockResolvedValueOnce(task()).mockResolvedValueOnce(current);
    await service.startTimer('task-1', { pause_current: true }, user);
    expect(tx.personalTask.update).toHaveBeenCalledTimes(2);
    expect(tx.personalTask.update.mock.calls[0][0]).toMatchObject({
      where: { id: 'task-2' },
      data: { timerStartedAt: null },
    });
    expect(tx.personalTask.update.mock.calls[1][0]).toMatchObject({
      where: { id: 'task-1' },
      data: { status: TaskStatus.IN_PROGRESS },
    });
    expect(tx.$queryRaw).toHaveBeenCalled();
  });

  it('stops an active timer when completing and preserves accumulated duration', async () => {
    const { service, tx } = fixture();
    tx.personalTask.findFirst.mockResolvedValue(task({ timerStartedAt: new Date(Date.now() - 60000), actualDurationSeconds: 90 }));
    await service.complete('task-1', user);
    expect(tx.personalTask.update.mock.calls[0][0].data).toMatchObject({ status: TaskStatus.DONE, timerStartedAt: null });
    expect(tx.personalTask.update.mock.calls[0][0].data.actualDurationSeconds.increment).toBeGreaterThanOrEqual(60);
  });

  it('returns due reminders once and keeps a due count for the badge', async () => {
    const { service, tx } = fixture();
    tx.$queryRaw.mockResolvedValueOnce([{ id: 'task-1', title: 'Follow up', scheduledStart: new Date() }]).mockResolvedValueOnce([{ count: 1n }]);
    await expect(service.checkReminders(user)).resolves.toMatchObject({ data: [{ id: 'task-1', title: 'Follow up' }], dueCount: 1 });
    expect(tx.$queryRaw.mock.calls[0][0].join('')).toContain('FOR UPDATE SKIP LOCKED');
  });
});

describe('Task CSV export', () => {
  it('preserves filtered task fields and prevents spreadsheet formulas from titles', async () => {
    const { service, db } = fixture();
    db.personalTask.findMany.mockResolvedValue([task({ title: '=SUM(1,1)', sourceUrl: 'https://example.com/task' })]);
    const csv = await service.exportCsv(user, { page: 1, limit: 20 }, 'en-US');
    expect(csv).toContain('\uFEFF');
    expect(csv).toContain("'=SUM(1,1)");
    expect(csv).toContain('https://example.com/task');
    expect(csv).toContain('Scheduled start');
  });
});
