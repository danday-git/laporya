import type { Activity, Status, Ticket } from './types.js';

export const ticketViewModes = ['list', 'kanban', 'timeline', 'stepper'] as const;
export type TicketViewMode = (typeof ticketViewModes)[number];
export const workflowStages: Status[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
export function ticketView(value: string | null): TicketViewMode {
  return ticketViewModes.includes(value as TicketViewMode) ? (value as TicketViewMode) : 'list';
}

/** Actual elapsed handling time. Active/reopened tickets run up to the observation time. */
export function ticketInterval(
  ticket: Pick<Ticket, 'status' | 'createdAt' | 'resolvedAt' | 'closedAt'>,
  now: number,
) {
  const start = Date.parse(ticket.createdAt);
  const finalTime =
    ticket.status === 'CLOSED'
      ? (ticket.closedAt ?? ticket.resolvedAt)
      : ticket.status === 'RESOLVED'
        ? ticket.resolvedAt
        : null;
  const ongoing = ticket.status === 'OPEN' || ticket.status === 'IN_PROGRESS';
  const parsedEnd = finalTime ? Date.parse(finalTime) : ongoing ? now : start;
  return {
    start,
    end: Math.max(start, Number.isFinite(parsedEnd) ? parsedEnd : ongoing ? now : start),
    ongoing,
    recordedEnd: !!finalTime && Number.isFinite(parsedEnd),
  };
}

export function timelineRange(
  tickets: Pick<Ticket, 'status' | 'createdAt' | 'resolvedAt' | 'closedAt'>[],
  now: number,
) {
  const intervals = tickets.map((ticket) => ticketInterval(ticket, now));
  const starts = intervals.map((item) => item.start).filter(Number.isFinite);
  const ends = intervals.map((item) => item.end).filter(Number.isFinite);
  const min = Math.min(now, ...starts);
  const max = Math.max(min, ...ends);
  // Keep very short/same-day tickets visible. The scale is elapsed time, not a planned deadline.
  return { start: min, end: Math.max(max, min + 86_400_000) };
}

export function timelinePosition(
  interval: { start: number; end: number },
  range: { start: number; end: number },
) {
  const span = range.end - range.start;
  if (!Number.isFinite(interval.start) || span <= 0) return { left: 0, width: 0 };
  const left = Math.max(0, Math.min(100, ((interval.start - range.start) / span) * 100));
  const right = Math.max(left, Math.min(100, ((interval.end - range.start) / span) * 100));
  return { left, width: right - left };
}

export function ticketStatusHistory(
  ticket: Pick<Ticket, 'createdAt' | 'requester'>,
  activities: Activity[],
) {
  return [
    {
      status: 'OPEN' as Status,
      at: ticket.createdAt,
      actor: ticket.requester.name,
      label: 'Tiket dibuat',
    },
    ...activities
      .filter(
        (event) =>
          event.fieldName === 'status' && workflowStages.includes(event.newValue as Status),
      )
      .map((event) => ({
        status: event.newValue as Status,
        at: event.createdAt,
        actor: event.actor?.name ?? 'Sistem',
        label:
          event.oldValue === 'RESOLVED' && event.newValue === 'IN_PROGRESS'
            ? 'Dibuka kembali'
            : event.oldValue === 'IN_PROGRESS' && event.newValue === 'OPEN'
              ? 'Kembali ke antrean'
              : 'Status diperbarui',
      }))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
  ];
}
