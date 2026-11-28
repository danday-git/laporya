import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { testServer, login, request } from '../tests/harness.mjs';
const server = await testServer();
const { base, env, db } = server;
let count = 0;
const checks = [];
const pass = (message) => {
  count++;
  checks.push(message);
  console.log(`PASS ${count}: ${message}`);
};
try {
  const health = await request(base, null, 'GET', '/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.data.status, 'ok');
  pass('Fresh backend starts with its real modules and database health is ready.');
  const admin = await login(base, 'admin@example.com', env.SEED_PASSWORD);
  const support = await login(base, 'support1@example.com', env.SEED_PASSWORD);
  const employee = await login(base, 'employee1@example.com', env.SEED_PASSWORD);
  const directory = await request(base, employee, 'GET', '/directory');
  assert.equal(directory.status, 200);
  assert(directory.body.data.users.length && directory.body.data.users.every(user => !('email' in user)));
  assert(directory.body.data.groups.length && directory.body.data.groups.every(group => group.memberCount > 0 && !('userIds' in group)));
  const supportDirectory = await request(base, support, 'GET', '/directory');
  assert(supportDirectory.body.data.users.every(user => typeof user.email === 'string'));
  pass('Directory serves role-appropriate contact fields and counts instead of group membership lists.');
  const sla = await request(base, admin, 'GET', '/settings/sla');
  assert.equal(sla.status, 200);
  assert.equal(typeof sla.body.data.enabled, 'boolean');
  assert.equal(sla.body.data.targets.length, 4);
  const reportTo = new Date();
  const reportFrom = new Date(reportTo.getTime() - 6 * 86400000);
  const report = await request(
    base,
    admin,
    'GET',
    `/reports/weekly?from=${reportFrom.toISOString().slice(0, 10)}&to=${reportTo.toISOString().slice(0, 10)}`,
  );
  assert.equal(report.status, 200);
  assert.ok(Array.isArray(report.body.data.weekly));
  assert.ok(Number.isInteger(report.body.data.created));
  pass('Settings and reports routes are registered and respond through the HTTP API.');
  assert.equal((await request(base, null, 'GET', '/tickets')).status, 401);
  pass('Endpoints require a session.');
  const denied = await request(base, null, 'POST', '/auth/login', {
    email: 'missing@example.com',
    password: 'invalid-password',
  });
  const wrongPassword = await request(base, null, 'POST', '/auth/login', {
    email: 'employee1@example.com',
    password: 'invalid-password',
  });
  assert.equal(denied.status, 401);
  assert.equal(denied.body.message, wrongPassword.body.message);
  pass('Invalid credentials have identical safe responses.');
  const registration = { name: 'Karyawan baru', email: 'registration@example.test', password: env.SEED_PASSWORD };
  const submitRegistration = (fields) => request(base, null, 'POST', '/auth/register', fields);
  assert.equal((await submitRegistration({ ...registration, role: 'ADMIN' })).status, 422);
  const registered = await fetch(`${base}/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(registration),
  });
  assert.equal(registered.status, 202);
  assert.equal(registered.headers.has('set-cookie'), false);
  const duplicateRegistration = await submitRegistration({ ...registration, email: registration.email.toUpperCase() });
  assert.equal(duplicateRegistration.status, 202);
  assert.deepEqual(duplicateRegistration.body.data, (await registered.json()).data);
  const pending = (await db.query('SELECT id, role, is_active FROM users WHERE email = $1', [registration.email])).rows[0];
  assert.deepEqual({ role: pending.role, is_active: pending.is_active }, { role: 'EMPLOYEE', is_active: false });
  const credentials = { email: registration.email, password: registration.password };
  assert.equal((await request(base, null, 'POST', '/auth/login', credentials)).status, 401);
  assert.equal((await request(base, admin, 'PATCH', `/users/${pending.id}`, { is_active: true })).status, 200);
  const approved = await login(base, registration.email, registration.password);
  assert.equal(approved.user.role, 'EMPLOYEE');
  assert.equal((await request(base, approved, 'GET', '/users')).status, 403);
  assert.equal((await request(base, approved, 'POST', '/auth/logout')).status, 200);
  pass('Registration waits for admin activation, keeps duplicate responses uniform and grants only Employee access.');
  assert.equal(
    (await request(base, employee, 'POST', '/tickets', {}, { 'x-csrf-token': '' })).status,
    403,
  );
  pass('Mutations require the session CSRF token.');
  const categories = (await request(base, employee, 'GET', '/categories')).body.data;
  const invalid = await request(base, employee, 'POST', '/tickets', {
    subject: 'abcd',
    description: 'short',
    category_id: categories[0].id,
  });
  assert.equal(invalid.status, 422);
  assert.ok(invalid.body.details.subject);
  assert.ok(invalid.body.details.description);
  pass('DTO errors retain field-specific validation.');
  const created = await request(base, employee, 'POST', '/tickets', {
    subject: 'Printer test integrasi',
    description: 'Printer kantor tidak mencetak dokumen sejak pagi.',
    category_id: categories[0].id,
  });
  assert.equal(created.status, 201);
  const ticket = created.body.data;
  assert.equal(ticket.status, 'OPEN');
  assert.equal(ticket.priority, 'MEDIUM');
  assert.equal(ticket.requesterId, employee.user.id);
  pass('Creation defaults, ownership and server number are correct.');
  const concurrent = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      request(base, employee, 'POST', '/tickets', {
        subject: `Concurrent ticket ${i}`,
        description: 'Valid description for concurrent ticket creation.',
        category_id: categories[0].id,
      }),
    ),
  );
  assert.ok(concurrent.every((r) => r.status === 201));
  assert.equal(new Set(concurrent.map((r) => r.body.data.ticketNumber)).size, 8);
  pass('Eight concurrent creations have unique numbers.');
  const mine = (await request(base, employee, 'GET', '/tickets?scope=all&limit=100')).body;
  assert.ok(mine.data.every((t) => t.requesterId === employee.user.id));
  pass('Employee cannot expand list ownership via scope.');
  const other = await db.query('SELECT id FROM tickets WHERE requester_id <> $1 LIMIT 1', [
    employee.user.id,
  ]);
  for (const suffix of ['', '/comments', '/activities'])
    assert.equal(
      (await request(base, employee, 'GET', `/tickets/${other.rows[0].id}${suffix}`)).status,
      404,
    );
  pass('Cross-owner detail/comments/activity are denied.');
  assert.equal(
    (await request(base, employee, 'PATCH', `/tickets/${ticket.id}`, { status: 'IN_PROGRESS' }))
      .status,
    403,
  );
  assert.equal(
    (await request(base, support, 'POST', '/categories', { name: 'Denied' })).status,
    403,
  );
  assert.equal((await request(base, employee, 'POST', '/users', {})).status, 403);
  pass('Role guards enforce mutations on server.');
  const filter = (
    await request(
      base,
      support,
      'GET',
      '/tickets?search=PRINTER&status=OPEN&category_id=' + categories[0].id + '&limit=1',
    )
  ).body;
  assert.ok(filter.data.length <= 1);
  assert.ok(
    filter.data.every(
      (t) =>
        t.subject.toLowerCase().includes('printer') &&
        t.status === 'OPEN' &&
        t.categoryId === categories[0].id,
    ),
  );
  pass('Combined case-insensitive search/filter/pagination.');
  assert.equal(
    (await request(base, support, 'PATCH', `/tickets/${ticket.id}`, { status: 'CLOSED' })).status,
    422,
  );
  const progressed = await request(base, support, 'PATCH', `/tickets/${ticket.id}`, {
    status: 'IN_PROGRESS',
    assignee_id: support.user.id,
    version: ticket.version,
  });
  assert.equal(progressed.status, 200);
  assert.equal(progressed.body.data.assigneeId, support.user.id);
  pass('Valid transitions and assignment persist.');
  const stale = await request(base, support, 'PATCH', `/tickets/${ticket.id}`, {
    priority: 'HIGH',
    version: ticket.version,
  });
  assert.equal(stale.status, 409);
  pass('Stale version updates are rejected.');
  const resolved = await request(base, support, 'PATCH', `/tickets/${ticket.id}`, {
    status: 'RESOLVED',
  });
  assert.equal(resolved.status, 200);
  assert.ok(resolved.body.data.resolvedAt);
  const reopened = await request(base, support, 'PATCH', `/tickets/${ticket.id}`, {
    status: 'IN_PROGRESS',
  });
  assert.equal(reopened.body.data.resolvedAt, null);
  pass('Resolving/reopening timestamps follow workflow.');
  assert.equal(
    (await request(base, employee, 'POST', `/tickets/${ticket.id}/comments`, { body: '   ' }))
      .status,
    422,
  );
  assert.equal(
    (
      await request(base, employee, 'POST', `/tickets/${ticket.id}/comments`, {
        body: 'Sudah dicoba kembali. Masalah masih terjadi.',
      })
    ).status,
    201,
  );
  const comments = (await request(base, employee, 'GET', `/tickets/${ticket.id}/comments`)).body
    .data;
  assert.equal(comments.length, 1);
  assert.equal(comments[0].author.id, employee.user.id);
  pass('Comments validate, persist and retain author.');
  const events = (await request(base, employee, 'GET', `/tickets/${ticket.id}/activities`)).body
    .data;
  assert.equal(events[0].action, 'CREATED');
  assert.ok(events.some((e) => e.fieldName === 'assignee_id'));
  assert.ok(events.every((e, i) => !i || e.createdAt >= events[i - 1].createdAt));
  pass('Atomic activity log and chronological order.');
  const summary = (await request(base, support, 'GET', '/dashboard/summary')).body.data;
  const counts = await db.query(
    "SELECT count(*) FILTER (WHERE status='OPEN')::int AS open, count(*) FILTER (WHERE status='IN_PROGRESS')::int AS progress FROM tickets",
  );
  assert.equal(summary.open, counts.rows[0].open);
  assert.equal(summary.inProgress, counts.rows[0].progress);
  const expectedMetrics = await db.query(
    "SELECT count(*) FILTER (WHERE resolved_at >= $1 AND resolved_at < $2)::int AS weekly, AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600) FILTER (WHERE status='RESOLVED' AND resolved_at >= created_at)::float8 AS hours FROM tickets",
    [summary.weekStart, summary.weekEnd],
  );
  assert.equal(summary.resolvedThisWeek, expectedMetrics.rows[0].weekly);
  assert.equal(summary.averageResolution, expectedMetrics.rows[0].hours);
  assert.equal(summary.weeklyVolume.length, 7);
  const priorityCounts = await db.query(
    "SELECT priority, count(*)::int AS count FROM tickets WHERE status IN ('OPEN', 'IN_PROGRESS') GROUP BY priority ORDER BY priority",
  );
  assert.deepEqual(summary.activeByPriority.sort((a, b) => a.priority.localeCompare(b.priority)),
    priorityCounts.rows.sort((a, b) => a.priority.localeCompare(b.priority)));
  for (const days of [14, 30]) {
    const period = await request(base, support, 'GET', `/dashboard/summary?days=${days}`);
    assert.equal(period.status, 200);
    assert.equal(period.body.data.weeklyVolume.length, days);
    assert.deepEqual(period.body.data.weeklyVolume.slice(-7), summary.weeklyVolume);
  }
  assert.equal((await request(base, support, 'GET', '/dashboard/summary?days=365')).status, 400);
  assert.ok(summary.recentTickets.length <= 10);
  pass('Dashboard counts match the database.');
  const resolutions = await db.query("SELECT id, resolved_at FROM tickets WHERE status='RESOLVED'");
  await db.query(
    "UPDATE tickets SET status='IN_PROGRESS', resolved_at=NULL WHERE status='RESOLVED'",
  );
  assert.equal(
    (await request(base, support, 'GET', '/dashboard/summary')).body.data.averageResolution,
    null,
  );
  for (const row of resolutions.rows)
    await db.query("UPDATE tickets SET status='RESOLVED', resolved_at=$2 WHERE id=$1", [
      row.id,
      row.resolved_at,
    ]);
  pass('No resolved tickets produces a null average rather than an invented duration.');
  assert.equal((await request(base, employee, 'GET', '/dashboard/summary')).status, 403);
  pass('Employees cannot read the operational dashboard.');
  const category = await request(base, admin, 'POST', '/categories', { name: 'Test category' });
  assert.equal(category.status, 201);
  assert.equal(
    (await request(base, admin, 'POST', '/categories', { name: 'TEST CATEGORY' })).status,
    409,
  );
  assert.equal(
    (
      await request(base, admin, 'PATCH', `/categories/${category.body.data.id}`, {
        is_active: false,
      })
    ).status,
    200,
  );
  const active = (await request(base, employee, 'GET', '/categories')).body.data;
  assert.ok(!active.some((c) => c.id === category.body.data.id));
  pass('Casefold uniqueness and category deactivation.');
  const madeUser = await request(base, admin, 'POST', '/users', {
    name: 'QA Employee',
    email: 'qa@example.com',
    password: env.SEED_PASSWORD,
    role: 'EMPLOYEE',
  });
  assert.equal(madeUser.status, 201);
  assert.ok(!('passwordHash' in madeUser.body.data));
  assert.equal(
    (
      await request(base, admin, 'POST', '/users', {
        name: 'QA Duplicate',
        email: 'QA@EXAMPLE.COM',
        password: env.SEED_PASSWORD,
        role: 'EMPLOYEE',
      })
    ).status,
    409,
  );
  const qa = await login(base, 'qa@example.com', env.SEED_PASSWORD);
  assert.equal(
    (await request(base, admin, 'PATCH', `/users/${qa.user.id}`, { is_active: false })).status,
    200,
  );
  assert.equal((await request(base, qa, 'GET', '/auth/me')).status, 401);
  pass('Account creation, duplicate emails and immediate session invalidation.');
  assert.equal(
    (await request(base, admin, 'PATCH', `/users/${admin.user.id}`, { is_active: false })).status,
    409,
  );
  pass('The last administrator is protected.');
  const secondAdmin = await request(base, admin, 'POST', '/users', {
    name: 'Admin uji',
    email: 'second-admin@example.com',
    password: env.SEED_PASSWORD,
    role: 'ADMIN',
  });
  assert.equal(secondAdmin.status, 201);
  const secondSession = await login(base, 'second-admin@example.com', env.SEED_PASSWORD);
  assert.equal(
    (
      await request(base, secondSession, 'PATCH', `/users/${secondSession.user.id}`, {
        role: 'EMPLOYEE',
      })
    ).status,
    200,
  );
  assert.equal((await request(base, secondSession, 'GET', '/auth/me')).status, 401);
  pass('Changing an administrator’s own role invalidates the current session without resaving it.');
  const supportSession = await db.query(
    "SELECT EXTRACT(EPOCH FROM expires_at - created_at)::int AS ttl FROM auth_sessions WHERE user_id = $1",
    [support.user.id],
  );
  assert.equal(supportSession.rows.at(-1)?.ttl, 8 * 3600);
  await db.query("UPDATE auth_sessions SET expires_at = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE user_id = $1", [support.user.id]);
  assert.equal((await request(base, support, 'GET', '/auth/me')).status, 401);
  pass('Absolute eight-hour session lifetime.');
  assert.equal((await request(base, employee, 'POST', '/auth/logout')).status, 200);
  assert.equal((await request(base, employee, 'GET', '/auth/me')).status, 401);
  pass('Logout invalidates session reuse.');
  const audit = await db.query('SELECT count(*)::int AS count FROM audit_logs');
  assert.ok(audit.rows[0].count >= 3);
  pass('Administrative changes are auditable.');
  await db.query(
    "CREATE FUNCTION qa_reject_activity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'QA injected failure'; END; $$; CREATE TRIGGER qa_reject_activity BEFORE INSERT ON ticket_activities FOR EACH ROW EXECUTE FUNCTION qa_reject_activity()",
  );
  try {
    assert.equal(
      (
        await request(base, admin, 'POST', '/tickets', {
          subject: 'Rollback integration ticket',
          description: 'This must not persist when the activity insertion fails.',
          category_id: categories[0].id,
        })
      ).status,
      500,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS count FROM tickets WHERE subject='Rollback integration ticket'",
        )
      ).rows[0].count,
      0,
    );
    const beforeRollback = (await request(base, admin, 'GET', `/tickets/${ticket.id}`)).body.data;
    assert.equal(
      (await request(base, admin, 'PATCH', `/tickets/${ticket.id}`, { priority: 'URGENT' })).status,
      500,
    );
    const afterRollback = (await request(base, admin, 'GET', `/tickets/${ticket.id}`)).body.data;
    assert.equal(afterRollback.version, beforeRollback.version);
    assert.equal(afterRollback.priority, beforeRollback.priority);
    assert.equal(
      (
        await request(base, admin, 'POST', `/tickets/${ticket.id}/comments`, {
          body: 'Rollback comment that must not persist.',
        })
      ).status,
      500,
    );
    assert.equal(
      (await request(base, admin, 'GET', `/tickets/${ticket.id}/comments`)).body.data.length,
      1,
    );
    pass(
      'Injected audit failure rolls back ticket creation, property update and comment atomically.',
    );
  } finally {
    await db.query(
      'DROP TRIGGER qa_reject_activity ON ticket_activities; DROP FUNCTION qa_reject_activity()',
    );
  }
  await server.restart();
  assert.equal((await request(base, admin, 'GET', '/auth/me')).status, 200);
  assert.equal(
    (await request(base, admin, 'GET', `/tickets/${ticket.id}`)).body.data.id,
    ticket.id,
  );
  assert.equal(
    (await request(base, admin, 'GET', `/tickets/${ticket.id}/comments`)).body.data.length,
    1,
  );
  pass('Sessions, tickets and comments survive a backend process restart.');
  await db.query(
    "INSERT INTO tickets (id, ticket_number, subject, description, requester_id, category_id, status, priority, created_at, updated_at) SELECT gen_random_uuid()::text, 'HD-PERF-' || g, 'Ticket performa ' || g, 'Dataset performa terisolasi untuk pengujian API.', $1, $2, 'OPEN', 'MEDIUM', now(), now() FROM generate_series(1, 10000 - (SELECT count(*)::int FROM tickets)) g",
    [admin.user.id, categories[0].id],
  );
  await db.query(
    "INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at) SELECT gen_random_uuid()::text, 'Pengguna uji ' || g, 'perf-' || g || '@example.com', (SELECT password_hash FROM users LIMIT 1), 'EMPLOYEE', true, now(), now() FROM generate_series(1, 1000 - (SELECT count(*)::int FROM users)) g",
  );
  const timings = [];
  for (const path of ['/tickets', '/dashboard/summary', `/tickets/${ticket.id}`]) {
    const started = performance.now();
    const result = await request(base, admin, 'GET', path);
    const ms = Math.round(performance.now() - started);
    assert.equal(result.status, 200);
    assert.ok(ms < 500, `${path}: ${ms}ms exceeds 500ms`);
    timings.push(`${path}: ${ms}ms`);
  }
  pass(
    `10,000 tickets / 1,000 users API latency (local HTTP, including transport): ${timings.join(', ')}`,
  );
  for (let i = 0; i < 10; i++) {
    assert.equal(
      (
        await request(base, null, 'POST', '/auth/login', {
          email: 'absent@example.com',
          password: 'wrong-password',
        })
      ).status,
      401,
    );
  }
  const throttled = await request(base, null, 'POST', '/auth/login', {
    email: 'absent@example.com',
    password: 'wrong-password',
  });
  assert.equal(throttled.status, 429);
  pass('Eleventh login attempt from one IP is rate limited within fifteen minutes.');
  for (let count = 0; count < 99; count++) {
    assert.equal((await request(base, null, 'GET', '/health')).status, 200);
  }
  const limitedHealth = await request(base, null, 'GET', '/health');
  assert.equal(limitedHealth.status, 429);
  assert.match(limitedHealth.body.message, /Terlalu banyak permintaan/);
  pass('Public API route enforces its configured rate and returns a route-appropriate message.');
  await mkdir('test-results', { recursive: true });
  await writeFile(
    'test-results/integration-report.json',
    JSON.stringify(
      { date: new Date().toISOString(), checks, timings, dataset: { tickets: 10000, users: 1000 } },
      null,
      2,
    ),
  );
  console.log(`Integration: ${count} checks passed against a disposable PostgreSQL database.`);
} finally {
  await server.close();
}
