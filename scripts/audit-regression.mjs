import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sharp = require('../apps/backend/node_modules/sharp');
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { testServer, login, request } from '../tests/harness.mjs';
const server = await testServer();
const { base, env, db } = server;
const checks = [];
const pass = (message) => { checks.push(message); console.log(`PASS ${checks.length}: ${message}`); };
try {
  const admin = await login(base, 'admin@example.com', env.SEED_PASSWORD);
  const support = await login(base, 'support1@example.com', env.SEED_PASSWORD);
  const owner = await login(base, 'employee1@example.com', env.SEED_PASSWORD);
  const stranger = await login(base, 'employee2@example.com', env.SEED_PASSWORD);
  const categories = (await request(base, owner, 'GET', '/categories')).body.data;
  const payload = { subject: 'Audit retry and permissions', description: 'Real API fixture for reliability and access checks.', category_id: categories[0].id, priority: 'HIGH' };
  const key = randomUUID();
  const concurrent = await Promise.all(Array.from({ length: 4 }, () => request(base, owner, 'POST', '/tickets', { ...payload, client_request_id: key })));
  assert(concurrent.every(r => r.status === 201));
  assert.equal(new Set(concurrent.map(r => r.body.data.id)).size, 1);
  const ticket = concurrent[0].body.data;
  assert.equal((await db.query('SELECT count(*)::int AS n FROM ticket_activities WHERE ticket_id=$1 AND action=\'CREATED\'', [ticket.id])).rows[0].n, 1);
  pass('Concurrent identical ticket submissions create one ticket and one creation event.');
  assert.equal((await request(base, owner, 'POST', '/tickets', { ...payload, subject: 'Changed payload for reused request', client_request_id: key })).status, 409);
  assert.equal((await request(base, owner, 'POST', '/tickets', { ...payload, client_request_id: key })).body.data.id, ticket.id);
  pass('Replay after a lost response returns the same ticket; reused keys cannot silently replace content.');
  const filter = { scope: 'mine', name: 'Audit urgent queue', priority: 'URGENT', sort: 'priority_desc' };
  const saved = await request(base, owner, 'POST', '/tickets/saved-filters', filter);
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.body.data.params, { priority: 'URGENT', sort: 'priority_desc' });
  assert.equal((await request(base, owner, 'POST', '/tickets/saved-filters', filter)).status, 409);
  assert.equal((await request(base, owner, 'GET', '/tickets/saved-filters?scope=all')).status, 403);
  assert.equal((await request(base, stranger, 'GET', '/tickets/saved-filters?scope=mine')).body.data.length, 0);
  assert.equal((await request(base, stranger, 'DELETE', `/tickets/saved-filters/${saved.body.data.id}`)).status, 404);
  assert.equal((await request(base, owner, 'DELETE', `/tickets/saved-filters/${saved.body.data.id}`)).status, 200);
  assert.equal((await request(base, admin, 'GET', '/tickets?sort=subject')).status, 422);
  const oldest = (await request(base, admin, 'GET', '/tickets?sort=created_asc&limit=5')).body;
  const highest = (await request(base, admin, 'GET', '/tickets?sort=priority_desc&limit=1')).body;
  assert.equal(oldest.data.length, 5);
  assert(oldest.data.every((row, i) => i === 0 || row.createdAt >= oldest.data[i - 1].createdAt));
  assert.equal(highest.data[0].priority, 'URGENT');
  pass('Sorting happens before pagination, and saved filters stay private to their account and scope.');
  const png = await sharp({ create: { width: 8, height: 5, channels: 3, background: '#345DCE' } }).png().toBuffer();
  const withImage = (fields, bytes = png) => {
    const form = new FormData();
    for (const [field, value] of Object.entries(fields)) form.append(field, value);
    form.append('images', new Blob([bytes], { type: 'image/png' }), 'screenshot.png');
    return fetch(`${base}/tickets`, {
      method: 'POST', headers: { cookie: owner.cookie, 'x-csrf-token': owner.csrf }, body: form,
    });
  };
  const files = await readdir(env.ATTACHMENT_STORAGE_DIR);
  assert.equal((await withImage({ ...payload, category_id: randomUUID() })).status, 422);
  assert.equal((await withImage(payload, Buffer.from('forged PNG'))).status, 422);
  assert.deepEqual(await readdir(env.ATTACHMENT_STORAGE_DIR), files);
  const imagePayload = { ...payload, subject: 'Audit initial screenshot', client_request_id: randomUUID() };
  const [firstUpload, replayUpload] = await Promise.all([withImage(imagePayload), withImage(imagePayload)]);
  assert.equal(firstUpload.status, 201);
  assert.equal(replayUpload.status, 201);
  const attached = (await firstUpload.json()).data;
  assert.equal((await replayUpload.json()).data.id, attached.id);
  assert.equal(attached.attachments.length, 1);
  assert.equal((await readdir(env.ATTACHMENT_STORAGE_DIR)).length, files.length + 2);
  assert(!('storageKey' in attached.attachments[0]));
  assert.equal((await withImage(imagePayload, Buffer.from('different bytes'))).status, 409);
  const imagePath = `/tickets/${attached.id}/images/${attached.attachments[0].id}`;
  const thumbnail = await fetch(base + imagePath + '?thumbnail=1', { headers: { cookie: owner.cookie } });
  assert.equal(thumbnail.headers.get('content-type'), 'image/webp');
  assert.equal(thumbnail.headers.get('cache-control'), 'private, no-store');
  assert.equal((await fetch(base + imagePath, { headers: { cookie: stranger.cookie } })).status, 404);
  assert.equal((await fetch(base + imagePath)).status, 401);
  assert.equal((await request(base, owner, 'GET', `/tickets/${attached.id}`)).body.data.attachments[0].id, attached.attachments[0].id);
  pass('Initial images validate before saving, clean up failed transactions, deduplicate retries and require ticket access.');
  for (const property of ['status', 'priority', 'category_id', 'version']) {
    const invalid = await request(base, admin, 'PATCH', `/tickets/${ticket.id}`, { [property]: null });
    assert.equal(invalid.status, 422);
    assert(invalid.body.details[property].length);
  }
  pass('Null non-nullable ticket fields return useful 422 errors without database errors.');
  const hidden = await request(base, stranger, 'GET', `/tickets/${ticket.id}`);
  const missing = await request(base, stranger, 'GET', `/tickets/${randomUUID()}`);
  assert.equal(hidden.status, 404); assert.equal(missing.status, 404); assert.equal(hidden.body.message, missing.body.message);
  pass('Hidden and nonexistent tickets have the same safe response.');
  const privateTicket = (await request(base, stranger, 'POST', '/tickets', {
    ...payload, subject: 'Private related ticket fixture',
  })).body.data;
  const link = reference => request(base, owner, 'POST', `/tickets/${ticket.id}/links`, { reference });
  const [hiddenLink, missingLink] = await Promise.all([link(privateTicket.ticketNumber), link(randomUUID())]);
  assert.equal(hiddenLink.status, 404);
  assert.equal(missingLink.status, 404);
  assert.equal(hiddenLink.body.message, missingLink.body.message);
  assert.equal((await request(base, support, 'POST', `/tickets/${ticket.id}/links`, { reference: privateTicket.id })).status, 201);
  assert.deepEqual((await request(base, owner, 'GET', `/tickets/${ticket.id}/links`)).body.data, []);
  const activities = (await request(base, owner, 'GET', `/tickets/${ticket.id}/activities`)).body.data;
  const linkNotice = (await request(base, owner, 'GET', '/notifications')).body.data.data.find(n => n.ticketId === ticket.id && n.title.endsWith('tiket terkait ditambahkan'));
  assert.equal(activities.find(event => event.action === 'LINKED').newValue, null);
  assert(linkNotice);
  assert(!linkNotice.message.includes(privateTicket.ticketNumber));
  pass('Linking cannot enumerate private ticket numbers or disclose them in activity and notifications.');
  const team = (await request(base, admin, 'POST', '/groups', {
    name: 'Concurrent group edit fixture', user_ids: [owner.user.id],
  })).body.data;
  const blocker = await db.connect();
  const replacements = [support.user.id, stranger.user.id];
  let edits;
  try {
    await blocker.query('BEGIN');
    await blocker.query('SELECT user_id FROM team_group_members WHERE group_id=$1 FOR UPDATE', [team.id]);
    edits = Promise.all(replacements.map(userId => request(base, admin, 'PATCH', `/groups/${team.id}`, { user_ids: [userId] })));
    let waiting = 0;
    for (let i = 0; i < 40 && waiting < 2; i++) {
      waiting = (await db.query(`SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%team_group%'`)).rows[0].waiting;
      if (waiting < 2) await delay(25);
    }
    assert.equal(waiting, 2, 'Both group replacements must be in flight before unlocking');
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    if (edits) assert((await edits).every(result => result.status === 200));
  }
  const members = (await db.query('SELECT user_id FROM team_group_members WHERE group_id=$1', [team.id])).rows;
  assert.equal(members.length, 1);
  assert(replacements.includes(members[0].user_id));
  const groupMentionDraft = {
    body: '@Concurrent group edit fixture mohon cek.', mentions: [`group:${team.id}`],
  };
  let mentioned = await request(base, support, 'POST', `/tickets/${ticket.id}/comments`, groupMentionDraft);
  if (members[0].user_id === stranger.user.id) {
    assert.equal(mentioned.status, 422);
    mentioned = await request(base, support, 'POST', `/tickets/${ticket.id}/comments`, {
      ...groupMentionDraft, mention_confirmation: mentioned.body.details.mention_confirmation[0],
    });
  }
  assert.equal(mentioned.status, 201);
  assert.equal((await request(base, stranger, 'GET', `/tickets/${ticket.id}`)).status, members[0].user_id === stranger.user.id ? 200 : 404);
  pass('Concurrent group edits leave exactly one submitted membership list, so removed users cannot inherit future mentions.');
  const assignee = (await request(base, admin, 'POST', '/users', {
    name: 'Assignee lifecycle fixture', email: 'assignee-lifecycle@example.test',
    password: env.SEED_PASSWORD, role: 'IT_SUPPORT',
  })).body.data;
  const account = await db.connect();
  let assignment;
  try {
    await account.query('BEGIN');
    await account.query('UPDATE users SET is_active=false, deleted_at=now() WHERE id=$1', [assignee.id]);
    assignment = request(base, admin, 'PATCH', `/tickets/${ticket.id}`, { assignee_id: assignee.id });
    let waiting = false;
    for (let i = 0; i < 40 && !waiting; i++) {
      waiting = (await db.query(`SELECT EXISTS (SELECT FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FOR SHARE%') AS waiting`)).rows[0].waiting;
      if (!waiting) await delay(25);
    }
    assert(waiting, 'Assignment must wait for the concurrent account update');
    await account.query('COMMIT');
  } finally {
    await account.query('ROLLBACK');
    account.release();
    if (assignment) assert.equal((await assignment).status, 422);
  }
  assert.equal((await request(base, admin, 'GET', `/tickets/${ticket.id}`)).body.data.assigneeId, null);
  pass('Assignment rechecks an account that was concurrently made ineligible.');
  for (const path of ['/reports/weekly?from=2026-02-30&to=2026-03-01', '/tickets?created_from=2026-02-30'])
    assert.equal((await request(base, admin, 'GET', path)).status, 422);
  pass('Impossible dates are rejected at both report and ticket query boundaries.');
  const sla = (await request(base, admin, 'GET', '/settings/sla')).body.data;
  assert(sla.targets.every(t => !('updatedAt' in t)));
  sla.enabled = true;
  assert.equal((await request(base, admin, 'PUT', '/settings/sla', sla)).status, 200);
  assert.equal((await request(base, admin, 'GET', '/settings/sla')).body.data.enabled, true);
  assert.equal((await request(base, owner, 'GET', '/settings/sla')).status, 403);
  assert.equal((await request(base, support, 'PUT', '/settings/sla', sla)).status, 403);
  pass('SLA GET/edit/PUT/reload round-trip persists and enforces admin-only changes.');
  const badSla = structuredClone(sla); badSla.targets[0].firstResponseHours = 0;
  const invalidSla = await request(base, admin, 'PUT', '/settings/sla', badSla);
  assert.equal(invalidSla.status, 422);
  assert(invalidSla.body.details['targets.0.firstResponseHours'][0].includes('Target respons pertama'));
  pass('Nested SLA validation retains the target path and actionable message.');
  const create = async (subject) => {
    const result = await request(base, owner, 'POST', '/tickets', { ...payload, subject });
    assert.equal(result.status, 201); return result.body.data;
  };
  const answered = await create('Audit first response snapshot');
  const overdue = await create('Audit overdue without response');
  const legacy = await create('Audit unknown legacy response');
  const excluded = await create('Audit before WIB midnight');
  for (const t of [answered, overdue, legacy])
    await db.query("UPDATE tickets SET created_at='2026-01-13 18:00:00' WHERE id=$1", [t.id]);
  await db.query("UPDATE tickets SET created_at='2026-01-13 16:59:59' WHERE id=$1", [excluded.id]);
  const response = await request(base, support, 'POST', `/tickets/${answered.id}/comments`, { body: 'A support response with a role snapshot.' });
  assert.equal(response.status, 201);
  await db.query("UPDATE comments SET created_at='2026-01-13 18:30:00' WHERE id=$1", [response.body.data.id]);
  const old = await request(base, owner, 'POST', `/tickets/${legacy.id}/comments`, { body: 'A migrated comment without reliable role history.' });
  await db.query("UPDATE comments SET author_role_at_creation=NULL, created_at='2026-01-13 18:30:00' WHERE id=$1", [old.body.data.id]);
  const reportPath = '/reports/weekly?from=2026-01-14&to=2026-01-14';
  const report = (await request(base, admin, 'GET', reportPath)).body.data;
  assert.equal(report.created, 3);
  assert.equal(report.weekly.reduce((n, w) => n + w.created, 0), 3);
  assert.equal(report.sla.response.responded, 1);
  assert.equal(report.sla.response.overdue, 1);
  assert.equal(report.sla.response.unknown, 1);
  assert.equal(report.sla.response.attainmentPercent, 50);
  pass('WIB date boundaries reconcile totals; overdue counts in SLA and unknown historical roles are explicit.');
  await request(base, admin, 'PATCH', `/tickets/${ticket.id}`, { assignee_id: support.user.id });
  const reminder = await request(base, support, 'POST', '/reminders', { ticket_id: ticket.id, due_at: new Date(Date.now() + 3600000).toISOString() });
  assert.equal(reminder.status, 201);
  await db.query("UPDATE ticket_reminders SET due_at=(NOW() AT TIME ZONE 'UTC')-interval '1 minute' WHERE id=$1", [reminder.body.data.id]);
  await request(base, owner, 'POST', `/tickets/${ticket.id}/comments`, { body: 'Notify the assignee before their role changes.' });
  assert((await request(base, support, 'GET', '/notifications')).body.data.data.some(n => n.ticket.id === ticket.id));
  assert.equal((await request(base, admin, 'PATCH', `/users/${support.user.id}`, { role: 'EMPLOYEE' })).status, 200);
  assert.equal((await request(base, support, 'GET', '/auth/me')).status, 401);
  const downgraded = await login(base, support.user.email, env.SEED_PASSWORD);
  assert.equal((await request(base, downgraded, 'GET', `/tickets/${ticket.id}`)).status, 404);
  assert(!(await request(base, downgraded, 'GET', '/notifications')).body.data.data.some(n => n.ticket.id === ticket.id));
  const reminders = (await request(base, downgraded, 'GET', '/reminders')).body.data;
  assert(!reminders.data.some(r => r.ticket.id === ticket.id)); assert.equal(reminders.dueCount, 0);
  assert.equal((await request(base, downgraded, 'PATCH', `/reminders/${reminder.body.data.id}`, { completed: true })).status, 404);
  pass('Role downgrade hides ticket metadata, notifications, reminders and counts after relogin.');
  const afterRoleChange = (await request(base, admin, 'GET', reportPath)).body.data;
  assert.equal(afterRoleChange.sla.response.responded, 1);
  assert.equal(afterRoleChange.sla.response.attainmentPercent, 50);
  pass('SLA response history survives changes to the author account role.');
  const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const todayReport = async () => (await request(base, admin, 'GET', `/reports/weekly?from=${day}&to=${day}`)).body.data;
  const beforeResolution = await todayReport();
  const patchStatus = async (status, priority) => {
    const result = await request(base, admin, 'PATCH', `/tickets/${attached.id}`, { status, priority });
    assert.equal(result.status, 200);
  };
  await patchStatus('IN_PROGRESS');
  await patchStatus('RESOLVED', 'HIGH');
  const firstResolution = await todayReport();
  assert.equal(firstResolution.resolved, beforeResolution.resolved + 1);
  await patchStatus('IN_PROGRESS', 'LOW');
  const reopened = await todayReport();
  assert.equal(reopened.resolved, firstResolution.resolved);
  assert.equal(reopened.averageResolutionHours, firstResolution.averageResolutionHours);
  assert.deepEqual(reopened.weekly, firstResolution.weekly);
  assert.deepEqual(reopened.sla.resolution, firstResolution.sla.resolution);
  await patchStatus('RESOLVED');
  assert.equal((await todayReport()).resolved, firstResolution.resolved);
  assert.equal((await db.query('SELECT priority FROM ticket_resolutions WHERE ticket_id=$1', [attached.id])).rows[0].priority, 'HIGH');
  pass('First resolution counts, duration and resolution priority stay stable after reopen and re-resolution.');
  await db.query(`INSERT INTO comments (id, ticket_id, author_id, author_role_at_creation, body, created_at)
    SELECT gen_random_uuid()::text, $1, $2, 'ADMIN', 'Paged reply ' || n, (now() AT TIME ZONE 'UTC') + n * interval '1 second' FROM generate_series(1,70) n`, [ticket.id, admin.user.id]);
  const firstComments = (await request(base, owner, 'GET', `/tickets/${ticket.id}/comments`)).body.data;
  assert.equal(firstComments.length, 50);
  const olderComments = (await request(base, owner, 'GET', `/tickets/${ticket.id}/comments?cursor=${firstComments[0].id}`)).body.data;
  const expectedComments = (await db.query('SELECT count(*)::int AS n FROM comments WHERE ticket_id=$1', [ticket.id])).rows[0].n;
  assert.equal(new Set([...firstComments, ...olderComments].map(c => c.id)).size, expectedComments);
  pass('Conversation pages are bounded, chronological and can retrieve older replies without duplicates.');
  await db.query(`INSERT INTO notifications (id, recipient_id, actor_id, ticket_id, kind, title, message)
    SELECT gen_random_uuid()::text, $1, $2, $3, 'COMMENT', 'Paged notification ' || n, 'API pagination fixture' FROM generate_series(1,65) n`, [owner.user.id, admin.user.id, ticket.id]);
  const inbox = async (cursor) => (await request(base, owner, 'GET', `/notifications${cursor ? `?cursor=${cursor}` : ''}`)).body.data;
  const page1 = await inbox(); const page2 = await inbox(page1.nextCursor); const page3 = await inbox(page2.nextCursor);
  assert.equal(page1.data.length, 30); assert.equal(page2.data.length, 30); assert(page3.data.length >= 5);
  assert.equal(new Set([...page1.data, ...page2.data, ...page3.data].map(n => n.id)).size, page1.data.length + page2.data.length + page3.data.length);
  assert.equal((await request(base, stranger, 'GET', `/notifications?cursor=${page1.data[0].id}`)).status, 404);
  pass('Inbox pagination makes older notifications reachable and validates cursor ownership.');
  const slow = [];
  try {
    for (let i = 0; i < 2; i++) {
      const connection = httpRequest(`${base}/tickets/${ticket.id}/comments`, { method: 'POST', headers: {
        cookie: admin.cookie, 'x-csrf-token': admin.csrf,
        'content-type': 'multipart/form-data; boundary=audit-upload', 'content-length': '1000000',
      } });
      connection.on('error', () => {});
      connection.write('--audit-upload\r\nContent-Disposition: form-data; name="images"; filename="pending.png"\r\nContent-Type: image/png\r\n\r\n');
      slow.push(connection);
    }
    await delay(250);
    const upload = () => {
      const data = new FormData(); data.append('body', 'Capacity retry');
      return sharp({ create: { width: 4, height: 4, channels: 3, background: '#345DCE' } }).png().toBuffer().then(bytes => {
        data.append('images', new Blob([bytes], { type: 'image/png' }), 'capacity.png');
        return fetch(`${base}/tickets/${ticket.id}/comments`, { method: 'POST', headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf }, body: data });
      });
    };
    assert.equal((await upload()).status, 503);
    assert.equal((await withImage(imagePayload)).status, 503);
    slow.forEach(connection => connection.destroy()); await delay(250);
    assert.equal((await upload()).status, 201);
    pass('Ticket and reply uploads share the same capacity, and cancelled uploads release it for retry.');
  } finally { slow.forEach(connection => connection.destroy()); }
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/audit-regression-report.json', JSON.stringify({ date: new Date().toISOString(), checks }, null, 2));
} finally { await server.close(); }
