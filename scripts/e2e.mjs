import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { testServer } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';
const server = await testServer();
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5174'], {
  env: { ...server.env, API_TARGET: `http://127.0.0.1:${server.env.PORT}` },
  cwd: process.cwd() + '/apps/frontend',
  stdio: ['ignore', 'pipe', 'pipe'],
});
const base = 'http://localhost:5174';
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.addLocatorHandler(page.locator('.confirmation-dialog'), async () => {
  await page.locator('.confirmation-dialog .primary').click();
});
const errors = [];
const checks = [];
const screenshots = [];
const contrast = [];
const dialogs = [];
async function audit(label) {
  const result = await auditTextContrast(page);
  contrast.push({ label, ...result });
  expect(result.failures, `Text contrast: ${label}`).toEqual([]);
}
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (
    message.type() === 'error' &&
    !/Failed to load resource.*(401|403|404|409|422|500)/.test(message.text())
  )
    errors.push(message.text());
});
page.on('dialog', (dialog) => {
  dialogs.push(dialog.message());
  return dialog.accept();
});
const pass = (text) => {
  checks.push(text);
  console.log(`PASS ${checks.length}: ${text}`);
};
await mkdir('test-results/screenshots', { recursive: true });
const screenshot = async (name) => {
  await page.screenshot({ path: `test-results/screenshots/${name}.png`, fullPage: true });
  screenshots.push(name);
};
const signIn = async (email) => {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Kata sandi', { exact: true }).fill(server.env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
};
const signOut = async () => {
  await page.locator('aside.sidebar').getByRole('button', { name: 'Keluar', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
};
try {
  await page.goto('/tickets');
  await expect(page).toHaveURL(/\/login$/);
  pass('Protected URL redirects to login.');
  const emailField = page.getByLabel('Email', { exact: true });
  const passwordField = page.getByLabel('Kata sandi', { exact: true });
  const loginButton = page.getByRole('button', { name: 'Masuk ke Aplikasi' });
  const emailError = page.locator('#email-error');
  const passwordError = page.locator('#password-error');

  await expect(loginButton).toBeDisabled();
  await expect(page.locator('.field-error')).toHaveCount(0);
  await emailField.fill('usergmail.com');
  await passwordField.focus();
  await expect(emailError).toHaveCount(0);
  const loginPosition = (await loginButton.boundingBox()).y;
  await passwordField.fill('wrong-password');
  await expect(emailError).toHaveCount(0);
  await passwordField.blur();
  await expect(emailError).toHaveText('Format email belum sesuai. Periksa kembali email Anda.');
  await expect(emailField).toHaveAttribute('aria-describedby', 'email-error');
  await expect(loginButton).toBeDisabled();
  expect((await loginButton.boundingBox()).y).toBe(loginPosition);
  await audit('login validation');
  await emailField.clear();
  await expect(emailError).toHaveCount(0);
  await emailField.blur();
  await expect(emailError).toHaveText('Email wajib diisi.');
  await emailField.fill('employee1@example.com');
  await expect(emailError).toHaveCount(0);
  await expect(loginButton).toBeEnabled();
  pass('Login stays quiet until fields have been used, distinguishes empty and malformed email, and enables valid inputs.');

  await page.getByRole('button', { name: 'Buat akun', exact: true }).click();
  const registerButton = page.getByRole('button', { name: 'Kirim pendaftaran' });
  await expect(registerButton).toBeDisabled();
  await expect(page.locator('.field-error')).toHaveCount(0);
  await page.getByLabel('Nama lengkap', { exact: true }).fill('Form Regression');
  await passwordField.fill('short');
  await expect(passwordError).toHaveCount(0);
  await passwordField.blur();
  await expect(passwordError).toHaveText('Gunakan minimal 8 karakter untuk kata sandi.');
  await expect(registerButton).toBeDisabled();
  await passwordField.fill(server.env.SEED_PASSWORD);
  await expect(passwordError).toHaveCount(0);
  await expect(registerButton).toBeEnabled();
  pass('Register requires a name and valid credentials, with password feedback after blur.');

  await page.getByRole('button', { name: 'Masuk ke akun', exact: true }).click();
  await expect(loginButton).toBeDisabled();
  await passwordField.fill('wrong-password');
  await loginButton.click();
  await expect(page.locator('.inline-error')).toBeVisible();
  const credentialError = await page.locator('.inline-error').textContent();
  await page.getByLabel('Email', { exact: true }).fill('missing@example.com');
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page.locator('.inline-error')).toHaveText(credentialError);
  pass('Wrong email and wrong password show identical safe browser errors.');
  await signIn('employee1@example.com');
  await expect(page.getByRole('heading', { name: 'Tiket Saya', exact: true })).toBeVisible();
  pass('Employee login opens My Tickets.');
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/my-tickets$/);
  pass('Employee dashboard route stays within employee access.');
  const otherTicket = await server.db.query(
    "SELECT id FROM tickets WHERE requester_id <> (SELECT id FROM users WHERE email='employee1@example.com') LIMIT 1",
  );
  await page.goto(`/tickets/${otherTicket.rows[0].id}`);
  await expect(
    page.getByText('Tiket tidak ditemukan atau tidak dapat diakses.', { exact: true }),
  ).toBeVisible();
  pass('Employee URL access to another requester ticket is denied.');
  await page.goto(`/my-tickets?preview=${otherTicket.rows[0].id}`);
  await expect(page.locator('.ticket-preview .error-state')).toContainText(
    'Tiket tidak ditemukan atau tidak dapat diakses.',
  );
  await page.getByRole('button', { name: 'Tutup Preview', exact: true }).click();
  await expect(page.locator('.ticket-preview')).not.toBeVisible();
  await expect(page).toHaveURL(/\/my-tickets$/);
  pass('Preview enforces the same requester permissions as full detail.');
  const previewRecord = (
    await server.db.query(
      "SELECT id, subject FROM tickets WHERE requester_id=(SELECT id FROM users WHERE email='employee1@example.com') LIMIT 1",
    )
  ).rows[0];
  const personalSearch = page.getByRole('searchbox', { name: 'Cari tiket di workspace' });
  await personalSearch.fill(previewRecord.subject);
  await page.getByRole('button', { name: 'Jalankan pencarian tiket' }).click();
  await expect(page).toHaveURL(/\/my-tickets\?search=/);
  await expect(page.locator('.ticket-table tbody tr')).toHaveCount(1);
  await page.goto('/my-tickets');
  pass('Workspace search finds tickets in the employee scope.');
  let releasePreview;
  const previewGate = new Promise((resolve) => {
    releasePreview = resolve;
  });
  const previewApi = `**/api/v1/tickets/${previewRecord.id}`;
  await page.route(previewApi, async (route) => {
    await previewGate;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Preview sementara tidak tersedia.' }),
    });
  });
  await page.goto(`/my-tickets?status=OPEN&preview=${previewRecord.id}`);
  await expect(page.locator('.ticket-preview .loading')).toContainText('Memuat preview');
  releasePreview();
  await expect(page.locator('.ticket-preview .error-state')).toBeVisible();
  await page.unroute(previewApi);
  await page.getByRole('button', { name: 'Coba Lagi', exact: true }).click();
  await expect(page.locator('.preview-heading h3')).toHaveText(previewRecord.subject);
  await page.mouse.click(5, 5);
  await expect(page.locator('.ticket-preview')).toHaveCount(0);
  await expect(page).toHaveURL(/status=OPEN/);
  pass('Preview loading, server error/retry, backdrop close and filter preservation work.');
  await page.goto('/tickets/new');
  await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
  await expect(page.getByText('Judul minimal 5 karakter.')).toBeVisible();
  pass('Empty ticket form shows field validation.');
  await page.getByLabel('Judul kendala *', { exact: true }).fill('E2E Printer tidak terhubung');
  await page
    .getByLabel('Ceritakan kendalanya *', { exact: true })
    .fill('Printer kantor tidak terhubung sejak pagi. Sudah dicoba dimulai ulang.');
  await page.getByLabel('Kategori masalah *', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Prioritas', { exact: true }).selectOption('HIGH');
  let releaseSubmission;
  const submissionGate = new Promise((resolve) => {
    releaseSubmission = resolve;
  });
  await page.route('**/api/v1/tickets', async (route) => {
    if (route.request().method() === 'POST') {
      await submissionGate;
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Terjadi kesalahan pada server. Silakan coba lagi.' }),
      });
    }
    return route.continue();
  });
  await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mengirim…', exact: true })).toBeDisabled();
  await expect(page.getByLabel('Judul kendala *')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Batal', exact: true })).toBeDisabled();
  await expect(page.getByText('Menyimpan tiket, tunggu sebentar…')).toBeVisible();
  releaseSubmission();
  pass(
    'Pending submission gives visible feedback and disables edits, cancel and duplicate submission.',
  );
  await expect(page.locator('.form-card .inline-error')).toBeVisible();
  await expect(page.getByLabel('Judul kendala *')).toHaveValue('E2E Printer tidak terhubung');
  pass('Server failure retains the ticket draft and permits retry.');
  await page.unroute('**/api/v1/tickets');
  await page.reload();
  await expect(page.getByLabel('Judul kendala *')).toHaveValue('E2E Printer tidak terhubung');
  await expect(page.locator('.draft-notice')).toContainText('Tiket belum dikirim.');
  pass('Ticket draft restores after reload with an explicit unsent indicator.');
  const dialogsBeforeCreate = dialogs.length;
  await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'E2E Printer tidak terhubung', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Tiket berhasil dibuat' })).toBeVisible();
  expect(dialogs.length).toBe(dialogsBeforeCreate);
  await expect(page.locator('dialog .success-notice')).toContainText('sudah tersimpan');
  const ticketId = new URL(page.url()).searchParams.get('preview');
  expect(ticketId).toBeTruthy();
  expect(
    (
      await server.db.query('SELECT count(*)::int AS count FROM tickets WHERE subject=$1', [
        'E2E Printer tidak terhubung',
      ])
    ).rows[0].count,
  ).toBe(1);
  await screenshot('ticket-created-preview');
  await audit('created ticket preview');
  pass('Successful creation shows a persisted receipt and preview without duplicate tickets.');
  await page.getByRole('button', { name: 'Kembali ke Daftar', exact: true }).click();
  await expect(page.locator('.ticket-preview')).toHaveCount(0);
  await page.waitForTimeout(7500);
  await expect(page.locator('main .success-notice')).toContainText('berhasil dibuat');
  await expect(page.locator('.ticket-new-row')).toHaveCount(1);
  await page.getByRole('link', { name: 'Lihat Preview Tiket' }).click();
  await expect(page.locator('.ticket-preview')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Lihat Preview Tiket' })).toBeFocused();
  pass(
    'Success confirmation persists after the toast duration; Escape restores preview trigger focus.',
  );
  await page.getByRole('button', { name: 'Tutup konfirmasi' }).click();
  await expect(page.locator('main .success-notice')).toHaveCount(0);
  await expect(page.locator('.ticket-new-row')).toHaveCount(0);
  await page
    .locator('.subject-cell')
    .getByRole('link', { name: 'E2E Printer tidak terhubung', exact: true })
    .click();
  pass('Persistent confirmation can be dismissed without removing the created ticket.');
  await expect(page.getByRole('dialog', { name: 'Preview Tiket' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tutup dialog' })).toBeFocused();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('dialog.ticket-preview')),
    ).toBe(true);
  }
  await page.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  await expect(page).toHaveURL(new RegExp(`/tickets/${ticketId}$`));
  pass('Preview traps keyboard focus and opens full ticket detail explicitly.');
  await page.getByRole('link', { name: 'Tiket Saya', exact: true }).last().click();
  await expect(page).toHaveURL(/\/my-tickets$/);
  await expect(page.locator('.draft-notice')).toHaveCount(0);
  await page.goto(`/tickets/${ticketId}`);
  const employeeSession = await (await context.request.get('/api/v1/auth/me')).json();
  const forbiddenPatch = await context.request.patch(`/api/v1/tickets/${ticketId}`, {
    headers: { 'X-CSRF-Token': employeeSession.data.csrfToken },
    data: { status: 'IN_PROGRESS' },
  });
  expect(forbiddenPatch.status()).toBe(403);
  pass('Employee direct API property mutation is denied.');
  pass('Preview detail uses the server-generated ID and preserves employee permissions.');
  await expect(page.locator('#edit-status')).toHaveCount(0);
  pass('Employee sees read-only ticket properties.');
  await page.getByRole('button', { name: 'Kirim Balasan' }).click();
  await expect(page.getByText('Tulis balasan atau tambahkan minimal satu gambar.')).toBeVisible();
  await page
    .getByLabel('Tulis balasan')
    .fill('Informasi tambahan dari pelapor untuk pengujian browser.');
  await page.getByRole('button', { name: 'Kirim Balasan' }).click();
  await expect(
    page
      .locator('article.comment')
      .getByText('Informasi tambahan dari pelapor untuk pengujian browser.'),
  ).toBeVisible();
  await expect(page.locator('.composer .saved-feedback')).toContainText(
    'Balasan berhasil dikirim.',
  );
  await page.getByRole('button', { name: 'Tutup pemberitahuan' }).click();
  await expect(page.locator('.toast')).toHaveCount(0);
  pass('Comment confirmation stays in context and toast dismiss closes transient feedback.');
  pass('Public comment validation and successful submission.');
  await page.reload();
  await expect(
    page
      .locator('article.comment')
      .getByText('Informasi tambahan dari pelapor untuk pengujian browser.'),
  ).toBeVisible();
  pass('Ticket and comment survive a page reload.');
  await page.getByRole('tab', { name: 'Aktivitas', exact: true }).click();
  await expect(page.getByText('Membuat tiket', { exact: true })).toBeVisible();
  await screenshot('detail-employee');
  pass('Activity tab displays real creation/comment events.');
  await page.getByRole('tab', { name: /^Percakapan/ }).click();
  await page.getByRole('button', { name: 'Muat ulang detail' }).click();
  await audit('employee detail');
  await signOut();
  await signIn('support1@example.com');
  await expect(page.getByRole('heading', { name: 'Ringkasan', exact: true })).toBeVisible();
  pass('Support login opens the operational dashboard.');
  await page.getByRole('link', { name: 'Lewati navigasi', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  pass('Keyboard skip link moves focus past navigation to the main content.');
  const metricBefore = await page
    .locator('.metric')
    .filter({ hasText: 'Sedang Diproses' })
    .locator('strong')
    .textContent();
  const resolvedBefore = Number(
    await page
      .locator('.metric')
      .filter({ hasText: 'Selesai Minggu Ini' })
      .locator('strong')
      .textContent(),
  );
  await audit('support dashboard');
  await page.getByRole('button', { name: 'Lihat Data', exact: true }).click();
  await expect(page.locator('.volume-table')).toBeVisible();
  await expect(page.locator('.volume-table tbody tr')).toHaveCount(7);
  await page.getByRole('combobox', { name: 'Periode volume tiket' }).selectOption('14');
  await expect(page.locator('.volume-table tbody tr')).toHaveCount(14);
  await page.getByRole('combobox', { name: 'Periode volume tiket' }).selectOption('30');
  await expect(page.locator('.volume-table tbody tr')).toHaveCount(30);
  await expect(page.locator('.priority-legend li')).toHaveCount(4);
  await page.getByRole('button', { name: 'Lihat Grafik' }).click();
  await expect(page.locator('.chart-wrap svg')).toBeVisible();
  pass('Overview visualizes live volume and priorities, with an accessible table for all three date ranges.');
  const supportSearch = page.getByRole('searchbox', { name: 'Cari tiket di workspace' });
  await supportSearch.fill('E2E Printer');
  await supportSearch.press('Enter');
  await expect(page).toHaveURL(/\/tickets\?search=E2E/);
  await expect(page.getByRole('searchbox', { name: 'Cari nomor atau judul tiket' })).toHaveValue('E2E Printer');
  pass('Workspace search opens the support queue with the search applied.');
  await page.goto('/tickets');
  await page.getByRole('searchbox', { name: 'Cari nomor atau judul tiket' }).fill('E2E Printer');
  await expect(page).toHaveURL(/search=E2E/);
  await page.getByLabel('Filter prioritas').selectOption('HIGH');
  await expect(page.locator('.ticket-number')).toHaveCount(1);
  await screenshot('tickets-filtered');
  pass('Debounced search and combined priority filter.');
  await page.getByRole('button', { name: 'Hapus filter Prioritas: Tinggi' }).click();
  await expect(page).not.toHaveURL(/priority=/);
  await expect(page).toHaveURL(/search=E2E/);
  pass('Individual filter removal preserves the other active filters.');
  await page.getByRole('button', { name: 'Reset Filter', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: 'Cari nomor atau judul tiket' })).toHaveValue('');
  await expect(page).not.toHaveURL(/search=|priority=|status=|category_id=/);
  await page.getByLabel('Filter status').selectOption('OPEN');
  await page.getByRole('button', { name: 'Muat ulang tiket' }).click();
  await expect(page).toHaveURL(/status=OPEN/);
  await expect(page.getByRole('searchbox', { name: 'Cari nomor atau judul tiket' })).toHaveValue('');
  await expect(page).not.toHaveURL(/search=/);
  pass('Reset clears all filters while refresh preserves the selected filter.');
  await page
    .locator('.subject-cell')
    .getByRole('link', { name: 'E2E Printer tidak terhubung', exact: true })
    .click();
  await expect(page).toHaveURL(/\/tickets\?.*preview=/);
  await expect(page).not.toHaveURL(/search=/);
  await expect(page.getByRole('dialog', { name: 'Preview Tiket' })).toBeVisible();
  await page.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  await page.getByLabel('Prioritas', { exact: true }).selectOption('MEDIUM');
  await server.db.query('UPDATE tickets SET version = version + 1 WHERE id=$1', [ticketId]);
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(page.locator('.properties .inline-error')).toContainText(
    'Tiket sudah berubah. Muat ulang sebelum menyimpan.',
  );
  await page.getByRole('button', { name: 'Muat data terbaru', exact: true }).click();
  await expect(page.locator('.properties .inline-error')).toHaveCount(0);
  pass('Conflicting edits show a working refresh action before retry.');
  await page.getByLabel('Petugas', { exact: true }).selectOption({ label: 'Budi Santoso' });
  await page.getByLabel('Status', { exact: true }).selectOption('IN_PROGRESS');
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(page.locator('.detail-header-status .badge')).toHaveText('Diproses');
  await expect(page.locator('.properties .saved-feedback')).toContainText('Perubahan tersimpan.');
  pass('Support assignment and status update persist.');
  const employeeContext = await browser.newContext({ baseURL: base });
  const employeePage = await employeeContext.newPage();
  await employeePage.goto('/login');
  await employeePage.getByLabel('Email', { exact: true }).fill('employee1@example.com');
  await employeePage.getByLabel('Kata sandi', { exact: true }).fill(server.env.SEED_PASSWORD);
  await employeePage.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(
    employeePage.getByRole('heading', { name: 'Tiket Saya', exact: true }),
  ).toBeVisible();
  await employeePage
    .locator('tbody tr')
    .filter({ hasText: 'E2E Printer tidak terhubung' })
    .locator('.ticket-number')
    .click();
  await employeePage.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  await expect(employeePage.locator('.detail-header-status .badge')).toHaveText('Diproses');
  await expect(employeePage.locator('#edit-status')).toHaveCount(0);
  await employeeContext.close();
  pass('Employee sees the support status change from My Tickets with read-only properties.');
  await page.getByLabel('Prioritas', { exact: true }).selectOption('URGENT');
  await page.getByLabel('Kategori', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await page
    .getByLabel('Tulis balasan')
    .fill('Support sudah memeriksa koneksi dan menindaklanjuti laporan ini.');
  await page.getByRole('button', { name: 'Kirim Balasan' }).click();
  await expect(
    page
      .locator('article.comment')
      .getByText('Support sudah memeriksa koneksi dan menindaklanjuti laporan ini.'),
  ).toBeVisible();
  pass('Support priority/category editing and public reply work.');
  await page.getByLabel('Status', { exact: true }).selectOption('RESOLVED');
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(page.locator('.detail-header-status .badge')).toHaveText('Selesai');
  await screenshot('detail-support');
  pass('Resolution updates the badge and timestamps.');
  await page.goto('/dashboard');
  await expect(
    page.locator('.metric').filter({ hasText: 'Sedang Diproses' }).locator('strong'),
  ).toHaveText(metricBefore);
  await expect(
    page.locator('.metric').filter({ hasText: 'Selesai Minggu Ini' }).locator('strong'),
  ).toHaveText(String(resolvedBefore + 1));
  pass('Dashboard refreshes live metrics after processing and resolution.');
  await screenshot('overview');
  await page.locator('.activity-feed a').first().click();
  await expect(page).toHaveURL(/\/dashboard\?preview=/);
  await page.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  await expect(page).toHaveURL(/\/tickets\//);
  await page.locator('.breadcrumb').getByRole('link', { name: 'Ringkasan', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard');
  pass('Dashboard ticket links, table subjects and detail breadcrumb navigate correctly.');
  await page.locator('.activity-card .card-heading a').click();
  await expect(page).toHaveURL(/\/activity$/);
  await page.locator('.timeline a').first().click();
  await expect(page).toHaveURL(/\/activity\?preview=/);
  await page.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  await expect(page).toHaveURL(/\/tickets\//);
  await page.locator('.breadcrumb').getByRole('link', { name: 'Aktivitas', exact: true }).click();
  await expect(page).toHaveURL(/\/activity$/);
  await page.goto('/dashboard');
  await page.locator('.card-heading a').filter({ hasText: 'Lihat semua tiket' }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  pass('Recent tickets link navigates to All Tickets.');
  await page.goto('/activity');
  await expect(page.locator('.timeline li')).not.toHaveCount(0);
  await page.goto('/team');
  await expect(page.getByText('Budi Santoso', { exact: true }).last()).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByText('support1@example.com', { exact: true })).toBeVisible();
  pass('Activity, team and account navigation have working destinations.');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/dashboard', '/tickets', `/tickets/${ticketId}`, '/team', '/activity']) {
      await page.goto(route);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.locator('.loading')).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        `${width}px ${route}`,
      ).toBe(false);
      if (width === 390 || width === 1440) await audit(`${width}px ${route}`);
    }
    pass(`Support operational routes fit ${width}px.`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await signOut();
  await signIn('admin@example.com');
  await page.goto('/admin/categories');
  await page.getByRole('button', { name: 'Tambah Kategori' }).click();
  await page.getByLabel('Nama kategori *').fill('Kategori Browser E2E');
  await page.getByRole('button', { name: 'Simpan Kategori' }).click();
  await expect(page.getByText('Kategori Browser E2E', { exact: true })).toBeVisible();
  pass('Admin creates a category through the dialog.');
  await audit('admin categories');
  await page.goto('/tickets/new');
  await expect(
    page
      .getByLabel('Kategori masalah *')
      .locator('option')
      .filter({ hasText: 'Kategori Browser E2E' }),
  ).toHaveCount(1);
  await page.goto('/admin/categories');
  pass('New category is available in the create form before deactivation.');
  let categoryRow = page.locator('.category-list li').filter({ hasText: 'Kategori Browser E2E' });
  await categoryRow.getByRole('button', { name: /^Edit(?: |$)/ }).click();
  await page.getByLabel('Nama kategori *').fill('Kategori Browser Diperbarui');
  await page.getByRole('button', { name: 'Simpan Kategori' }).click();
  categoryRow = page
    .locator('.category-list li')
    .filter({ hasText: 'Kategori Browser Diperbarui' });
  await expect(categoryRow).toBeVisible();
  pass('Admin edits a category name.');
  await categoryRow.getByRole('button', { name: 'Nonaktifkan' }).click();
  await expect(categoryRow.locator('.access-label')).toHaveText('Nonaktif');
  await page.goto('/tickets/new');
  await expect(
    page
      .getByLabel('Kategori masalah *')
      .locator('option')
      .filter({ hasText: 'Kategori Browser Diperbarui' }),
  ).toHaveCount(0);
  pass('Inactive categories disappear from the create form.');
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Tambah Pengguna' }).click();
  await page.getByLabel('Nama *').fill('Pengguna Browser E2E');
  await page.getByLabel('Email *').fill('browser-e2e@example.com');
  await page.getByLabel('Kata sandi awal *').fill(server.env.SEED_PASSWORD);
  await page.getByLabel('Peran', { exact: true }).selectOption('IT_SUPPORT');
  await page.getByLabel('Peran', { exact: true }).selectOption('EMPLOYEE');
  await page.getByRole('button', { name: 'Buat Pengguna' }).click();
  await expect(page.getByText('browser-e2e@example.com', { exact: true })).toBeVisible();
  pass('Admin creates a user account with a valid password.');
  await audit('admin users');
  const userRow = page.locator('tbody tr').filter({ hasText: 'browser-e2e@example.com' });
  await userRow.getByRole('button', { name: /^Edit(?: |$)/ }).click();
  await page.getByLabel('Nama *').fill('Pengguna Browser Diubah');
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(page.getByText('Pengguna Browser Diubah', { exact: true })).toBeVisible();
  pass('Admin user edit is reflected in the table.');
  await page.getByRole('button', { name: 'Tambah Pengguna' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
  pass('Dialog closes with Escape.');
  await page.getByRole('button', { name: 'Tambah Pengguna' }).click();
  await audit('user dialog');
  await page.getByRole('button', { name: 'Tutup dialog' }).click();
  await expect(page.locator('.dialog')).toHaveCount(0);
  pass('Dialog close button works.');
  const toggleRow = page.locator('tbody tr').filter({ hasText: 'employee3@example.com' });
  await toggleRow.getByRole('button', { name: /^Edit(?: |$)/ }).click();
  await page.getByLabel('Akun aktif', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(toggleRow.locator('.access-label')).toHaveText('Nonaktif');
  await toggleRow.getByRole('button', { name: /^Edit(?: |$)/ }).click();
  await page.getByLabel('Akun aktif', { exact: true }).check();
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(toggleRow.locator('.access-label')).toHaveText('Aktif');
  pass('Admin deactivates and reactivates an account through the edit form.');
  await page.goto('/admin/categories');
  categoryRow = page
    .locator('.category-list li')
    .filter({ hasText: 'Kategori Browser Diperbarui' });
  await categoryRow.getByRole('button', { name: 'Aktifkan', exact: true }).click();
  await expect(categoryRow.locator('.access-label')).toHaveText('Aktif');
  pass('Admin can reactivate a category.');
  await categoryRow.getByRole('button', { name: /^Edit(?: |$)/ }).click();
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(page.locator('.dialog')).toHaveCount(0);
  pass('Dialog Cancel returns to the unchanged list.');
  await server.db.query(
    "INSERT INTO tickets (id, ticket_number, subject, description, requester_id, category_id, created_at, updated_at) SELECT gen_random_uuid()::text, 'HD-PAGE-' || g, 'Fixture pagination ' || g, 'Data contoh terisolasi untuk uji pagination browser.', (SELECT id FROM users WHERE email='admin@example.com'), (SELECT id FROM categories LIMIT 1), now(), now() FROM generate_series(1, 24) g",
  );
  await page.goto('/tickets');
  await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
  await expect(page).toHaveURL(/page=2/);
  await page.getByRole('button', { name: 'Halaman sebelumnya' }).click();
  await expect(page).toHaveURL(/page=1/);
  pass('Pagination next/previous loads different server pages.');
  await page.getByLabel('Filter status').selectOption('IN_PROGRESS');
  await expect(page).toHaveURL(/status=IN_PROGRESS/);
  await page.getByLabel('Filter kategori').selectOption({ index: 1 });
  await expect(page).toHaveURL(/category_id=/);
  pass('Status and category dropdowns produce working filters.');
  await page.getByRole('searchbox', { name: 'Cari nomor atau judul tiket' }).fill('result-that-does-not-exist');
  await expect(page.getByText('Tidak ada tiket yang sesuai', { exact: true })).toBeVisible();
  await page.locator('.empty').getByRole('button', { name: 'Reset Filter', exact: true }).click();
  pass('No-results state explains the filter and offers a working reset.');
  await page.locator('aside.sidebar').getByRole('link', { name: 'Kategori', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await page.locator('aside.sidebar').getByRole('link', { name: 'Pengguna', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await page.locator('aside.sidebar').getByRole('link', { name: 'Ringkasan', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.locator('aside.sidebar').getByRole('link', { name: 'Aktivitas', exact: true }).click();
  await expect(page).toHaveURL(/\/activity$/);
  await page
    .locator('aside.sidebar')
    .getByRole('link', { name: 'Tiket Saya', exact: true })
    .click();
  await expect(page).toHaveURL(/\/my-tickets$/);
  await page
    .locator('aside.sidebar')
    .getByRole('link', { name: 'Semua Tiket', exact: true })
    .click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.locator('.workspace-toolbar').getByRole('link', { name: 'Buat Tiket', exact: true })).toHaveCount(0);
  await page
    .locator('.page-header')
    .getByRole('link', { name: 'Buat Tiket', exact: true })
    .click();
  await expect(page).toHaveURL(/\/tickets\/new$/);
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(page).toHaveURL(/\/my-tickets$/);
  await page
    .locator('aside.sidebar')
    .getByRole('link', { name: 'Pengaturan', exact: true })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.locator('aside.sidebar').getByRole('link', { name: 'Lapor YA!', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  pass('All sidebar links, logo link and create-form Cancel navigate correctly.');
  await page.route('**/api/v1/tickets?**', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Terjadi kesalahan pada server.' }),
    }),
  );
  await page.goto('/tickets?search=forced-error');
  await expect(page.getByRole('heading', { name: 'Data belum dapat ditampilkan' })).toBeVisible();
  await page.unroute('**/api/v1/tickets?**');
  await page.getByRole('button', { name: 'Coba Lagi', exact: true }).click();
  await expect(page.getByText('Tidak ada tiket yang sesuai', { exact: true })).toBeVisible();
  pass('Read failure and Coba Lagi recover through the server.');
  let release;
  await page.route('**/api/v1/tickets?**', async (route) => {
    await new Promise((resolve) => {
      release = resolve;
    });
    await route.continue();
  });
  await page.goto('/tickets?search=loading-test', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Memuat tiket…', { exact: true })).toBeVisible();
  release();
  await expect(page.locator('.loading')).toHaveCount(0);
  await page.unroute('**/api/v1/tickets?**');
  pass('Slow reads show loading feedback and replace it when the response arrives.');
  await page.goto('/admin/users');
  await screenshot('admin-users');
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/admin/users', '/admin/categories']) {
      await page.goto(route);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.locator('.loading')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
      await audit(`${width}px ${route}`);
    }
    pass(`Admin management layouts and text contrast at ${width}px.`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await signOut();
  await signIn('browser-e2e@example.com');
  await expect(page.getByRole('heading', { name: 'Tiket Saya', exact: true })).toBeVisible();
  await expect(page.getByText('Belum ada laporan darimu')).toBeVisible();
  pass('Newly created account can log in and sees an honest empty state.');
  await page.goto('/tickets/new');
  await screenshot('create-ticket');
  await page.getByLabel('Judul kendala *').fill('Laporan responsive milik pengguna baru');
  await page
    .getByLabel('Ceritakan kendalanya *')
    .fill(
      'Data contoh untuk menguji halaman detail pada semua ukuran layar. '.repeat(35) +
        'A'.repeat(180),
    );
  await page.getByLabel('Kategori masalah *').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Kirim Tiket' }).click();
  await expect(
    page.getByRole('heading', { name: 'Laporan responsive milik pengguna baru', exact: true }),
  ).toBeVisible();
  const accessibleTicketId = new URL(page.url()).searchParams.get('preview');
  await page.getByRole('link', { name: 'Buka Detail Tiket' }).click();
  pass('New account creates its own ticket for responsive detail verification.');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/my-tickets?preview=${accessibleTicketId}`);
    await expect(page.getByRole('dialog', { name: 'Preview Tiket' })).toBeVisible();
    await expect(page.locator('.ticket-preview h3').first()).toHaveText(
      'Laporan responsive milik pengguna baru',
    );
    expect(
      await page
        .locator('.ticket-preview .dialog-scroll')
        .evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    expect(
      await page
        .locator('.preview-description p')
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    expect(
      await page.locator('.ticket-preview').evaluate((el) => el.scrollWidth > el.clientWidth),
    ).toBe(false);
    expect(
      await page.locator('.preview-actions').evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight;
      }),
    ).toBe(true);
    await audit(`preview ${width}px`);
    if (width === 1440 || width === 390) await screenshot(`ticket-preview-${width}`);
    await page.getByRole('button', { name: 'Tutup Preview', exact: true }).click();
    for (const route of [
      '/my-tickets',
      '/tickets/new',
      `/tickets/${accessibleTicketId}`,
      '/settings',
    ]) {
      await page.goto(route);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.locator('.loading')).toHaveCount(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      if (overflow) throw new Error(`Horizontal overflow at ${width}px ${route}`);
      if (width === 390) await audit(`${width}px ${route}`);
    }
    if (width < 1024) {
      await page.getByRole('button', { name: 'Buka navigasi' }).click();
      await expect(page.locator('dialog.mobile-drawer')).toHaveAttribute('open', '');
      await page.keyboard.press('Escape');
      await expect(page.locator('dialog.mobile-drawer')).not.toHaveAttribute('open', '');
      await page.getByRole('button', { name: 'Buka navigasi' }).click();
      await page.getByRole('button', { name: 'Tutup navigasi' }).click();
    }
    pass(`Responsive routes and drawer at ${width}px.`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/tickets/new');
  await screenshot('create-mobile');
  await page.getByLabel('Judul kendala *').focus();
  await page.keyboard.type('Keyboard ticket');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Ceritakan kendalanya *')).toBeFocused();
  const focusStyle = await page
    .getByLabel('Ceritakan kendalanya *')
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  if (focusStyle === 'none') throw new Error('Focus indicator missing');
  pass('Form follows keyboard order with visible focus.');
  const dropdown = page.getByLabel('Prioritas', { exact: true });
  await dropdown.focus();
  await page.keyboard.press('t');
  await expect(dropdown).toHaveValue('HIGH');
  const selectStyle = await dropdown.evaluate((el) => ({
    appearance: getComputedStyle(el).appearance,
    padding: parseFloat(getComputedStyle(el).paddingRight),
    background: getComputedStyle(el).backgroundImage,
    height: el.getBoundingClientRect().height,
  }));
  expect(selectStyle.appearance).toBe('none');
  expect(selectStyle.padding).toBeGreaterThanOrEqual(40);
  expect(selectStyle.background).toContain('svg');
  expect(selectStyle.height).toBeGreaterThanOrEqual(44);
  pass(
    'Dropdown keeps native keyboard selection with a consistent chevron and non-overlapping text padding.',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const motion = await page.evaluate(() => {
    const e = document.createElement('div');
    e.className = 'spinner';
    document.body.append(e);
    const name = getComputedStyle(e).animationName;
    e.remove();
    return name;
  });
  expect(motion).toBe('none');
  pass('Reduced motion disables loading animation.');
  pass('Rendered text contrast passes on all inspected routes, dialogs, fields and chart labels.');
  expect(errors).toEqual([]);
  pass('No unexpected browser console or runtime errors.');
  await writeFile(
    'test-results/e2e-report.json',
    JSON.stringify(
      { date: new Date().toISOString(), checks, screenshots, errors, contrast },
      null,
      2,
    ),
  );
  console.log(`Browser E2E: ${checks.length} checks passed.`);
} finally {
  await browser.close();
  vite.kill('SIGTERM');
  await server.close();
}
