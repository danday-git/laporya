import assert from 'node:assert/strict';
import { testServer } from '../tests/harness.mjs';

// Public demo: guest sessions, closed credential flows, restricted writes, upload refusal.
const server = await testServer({ publicDemo: true });
const { base, db, env } = server;
const origin = env.FRONTEND_URL;
const checks = [];
const pass = (name) => { checks.push(name); console.log(`PASS ${checks.length}: ${name}`); };

async function call(auth, method, path, { json, form, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      origin,
      ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(auth ? { cookie: auth.cookie, 'x-csrf-token': auth.csrf } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : form,
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : {} };
}
async function guest(role) {
  const response = await call(null, 'POST', '/auth/demo', { json: { role } });
  assert.equal(response.status, 200, `demo login ${role}`);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  return { cookie, csrf: response.body.data.csrfToken, data: response.body.data };
}
try {
  const methods = await call(null, 'GET', '/auth/methods');
  assert.deepEqual(methods.body.data, { google: false, passwordReset: false, demo: true });
  pass('Public methods advertise demo access and no password, Google or reset flow.');

  for (const [path, json] of [
    ['/auth/login', { email: 'admin@example.com', password: 'x' }],
    ['/auth/register', { name: 'Uji Coba', email: 'uji@example.com', password: '12345678' }],
    ['/auth/forgot-password', { email: 'admin@example.com' }],
    ['/auth/google', {}],
  ]) assert.equal((await call(null, 'POST', path, { json })).status, 403, path);
  pass('Credential routes are closed for everyone while the demo is public.');

  assert.equal((await call(null, 'POST', '/auth/demo', { json: { role: 'SUPERUSER' } })).status, 422);
  pass('Unknown guest roles are rejected.');

  const admin = await guest('ADMIN');
  assert.equal(admin.data.user.role, 'ADMIN');
  assert.equal(admin.data.publicDemo, true);
  const left = new Date(admin.data.demoExpiresAt).getTime() - Date.now();
  assert.ok(left > 25 * 60_000 && left <= 30 * 60_000, `session lifetime ${left}`);
  const [{ expires }] = (await db.query(
    "SELECT extract(epoch FROM (max(expires_at) - (now() AT TIME ZONE 'UTC'))) AS expires FROM auth_sessions")).rows;
  assert.ok(expires > 25 * 60 && expires <= 30 * 60, `stored lifetime ${expires}`);
  pass('Guest sessions last 30 minutes, both in the response and in storage.');

  for (const [method, path, json] of [
    ['POST', '/users', { name: 'X Y', email: 'x@y.co', role: 'ADMIN', password: '12345678' }],
    ['PATCH', '/users/abc', {}], ['DELETE', '/users/abc'],
    ['POST', '/categories', { name: 'Baru' }], ['PATCH', '/categories/abc', {}],
    ['PUT', '/settings/sla', {}], ['POST', '/groups', { name: 'G' }], ['DELETE', '/groups/abc'],
    ['POST', '/chat', {}], ['POST', '/chat/abc/messages', {}], ['DELETE', '/tickets/abc/participants/xyz'],
  ]) {
    const response = await call(admin, method, path, { json: json ?? {} });
    assert.equal(response.status, 403, `${method} ${path}`);
  }
  assert.equal((await db.query("SELECT count(*)::int AS n FROM users WHERE email = 'x@y.co'")).rows[0].n, 0);
  pass('An Admin guest cannot change users, categories, SLA, groups or chat.');

  const category = (await call(admin, 'GET', '/categories')).body.data[0].id;
  const form = new FormData();
  form.set('subject', 'Printer demo tidak mencetak');
  form.set('description', 'Dibuat dari pemeriksaan otomatis pada demo publik.');
  form.set('category_id', category);
  form.set('priority', 'MEDIUM');
  form.set('client_request_id', crypto.randomUUID());
  const created = await call(admin, 'POST', '/tickets', { form });
  assert.equal(created.status, 201);
  const comment = new FormData();
  comment.set('body', 'Komentar uji pada demo.');
  comment.set('client_request_id', crypto.randomUUID());
  comment.set('mentions', '[]');
  assert.equal((await call(admin, 'POST', `/tickets/${created.body.data.id}/comments`, { form: comment })).status, 201);
  assert.equal((await call(admin, 'POST', '/tasks', { json: { title: 'Tugas demo', priority: 'LOW' } })).status, 201);
  pass('Guests can still create tickets, comment and keep personal tasks.');

  const upload = new FormData();
  upload.set('subject', 'Tiket dengan gambar');
  upload.set('description', 'Gambar tidak boleh diunggah pada demo publik.');
  upload.set('category_id', category);
  upload.set('priority', 'LOW');
  upload.set('client_request_id', crypto.randomUUID());
  upload.append('images', new Blob([Buffer.alloc(100_000, 1)], { type: 'image/png' }), 'besar.png');
  assert.equal((await call(admin, 'POST', '/tickets', { form: upload })).status, 403);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM tickets WHERE subject = 'Tiket dengan gambar'")).rows[0].n, 0);
  pass('Uploads are refused before anything is stored.');

  const employee = await guest('EMPLOYEE');
  const own = (await call(employee, 'GET', '/tickets?limit=50')).body.data;
  const rows = Array.isArray(own) ? own : own.items;
  assert.ok(rows.length > 0 && rows.every((t) => t.requester.id === employee.data.user.id));
  assert.equal((await call(employee, 'GET', '/users')).status, 403);
  pass('An Employee guest only sees their own seeded tickets and no account list.');

  const logout = await call(admin, 'POST', '/auth/logout', { json: {} });
  assert.equal(logout.status, 200);
  assert.equal((await call(admin, 'GET', '/auth/me')).status, 401);
  pass('Logout ends the guest session.');

  const sessions = await Promise.all(Array.from({ length: 6 }, () => guest('EMPLOYEE')));
  const accounts = new Set(sessions.map((s) => s.data.user.id));
  assert.ok(accounts.size >= 5, `guests spread over pooled accounts, got ${accounts.size}`);
  pass('Concurrent guests are spread across the account pool.');

  await db.query("UPDATE auth_sessions SET expires_at = (now() AT TIME ZONE 'UTC') - interval '1 minute'");
  assert.equal((await call(employee, 'GET', '/auth/me')).status, 401);
  pass('An expired guest session is refused.');

  const seeded = await db.query("SELECT count(*)::int AS n FROM users WHERE email NOT LIKE '%@example.com' AND email NOT LIKE '%@demo.lapor-ya.invalid'");
  assert.equal(seeded.rows[0].n, 0);
  pass('The demo database holds only fictional accounts.');
  console.log(`Demo: ${checks.length} checks passed against a disposable PostgreSQL database.`);
} finally {
  await server.close();
}
