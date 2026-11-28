import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { browserCookie, login, request, testServer } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';

const server = await testServer();
const { base, env } = server;
const origin = 'http://localhost:5174';
let browser;
let frontend;

try {
  const [ina, budi, dewi, admin] = await Promise.all([
    login(base, 'employee1@example.com', env.SEED_PASSWORD),
    login(base, 'support1@example.com', env.SEED_PASSWORD),
    login(base, 'employee2@example.com', env.SEED_PASSWORD),
    login(base, 'admin@example.com', env.SEED_PASSWORD),
  ]);
  const req = (user, method, path, data) => request(base, user, method, `/chat${path}`, data);
  assert.equal((await req(null, 'GET', '')).status, 401);
  assert.equal((await req(ina, 'POST', '', { recipient_ids: [ina.user.id] })).status, 422);
  assert.equal((await req(ina, 'POST', '', { recipient_ids: [randomUUID()] })).status, 422);
  const [first, second] = await Promise.all([
    req(ina, 'POST', '', { recipient_ids: [budi.user.id] }),
    req(budi, 'POST', '', { recipient_ids: [ina.user.id] }),
  ]);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const id = first.body.data.id;
  assert.equal(second.body.data.id, id);
  assert.equal((await req(admin, 'GET', '')).body.data.length, 0);
  assert.equal((await req(admin, 'GET', `/${id}/messages`)).status, 404);
  assert.equal((await req(admin, 'POST', `/${id}/messages`, { body: 'test', client_id: randomUUID() })).status, 404);
  assert.equal((await req(admin, 'PATCH', `/${id}/read`, { sequence: 1 })).status, 404);
  console.log('PASS session, recipient validation, direct chat deduplication, and membership checks for every route');

  const send = (user, thread, body, clientId = randomUUID()) => req(user, 'POST', `/${thread}/messages`, { body, client_id: clientId });
  const data = { body: '<b>Isi literal</b>', client_id: randomUUID() };
  const [sent, retried] = await Promise.all([
    req(ina, 'POST', `/${id}/messages`, data),
    req(ina, 'POST', `/${id}/messages`, data),
  ]);
  assert.equal(sent.status, 201);
  assert.deepEqual(sent.body.data, retried.body.data);
  assert.equal((await send(ina, id, 'Isi berubah', data.client_id)).status, 409);
  assert.equal((await send(ina, id, '   ')).status, 422);
  assert.equal((await send(ina, id, 'x'.repeat(4001))).status, 422);
  assert.equal((await req(ina, 'GET', '/unread')).body.data.count, 0);
  assert.equal((await req(budi, 'GET', '/unread')).body.data.count, 1);
  await req(budi, 'PATCH', `/${id}/read`, { sequence: sent.body.data.sequence });
  assert.equal((await req(budi, 'GET', '/unread')).body.data.count, 0);
  for (let i = 2; i <= 52; i++) assert.equal((await send(ina, id, `Pesan ${i}`)).status, 201);
  const newest = (await req(budi, 'GET', `/${id}/messages`)).body.data;
  assert.equal(newest.data.length, 50);
  assert.equal(newest.nextBefore, 3);
  const older = (await req(budi, 'GET', `/${id}/messages?before=${newest.nextBefore}`)).body.data;
  assert.deepEqual(older.data.map(({ sequence }) => sequence), [1, 2]);
  const privateId = (await req(ina, 'POST', '', { recipient_ids: [admin.user.id] })).body.data.id;
  const inInbox = async (user) => (await req(user, 'GET', '')).body.data.some(({ id: threadId }) => threadId === privateId);
  assert.equal((await send(ina, privateId, 'Riwayat tetap tersedia')).status, 201);
  assert.equal((await req(ina, 'DELETE', `/${privateId}/direct`)).status, 200);
  assert.equal(await inInbox(ina), false);
  assert.equal(await inInbox(admin), true);
  assert.equal((await req(admin, 'GET', `/${privateId}/messages`)).body.data.data[0].body, 'Riwayat tetap tersedia');
  assert.equal((await send(admin, privateId, 'Pesan masuk memunculkan chat kembali')).status, 201);
  assert.equal(await inInbox(ina), true);
  assert.equal((await req(ina, 'DELETE', `/${privateId}/direct`)).status, 200);
  assert.equal((await req(ina, 'POST', '', { recipient_ids: [admin.user.id] })).body.data.id, privateId);
  assert.equal(await inInbox(ina), true);
  console.log('PASS validation, pagination, and private direct-message deletion, incoming-message recovery and reuse');

  const managed = await req(admin, 'POST', '', { title: 'Grup pengujian akses', recipient_ids: [ina.user.id, dewi.user.id] });
  assert.equal(managed.status, 201);
  const group = '/' + managed.body.data.id;
  const groupIdForApi = managed.body.data.id;
  const groupInList = async (user) => (await req(user, 'GET', '')).body.data.find(({ id }) => id === groupIdForApi);
  const history = async (user, query = '') => (await req(user, 'GET', group + '/messages' + query)).body.data.data;
  const messageKey = randomUUID();
  const original = await send(admin, groupIdForApi, 'Riwayat sebelum Budi', messageKey);
  assert.equal(original.status, 201);
  const originalPath = group + '/messages/' + original.body.data.id;
  assert.equal((await req(ina, 'PATCH', group + '/announcement', { announcement: 'Uji' })).status, 403);
  assert.equal((await req(admin, 'PATCH', group + '/announcement', { announcement: 'Pengumuman grup uji' })).status, 200);
  assert.equal((await req(admin, 'PATCH', group + '/pin', { message_id: original.body.data.id })).status, 200);
  assert.equal((await req(ina, 'GET', group + '/group-info')).body.data.pinnedMessage.id, original.body.data.id);
  assert.equal((await req(budi, 'GET', group + '/group-info')).status, 404);
  const starts = new Date(Date.now() + 60 * 60_000).toISOString();
  const ends = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
  const calendarRange = '?' + new URLSearchParams({ from: new Date().toISOString(), to: ends });
  const eventPayload = { title: 'Rapat uji', description: '', starts_at: starts, ends_at: ends, reminder_minutes: 90, notify_all: false, recipient_ids: [dewi.user.id] };
  const received = async (user, id) => {
    const response = await request(base, user, 'GET', '/notifications');
    assert.equal(response.status, 200);
    return response.body.data.data.filter((item) => item.chatEvent?.id === id);
  };
  assert.equal((await req(ina, 'POST', group + '/events', { ...eventPayload, recipient_ids: [budi.user.id] })).status, 422);
  const createdEvent = await req(ina, 'POST', group + '/events', eventPayload);
  assert.equal(createdEvent.status, 201);
  const eventId = createdEvent.body.data.id;
  assert.equal((await req(dewi, 'GET', group + '/events' + calendarRange)).body.data[0].id, eventId);
  assert.equal((await req(budi, 'GET', group + '/events' + calendarRange)).status, 404);
  assert.equal((await req(dewi, 'PATCH', group + '/events/' + eventId, eventPayload)).status, 403);
  assert.equal((await received(ina, eventId)).length, 0);
  assert.equal((await received(budi, eventId)).length, 0);
  const [reminders, duplicateCheck] = await Promise.all([received(dewi, eventId), received(dewi, eventId)]);
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].id, duplicateCheck[0].id);
  await request(base, dewi, 'PATCH', '/notifications/' + reminders[0].id + '/read', {});
  assert.ok((await received(dewi, eventId))[0].readAt);
  assert.equal((await req(admin, 'PATCH', group + '/events/' + eventId, { ...eventPayload, notify_all: true, recipient_ids: [] })).status, 200);
  assert.equal((await received(admin, eventId)).length, 1);
  assert.equal((await received(ina, eventId)).length, 1);
  assert.equal((await req(admin, 'DELETE', group + '/events/' + eventId)).status, 200);
  assert.equal((await received(dewi, eventId)).length, 0);
  console.log('PASS owner announcement and pin, calendar authorization, selected and all reminders, deduplication and cancellation');
  const forbiddenChanges = [
    ['PATCH', '/group', { title: 'Nama tanpa izin' }],
    ['POST', '/members', { user_id: budi.user.id }],
    ['DELETE', '/members/' + dewi.user.id],
    ['PATCH', '/owner', { user_id: ina.user.id }],
    ['DELETE', ''],
    ['POST', '/restore'],
  ];
  for (const [method, suffix, payload] of forbiddenChanges) {
    assert.equal((await req(ina, method, group + suffix, payload)).status, 403);
    assert.equal((await req(budi, method, group + suffix, payload)).status, 404);
  }
  assert.equal((await req(admin, 'POST', group + '/leave')).status, 409);
  assert.equal((await req(admin, 'DELETE', group + '/members/' + admin.user.id)).status, 409);
  assert.equal((await req(admin, 'PATCH', group + '/group', { title: ' ' })).status, 422);
  assert.equal((await req(admin, 'PATCH', group + '/group', { title: 'Nama tersimpan' })).status, 200);
  assert.equal((await groupInList(ina)).title, 'Nama tersimpan');
  assert.equal((await req(admin, 'POST', group + '/members', { user_id: randomUUID() })).status, 422);
  assert.equal((await req(admin, 'PATCH', group + '/owner', { user_id: budi.user.id })).status, 422);
  assert.equal((await req(ina, 'PATCH', originalPath, { body: 'Edit penulis lain' })).status, 403);
  assert.equal((await req(ina, 'DELETE', originalPath)).status, 403);
  assert.equal((await req(admin, 'PATCH', originalPath, { body: ' ' })).status, 422);
  assert.equal((await req(admin, 'PATCH', '/' + id + '/messages/' + original.body.data.id, { body: 'Salah percakapan' })).status, 404);
  const edited = await req(admin, 'PATCH', originalPath, { body: 'Riwayat yang diperbarui' });
  assert.equal(edited.status, 200);
  assert.ok(edited.body.data.editedAt);
  assert.equal(edited.body.data.createdAt, original.body.data.createdAt);
  assert.deepEqual((await send(admin, groupIdForApi, 'Riwayat sebelum Budi', messageKey)).body.data, edited.body.data);
  assert.equal((await req(admin, 'POST', group + '/members', { user_id: budi.user.id })).status, 201);
  assert.equal((await req(admin, 'POST', group + '/members', { user_id: budi.user.id })).status, 409);
  assert.equal((await groupInList(budi)).latestMessage, null);
  assert.equal((await groupInList(budi)).unread, false);
  assert.deepEqual(await history(budi), []);
  assert.equal((await req(budi, 'GET', group + '/group-info')).body.data.pinnedMessage, null);
  assert.deepEqual(await history(budi, '?before=2'), []);
  assert.equal((await req(budi, 'PATCH', originalPath, { body: 'Bukan riwayat Budi' })).status, 404);
  const newer = await send(budi, groupIdForApi, 'Pesan baru Budi');
  assert.equal(newer.status, 201);
  assert.deepEqual((await history(budi)).map(({ body }) => body), ['Pesan baru Budi']);
  const inboxBefore = (await req(ina, 'GET', '/unread')).body.data.count;
  assert.equal((await req(ina, 'PATCH', group + '/archive', { archived: 'false' })).status, 422);
  assert.equal((await req(ina, 'PATCH', group + '/archive', { archived: true })).status, 200);
  assert.ok((await groupInList(ina)).archivedAt);
  assert.equal((await groupInList(dewi)).archivedAt, null);
  assert.equal((await req(ina, 'GET', '/unread')).body.data.count, inboxBefore - 1);
  assert.equal((await req(ina, 'PATCH', group + '/archive', { archived: false })).status, 200);
  assert.equal((await req(ina, 'GET', '/unread')).body.data.count, inboxBefore);
  assert.equal((await req(admin, 'DELETE', group + '/members/' + budi.user.id)).status, 200);
  assert.equal(await groupInList(budi), undefined);
  assert.equal((await send(budi, groupIdForApi, 'Setelah dikeluarkan')).status, 404);
  assert.equal((await req(budi, 'GET', group + '/messages')).status, 404);
  assert.equal((await req(admin, 'POST', group + '/members', { user_id: budi.user.id })).status, 201);
  assert.deepEqual(await history(budi), []);
  assert.equal((await req(budi, 'DELETE', group + '/messages/' + newer.body.data.id)).status, 404);
  assert.equal((await req(budi, 'POST', group + '/leave')).status, 201);
  assert.equal(await groupInList(budi), undefined);
  const deletedMessage = await req(admin, 'DELETE', originalPath);
  assert.equal(deletedMessage.status, 200);
  assert.equal(deletedMessage.body.data.body, '');
  assert.ok(deletedMessage.body.data.deletedAt);
  assert.equal((await history(dewi))[0].body, '');
  assert.equal((await req(admin, 'PATCH', originalPath, { body: 'Tidak boleh kembali' })).status, 409);
  assert.deepEqual((await send(admin, groupIdForApi, 'Riwayat sebelum Budi', messageKey)).body.data, deletedMessage.body.data);
  assert.equal((await req(admin, 'PATCH', group + '/owner', { user_id: ina.user.id })).status, 200);
  assert.equal((await groupInList(ina)).ownerId, ina.user.id);
  assert.equal((await req(admin, 'DELETE', group)).status, 403);
  assert.equal((await req(admin, 'POST', group + '/leave')).status, 201);
  assert.equal(await groupInList(admin), undefined);
  assert.equal((await groupInList(ina)).deletedAt, null);
  assert.ok((await history(dewi)).some(({ body }) => body === 'Pesan baru Budi'));
  assert.equal((await req(admin, 'GET', group + '/messages')).status, 404);
  assert.equal((await req(ina, 'DELETE', group)).status, 200);
  const trash = await groupInList(ina);
  assert.equal(Date.parse(trash.restoreUntil) - Date.parse(trash.deletedAt), 30 * 86400000);
  assert.equal(trash.latestMessage, null);
  assert.deepEqual(trash.members, []);
  assert.equal(await groupInList(dewi), undefined);
  assert.equal((await req(ina, 'GET', group + '/messages')).status, 404);
  assert.equal((await send(dewi, groupIdForApi, 'Ketika dihapus')).status, 404);
  assert.equal((await req(dewi, 'POST', group + '/restore')).status, 404);
  assert.equal((await req(ina, 'POST', group + '/restore')).status, 201);
  assert.ok((await history(dewi)).some(({ body }) => body === 'Pesan baru Budi'));
  assert.equal((await req(ina, 'DELETE', group)).status, 200);
  await server.db.query("UPDATE chat_threads SET deleted_at = now() - interval '31 days' WHERE id = $1", [groupIdForApi]);
  assert.equal((await req(ina, 'POST', group + '/restore')).status, 410);
  assert.equal(await groupInList(ina), undefined);
  console.log('PASS group permissions, rename, invite, remove, rejoin, leave, handover, archive, delete and 30-day restore');
  console.log('PASS join history boundary, archived unread count, author-only edits and deletion, and message retry without resurrection');

  frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5174'], {
    cwd: 'apps/frontend', env: { ...env, API_TARGET: `http://127.0.0.1:${env.PORT}` }, stdio: 'ignore',
  });
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(origin)).ok) break; } catch { /* Wait for Vite. */ }
    if (attempt === 79 || frontend.exitCode !== null) throw new Error('Chat preview unavailable');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 950 } });
  await context.addCookies([browserCookie(budi.cookie, origin)]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/chat');
  await expect(page.getByRole('heading', { name: 'Thread Chat', exact: true })).toBeVisible();
  await expect(page.locator('aside .nav-count-chat')).toHaveText('1');
  await page.getByRole('searchbox', { name: 'Cari percakapan' }).fill('Andi');
  await page.getByRole('region', { name: 'Pesan pribadi' }).locator('.chat-thread-link').filter({ hasText: 'Andi Prasetyo' }).click();
  await expect(page.locator('.chat-stream')).toContainText('Pesan 52');
  await expect(page.locator('aside .nav-count-chat')).toHaveCount(0);
  await page.getByRole('button', { name: 'Muat pesan sebelumnya' }).click();
  await expect(page.locator('.chat-message p').first()).toHaveText('<b>Isi literal</b>');
  await expect(page.locator('.chat-messages b')).toHaveCount(0);
  console.log('PASS search, read badge, older message control, and literal message rendering');

  const input = page.getByRole('textbox', { name: 'Tulis pesan' });
  const sendButton = page.getByRole('button', { name: 'Kirim pesan' });
  await expect(sendButton).toBeDisabled();
  const endpoint = `**/api/v1/chat/${id}/messages`;
  const simulateFailure = async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fulfill({ status: 503, json: { message: 'Gangguan sementara.' } });
  };
  await page.route(endpoint, simulateFailure);
  await input.fill('Pesan tetap ada saat perlu mencoba lagi.');
  await sendButton.click();
  await expect(page.locator('.chat-composer [role=alert]')).toHaveText('Gangguan sementara.');
  await expect(page.locator('.toast-error')).toHaveCount(0);
  await expect(input).toHaveValue('Pesan tetap ada saat perlu mencoba lagi.');
  await page.unroute(endpoint, simulateFailure);
  await sendButton.click();
  await expect(input).toHaveValue('');
  await expect(page.locator('.chat-messages')).toContainText('Pesan tetap ada saat perlu mencoba lagi.');
  await page.reload();
  await expect(page.locator('.chat-messages')).toContainText('Pesan tetap ada saat perlu mencoba lagi.');
  console.log('PASS failed send keeps draft, retry succeeds, and reload preserves message');

  await page.getByRole('button', { name: 'Pesan pribadi baru' }).click();
  await page.getByRole('radio', { name: 'Andi Prasetyo' }).check();
  await page.getByRole('button', { name: 'Mulai percakapan' }).click();
  await expect(page).toHaveURL(new RegExp('/chat\\?thread=' + id));
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Grup chat baru', exact: true }).click();
  const create = page.getByRole('button', { name: 'Buat grup chat' });
  await expect(create).toBeDisabled();
  await page.getByRole('textbox', { name: 'Nama grup chat' }).fill('Koordinasi perangkat');
  await page.getByRole('checkbox', { name: 'Andi Prasetyo' }).check();
  await expect(create).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Dewi Lestari' }).check();
  await create.click();
  await expect(page.getByRole('heading', { name: 'Koordinasi perangkat' })).toBeVisible();
  const groupId = new URL(page.url()).searchParams.get('thread');
  await input.fill('Kita cek inventaris');
  await input.press('Shift+Enter');
  await expect(input).toHaveValue('Kita cek inventaris\n');
  await input.fill('Kita cek inventaris ruang rapat pagi ini.');
  await input.press('Enter');
  await expect(page.locator('.chat-messages')).toContainText('Kita cek inventaris ruang rapat pagi ini.');
  await expect(page.locator('.chat-thread-header').getByText('3 anggota', { exact: true })).toBeVisible();
  assert.equal((await req(admin, 'GET', `/${groupId}/messages`)).status, 404);
  assert.equal((await req(dewi, 'GET', `/${groupId}/messages`)).body.data.data[0].body,
    'Kita cek inventaris ruang rapat pagi ini.');
  assert.equal((await req(dewi, 'GET', '/unread')).body.data.count, 1);
  console.log('PASS group creation, named members, message delivery, and non-member isolation');

  await page.getByRole('button', { name: 'Pengumuman', exact: true }).click();
  await page.getByRole('textbox', { name: 'Isi pengumuman' }).fill('Bawa daftar inventaris.');
  await page.getByRole('button', { name: 'Simpan pengumuman' }).click();
  await expect(page.locator('.chat-group-announcement')).toHaveText('Bawa daftar inventaris.');
  await page.getByRole('button', { name: 'Sematkan pesan' }).click();
  await expect(page.getByRole('button', { name: /Pesan tersemat/ })).toBeVisible();
  await page.getByRole('button', { name: 'Lepas sematan' }).click();
  await expect(page.getByRole('button', { name: /Pesan tersemat/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Kalender', exact: true }).click();
  const calendar = page.getByRole('dialog', { name: 'Kalender grup' });
  await calendar.getByRole('button', { name: 'Buat acara' }).click();
  const eventForm = page.getByRole('dialog', { name: 'Buat acara' });
  const localTime = (hours) => new Date(Date.now() + (7 + hours) * 3600000).toISOString().slice(0, 16);
  await eventForm.getByRole('textbox', { name: 'Judul acara' }).fill('Rapat inventaris');
  await eventForm.getByLabel('Mulai (WIB)').fill(localTime(3));
  await eventForm.getByLabel('Selesai (WIB)').fill(localTime(4));
  await eventForm.getByRole('combobox', { name: 'Penerima pengingat' }).selectOption('selected');
  await eventForm.getByRole('checkbox', { name: 'Andi Prasetyo' }).check();
  await eventForm.getByRole('button', { name: 'Simpan jadwal' }).click();
  await expect(calendar.getByText('Rapat inventaris', { exact: true })).toBeVisible();
  await expect(calendar.getByText('30 menit sebelum mulai · Andi Prasetyo')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 880 });
  await expect(calendar).toBeVisible();
  assert.equal(await calendar.evaluate((dialog) => dialog.scrollWidth > dialog.clientWidth), false);
  await calendar.getByRole('button', { name: 'Tutup', exact: true }).click();
  await page.getByRole('button', { name: 'Tutup pemberitahuan' }).click();
  console.log('PASS browser announcement, pin and unpin, calendar booking, recipient selection and keyboard shortcuts');

  await mkdir('test-results/chat', { recursive: true });
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 880 });
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual((await auditTextContrast(page)).failures, []);
    if ([1440, 390].includes(width)) await page.screenshot({ path: `test-results/chat/chat-${width}.png` });
    if (width < 768) {
      assert.ok((await sendButton.boundingBox()).y + (await sendButton.boundingBox()).height <= 880);
      await expect(page.locator('.chat-inbox')).not.toBeVisible();
      await page.getByRole('link', { name: 'Kembali ke daftar chat' }).click();
      await expect(page.getByRole('searchbox', { name: 'Cari percakapan' })).toBeFocused();
      await page.getByRole('button', { name: 'Grup', exact: true }).click();
      await expect(page.locator('.chat-thread-link')).toHaveCount(1);
      await page.locator('.chat-thread-link').first().click();
      await expect(page.getByRole('heading', { name: 'Koordinasi perangkat' })).toBeVisible();
    }
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  const ownMessage = page.locator('.chat-message').filter({ hasText: 'Kita cek inventaris ruang rapat pagi ini.' });
  await ownMessage.getByRole('button', { name: 'Edit pesan' }).click();
  await page.getByRole('dialog', { name: 'Edit pesan' }).getByRole('textbox', { name: 'Isi pesan' }).fill('Inventaris diperiksa siang ini.');
  await page.getByRole('button', { name: 'Simpan perubahan' }).click();
  await expect(ownMessage).toHaveCount(0);
  const changedMessage = page.locator('.chat-message').filter({ hasText: 'Inventaris diperiksa siang ini.' });
  await expect(changedMessage).toContainText('Diedit');
  await changedMessage.getByRole('button', { name: 'Hapus pesan' }).click();
  await page.getByRole('dialog', { name: 'Konfirmasi' }).getByRole('button', { name: 'Batal' }).click();
  await expect(changedMessage).toBeVisible();
  await changedMessage.getByRole('button', { name: 'Hapus pesan' }).click();
  await page.getByRole('dialog', { name: 'Konfirmasi' }).getByRole('button', { name: 'Hapus pesan' }).click();
  await expect(page.locator('.chat-message p')).toHaveText('Pesan dihapus.');

  const members = page.getByRole('button', { name: 'Anggota', exact: true });
  const membersPanel = page.getByRole('region', { name: 'Anggota', exact: true });
  const ownerEdit = page.getByRole('button', { name: 'Edit grup' });
  const ownerDelete = page.getByRole('button', { name: 'Hapus grup chat' });
  const feedback = page.locator('.chat-header-feedback[role="status"]');
  await members.click();
  await expect(members).toHaveAttribute('aria-expanded', 'true');
  await expect(membersPanel.getByText('Pemilik grup', { exact: true })).toBeVisible();
  await ownerEdit.click();
  const rename = page.getByRole('dialog', { name: 'Edit grup' });
  await rename.getByRole('textbox', { name: 'Nama grup chat' }).fill('Inventaris kantor');
  await rename.getByRole('button', { name: 'Simpan nama' }).click();
  await expect(rename).toHaveCount(0);
  await expect(ownerEdit).toBeFocused();
  await expect(feedback).toHaveText('Nama grup diperbarui.');
  await membersPanel.getByRole('combobox', { name: 'Anggota baru' }).selectOption(admin.user.id);
  await membersPanel.getByRole('button', { name: 'Tambah anggota' }).click();
  await expect(feedback).toHaveText('Anggota ditambahkan.');
  await membersPanel.getByRole('button', { name: 'Keluarkan Dewi Lestari' }).click();
  await page.getByRole('dialog', { name: 'Konfirmasi' }).getByRole('button', { name: 'Keluarkan anggota' }).click();
  await expect(feedback).toHaveText('Anggota dikeluarkan.');
  await expect(membersPanel.getByRole('button', { name: 'Keluarkan Dewi Lestari' })).toHaveCount(0);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 880 });
    assert.equal(await membersPanel.evaluate((panel) => panel.clientWidth >= panel.scrollWidth), true);
    assert.deepEqual((await auditTextContrast(page)).failures, []);
    if ([1440, 390].includes(width)) await page.screenshot({ path: `test-results/chat/chat-management-${width}.png` });
  }
  await members.click();
  await expect(members).toHaveAttribute('aria-expanded', 'false');
  await expect(membersPanel).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 950 });
  await members.click();
  await membersPanel.getByRole('button', { name: 'Arsipkan percakapan' }).click();
  const archived = page.getByRole('region', { name: 'Arsip', exact: true });
  await archived.getByRole('link', { name: /Inventaris kantor/ }).click();
  await members.click();
  await membersPanel.getByRole('button', { name: 'Keluarkan dari arsip' }).click();
  await page.getByRole('region', { name: 'Grup chat' }).getByRole('link', { name: /Inventaris kantor/ }).click();
  await ownerDelete.click();
  await page.getByRole('dialog', { name: 'Konfirmasi' }).getByRole('button', { name: 'Hapus grup chat' }).click();
  await page.getByRole('region', { name: 'Grup dihapus' }).getByRole('link', { name: /Inventaris kantor/ }).click();
  await expect(page.getByRole('textbox', { name: 'Tulis pesan' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pulihkan grup' }).click();
  await expect(page.locator('.chat-message p')).toHaveText('Pesan dihapus.');
  await members.click();
  await membersPanel.getByRole('button', { name: 'Jadikan Andi Prasetyo pemilik grup' }).click();
  await page.getByRole('dialog', { name: 'Konfirmasi' }).getByRole('button', { name: 'Pindahkan kepemilikan' }).click();
  await expect(ownerDelete).toHaveCount(0);
  await membersPanel.getByRole('button', { name: 'Keluar dari grup' }).click();
  const leaveConfirm = page.getByRole('dialog', { name: 'Konfirmasi' });
  await expect(leaveConfirm).toContainText('Anggota lain tetap bisa memakai grup ini.');
  await leaveConfirm.getByRole('button', { name: 'Keluar dari grup' }).click();
  await expect(page.getByRole('link', { name: /Inventaris kantor/ })).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Cari percakapan' })).toBeFocused();
  await expect(page.locator('.toast')).toContainText('Anda sudah keluar dari grup.');
  await page.getByRole('button', { name: 'Tutup pemberitahuan' }).click();
  await expect(page.locator('.toast')).toHaveCount(0);
  assert.ok((await req(ina, 'GET', `/${groupId}/messages`)).body.data.data[0].deletedAt);
  assert.equal((await req(budi, 'GET', `/${groupId}/messages`)).status, 404);
  console.log('PASS browser edit/delete, rename, invite, remove, focus, archive, unarchive, trash, restore, transfer and leave');

  const ownTicket = (await server.db.query('SELECT id, subject, ticket_number FROM tickets WHERE requester_id = $1 ORDER BY id LIMIT 1', [ina.user.id])).rows[0];
  await page.goto('/chat');
  const openTickets = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/api/v1/tickets') && url.searchParams.get('status') === 'OPEN';
  });
  await page.getByRole('button', { name: 'Terbuka', exact: true }).click();
  assert.ok((await openTickets).ok());
  await page.getByRole('combobox', { name: 'Folder chat' }).selectOption('ticket');
  await page.getByRole('searchbox', { name: 'Cari percakapan' }).fill(ownTicket.ticket_number);
  const ticketLink = page.getByRole('region', { name: 'Percakapan tiket' }).getByRole('link', { name: new RegExp(ownTicket.ticket_number) });
  await expect(page.getByRole('region', { name: 'Percakapan tiket' }).locator('.chat-thread-link')).toHaveCount(1);
  await ticketLink.click();
  await expect(page).toHaveURL(new RegExp('/chat\\?ticket=' + ownTicket.id));
  await expect(page.getByRole('heading', { name: ownTicket.subject })).toBeVisible();
  await expect(page.locator('.chat-ticket-conversation')).not.toContainText('Kita cek inventaris ruang rapat pagi ini.');
  await page.getByRole('textbox', { name: 'Tulis balasan' }).fill('Balasan dari thread tiket.');
  await page.getByRole('button', { name: 'Kirim Balasan' }).click();
  await expect(page.locator('.chat-ticket-stream')).toContainText('Balasan dari thread tiket.');
  await expect(page.locator('.chat-ticket-conversation .saved-feedback')).toHaveText('Balasan berhasil dikirim.');
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Cari percakapan' }).clear();
  await page.getByRole('button', { name: 'Semua chat', exact: true }).click();
  await page.screenshot({ path: 'test-results/chat/chat-ticket-thread.png' });
  await page.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  await expect(page.locator('.conversation-card .comment-list')).toContainText('Balasan dari thread tiket.');
  await page.locator('.breadcrumb').getByRole('link', { name: 'Chat', exact: true }).click();
  await expect(page.getByRole('heading', { name: ownTicket.subject })).toBeVisible();
  const employeeContext = await browser.newContext({ baseURL: origin });
  await employeeContext.addCookies([browserCookie(dewi.cookie, origin)]);
  const employeePage = await employeeContext.newPage();
  await employeePage.goto(`/chat?ticket=${ownTicket.id}`);
  await expect(employeePage.locator('.chat-conversation .error-state')).toContainText('Tiket tidak ditemukan atau tidak dapat diakses.');
  await expect(employeePage.locator('.chat-ticket-conversation')).toHaveCount(0);
  await employeeContext.close();
  assert.deepEqual(errors, []);
  console.log('PASS existing ticket thread reply, persistence in ticket detail, return navigation and role permissions');
  console.log('PASS four viewport sizes, color contrast, mobile composer/back/focus/filter, and no runtime errors');
} finally {
  await browser?.close();
  frontend?.kill('SIGTERM');
  await server.close();
}
