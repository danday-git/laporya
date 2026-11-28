import { describe, expect, it } from 'vitest';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CreateTicketDto, CreateCommentDto, CreateUserDto } from '../../dist/src/common/dto.js';
const category_id = '94dd7c02-1be5-4be0-9dce-7c921ff595f5';
describe('DTO boundaries', () => {
  for (const length of [0, 4, 121])
    it(`rejects subject length ${length}`, () => {
      const dto = plainToInstance(CreateTicketDto, {
        subject: 'x'.repeat(length),
        description: 'Valid description.',
        category_id,
      });
      expect(validateSync(dto).some((e) => e.property === 'subject')).toBe(true);
    });
  for (const length of [5, 120])
    it(`accepts subject boundary ${length}`, () => {
      expect(
        validateSync(
          plainToInstance(CreateTicketDto, {
            subject: 'x'.repeat(length),
            description: 'Valid description.',
            category_id,
          }),
        ),
      ).toHaveLength(0);
    });
  for (const length of [9, 5001])
    it(`rejects description length ${length}`, () => {
      expect(
        validateSync(
          plainToInstance(CreateTicketDto, {
            subject: 'Valid subject',
            description: 'x'.repeat(length),
            category_id,
          }),
        ).some((e) => e.property === 'description'),
      ).toBe(true);
    });
  // An empty body is valid at DTO level for image-only replies; service validates content presence.
  for (const body of ['x'.repeat(5001)])
    it(`rejects invalid comment length ${body.length}`, () => {
      expect(validateSync(plainToInstance(CreateCommentDto, { body })).length).toBeGreaterThan(0);
    });
  it('trims comments before validation', () => {
    const dto = plainToInstance(CreateCommentDto, { body: '  Halo tim  ' });
    expect(dto.body).toBe('Halo tim');
    expect(validateSync(dto)).toHaveLength(0);
  });
  it('does not trim passwords and normalizes email', () => {
    const dto = plainToInstance(CreateUserDto, {
      name: ' Test ',
      email: 'PERSON@EXAMPLE.COM ',
      password: ' password ',
      role: 'EMPLOYEE',
    });
    expect(dto.email).toBe('person@example.com');
    expect(dto.password).toBe(' password ');
    expect(validateSync(dto)).toHaveLength(0);
  });
});
