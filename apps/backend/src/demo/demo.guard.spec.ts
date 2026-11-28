import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DemoGuard } from './demo.guard.js';
import { guestMayWrite, isClosedPublicRoute, apiPath } from './demo-policy.js';
import { DEMO_EMAIL_DOMAIN, demoEmail, isDemoGuest } from './demo.config.js';

function ctx(request: Record<string, unknown>) {
  return { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
}
const guest = { id: 'g1', email: demoEmail('IT_SUPPORT', 1), name: 'Tamu', role: 'IT_SUPPORT', isActive: true };
const staff = { id: 's1', email: 'staff@example.com', name: 'Staff', role: 'ADMIN', isActive: true };
const req = (method: string, originalUrl: string, authUser?: unknown, headers: Record<string, string> = {}) =>
  ({ method, originalUrl, authUser, headers });

describe('demo policy', () => {
  it('strips the API prefix and query string', () => {
    expect(apiPath('/api/v1/tickets/abc?x=1')).toBe('/tickets/abc');
    expect(apiPath('/api/v1/')).toBe('/');
  });
  it('allows only listed guest writes', () => {
    expect(guestMayWrite('POST', '/api/v1/tickets')).toBe(true);
    expect(guestMayWrite('PATCH', '/api/v1/tickets/123')).toBe(true);
    expect(guestMayWrite('POST', '/api/v1/tickets/123/comments')).toBe(true);
    expect(guestMayWrite('POST', '/api/v1/tasks/9/timer/start')).toBe(true);
    expect(guestMayWrite('GET', '/api/v1/users')).toBe(true);
  });
  it.each([
    ['POST', '/api/v1/users'], ['PATCH', '/api/v1/users/1'], ['DELETE', '/api/v1/users/1'],
    ['POST', '/api/v1/categories'], ['PATCH', '/api/v1/categories/1'], ['PUT', '/api/v1/settings/sla'],
    ['POST', '/api/v1/groups'], ['DELETE', '/api/v1/groups/1'], ['POST', '/api/v1/chat'],
    ['POST', '/api/v1/chat/1/messages'], ['DELETE', '/api/v1/tickets/1/participants/2'],
    ['DELETE', '/api/v1/tickets/1'], ['POST', '/api/v1/unknown-new-route'],
  ])('refuses %s %s for guests', (method, url) => {
    expect(guestMayWrite(method, url)).toBe(false);
  });
  it('closes credential routes', () => {
    for (const path of ['login', 'register', 'forgot-password', 'reset-password', 'google'])
      expect(isClosedPublicRoute('POST', `/api/v1/auth/${path}`)).toBe(true);
    expect(isClosedPublicRoute('GET', '/api/v1/auth/callback/google')).toBe(true);
    expect(isClosedPublicRoute('POST', '/api/v1/auth/demo')).toBe(false);
    expect(isClosedPublicRoute('POST', '/api/v1/auth/logout')).toBe(false);
  });
});

describe('DemoGuard', () => {
  const guard = new DemoGuard();
  const previous = process.env.PUBLIC_DEMO;
  beforeEach(() => { process.env.PUBLIC_DEMO = 'true'; });
  afterEach(() => { process.env.PUBLIC_DEMO = previous; });

  it('is inert when PUBLIC_DEMO is not enabled', () => {
    process.env.PUBLIC_DEMO = 'false';
    expect(guard.canActivate(ctx(req('POST', '/api/v1/auth/login')))).toBe(true);
    expect(guard.canActivate(ctx(req('POST', '/api/v1/users', guest)))).toBe(true);
  });
  it('closes password login for everyone while the demo is public', () => {
    expect(() => guard.canActivate(ctx(req('POST', '/api/v1/auth/login')))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx(req('POST', '/api/v1/auth/login', staff)))).toThrow(ForbiddenException);
  });
  it('lets guests read and use allowed writes', () => {
    expect(guard.canActivate(ctx(req('GET', '/api/v1/users', guest)))).toBe(true);
    expect(guard.canActivate(ctx(req('POST', '/api/v1/tickets', guest, { 'content-length': '900' })))).toBe(true);
  });
  it('refuses guest admin mutations', () => {
    expect(() => guard.canActivate(ctx(req('DELETE', '/api/v1/users/1', guest)))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx(req('PUT', '/api/v1/settings/sla', guest)))).toThrow(ForbiddenException);
  });
  it('refuses uploads by size or chunked transfer', () => {
    expect(() => guard.canActivate(ctx(req('POST', '/api/v1/tickets', guest, { 'content-length': '70000' }))))
      .toThrow(/Unggah gambar/);
    expect(() => guard.canActivate(ctx(req('POST', '/api/v1/tickets', guest, { 'transfer-encoding': 'chunked' }))))
      .toThrow(/Unggah gambar/);
  });
  it('does not restrict non-guest sessions', () => {
    expect(guard.canActivate(ctx(req('DELETE', '/api/v1/users/1', staff)))).toBe(true);
  });
});

describe('guest identity', () => {
  it('is decided by the reserved, non-routable email domain', () => {
    expect(isDemoGuest({ email: `x@${DEMO_EMAIL_DOMAIN}` })).toBe(true);
    expect(isDemoGuest({ email: `X@${DEMO_EMAIL_DOMAIN.toUpperCase()}` })).toBe(true);
    expect(isDemoGuest({ email: 'x@example.com' })).toBe(false);
    expect(isDemoGuest({ email: `x@evil.${DEMO_EMAIL_DOMAIN}.com` })).toBe(false);
    expect(isDemoGuest(undefined)).toBe(false);
  });
});
