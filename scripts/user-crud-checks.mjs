import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { testServer, login, request } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';

const server = await testServer();
const { base, db, env } = server;
const checks = [];
const contrast = [];
const errors = [];
const pass = (name) => {
  checks.push(name);
  console.log(`PASS ${checks.length}: ${name}`);
};
let browser;
let vite;
try {
  const admin = await login(base, 'admin@example.com', env.SEED_PASSWORD);
  const owner = await login(base, 'employee1@example.com', env.SEED_PASSWORD);
  const support = await login(base, 'support1@example.com', env.SEED_PASSWORD);
  const createUser = async (email, role = 'EMPLOYEE', name = 'Pengguna CRUD') => {
    const response = await request(base, admin, 'POST', '/users', {
      name,
      email,
      role,
      password: env.SEED_PASSWORD,
    });
    assert.equal(response.status, 201);
    return response.body.data;
  };
  const changeUser = (user, body) => request(base, admin, 'PATCH', `/users/${user.id}`, body);
  const removeUser = (user) => request(base, admin, 'DELETE', `/users/${user.id}`);
  const user = await createUser(' CRUD@example.com ');
  assert.equal(user.email, 'crud@example.com');
  assert.equal(user.isActive, true);
  const profile = (await request(base, admin, 'GET', `/users/${user.id}`)).body.data;
  assert.equal(profile.id, user.id);
  assert.equal('passwordHash' in profile, false);
  assert.equal('deletedAt' in profile, false);
  assert.ok((await request(base, admin, 'GET', '/users')).body.data.some((u) => u.id === user.id));
  pass('Create, profile and list persist normalized email without exposing password hashes.');

  assert.equal(
    (
      await request(base, admin, 'POST', '/users', {
        name: 'Duplicate User',
        email: 'CRUD@example.com',
        role: 'EMPLOYEE',
        password: env.SEED_PASSWORD,
      })
    ).status,
    409,
  );
  assert.equal((await changeUser(user, { email: 'ADMIN@example.com' })).status, 409);
  for (const body of [
    { email: 'bad-email' },
    { password: 'short' },
    { role: 'OWNER' },
    { name: 'a' },
    { name: null },
    { email: null },
    { password: null },
    { role: null },
    { is_active: null },
  ])
    assert.equal((await changeUser(user, body)).status, 422);
  assert.equal(
    (await request(base, admin, 'GET', `/users/${user.id}`)).body.data.email,
    user.email,
  );
  pass('Duplicate and invalid edits fail without changing the stored profile.');

  let userSession = await login(base, user.email, env.SEED_PASSWORD);
  const newPassword = env.SEED_PASSWORD + '-changed';
  const changed = await changeUser(user, {
    name: 'Pengguna Diubah',
    email: ' NEW-CRUD@example.com ',
    password: newPassword,
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.data.name, 'Pengguna Diubah');
  assert.equal(changed.body.data.email, 'new-crud@example.com');
  assert.equal((await request(base, userSession, 'GET', '/auth/me')).status, 401);
  for (const [email, password] of [
    [user.email, env.SEED_PASSWORD],
    ['new-crud@example.com', env.SEED_PASSWORD],
  ])
    assert.equal(
      (await request(base, null, 'POST', '/auth/login', { email, password })).status,
      401,
    );
  userSession = await login(base, 'new-crud@example.com', newPassword);
  const auditRows = await db.query(
    "SELECT details FROM audit_logs WHERE entity='USER' AND entity_id=$1 AND action='UPDATED' ORDER BY created_at DESC LIMIT 1",
    [user.id],
  );
  assert.equal(auditRows.rows[0].details.passwordChanged, true);
  assert.equal(JSON.stringify(auditRows.rows).includes(newPassword), false);
  assert.equal(JSON.stringify(auditRows.rows).includes('passwordHash'), false);
  pass(
    'Email and password edits work; previous credentials/sessions stop working and audit contains no password.',
  );

  assert.equal((await changeUser(user, { role: 'IT_SUPPORT' })).status, 200);
  assert.equal((await request(base, userSession, 'GET', '/auth/me')).status, 401);
  assert.equal((await changeUser(user, { is_active: false })).body.data.isActive, false);
  assert.equal((await changeUser(user, { is_active: true, role: 'EMPLOYEE' })).status, 200);
  userSession = await login(base, 'new-crud@example.com', newPassword);
  assert.equal(
    (await request(base, userSession, 'GET', '/auth/me')).body.data.user.role,
    'EMPLOYEE',
  );
  assert.equal((await removeUser(admin.user)).status, 403);
  assert.equal((await changeUser(admin.user, { is_active: false })).status, 409);
  assert.equal((await changeUser(admin.user, { role: 'EMPLOYEE' })).status, 409);
  for (const auth of [owner, support])
    for (const [method, path, body] of [
      ['GET', '/users'],
      ['POST', '/users', {}],
      ['PATCH', `/users/${user.id}`, { name: 'Denied' }],
      ['DELETE', `/users/${user.id}`],
    ])
      assert.equal((await request(base, auth, method, path, body)).status, 403);
  pass(
    'Role/status edits persist; sessions and admin-only CRUD permissions enforce access and protect the last admin/self-delete.',
  );

  const category = (await request(base, owner, 'GET', '/categories')).body.data[0].id;
  const createTicket = async (auth, subject) => {
    const response = await request(base, auth, 'POST', '/tickets', {
      subject,
      description: 'Riwayat uji CRUD harus tetap tersedia setelah akun dihapus.',
      category_id: category,
    });
    assert.equal(response.status, 201);
    return response.body.data;
  };
  const historicalTicket = await createTicket(userSession, 'Tiket pemilik yang akan dihapus');
  await request(base, userSession, 'POST', `/tickets/${historicalTicket.id}/comments`, {
    body: 'Komentar pemilik sebelum akun dihapus.',
  });
  const groupId = (await db.query('SELECT id FROM team_groups LIMIT 1')).rows[0].id;
  await db.query('INSERT INTO team_group_members (group_id,user_id) VALUES ($1,$2)', [
    groupId,
    user.id,
  ]);
  assert.equal((await removeUser(user)).status, 200);
  assert.equal((await request(base, userSession, 'GET', '/auth/me')).status, 401);
  assert.equal((await request(base, admin, 'GET', `/users/${user.id}`)).status, 404);
  assert.equal((await changeUser(user, { is_active: true })).status, 404);
  assert.equal((await removeUser(user)).status, 404);
  assert.ok(!(await request(base, admin, 'GET', '/users')).body.data.some((u) => u.id === user.id));
  assert.equal(
    (
      await db.query('SELECT count(*)::int AS n FROM team_group_members WHERE user_id=$1', [
        user.id,
      ])
    ).rows[0].n,
    0,
  );
  const historical = (await request(base, admin, 'GET', `/tickets/${historicalTicket.id}`)).body
    .data;
  assert.equal(historical.requester.name, 'Pengguna Diubah');
  assert.equal(
    (await request(base, admin, 'GET', `/tickets/${historicalTicket.id}/comments`)).body.data[0]
      .author.name,
    'Pengguna Diubah',
  );
  pass(
    'Delete removes access/list/group membership while preserving ticket ownership and comment identity.',
  );
  const replacement = await createUser('new-crud@example.com');
  assert.notEqual(replacement.id, user.id);
  assert.equal(
    (
      await db.query('SELECT count(*)::int AS n FROM tickets WHERE requester_id=$1', [
        replacement.id,
      ])
    ).rows[0].n,
    0,
  );
  pass(
    'The released email can create a fresh identity without inheriting the deleted user’s tickets.',
  );

  const retiringSupport = await createUser('retiring@example.com', 'IT_SUPPORT', 'Petugas Riwayat');
  const retiringSession = await login(base, retiringSupport.email, env.SEED_PASSWORD);
  const activeTicket = await createTicket(owner, 'Tiket aktif petugas dihapus');
  const resolvedTicket = await createTicket(owner, 'Tiket selesai petugas dihapus');
  const assigned = await request(base, admin, 'PATCH', `/tickets/${activeTicket.id}`, {
    assignee_id: retiringSupport.id,
    status: 'IN_PROGRESS',
  });
  assert.equal(assigned.status, 200);
  assert.equal(
    (
      await request(base, admin, 'PATCH', `/tickets/${resolvedTicket.id}`, {
        assignee_id: retiringSupport.id,
        status: 'IN_PROGRESS',
      })
    ).status,
    200,
  );
  assert.equal(
    (await request(base, admin, 'PATCH', `/tickets/${resolvedTicket.id}`, { status: 'RESOLVED' }))
      .status,
    200,
  );
  const version = assigned.body.data.version;
  await request(base, owner, 'POST', `/tickets/${activeTicket.id}/read`, { version });
  assert.equal((await removeUser(retiringSupport)).status, 200);
  assert.equal((await request(base, retiringSession, 'GET', '/auth/me')).status, 401);
  const released = (await request(base, owner, 'GET', `/tickets/${activeTicket.id}`)).body.data;
  assert.equal(released.assigneeId, null);
  assert.equal(released.version, version + 1);
  assert.equal(released.isUnread, true);
  const resolved = (await request(base, admin, 'GET', `/tickets/${resolvedTicket.id}`)).body.data;
  assert.equal(resolved.assigneeId, retiringSupport.id);
  assert.equal(resolved.assignee.name, 'Petugas Riwayat');
  assert.ok(
    (await request(base, owner, 'GET', '/notifications')).body.data.data.some(
      (n) => n.ticketId === activeTicket.id && n.message.includes('menunggu penugasan'),
    ),
  );
  assert.ok(
    (await request(base, admin, 'GET', `/tickets/${activeTicket.id}/activities`)).body.data.some(
      (a) =>
        a.fieldName === 'assignee_id' && a.oldValue === retiringSupport.id && a.newValue === null,
    ),
  );
  pass(
    'Deleting support releases active assignments, increments version/unread, notifies the owner, and retains resolved-ticket history.',
  );

  const rollbackUser = await createUser('rollback@example.com', 'IT_SUPPORT');
  const rollbackSession = await login(base, rollbackUser.email, env.SEED_PASSWORD);
  await db.query('INSERT INTO team_group_members (group_id,user_id) VALUES ($1,$2)', [
    groupId,
    rollbackUser.id,
  ]);
  assert.equal(
    (
      await request(base, admin, 'PATCH', `/tickets/${activeTicket.id}`, {
        assignee_id: rollbackUser.id,
      })
    ).status,
    200,
  );
  const beforeFailure = (await request(base, admin, 'GET', `/tickets/${activeTicket.id}`)).body
    .data;
  await db.query(
    "CREATE FUNCTION qa_reject_user_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity='USER' AND NEW.action='DELETED' THEN RAISE EXCEPTION 'QA injected audit failure'; END IF; RETURN NEW; END; $$; CREATE TRIGGER qa_reject_user_delete BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION qa_reject_user_delete()",
  );
  try {
    assert.equal((await removeUser(rollbackUser)).status, 500);
    assert.equal(
      (await request(base, admin, 'GET', `/users/${rollbackUser.id}`)).body.data.email,
      rollbackUser.email,
    );
    assert.equal((await request(base, rollbackSession, 'GET', '/auth/me')).status, 200);
    assert.equal(
      (
        await db.query('SELECT count(*)::int AS n FROM team_group_members WHERE user_id=$1', [
          rollbackUser.id,
        ])
      ).rows[0].n,
      1,
    );
    const afterFailure = (await request(base, admin, 'GET', `/tickets/${activeTicket.id}`)).body
      .data;
    assert.equal(afterFailure.assigneeId, rollbackUser.id);
    assert.equal(afterFailure.version, beforeFailure.version);
  } finally {
    await db.query(
      'DROP TRIGGER qa_reject_user_delete ON audit_logs; DROP FUNCTION qa_reject_user_delete()',
    );
  }
  pass(
    'An audit failure rolls back deletion, identity, sessions, group membership and ticket changes atomically.',
  );

  // Clear the per-process login throttle before the separate browser portion.
  await server.restart();
  vite = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--port', '5174', '--strictPort'],
    {
      cwd: process.cwd() + '/apps/frontend',
      env: { ...env, API_TARGET: 'http://127.0.0.1:3001' },
      stdio: 'ignore',
    },
  );
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch('http://localhost:5174')).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    baseURL: 'http://localhost:5174',
    viewport: { width: 1440, height: 900 },
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  const audit = async (label) => {
    const result = await auditTextContrast(page);
    contrast.push({ label, ...result });
    expect(result.failures, label).toEqual([]);
  };
  await mkdir('test-results/screenshots', { recursive: true });
  const screenshot = (name) =>
    page.screenshot({ path: `test-results/screenshots/${name}.png`, fullPage: true });
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('admin@example.com');
  await page.getByLabel('Kata sandi', { exact: true }).fill(env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { name: 'Pengguna', exact: true })).toBeVisible();
  await expect(page.locator('.users-table th')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Nonaktifkan', exact: true })).toHaveCount(0);
  await expect(
    page
      .locator('tbody tr')
      .filter({ hasText: 'admin@example.com' })
      .getByRole('button', { name: /^Hapus(?: |$)/ }),
  ).toBeDisabled();
  await page.getByLabel('Cari pengguna').fill('no-match-user');
  await expect(page.getByText('Pengguna tidak ditemukan', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hapus Pencarian', exact: true }).click();
  await expect(page.locator('.users-table')).toBeVisible();
  pass('The simple four-column list supports search/empty recovery and disables self-delete.');

  await page.getByRole('button', { name: 'Tambah Pengguna', exact: true }).click();
  await page.getByRole('button', { name: 'Buat Pengguna', exact: true }).click();
  await expect(page.getByText('Kata sandi harus 8–128 karakter.', { exact: true })).toBeVisible();
  await page.getByLabel('Nama *').fill('Pengguna Browser CRUD');
  await page.getByLabel('Email *').fill('browser-crud@example.com');
  await page.getByLabel('Kata sandi awal *').fill(env.SEED_PASSWORD);
  const createdResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/users') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Buat Pengguna', exact: true }).click();
  const browserCreated = await createdResponse;
  if (browserCreated.status() !== 201) {
    console.log('Create user response:', browserCreated.status(), await browserCreated.text());
    console.log(server.log().slice(-2500));
  }
  assert.equal(browserCreated.status(), 201);
  const row = () => page.locator('.users-table tbody tr').filter({ hasText: 'browser-crud' });
  await expect(row()).toBeVisible();
  pass('Browser create validates required fields and displays the newly persisted account.');
  await row()
    .getByRole('button', { name: /^Edit(?: |$)/ })
    .click();
  await page.getByLabel('Email *').fill('admin@example.com');
  await page.getByRole('button', { name: 'Simpan Perubahan', exact: true }).click();
  await expect(page.locator('.dialog .inline-error')).toContainText(
    'Email tersebut sudah digunakan. Silakan gunakan email lain yang belum terdaftar.',
  );
  await expect(page.getByLabel('Email *')).toHaveValue('admin@example.com');
  await page.getByLabel('Email *').fill('browser-crud-edited@example.com');
  await page.getByLabel('Nama *').fill('Pengguna Browser Diperbarui');
  await page.getByLabel('Peran', { exact: true }).selectOption('IT_SUPPORT');
  await page.getByLabel('Kata sandi baru (opsional)').fill(newPassword);
  await page.getByLabel('Akun aktif').uncheck();
  await page.getByRole('button', { name: 'Simpan Perubahan', exact: true }).click();
  await expect(row()).toContainText('Pengguna Browser Diperbarui');
  await expect(row().locator('.access-label')).toHaveText('Nonaktif');
  const browserUser = (await request(base, admin, 'GET', '/users')).body.data.find(
    (u) => u.email === 'browser-crud-edited@example.com',
  );
  assert.equal(browserUser.role, 'IT_SUPPORT');
  await row()
    .getByRole('button', { name: /^Edit(?: |$)/ })
    .click();
  await page.getByLabel('Akun aktif').check();
  await page.getByRole('button', { name: 'Simpan Perubahan', exact: true }).click();
  await expect(row().locator('.access-label')).toHaveText('Aktif');
  const editedLogin = await login(base, browserUser.email, newPassword);
  assert.equal(editedLogin.user.id, browserUser.id);
  pass(
    'Browser edit retains a failed duplicate draft and saves name/email/role/password/status, including reactivation.',
  );

  await row()
    .getByRole('button', { name: /^Hapus(?: |$)/ })
    .click();
  await expect(page.locator('.user-delete-dialog')).toContainText('Riwayat tiket tetap tersimpan');
  await audit('delete dialog desktop');
  await screenshot('users-delete-1440');
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(row()).toBeVisible();
  await row()
    .getByRole('button', { name: /^Hapus(?: |$)/ })
    .click();
  await page.getByRole('button', { name: 'Hapus Pengguna', exact: true }).click();
  await expect(row()).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.users-table')).toBeVisible();
  await expect(row()).toHaveCount(0);
  assert.equal((await request(base, editedLogin, 'GET', '/auth/me')).status, 401);
  pass(
    'Delete cancellation keeps the account; confirmation removes it persistently and ends its session.',
  );

  const popupTicket = await createTicket(admin, 'Tiket untuk uji popup dan validasi');
  assert.equal(
    (
      await request(base, support, 'POST', `/tickets/${popupTicket.id}/comments`, {
        body: 'Pembaruan untuk pemilik tiket admin.',
      })
    ).status,
    201,
  );
  const bell = () => page.locator('button[title="Notifikasi"]:visible');
  await bell().click();
  await expect(page.locator('.notification-panel')).toBeVisible();
  await page.locator('.notification-panel strong').first().click();
  await expect(page.locator('.notification-panel')).toBeVisible();
  await page.getByRole('heading', { name: 'Pengguna', exact: true }).click();
  await expect(page.locator('.notification-panel')).toHaveCount(0);
  await bell().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.notification-panel')).toHaveCount(0);
  await expect(bell()).toBeFocused();
  await bell().click();
  await page.getByRole('button', { name: 'Tandai semua dibaca' }).click();
  await expect(page.locator('.notification-panel')).toHaveCount(0);
  assert.equal((await request(base, admin, 'GET', '/notifications')).body.data.unreadCount, 0);
  pass(
    'Notification popup keeps inside interactions, dismisses on outside/Escape, restores focus, and closes after marking all read.',
  );

  await page.getByRole('button', { name: 'Tambah Pengguna', exact: true }).click();
  await page.getByLabel('Nama *').click();
  await expect(page.locator('.dialog')).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(page.locator('.dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tambah Pengguna', exact: true }).click();
  await page.getByLabel('Nama *').fill('Draf belum disimpan');
  await page.mouse.click(2, 2);
  await expect(page.locator('.confirmation-dialog')).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(page.locator('.confirmation-dialog')).toHaveCount(0);
  await expect(page.getByLabel('Nama *')).toHaveValue('Draf belum disimpan');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Buang Perubahan', exact: true }).click();
  await expect(page.locator('.dialog')).toHaveCount(0);
  assert.equal(await page.evaluate(() => document.body.style.overflow), '');
  await page.goto('/admin/categories');
  await page.getByRole('button', { name: 'Tambah Kategori' }).click();
  await page.getByRole('button', { name: 'Simpan Kategori' }).click();
  await expect(page.getByText('Nama kategori wajib diisi.', { exact: true })).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(page.locator('.dialog')).toHaveCount(0);
  pass(
    'User/category dialogs dismiss on backdrop while inside controls remain usable and unsaved user forms request discard confirmation.',
  );

  await page.goto('/admin/groups');
  await page.getByRole('button', { name: 'Buat Grup', exact: true }).click();
  await expect(
    page.getByText('Nama grup minimal 2 karakter. Contoh: Keuangan.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Pilih setidaknya satu anggota aktif untuk membuat grup.', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Nama grup', { exact: true }).fill('Grup Uji UX');
  await page.locator('.group-members input[type="checkbox"]').first().check();
  await page.getByRole('button', { name: 'Buat Grup', exact: true }).click();
  const groupRow = () => page.locator('.groups-list-card li').filter({ hasText: 'Grup Uji UX' });
  await expect(groupRow()).toBeVisible();
  await page.getByLabel('Nama grup', { exact: true }).fill('Grup Uji UX');
  await page.locator('.group-members input[type="checkbox"]').first().check();
  await page.getByRole('button', { name: 'Buat Grup', exact: true }).click();
  await expect(page.locator('.group-form-card .inline-error')).toContainText(
    'Nama grup tersebut sudah digunakan. Gunakan nama divisi lain',
  );
  await groupRow()
    .getByRole('button', { name: /^Edit(?: |$)/ })
    .click();
  await expect(page.locator('.group-form-card .inline-error')).toHaveCount(0);
  await page.getByLabel('Nama grup', { exact: true }).fill('Grup Uji UX Diubah');
  await page.getByRole('button', { name: 'Simpan Grup', exact: true }).click();
  await expect(groupRow()).toContainText('Grup Uji UX Diubah');
  await groupRow()
    .getByRole('button', { name: /^Hapus(?: |$)/ })
    .click();
  await page.getByRole('button', { name: 'Hapus Grup', exact: true }).click();
  await expect(groupRow()).toHaveCount(0);
  pass(
    'Group forms show actionable name/member validation, retain duplicate errors, and create/edit/delete through real API.',
  );

  await page.goto(`/tickets/${popupTicket.id}`);
  await page.getByLabel('Tulis balasan').fill('@');
  await expect(page.getByRole('listbox', { name: 'Saran mention' })).toBeVisible();
  await page.getByRole('heading', { name: popupTicket.subject, exact: true }).click();
  await expect(page.getByRole('listbox', { name: 'Saran mention' })).toHaveCount(0);
  await page.getByLabel('Tulis balasan').fill('@Bu');
  await page
    .getByRole('listbox', { name: 'Saran mention' })
    .getByRole('option')
    .filter({ hasText: 'Budi Santoso' })
    .click();
  await expect(page.getByLabel('Tulis balasan')).toHaveValue('@Budi Santoso ');
  await expect(page.getByRole('listbox', { name: 'Saran mention' })).toHaveCount(0);
  await page.getByLabel('Tulis balasan').fill('@');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox', { name: 'Saran mention' })).toHaveCount(0);
  await page.getByLabel('Tulis balasan').fill('');
  await page.getByLabel('Ingatkan pada').fill('2020-01-01T09:00');
  await page.getByRole('button', { name: 'Jadwalkan Pengingat', exact: true }).click();
  await expect(
    page.getByText('Pilih tanggal dan jam yang belum lewat agar pengingat bisa dijadwalkan.', {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Hubungkan Tiket', exact: true }).click();
  await expect(
    page.getByText('Masukkan nomor, ID, atau tautan tiket yang ingin dihubungkan.', {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel('Nomor, ID, atau tautan tiket').fill('HD-999999999');
  await page.getByRole('button', { name: 'Hubungkan Tiket', exact: true }).click();
  await expect(
    page.locator('.followup-card').filter({ hasText: 'Tiket terkait' }).locator('.inline-error'),
  ).toContainText('Tiket tidak ditemukan atau tidak dapat diakses');
  await audit('detail validation and mention');
  pass(
    'Mention popup closes outside/Escape/selection; past reminders, empty references and missing-ticket failures explain what to fix.',
  );
  const past = await request(base, admin, 'POST', '/reminders', {
    ticket_id: popupTicket.id,
    due_at: '2020-01-01T09:00:00Z',
  });
  assert.equal(past.status, 422);
  assert.equal(past.body.message, 'Pilih waktu pengingat yang belum lewat.');
  for (const body of [{ name: null }, { user_ids: null }]) {
    const firstGroup = (await request(base, admin, 'GET', '/groups')).body.data[0];
    assert.equal(
      (await request(base, admin, 'PATCH', `/groups/${firstGroup.id}`, body)).status,
      422,
    );
  }
  pass(
    'Domain validation retains its cause and null profile/group edits are rejected before database mutation.',
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: async () => {
        throw new Error('Clipboard denied for verification');
      },
    }),
  );
  await page.getByRole('button', { name: 'Salin Nomor', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Salin nomor tiket', exact: true })).toBeVisible();
  await expect(page.getByLabel('Nomor tiket', { exact: true })).toHaveValue(
    popupTicket.ticketNumber,
  );
  await expect(
    page.getByText('Penyalinan otomatis belum tersedia di browser ini.', { exact: false }),
  ).toBeVisible();
  await audit('manual copy dialog');
  await screenshot('manual-copy-1440');
  await page.mouse.click(2, 2);
  await expect(page.getByRole('dialog', { name: 'Salin nomor tiket', exact: true })).toHaveCount(0);
  pass('Clipboard denial shows an actionable manual-copy dialog that dismisses on outside click.');
  await page.goto('/tickets/new');
  await page.getByLabel('Judul kendala *').fill('Draf untuk uji navigasi');
  await page.locator('aside.sidebar').getByRole('link', { name: 'Pengguna', exact: true }).click();
  await expect(page.locator('.confirmation-dialog')).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(page.locator('.confirmation-dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/tickets\/new$/);
  await expect(page.getByLabel('Judul kendala *')).toHaveValue('Draf untuk uji navigasi');
  await page.locator('aside.sidebar').getByRole('link', { name: 'Pengguna', exact: true }).click();
  await page.getByRole('button', { name: 'Tinggalkan Halaman', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  pass(
    'Outside dismissal of unsaved-navigation confirmation preserves the form; explicit confirmation proceeds to the chosen menu.',
  );
  await page.goto('/admin/users');

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await audit(`users list ${width}`);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `Overflow at ${width}`,
    );
    await screenshot(`users-simple-${width}`);
    await page.getByRole('button', { name: 'Tambah Pengguna', exact: true }).click();
    await expect(page.locator('.dialog')).toBeVisible();
    await audit(`user form ${width}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const bounds = await page.locator('.dialog').boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
    await screenshot(`users-form-${width}`);
    await page.keyboard.press('Tab');
    expect(
      await page.locator('.dialog').evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tambah Pengguna', exact: true })).toBeFocused();
    await page
      .locator('tbody tr')
      .filter({ hasText: 'new-crud@example.com' })
      .getByRole('button', { name: /^Hapus(?: |$)/ })
      .click();
    await audit(`delete dialog ${width}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole('button', { name: 'Batal', exact: true }).click();
    assert.equal(
      (
        await request(base, support, 'POST', `/tickets/${popupTicket.id}/comments`, {
          body: `Pembaruan untuk uji notifikasi ${width} px.`,
        })
      ).status,
      201,
    );
    await bell().click();
    await expect(page.locator('.notification-panel')).toBeVisible();
    await audit(`notification popup ${width}`);
    const panelBounds = await page.locator('.notification-panel').boundingBox();
    assert.ok(panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= width + 1);
    await screenshot(`notifications-popup-${width}`);
    await page.getByRole('button', { name: 'Tutup notifikasi', exact: true }).click();
    await expect(page.locator('.notification-panel')).toHaveCount(0);
    await page.getByRole('button', { name: 'Tambah Pengguna', exact: true }).click();
    await page.mouse.click(2, 2);
    await expect(page.locator('.dialog')).toHaveCount(0);
    if (width < 768) {
      await page.getByRole('button', { name: 'Buka navigasi', exact: true }).click();
      await expect(page.locator('.mobile-drawer')).toBeVisible();
      await page.mouse.click(width - 2, 450);
      await expect(page.locator('.mobile-drawer')).not.toBeVisible();
    }
  }
  pass(
    'List, form and delete dialog pass text contrast, keyboard/Escape/focus and overflow checks at 1440/390/320 px.',
  );
  assert.deepEqual(errors, []);
  pass('No browser runtime errors during user CRUD.');
  await writeFile(
    'test-results/user-crud-report.json',
    JSON.stringify({ date: new Date().toISOString(), checks, contrast, errors }, null, 2),
  );
  console.log(`User CRUD: ${checks.length} checks passed.`);
} finally {
  if (browser) await browser.close();
  if (vite) vite.kill('SIGTERM');
  await server.close();
}
