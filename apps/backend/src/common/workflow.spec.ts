import { describe, expect, it } from 'vitest';
import { averageResolution, isValidTransition, VALID_TRANSITIONS, weekBounds } from './workflow.js';

describe('ticket workflow', () => {
  for (const before of Object.keys(VALID_TRANSITIONS) as (keyof typeof VALID_TRANSITIONS)[]) {
    for (const after of Object.keys(VALID_TRANSITIONS) as (keyof typeof VALID_TRANSITIONS)[]) {
      it(`${before} -> ${after}`, () =>
        expect(isValidTransition(before, after)).toBe(VALID_TRANSITIONS[before].includes(after)));
    }
  }
  it('ISO week wraps a Sunday into the preceding Monday, in UTC', () => {
    const bounds = weekBounds(new Date('2026-10-18T23:59:59Z'));
    expect(bounds.start.toISOString()).toBe('2026-10-12T00:00:00.000Z');
    expect(bounds.end.toISOString()).toBe('2026-10-19T00:00:00.000Z');
  });
  it('ISO week handles year boundaries', () =>
    expect(weekBounds(new Date('2027-01-01T00:00:00Z')).start.toISOString()).toBe(
      '2026-12-28T00:00:00.000Z',
    ));
  it('empty or invalid resolution samples return null', () => {
    expect(averageResolution([])).toBeNull();
    expect(
      averageResolution([
        { createdAt: new Date('2026-10-10'), resolvedAt: null },
        { createdAt: new Date('2026-10-10'), resolvedAt: new Date('2026-10-09') },
      ]),
    ).toBeNull();
  });
  it('calculates the average in hours without rounding individual durations', () => {
    const createdAt = new Date('2026-10-10T00:00:00Z');
    expect(
      averageResolution([
        { createdAt, resolvedAt: new Date('2026-10-10T02:00:00Z') },
        { createdAt, resolvedAt: new Date('2026-10-10T06:00:00Z') },
      ]),
    ).toBe(4);
  });
});
