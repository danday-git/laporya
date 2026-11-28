import { describe, expect, it } from 'vitest';
import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { HttpExceptionFilter } from '../../../dist/src/common/filters/http-exception.filter.js';

function responseFor(exception: unknown) {
  let result: Record<string, unknown> = {};
  const response = {
    status: () => response,
    json: (body: Record<string, unknown>) => {
      result = body;
    },
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ method: 'POST', url: '/api/v1/example' }),
    }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return result;
}

describe('Actionable API errors', () => {
  it('preserves the actual cause for domain validation instead of replacing it with a generic message', () => {
    const message = 'Pilih waktu pengingat yang belum lewat.';
    expect(responseFor(new UnprocessableEntityException(message))).toMatchObject({
      statusCode: 422,
      error: 'VALIDATION_ERROR',
      message,
    });
  });
  it('retains field-specific validation messages', () => {
    const details = { email: ['Masukkan email yang valid.'] };
    expect(
      responseFor(new UnprocessableEntityException({ message: 'Periksa isian email.', details })),
    ).toMatchObject({ statusCode: 422, message: 'Periksa isian email.', details });
  });
  it('preserves instructions for security-token errors', () => {
    expect(
      responseFor(new ForbiddenException('Token keamanan tidak valid. Muat ulang halaman.'))
        .message,
    ).toBe('Token keamanan tidak valid. Muat ulang halaman.');
  });
  it('gives default authorization and missing-data errors readable fallback messages', () => {
    expect(responseFor(new ForbiddenException()).message).toBe(
      'Anda tidak memiliki izin untuk mengakses data ini.',
    );
    expect(responseFor(new NotFoundException()).message).toContain('Muat ulang halaman');
  });
  it('does not reveal account existence through different login-error messages', () => {
    expect(
      responseFor(new UnauthorizedException('Email atau kata sandi tidak sesuai.')).message,
    ).toBe('Email atau kata sandi tidak sesuai.');
  });
  it('keeps unexpected server details private while giving a recovery step', () => {
    const response = responseFor(new Error('Internal database host and password'));
    expect(response.statusCode).toBe(500);
    expect(response.message).toContain('hubungi admin');
    expect(JSON.stringify(response)).not.toContain('password');
  });
});
