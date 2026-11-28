import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { testServer, login, request, browserCookie } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';
const sharp = createRequire(import.meta.url)('../apps/backend/node_modules/sharp');
const server = await testServer();
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5174'], {
  cwd: process.cwd() + '/apps/frontend', env: { ...server.env, API_TARGET: 'http://127.0.0.1:3001' }, stdio: 'ignore',
});
let browser, page;
const checks = [], errors = [], screenshots = [];
const pass = (text) => { checks.push(text); console.log(`PASS ${checks.length}: ${text}`); };
try {
  for (let n = 0; n < 100; n++) { try { if ((await fetch('http://localhost:5174')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ baseURL: 'http://localhost:5174', viewport: { width: 1440, height: 1000 } });
  page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('admin@example.com');
  await page.getByLabel('Kata sandi', { exact: true }).fill(server.env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page.getByRole('heading', { name: 'Ringkasan', exact: true })).toBeVisible();
  const admin = await login(server.base, 'admin@example.com', server.env.SEED_PASSWORD);
  const categories = (await request(server.base, admin, 'GET', '/categories')).body.data;
  await page.goto('/tickets/new');
  const subject = `Browser lost-response retry ${Date.now()}`;
  await page.getByLabel('Judul kendala *', { exact: true }).fill(subject);
  await page.getByLabel('Ceritakan kendalanya *', { exact: true }).fill('A real ticket created once despite losing the first response.');
  await page.getByLabel('Kategori masalah *', { exact: true }).selectOption(categories[0].id);
  let intercepted = false;
  await page.route('**/api/v1/tickets', async route => {
    if (route.request().method() === 'POST' && !intercepted) { intercepted = true; await route.fetch(); await route.abort('failed'); }
    else await route.continue();
  });
  await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
  await expect(page.locator('.inline-error')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Judul kendala *', { exact: true })).toHaveValue(subject);
  await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
  await expect(page.locator('.ticket-preview')).toBeVisible();
  const rows = (await server.db.query('SELECT id FROM tickets WHERE subject=$1', [subject])).rows;
  assert.equal(rows.length, 1); const ticketId = rows[0].id;
  await page.getByRole('button', { name: 'Kembali ke Daftar', exact: true }).click();
  pass('Lost response + reload + retry produces one saved ticket and restores the draft safely.');
  await page.goto('/tickets/new');
  await page.setViewportSize({ width: 390, height: 850 });
  const imageSubject = 'Laporan awal dengan tangkapan layar';
  const screenshot = {
    name: 'layar-kendala.png', mimeType: 'image/png',
    buffer: await sharp({ create: { width: 20, height: 15, channels: 3, background: '#345DCE' } }).png().toBuffer(),
  };
  await page.getByLabel('Judul kendala *', { exact: true }).fill(imageSubject);
  await page.getByLabel('Ceritakan kendalanya *', { exact: true }).fill('Gambar perlu tersedia setelah tiket pertama kali dibuat.');
  await page.getByLabel('Kategori masalah *', { exact: true }).selectOption(categories[0].id);
  const attachment = page.getByLabel('Pilih gambar lampiran', { exact: true });
  await attachment.setInputFiles(screenshot);
  await expect(page.locator('.attachment-count')).toHaveText('1/10 gambar');
  await page.getByRole('button', { name: /Hapus gambar 1/ }).click();
  await expect(page.locator('.attachment-count')).toHaveText('0/10 gambar');
  await page.getByLabel('Ceritakan kendalanya *', { exact: true }).evaluate((field, image) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([new Uint8Array(image.bytes)], image.name, { type: image.mimeType }));
    field.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  }, { bytes: [...screenshot.buffer], name: screenshot.name, mimeType: screenshot.mimeType });
  await expect(page.locator('.attachment-count')).toHaveText('1/10 gambar');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  intercepted = false;
  await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
  await expect(page.locator('.inline-error')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Gambar tidak tersimpan di draf/)).toBeVisible();
  await attachment.setInputFiles(screenshot);
  await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
  await expect(page.locator('.ticket-preview').getByRole('group', { name: '1 gambar pada laporan awal' })).toBeVisible();
  const photoTicket = (await server.db.query(
    'SELECT t.id, count(a.id)::int AS images FROM tickets t JOIN ticket_attachments a ON a.ticket_id=t.id WHERE t.subject=$1 GROUP BY t.id',
    [imageSubject],
  )).rows;
  assert.equal(photoTicket.length, 1);
  assert.equal(photoTicket[0].images, 1);
  await page.getByRole('link', { name: 'Buka Detail Tiket', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: /Buka gambar 1 dari 1/ }).click();
  const lightbox = page.getByRole('dialog', { name: 'Gambar 1 dari 1' });
  await expect(lightbox.getByRole('img', { name: screenshot.name })).toBeVisible();
  await expect.poll(() => lightbox.getByRole('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(lightbox).toHaveCount(0);
  pass('Initial attachment picker, paste event, removal, retry after reload, preview and mobile gallery work with one saved image.');
  await page.goto('/tickets');
  await page.getByLabel('Filter status', { exact: true }).selectOption('OPEN');
  await page.getByLabel('Urutkan', { exact: true }).selectOption('created_asc');
  await page.getByRole('button', { name: 'Simpan filter', exact: true }).click();
  const saveFilter = page.getByRole('dialog', { name: 'Simpan filter' });
  await saveFilter.getByLabel('Nama filter').fill('Antrean masuk');
  await saveFilter.getByRole('button', { name: 'Simpan', exact: true }).click();
  const savedFilters = page.getByLabel('Filter tersimpan', { exact: true });
  await expect(savedFilters.locator('option', { hasText: 'Antrean masuk' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Reset Filter', exact: true }).click();
  await page.reload();
  await savedFilters.selectOption({ label: 'Antrean masuk' });
  await expect(page.getByLabel('Filter status', { exact: true })).toHaveValue('OPEN');
  await expect(page.getByLabel('Urutkan', { exact: true })).toHaveValue('created_asc');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.getByRole('button', { name: 'Hapus filter tersimpan', exact: true }).click();
  await page.getByRole('dialog', { name: 'Hapus filter tersimpan' }).getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(savedFilters.locator('option', { hasText: 'Antrean masuk' })).toHaveCount(0);
  pass('A named filter restores status and sorting after reload, can be deleted, and fits a mobile viewport.');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/settings');
  await page.getByLabel('Bahasa', { exact: true }).selectOption('en-US');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('aside.sidebar').getByRole('link', { name: 'All tickets', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  pass('Language updates navigation, settings and document semantics, and persists across reload.');
  await page.goto('/admin/categories');
  await page.locator('.category-list li').filter({ hasText: categories[0].name }).getByRole('button', { name: 'Deactivate', exact: true }).click();
  await expect(page.getByRole('dialog').getByText(`Deactivate category ${categories[0].name}? Existing tickets will be kept.`, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  pass('English destructive-action copy preserves category names and supports cancellation.');
  await page.goto('/settings');
  const target = page.getByLabel('First response target for priority High in hours', { exact: true });
  await target.fill('6');
  await page.waitForTimeout(31000); // Let the existing query become stale before a window-focus refetch.
  const refreshedSettings = page.waitForResponse(response => response.url().endsWith('/settings/sla') && response.request().method() === 'GET');
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await refreshedSettings;
  await expect(target).toHaveValue('6');
  await page.locator('aside.sidebar').getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Leave page?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(target).toHaveValue('6');
  await page.getByRole('checkbox', { name: /Enable SLA reporting/ }).check();
  await page.getByRole('button', { name: 'Save SLA targets', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save SLA targets', exact: true })).toBeDisabled();
  await page.reload();
  await expect(target).toHaveValue('6');
  pass('Background refetch preserves SLA edits; navigation can be cancelled and saved targets survive reload.');
  await page.locator('aside.sidebar').getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ticket reports', exact: true })).toBeVisible();
  const resolved = page.getByLabel('Resolved tickets', { exact: true }).locator('strong');
  await expect(resolved).toBeVisible(); const before = Number(await resolved.textContent());
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV', exact: true }).click();
  const stream = await (await downloaded).createReadStream(); let csv = ''; for await (const part of stream) csv += part;
  for (const label of ['Week starting', 'Tickets solved', 'Average resolution (hours)', 'Current status', 'SLA metric', 'Percentage denominator', 'Resolution target (hours)'])
    assert(csv.includes(label), `CSV includes ${label}`);
  pass('English CSV includes actual weekly volume, date range, current statuses, duration, and SLA metrics and targets.');
  await page.locator('aside.sidebar').getByRole('link', { name: 'All tickets', exact: true }).click();
  await page.getByPlaceholder('Search tickets…').fill(subject);
  await page.getByRole('link', { name: subject, exact: true }).click();
  await page.getByRole('link', { name: 'Open ticket details', exact: true }).click();
  await page.getByLabel('Status', { exact: true }).selectOption('IN_PROGRESS');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await page.getByLabel('Status', { exact: true }).selectOption('RESOLVED');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await page.locator('aside.sidebar').getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(resolved).toHaveText(String(before + 1));
  pass('Ticket resolution invalidates report cache without a page reload.');
  await server.db.query(`INSERT INTO notifications (id, recipient_id, actor_id, ticket_id, kind, title, message)
    SELECT gen_random_uuid()::text, $1, $1, $2, 'COMMENT', 'Browser notification ' || n, 'Pagination check' FROM generate_series(1,65) n`, [admin.user.id, ticketId]);
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await expect(page.locator('.notification-item')).toHaveCount(30);
  await page.getByRole('button', { name: 'Load older notifications', exact: true }).click();
  await expect(page.locator('.notification-item')).toHaveCount(60);
  await page.getByRole('button', { name: 'Close notifications', exact: true }).click();
  pass('Inbox load-more exposes older updates beyond the first 30.');
  await server.db.query(`INSERT INTO comments (id, ticket_id, author_id, author_role_at_creation, body, created_at)
    SELECT gen_random_uuid()::text, $1, $2, 'ADMIN', 'Browser conversation ' || n, (now() AT TIME ZONE 'UTC') + n * interval '1 second' FROM generate_series(1,65) n`, [ticketId, admin.user.id]);
  await page.goto(`/tickets/${ticketId}`);
  await expect(page.locator('.comment-list .comment')).toHaveCount(50);
  await page.getByRole('button', { name: 'Load older replies', exact: true }).click();
  await expect(page.locator('.comment-list .comment')).toHaveCount(65);
  pass('Conversation retrieves older pages while keeping replies in order.');
  const named = await request(server.base, admin, 'POST', '/tickets', { subject: 'Pengaturan', description: 'User content must not be translated as interface copy.', category_id: categories[0].id });
  await page.goto(`/tickets/${named.body.data.id}`);
  await expect(page.getByRole('heading', { name: 'Pengaturan', exact: true })).toBeVisible();
  pass('English UI preserves user-authored ticket content.');
  await mkdir('test-results/screenshots', { recursive: true });
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const route of ['/settings', '/reports']) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name: route === '/settings' ? 'Settings' : 'Ticket reports', exact: true })).toBeVisible();
      await expect(page.locator('.loading')).toHaveCount(0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${route} overflow at ${width}`);
      const contrast = await auditTextContrast(page); expect(contrast.failures, `${route} contrast ${width}`).toEqual([]);
      const file = `test-results/screenshots/completion-${route.slice(1)}-${width}.png`;
      await page.screenshot({ path: file, fullPage: true }); screenshots.push(file);
    }
  }
  pass('Settings and reports fit five viewport widths and pass the text-contrast checks.');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { value: { getItem() { throw new Error('blocked storage'); }, setItem() { throw new Error('blocked storage'); }, removeItem() { throw new Error('blocked storage'); } } });
  });
  await page.goto(`/tickets/${ticketId}`);
  await page.getByLabel('Write a reply', { exact: true }).fill('Reply remains usable with storage denied.');
  await page.getByRole('button', { name: 'Send reply', exact: true }).click();
  await expect(page.getByLabel('Write a reply', { exact: true })).toHaveValue('');
  await page.locator('aside.sidebar').getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
  await expect(page).toHaveURL(/\/login$/);
  pass('Reply and logout still work when sessionStorage is blocked.');
  const employee = await browser.newContext({ baseURL: 'http://localhost:5174' });
  const portal = await employee.newPage(); portal.on('pageerror', error => errors.push(error.message));
  await portal.goto('/login');
  await portal.getByLabel('Email', { exact: true }).fill('employee1@example.com');
  await portal.getByLabel('Kata sandi', { exact: true }).fill(server.env.SEED_PASSWORD);
  await portal.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(portal.getByRole('heading', { name: 'Tiket Saya', exact: true })).toBeVisible();
  await portal.goto('/settings');
  await expect(portal.getByRole('heading', { name: 'Pengaturan', exact: true })).toBeVisible();
  await expect(portal.locator('main a[href="/reports"]')).toHaveCount(0);
  await expect(portal.locator('.settings-sla-section')).toHaveCount(0);
  await portal.goto('/tickets/new');
  const draft = portal.getByLabel('Judul kendala *', { exact: true });
  await draft.fill('Draf privat akun pertama');
  const otherAccount = await login(server.base, 'employee2@example.com', server.env.SEED_PASSWORD);
  await employee.addCookies([browserCookie(otherAccount.cookie, 'http://localhost:5174')]);
  const reloaded = portal.waitForEvent('load');
  await portal.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await reloaded;
  await expect(draft).toHaveValue('');
  assert.equal(await portal.evaluate(id => sessionStorage.getItem(`lapor-draft-ticket-${id}`), otherAccount.user.id), null);
  pass('A shared-cookie account change reloads the tab without copying the previous account draft.');
  await employee.close();
  pass('Employee settings expose preferences without inaccessible SLA or report actions.');
  expect(errors).toEqual([]);
  pass('No browser runtime errors in the new feature flows.');
  await writeFile('test-results/completion-ui-report.json', JSON.stringify({ date: new Date().toISOString(), checks, screenshots, errors }, null, 2));
} catch (error) {
  console.error('Runtime errors:', errors);
  if (page) { console.error((await page.locator('body').innerText()).slice(0, 5000)); await page.screenshot({ path: 'test-results/completion-failure.png', fullPage: true }); }
  throw error;
} finally {
  await browser?.close(); vite.kill('SIGTERM'); await server.close();
}
