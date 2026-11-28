import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { testServer, login, request } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';

const server = await testServer();
const { base, db, env } = server;
const checks = [];
const pass = (name) => {
  checks.push(name);
  console.log(`PASS ${checks.length}: ${name}`);
};
let browser;
let vite;
try {
  const admin = await login(base, 'admin@example.com', env.SEED_PASSWORD);
  const support = await login(base, 'support1@example.com', env.SEED_PASSWORD);
  const owner = await login(base, 'employee1@example.com', env.SEED_PASSWORD);
  const colleague = await login(base, 'employee2@example.com', env.SEED_PASSWORD);
  const guest = await login(base, 'employee3@example.com', env.SEED_PASSWORD);
  const category = (await request(base, owner, 'GET', '/categories')).body.data[0].id;
  const create = async (auth, subject) => {
    const response = await request(base, auth, 'POST', '/tickets', {
      subject,
      description: 'Kendala berulang untuk verifikasi tindak lanjut tiket.',
      category_id: category,
    });
    assert.equal(response.status, 201);
    return response.body.data;
  };
  const current = await create(owner, 'Followup perangkat tidak merespons');
  const previous = await create(owner, 'Followup kejadian perangkat sebelumnya');
  const foreign = await create(colleague, 'Followup tiket divisi lain');
  const detail = async (auth, ticket = current) =>
    (await request(base, auth, 'GET', `/tickets/${ticket.id}`)).body.data;
  const mark = (auth, version) =>
    request(base, auth, 'POST', `/tickets/${current.id}/read`, { version });
  assert.equal((await detail(owner)).isUnread, false);
  assert.equal((await detail(support)).isUnread, true);
  await mark(support, current.version);
  assert.equal((await detail(support)).isUnread, false);
  assert.equal(
    (await request(base, colleague, 'POST', `/tickets/${current.id}/read`, { version: 0 })).status,
    404,
  );
  pass('Read state belongs to each user and respects ticket access.');

  await request(base, support, 'POST', `/tickets/${current.id}/comments`, {
    body: 'Perangkat sedang diperiksa.',
  });
  assert.equal((await detail(owner)).isUnread, true);
  assert.equal((await detail(support)).isUnread, false);
  await mark(owner, 0);
  assert.equal((await detail(owner)).isUnread, true);
  const latest = await detail(owner);
  await mark(owner, latest.version);
  assert.equal((await detail(owner)).isUnread, false);
  await Promise.all([
    mark(owner, latest.version),
    request(base, support, 'POST', `/tickets/${current.id}/comments`, {
      body: 'Pembaruan tambahan setelah versi yang tadi dibaca.',
    }),
  ]);
  assert.equal((await detail(owner)).isUnread, true);
  const unread = (
    await request(
      base,
      owner,
      'GET',
      '/tickets?read_state=unread&search=Followup&status=OPEN&limit=1',
    )
  ).body;
  assert.equal(unread.total, 1);
  assert.equal(unread.data[0].id, current.id);
  await mark(owner, (await detail(owner)).version);
  await request(base, owner, 'POST', `/tickets/${current.id}/unread`, {});
  assert.equal((await detail(owner)).isUnread, true);
  pass(
    'New comments restore unread; an old or concurrent read cannot hide a newer update; unread filters paginate correctly.',
  );

  await request(base, support, 'PATCH', `/tickets/${current.id}`, { assignee_id: support.user.id });
  const calendarDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(current.createdAt));
  const filtered = (
    await request(
      base,
      support,
      'GET',
      `/tickets?created_from=${calendarDay}&created_to=${calendarDay}&requester_id=${owner.user.id}&assignee_id=${support.user.id}&search=Followup%20perangkat`,
    )
  ).body;
  assert.equal(filtered.total, 1);
  assert.equal(filtered.data[0].id, current.id);
  assert.equal(
    (await request(base, support, 'GET', '/tickets?created_from=2026-10-16&created_to=2026-10-15'))
      .status,
    422,
  );
  pass(
    'Calendar date, requester and assignee filters compose with search and reject a reversed date range.',
  );

  const reminderResponse = await request(base, owner, 'POST', '/reminders', {
    ticket_id: current.id,
    due_at: new Date(Date.now() + 3_600_000).toISOString(),
    note: 'Cek kembali perangkat',
  });
  assert.equal(reminderResponse.status, 201);
  const reminder = reminderResponse.body.data;
  assert.equal(
    (
      await request(base, colleague, 'POST', '/reminders', {
        ticket_id: current.id,
        due_at: new Date(Date.now() + 3_600_000).toISOString(),
      })
    ).status,
    404,
  );
  assert.equal(
    (await request(base, colleague, 'PATCH', `/reminders/${reminder.id}`, { completed: true }))
      .status,
    404,
  );
  assert.equal(
    (
      await request(base, owner, 'POST', '/reminders', {
        ticket_id: current.id,
        due_at: '2020-01-01T00:00:00Z',
      })
    ).status,
    422,
  );
  await db.query(
    "UPDATE ticket_reminders SET due_at = (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 minute' WHERE id=$1",
    [reminder.id],
  );
  assert.equal((await request(base, owner, 'GET', '/reminders')).body.data.dueCount, 1);
  assert.equal((await request(base, support, 'GET', '/reminders')).body.data.data.length, 0);
  await mark(owner, (await detail(owner)).version);
  assert.equal((await request(base, owner, 'GET', '/reminders')).body.data.dueCount, 1);
  await request(base, owner, 'PATCH', `/reminders/${reminder.id}`, {
    due_at: new Date(Date.now() + 86_400_000).toISOString(),
  });
  assert.equal((await request(base, owner, 'GET', '/reminders')).body.data.dueCount, 0);
  await request(base, owner, 'PATCH', `/reminders/${reminder.id}`, { completed: true });
  assert.equal((await request(base, owner, 'GET', '/reminders')).body.data.data.length, 0);
  assert.equal(
    (await request(base, owner, 'GET', '/reminders?completed=true')).body.data.data[0].id,
    reminder.id,
  );
  await request(base, owner, 'DELETE', `/reminders/${reminder.id}`);
  pass(
    'Personal reminders remain independent from read state, support snooze/completion, and reject another user or past scheduling.',
  );

  const connect = (auth, source, reference) =>
    request(base, auth, 'POST', `/tickets/${source.id}/links`, {
      reference,
      relation: 'RECURRENCE',
    });
  assert.equal((await connect(owner, current, current.id)).status, 422);
  assert.equal((await connect(owner, current, 'not a ticket')).status, 422);
  assert.equal((await connect(owner, current, foreign.ticketNumber)).status, 404);
  const [connected, simultaneous] = await Promise.all([
    connect(owner, current, previous.ticketNumber.toLowerCase()),
    connect(owner, previous, current.id),
  ]);
  assert.equal(connected.status, 201);
  assert.equal(simultaneous.status, 201);
  assert.equal(connected.body.data.id, simultaneous.body.data.id);
  for (const reference of [
    previous.id,
    `https://helpdesk.example/tickets/${previous.id}`,
    `/my-tickets?preview=${previous.id}`,
  ])
    assert.equal((await connect(owner, current, reference)).body.data.id, connected.body.data.id);
  assert.equal(
    (await connect(owner, previous, current.ticketNumber)).body.data.id,
    connected.body.data.id,
  );
  const reverse = (await request(base, owner, 'GET', `/tickets/${previous.id}/links`)).body.data;
  assert.equal(reverse.length, 1);
  assert.equal(reverse[0].ticket.id, current.id);
  assert.equal(reverse[0].relation, 'RECURRENCE');
  pass(
    'Number/UUID/detail URL/preview URL create one bidirectional relationship, including duplicate/reverse submissions.',
  );

  const hidden = await connect(support, current, foreign.id);
  assert.equal(hidden.status, 201);
  assert.equal(
    (await request(base, owner, 'GET', `/tickets/${current.id}/links`)).body.data.length,
    1,
  );
  assert.equal((await request(base, owner, 'GET', `/tickets/${foreign.id}`)).status, 404);
  const group = await request(base, admin, 'POST', '/groups', {
    name: 'Followup division',
    user_ids: [owner.user.id, guest.user.id],
  });
  assert.equal(group.status, 201);
  const mentionPath = `/tickets/${current.id}/comments`;
  const draft = { body: '@Followup division mohon ikut periksa.', mentions: [`group:${group.body.data.id}`] };
  const unconfirmed = await request(base, support, 'POST', mentionPath, draft);
  assert.equal(unconfirmed.status, 422);
  assert.equal((await request(base, guest, 'GET', `/tickets/${current.id}`)).status, 404);
  assert.equal((await request(base, admin, 'PATCH', `/groups/${group.body.data.id}`, {
    user_ids: [owner.user.id, guest.user.id, colleague.user.id],
  })).status, 200);
  const changed = await request(base, support, 'POST', mentionPath, {
    ...draft, mention_confirmation: unconfirmed.body.details.mention_confirmation[0],
  });
  assert.equal(changed.status, 422);
  assert.notEqual(changed.body.details.mention_confirmation[0], unconfirmed.body.details.mention_confirmation[0]);
  assert.equal((await request(base, support, 'POST', mentionPath, {
    ...draft, mention_confirmation: changed.body.details.mention_confirmation[0],
  })).status, 201);
  assert.equal((await request(base, support, 'POST', mentionPath, draft)).status, 201);
  pass('Group membership changes invalidate stale confirmation, and already-authorized recipients need no prompt.');
  assert.equal((await detail(guest)).isUnread, true);
  assert.equal(
    (await request(base, guest, 'GET', `/tickets/${current.id}/links`)).body.data.length,
    0,
  );
  assert.equal(
    (await request(base, guest, 'DELETE', `/tickets/${current.id}/links/${connected.body.data.id}`))
      .status,
    403,
  );
  assert.ok(
    (await request(base, guest, 'GET', '/notifications')).body.data.data.some(
      (notification) => notification.kind === 'MENTION',
    ),
  );
  await request(base, support, 'DELETE', `/tickets/${current.id}/links/${hidden.body.data.id}`);
  await request(base, owner, 'DELETE', `/tickets/${current.id}/links/${connected.body.data.id}`);
  assert.equal(
    (await request(base, owner, 'GET', `/tickets/${previous.id}/links`)).body.data.length,
    0,
  );
  pass(
    'Links preserve permissions and hide inaccessible targets; group mentions still invite/notify correctly; unlink is reciprocal.',
  );

  vite = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--port', '5174', '--strictPort'],
    {
      cwd: process.cwd() + '/apps/frontend',
      env: { ...env, API_TARGET: 'http://127.0.0.1:3001' },
      stdio: 'ignore',
    },
  );
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch('http://localhost:5174')).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    baseURL: 'http://localhost:5174',
    viewport: { width: 1440, height: 1000 },
    timezoneId: 'Asia/Jakarta',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  await page.addLocatorHandler(page.locator('.confirmation-dialog'), async () => {
    await page.locator('.confirmation-dialog .primary').click();
  });
  const screenshot = async (name) => {
    const toastClose = page.getByRole('button', { name: 'Tutup pemberitahuan', exact: true });
    if (await toastClose.isVisible()) await toastClose.click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `test-results/screenshots/${name}.png`, fullPage: true });
  };
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('support1@example.com');
  await page.getByLabel('Kata sandi', { exact: true }).fill(env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page).toHaveURL(/dashboard/);
  await request(base, support, 'POST', `/tickets/${current.id}/unread`, {});
  await page.goto(`/tickets?search=${encodeURIComponent(current.subject)}&read_state=unread`);
  await expect(page.locator('.ticket-unread-label')).toHaveText('Belum dibaca');
  await page.locator('.subject-cell a').click();
  await expect(page.locator('.ticket-preview .ticket-unread-label')).toBeVisible();
  assert.equal((await detail(support)).isUnread, true);
  await page.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  await expect.poll(async () => (await detail(support)).isUnread).toBe(false);
  await expect(page.getByRole('heading', { name: 'Tiket terkait', exact: true })).toBeVisible();
  pass(
    'Preview keeps a ticket unread; opening complete detail records the visible version as read.',
  );

  await page
    .getByLabel('Nomor, ID, atau tautan tiket')
    .fill(`http://localhost:5174/tickets/${previous.id}`);
  await page.getByLabel('Hubungan', { exact: true }).selectOption('RECURRENCE');
  await page.getByRole('button', { name: 'Hubungkan Tiket', exact: true }).click();
  await expect(page.locator('.related-ticket-list')).toContainText(previous.ticketNumber);
  await page.locator('.related-ticket-list a').first().click();
  await expect(page.getByRole('heading', { name: previous.subject, exact: true })).toBeVisible();
  await expect(page.locator('.related-ticket-list')).toContainText(current.ticketNumber);
  await page
    .locator('.breadcrumb')
    .getByRole('link', { name: 'Tiket sebelumnya', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: current.subject, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Salin Nomor', exact: true }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), current.ticketNumber);
  await page.getByRole('button', { name: 'Salin Tautan', exact: true }).click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    `http://localhost:5174/tickets/${current.id}`,
  );
  await page
    .getByLabel('Catatan (opsional)', { exact: true })
    .fill('Konfirmasi ulang dengan pelapor');
  await page.getByRole('button', { name: 'Jadwalkan Pengingat', exact: true }).click();
  await expect(page.locator('.ticket-reminder-summary')).toContainText('1 pengingat aktif');
  await mkdir('test-results/screenshots', { recursive: true });
  await screenshot('followup-detail-1440');
  assert.deepEqual((await auditTextContrast(page)).failures, []);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `Detail overflow at ${width}`,
    );
    await screenshot(`followup-detail-${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Tandai belum dibaca', exact: true }).click();
  await expect(page).toHaveURL(/\/tickets\?/);
  await expect(page.locator('.ticket-unread-label')).toHaveText('Belum dibaca');
  assert.equal((await detail(support)).isUnread, true);
  pass(
    'Browser copy/paste linking, reminder creation and manual unread persist; detail fits 1440/390/320px and passes text contrast.',
  );

  await db.query(
    "UPDATE ticket_reminders SET due_at = (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 minute' WHERE user_id=$1",
    [support.user.id],
  );
  await page
    .locator('.workspace-toolbar')
    .getByRole('link', { name: /^Pengingat/ })
    .click();
  await expect(page).toHaveURL(/\/reminders$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Perlu dicek sekarang' })).toBeVisible();
  await expect(page.locator('.reminder-content')).toContainText(current.ticketNumber);
  await screenshot('reminders-due-1440');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await screenshot(`reminders-due-${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Tunda 1 hari', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Terjadwal' })).toBeVisible();
  await page
    .locator('.reminder-actions')
    .getByRole('button', { name: 'Selesai', exact: true })
    .click();
  await expect(page.getByText('Belum ada pengingat aktif', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Selesai', exact: true }).click();
  await expect(page.locator('.reminder-content')).toContainText(current.ticketNumber);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `Reminder overflow at ${width}`,
    );
    assert.deepEqual((await auditTextContrast(page)).failures, []);
    await screenshot(`reminders-${width}`);
  }
  await page.getByRole('button', { name: 'Ingatkan 1 jam lagi' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Aktif/ }).click();
  await expect(page.locator('.reminder-content')).toContainText(current.ticketNumber);
  assert.deepEqual(errors, []);
  pass(
    'Separate reminder page supports due/upcoming/completed, snooze and keyboard rescheduling, with no runtime errors or overflow at three widths.',
  );
  const deletionPage = await context.newPage();
  deletionPage.on('pageerror', (error) => errors.push(error.message));
  await deletionPage.setViewportSize({ width: 320, height: 900 });
  await deletionPage.goto('/reminders');
  const deleteReminder = () =>
    deletionPage.getByRole('button', {
      name: `Hapus pengingat ${current.ticketNumber}`,
      exact: true,
    });
  await deleteReminder().click();
  await deletionPage.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(deleteReminder()).toBeVisible();
  await deleteReminder().click();
  await deletionPage.getByRole('button', { name: 'Hapus Pengingat', exact: true }).click();
  await expect(deleteReminder()).toHaveCount(0);
  await expect(deletionPage.getByText('Pengingat dihapus.', { exact: true })).toBeVisible();
  assert.equal(
    (await request(base, support, 'GET', '/reminders')).body.data.data.some(
      (item) => item.ticket.id === current.id,
    ),
    false,
  );
  assert.deepEqual(errors, []);
  await deletionPage.close();
  pass(
    'Reminder delete cancellation preserves the item; explicit confirmation deletes it and shows success feedback on mobile.',
  );
  await writeFile(
    'test-results/followup-report.json',
    JSON.stringify(
      { count: checks.length, checks, errors, finishedAt: new Date().toISOString() },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  vite?.kill('SIGTERM');
  await server.close();
}
