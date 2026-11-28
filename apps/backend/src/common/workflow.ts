import { TicketStatus } from '@prisma/client';

export const VALID_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['OPEN', 'RESOLVED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};
export const isValidTransition = (before: TicketStatus, after: TicketStatus) =>
  VALID_TRANSITIONS[before].includes(after);

export function weekBounds(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return { start, end: new Date(start.getTime() + 7 * 86400000) };
}

export function averageResolution(tickets: { createdAt: Date; resolvedAt: Date | null }[]) {
  const values = tickets
    .filter((t) => t.resolvedAt && t.resolvedAt >= t.createdAt)
    .map((t) => (t.resolvedAt!.getTime() - t.createdAt.getTime()) / 3600000);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
