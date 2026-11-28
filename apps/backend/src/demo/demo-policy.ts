/**
 * What a demo guest may change. Reading is allowed everywhere the role allows it.
 * Everything not listed here is refused, so new routes stay closed by default.
 */
type Rule = { method: string; path: RegExp };
const rule = (method: string, path: RegExp): Rule => ({ method, path });
const id = '[^/]+';

const GUEST_WRITES: Rule[] = [
  rule('POST', /^\/tickets$/),
  rule('PATCH', new RegExp(`^/tickets/${id}$`)),
  rule('POST', new RegExp(`^/tickets/${id}/comments$`)),
  rule('POST', new RegExp(`^/tickets/${id}/(read|unread)$`)),
  rule('POST', /^\/tickets\/saved-filters$/),
  rule('DELETE', new RegExp(`^/tickets/saved-filters/${id}$`)),
  rule('POST', new RegExp(`^/tickets/${id}/links$`)),
  rule('DELETE', new RegExp(`^/tickets/${id}/links/${id}$`)),
  rule('POST', /^\/reminders$/),
  rule('PATCH', new RegExp(`^/reminders/${id}$`)),
  rule('DELETE', new RegExp(`^/reminders/${id}$`)),
  rule('PATCH', new RegExp(`^/notifications/${id}/read$`)),
  rule('POST', /^\/notifications\/read-all$/),
  rule('POST', /^\/auth\/logout$/),
  // Personal task tracker: every route is private to the signed-in account.
  rule('POST', /^\/tasks(\/.*)?$/),
  rule('PATCH', /^\/tasks\/.+$/),
  rule('DELETE', /^\/tasks\/.+$/),
];

/** Credential flows are off on the public demo: nobody signs in with a password. */
const CLOSED_PUBLIC: Rule[] = [
  rule('POST', /^\/auth\/(login|register|forgot-password|reset-password|google)$/),
  rule('GET', /^\/auth\/callback\/google$/),
];

const READ = new Set(['GET', 'HEAD', 'OPTIONS']);

export function apiPath(url: string) {
  const path = url.split('?')[0].replace(/^\/api\/v1/, '').replace(/\/+$/, '');
  return path || '/';
}

export function isClosedPublicRoute(method: string, url: string) {
  const path = apiPath(url);
  return CLOSED_PUBLIC.some((r) => r.method === method && r.path.test(path));
}

export function guestMayWrite(method: string, url: string) {
  if (READ.has(method)) return true;
  const path = apiPath(url);
  return GUEST_WRITES.some((r) => r.method === method && r.path.test(path));
}
