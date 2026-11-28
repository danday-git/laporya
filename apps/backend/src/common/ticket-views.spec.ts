import { describe, expect, it } from 'vitest';
import {
  ticketInterval,
  ticketStatusHistory,
  ticketView,
  timelinePosition,
  timelineRange,
} from '../../../frontend/src/lib/ticket-view-model.js';
import type { Activity, Ticket } from '../../../frontend/src/lib/types.js';
const createdAt = '2026-10-10T00:00:00Z';
const now = Date.parse('2026-10-15T00:00:00Z');
const ticket = { createdAt, status: 'OPEN' as const, resolvedAt: null, closedAt: null };
describe('Ticket view data semantics', () => {
  it('defaults unknown or missing view parameters to the existing list', () => {
    expect(ticketView(null)).toBe('list');
    expect(ticketView('unknown')).toBe('list');
    expect(ticketView('kanban')).toBe('kanban');
  });
  it.each(['OPEN', 'IN_PROGRESS'] as const)(
    'extends active %s tickets to the observation time',
    (status) => {
      expect(ticketInterval({ ...ticket, status }, now)).toMatchObject({
        end: now,
        ongoing: true,
        recordedEnd: false,
      });
    },
  );
  it('uses resolution time for resolved tickets', () => {
    const resolvedAt = '2026-10-12T00:00:00Z';
    expect(ticketInterval({ ...ticket, status: 'RESOLVED', resolvedAt }, now)).toMatchObject({
      end: Date.parse(resolvedAt),
      ongoing: false,
      recordedEnd: true,
    });
  });
  it('uses closure time rather than an earlier resolution for closed tickets', () => {
    const resolvedAt = '2026-10-12T00:00:00Z';
    const closedAt = '2026-10-13T00:00:00Z';
    expect(ticketInterval({ ...ticket, status: 'CLOSED', resolvedAt, closedAt }, now).end).toBe(
      Date.parse(closedAt),
    );
  });
  it('does not use an old resolution timestamp for a reopened ticket', () => {
    expect(
      ticketInterval({ ...ticket, status: 'IN_PROGRESS', resolvedAt: '2026-10-12T00:00:00Z' }, now)
        .end,
    ).toBe(now);
  });
  it('does not invent a final timestamp for missing historical resolution data', () => {
    expect(ticketInterval({ ...ticket, status: 'RESOLVED' }, now).recordedEnd).toBe(false);
    expect(ticketInterval({ ...ticket, status: 'RESOLVED' }, now).end).toBe(Date.parse(createdAt));
  });
  it('keeps a same-instant interval and empty range finite without dividing by zero', () => {
    const range = timelineRange([], now);
    expect(range.end - range.start).toBe(86_400_000);
    expect(timelinePosition({ start: now, end: now }, range)).toEqual({ left: 0, width: 0 });
  });
  it('keeps elapsed bars within their scale', () => {
    expect(timelinePosition({ start: -10, end: 110 }, { start: 0, end: 100 })).toEqual({
      left: 0,
      width: 100,
    });
    expect(timelinePosition({ start: 75, end: 80 }, { start: 0, end: 100 })).toEqual({
      left: 75,
      width: 5,
    });
  });
  it('includes a long-lived ticket without truncating its actual duration', () => {
    const interval = ticketInterval({ ...ticket, createdAt: '2020-01-01T00:00:00Z' }, now);
    const range = timelineRange([{ ...ticket, createdAt: '2020-01-01T00:00:00Z' }], now);
    expect(range.start).toBe(interval.start);
    expect(timelinePosition(interval, range)).toEqual({ left: 0, width: 100 });
  });
  it('preserves repeated status visits and distinguishes reopening from a linear progression', () => {
    const current = { createdAt, requester: { name: 'Pemilik' } } as Pick<
      Ticket,
      'createdAt' | 'requester'
    >;
    const activities = [
      { fieldName: 'priority', newValue: 'HIGH', createdAt: '2026-10-11T00:00:00Z' },
      {
        fieldName: 'status',
        oldValue: 'RESOLVED',
        newValue: 'IN_PROGRESS',
        createdAt: '2026-10-14T00:00:00Z',
        actor: { name: 'Support' },
      },
      {
        fieldName: 'status',
        oldValue: 'IN_PROGRESS',
        newValue: 'RESOLVED',
        createdAt: '2026-10-13T00:00:00Z',
        actor: { name: 'Support' },
      },
      {
        fieldName: 'status',
        oldValue: 'OPEN',
        newValue: 'IN_PROGRESS',
        createdAt: '2026-10-11T00:00:00Z',
        actor: { name: 'Support' },
      },
    ] as Activity[];
    const history = ticketStatusHistory(current, activities);
    expect(history.map((event) => event.status)).toEqual([
      'OPEN',
      'IN_PROGRESS',
      'RESOLVED',
      'IN_PROGRESS',
    ]);
    expect(history.at(-1)?.label).toBe('Dibuka kembali');
    expect(history).toHaveLength(4);
  });
  it('labels return to the queue and ignores unknown status events', () => {
    const current = { createdAt, requester: { name: 'Pemilik' } } as Pick<
      Ticket,
      'createdAt' | 'requester'
    >;
    const history = ticketStatusHistory(current, [
      {
        fieldName: 'status',
        oldValue: 'IN_PROGRESS',
        newValue: 'OPEN',
        createdAt: '2026-10-11T00:00:00Z',
        actor: null,
      },
      {
        fieldName: 'status',
        oldValue: 'OPEN',
        newValue: 'UNKNOWN',
        createdAt: '2026-10-12T00:00:00Z',
        actor: null,
      },
    ] as Activity[]);
    expect(history).toHaveLength(2);
    expect(history[1]).toMatchObject({ label: 'Kembali ke antrean', actor: 'Sistem' });
  });
});
