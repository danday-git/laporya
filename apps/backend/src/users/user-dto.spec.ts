import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateUserDto, UpdateUserDto } from '../../dist/src/common/dto.js';

const createProfile = {
  name: 'Pengguna Uji',
  email: 'user@example.com',
  role: 'EMPLOYEE',
  password: 'Fixture password 123',
};

describe('User input validation', () => {
  it('allows omitted edit fields without replacing them with null or blank values', () => {
    const value = plainToInstance(UpdateUserDto, {});
    expect(validateSync(value)).toHaveLength(0);
    expect(value.password).toBeUndefined();
    expect(value.email).toBeUndefined();
  });
  it('normalizes name/email edits while preserving intentional password spaces', () => {
    const value = plainToInstance(UpdateUserDto, {
      name: '  Nama Baru  ',
      email: ' NEW@EXAMPLE.COM  ',
      password: ' password with spaces ',
    });
    expect(value.name).toBe('Nama Baru');
    expect(value.email).toBe('new@example.com');
    expect(value.password).toBe(' password with spaces ');
    expect(validateSync(value)).toHaveLength(0);
  });
  it.each(['name', 'email', 'password', 'role', 'is_active'])(
    'rejects explicit null for %s',
    (field) => {
      const errors = validateSync(plainToInstance(UpdateUserDto, { [field]: null }));
      expect(errors.some((error) => error.property === field)).toBe(true);
    },
  );
  it.each([2, 100])('accepts name boundary %i after trimming', (length) => {
    for (const value of [
      plainToInstance(CreateUserDto, { ...createProfile, name: ` ${'x'.repeat(length)} ` }),
      plainToInstance(UpdateUserDto, { name: ` ${'x'.repeat(length)} ` }),
    ])
      expect(validateSync(value)).toHaveLength(0);
  });
  it.each(['', '   ', 'a', 'x'.repeat(101)])(
    'rejects empty, short or long name case %#',
    (name) => {
      for (const value of [
        plainToInstance(CreateUserDto, { ...createProfile, name }),
        plainToInstance(UpdateUserDto, { name }),
      ])
        expect(validateSync(value).some((error) => error.property === 'name')).toBe(true);
    },
  );
  it.each([8, 128])('accepts password boundary %i for create and reset', (length) => {
    for (const value of [
      plainToInstance(CreateUserDto, { ...createProfile, password: 'x'.repeat(length) }),
      plainToInstance(UpdateUserDto, { password: 'x'.repeat(length) }),
    ])
      expect(validateSync(value)).toHaveLength(0);
  });
  it.each([0, 7, 129])(
    'rejects password length %i; an unchanged password must be omitted',
    (length) => {
      for (const value of [
        plainToInstance(CreateUserDto, { ...createProfile, password: 'x'.repeat(length) }),
        plainToInstance(UpdateUserDto, { password: 'x'.repeat(length) }),
      ])
        expect(validateSync(value).some((error) => error.property === 'password')).toBe(true);
    },
  );
  it.each(['', 'invalid', 'name@', 'a'.repeat(255) + '@example.com'])(
    'rejects malformed or oversized email %#',
    (email) => {
      for (const value of [
        plainToInstance(CreateUserDto, { ...createProfile, email }),
        plainToInstance(UpdateUserDto, { email }),
      ])
        expect(validateSync(value).some((error) => error.property === 'email')).toBe(true);
    },
  );
  it.each(['EMPLOYEE', 'IT_SUPPORT', 'ADMIN'])('accepts role %s', (role) => {
    expect(validateSync(plainToInstance(UpdateUserDto, { role }))).toHaveLength(0);
  });
  it.each([
    ['role', 'OWNER'],
    ['role', 1],
    ['is_active', 'false'],
    ['is_active', 0],
    ['name', []],
    ['email', 123],
    ['password', 123],
  ])('rejects the wrong value type/role for %s (%j)', (field, value) => {
    expect(
      validateSync(plainToInstance(UpdateUserDto, { [field]: value })).some(
        (error) => error.property === field,
      ),
    ).toBe(true);
  });
  it('accepts false as an intentional deactivation rather than treating it as an omitted field', () => {
    const value = plainToInstance(UpdateUserDto, { is_active: false });
    expect(validateSync(value)).toHaveLength(0);
    expect(value.is_active).toBe(false);
  });
  it('rejects unexpected access/identity fields before reaching the service', () => {
    const errors = validateSync(
      plainToInstance(UpdateUserDto, {
        id: 'forged-id',
        deletedAt: null,
        passwordHash: 'forged-hash',
      }),
      {
        whitelist: true,
        forbidNonWhitelisted: true,
      },
    );
    expect(errors.map((error) => error.property).sort()).toEqual([
      'deletedAt',
      'id',
      'passwordHash',
    ]);
  });
  it('requires all account-creation fields', () => {
    const errors = validateSync(plainToInstance(CreateUserDto, {}));
    expect(errors.map((error) => error.property).sort()).toEqual([
      'email',
      'name',
      'password',
      'role',
    ]);
  });
});
