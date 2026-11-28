import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateTicketDto } from '../../dist/src/common/dto.js';
import { WeeklyReportQueryDto } from '../../dist/src/reports/reports.module.js';
import { UpdateSlaSettingsDto } from '../../dist/src/settings/settings.module.js';
import { validationDetails } from '../../dist/src/common/validation.js';

describe('audit validation regressions', () => {
  for (const key of ['status', 'priority', 'category_id', 'version']) {
    it(`rejects null ${key} without rejecting an omitted field`, () => {
      expect(validateSync(plainToInstance(UpdateTicketDto, { [key]: null })).length).toBeGreaterThan(0);
      expect(validateSync(plainToInstance(UpdateTicketDto, {}))).toEqual([]);
    });
  }
  it('keeps nullable assignment valid', () => {
    expect(validateSync(plainToInstance(UpdateTicketDto, { assignee_id: null }))).toEqual([]);
  });
  it('rejects an impossible calendar date', () => {
    expect(validateSync(plainToInstance(WeeklyReportQueryDto, { from: '2026-02-30', to: '2026-03-02' })).length).toBeGreaterThan(0);
    expect(validateSync(plainToInstance(WeeklyReportQueryDto, { from: '2028-02-29', to: '2028-03-01' }))).toEqual([]);
  });
  it('preserves nested SLA error paths and human-readable messages', () => {
    const errors = validateSync(plainToInstance(UpdateSlaSettingsDto, {
      enabled: true,
      targets: [{ priority: 'HIGH', firstResponseHours: 0, resolutionHours: 8 }],
    }));
    expect(validationDetails(errors)['targets.0.firstResponseHours'][0]).toContain('Target respons pertama');
  });
});
