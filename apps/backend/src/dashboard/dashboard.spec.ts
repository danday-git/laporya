import { describe, it, expect, vi } from 'vitest';
import { DashboardService } from '../../dist/src/dashboard/dashboard.module.js';
describe('dashboard response', () => {
  for (const average of [null, 2.375]) {
    it(`preserves ${average === null ? 'empty' : 'measured'} resolution and daily data`, async () => {
      const volume = Array.from({ length: 7 }, (_, i) => ({ day: `2026-10-${10 + i}`, created: BigInt(i), resolved: 0n }));
      const db = {
        ticket: { count: vi.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(2).mockResolvedValueOnce(1), findMany: vi.fn().mockResolvedValue([]) },
        ticketActivity: { findMany: vi.fn().mockResolvedValue([]) },
        $queryRaw: vi.fn().mockResolvedValueOnce([{ hours: average }]).mockResolvedValueOnce(volume),
        $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
      };
      const service = new DashboardService(db as unknown as ConstructorParameters<typeof DashboardService>[0]);
      const result = await service.summary();
      expect(result).toMatchObject({ open: 3, inProgress: 2, resolvedThisWeek: 1, averageResolution: average });
      expect(result.weeklyVolume.map(v => v.created)).toEqual([0, 1, 2, 3, 4, 5, 6]);
      const where = db.ticket.count.mock.calls[2][0].where.resolvedAt;
      expect(where.gte.getUTCDay()).toBe(1);
      expect(where.lt.getTime() - where.gte.getTime()).toBe(7 * 86400000);
    });
  }
});
