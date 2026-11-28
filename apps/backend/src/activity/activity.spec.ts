import { describe, expect, it, vi } from 'vitest';
import { ActivityService } from '../../dist/src/activity/activity.service.js';
describe('activity display labels', () => {
  it('keeps audit IDs while resolving readable category and assignee names', async () => {
    const db = {
      ticketActivity: { findMany: vi.fn().mockResolvedValue([
        { fieldName: 'category_id', oldValue: 'old-category', newValue: 'new-category' },
        { fieldName: 'assignee_id', oldValue: null, newValue: 'support-id' },
        { fieldName: 'status', oldValue: 'OPEN', newValue: 'IN_PROGRESS' },
      ]) },
      category: { findMany: vi.fn().mockResolvedValue([{ id: 'new-category', name: 'Jaringan' }]) },
      user: { findMany: vi.fn().mockResolvedValue([{ id: 'support-id', name: 'Petugas Uji' }]) },
    };
    const result = await new ActivityService(db as unknown as ConstructorParameters<typeof ActivityService>[0]).recent();
    expect(result[0]).toMatchObject({ oldValue: 'old-category', newValue: 'new-category', oldDisplay: 'Data sebelumnya', newDisplay: 'Jaringan' });
    expect(result[1]).toMatchObject({ oldDisplay: 'Belum ditugaskan', newDisplay: 'Petugas Uji' });
    expect(result[2]).toMatchObject({ oldValue: 'OPEN', newValue: 'IN_PROGRESS' });
  });
});
