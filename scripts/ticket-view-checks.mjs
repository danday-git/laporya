import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { testServer, login, request } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';
const server = await testServer();
const { base, env, db } = server;
let browser;
let vite;
const checks = [];
const contrast = [];
const errors = [];
const pass = (name) => {
  checks.push(name);
  console.log(`PASS ${checks.length}: ${name}`);
};
try {
  const support = await login(base, 'support1@example.com', env.SEED_PASSWORD);
  const owner = await login(base, 'employee1@example.com', env.SEED_PASSWORD);
  const other = await login(base, 'employee2@example.com', env.SEED_PASSWORD);
  const category = (await request(base, owner, 'GET', '/categories')).body.data[0].id;
  const create = async (auth, subject) => {
    const result = await request(base, auth, 'POST', '/tickets', {
      subject,
      description:
        'Detail tiket untuk verifikasi tampilan yang saling terhubung. ' +
        'InformasiPanjangTanpaSpasi'.repeat(20),
      category_id: category,
    });
    assert.equal(result.status, 201);
    return result.body.data;
  };
  const active = await create(owner, 'View UX printer tidak merespons');
  const dragged = await create(owner, 'View UX jaringan ruang rapat');
  const resolved = await create(owner, 'View UX pemasangan aplikasi');
  const closed = await create(owner, 'View UX akses karyawan');
  const foreign = await create(other, 'Tiket divisi lain yang tetap privat');
  for (const ticket of [resolved, closed]) {
    assert.equal(
      (await request(base, support, 'PATCH', `/tickets/${ticket.id}`, { status: 'IN_PROGRESS' }))
        .status,
      200,
    );
    assert.equal(
      (await request(base, support, 'PATCH', `/tickets/${ticket.id}`, { status: 'RESOLVED' }))
        .status,
      200,
    );
  }
  assert.equal(
    (await request(base, support, 'PATCH', `/tickets/${closed.id}`, { status: 'CLOSED' })).status,
    200,
  );
  // Give the chart a multi-day fixture while keeping API-generated identities/statuses.
  for (const [ticket, days] of [
    [active, 4],
    [dragged, 2],
    [resolved, 3],
    [closed, 5],
  ]) {
    const created = new Date(Date.now() - days * 86_400_000);
    await db.query('UPDATE tickets SET created_at=$1 WHERE id=$2', [created, ticket.id]);
    await db.query(
      "UPDATE ticket_activities SET created_at=$1 WHERE ticket_id=$2 AND action='CREATED'",
      [created, ticket.id],
    );
  }
  assert.equal(
    (await request(base, owner, 'PATCH', `/tickets/${active.id}`, { status: 'IN_PROGRESS' }))
      .status,
    403,
  );
  assert.equal((await request(base, owner, 'GET', `/tickets/${foreign.id}`)).status, 404);
  assert.ok(
    (await request(base, owner, 'GET', '/tickets?scope=all&limit=100')).body.data.every(
      (t) => t.requesterId === owner.user.id,
    ),
  );
  pass(
    'All view data and mutations keep existing ownership, role, workflow and actual timestamp semantics.',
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
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch('http://localhost:5174')).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    baseURL: 'http://localhost:5174',
    viewport: { width: 1440, height: 1000 },
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      !/Failed to load resource.*(401|403|404|409|422|500)/.test(message.text())
    )
      errors.push(message.text());
  });
  page.on('dialog', (dialog) => dialog.accept());
  await mkdir('test-results/screenshots', { recursive: true });
  const audit = async (name) => {
    const result = await auditTextContrast(page);
    contrast.push({ label: name, ...result });
    assert.deepEqual(result.failures, [], name);
  };
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('support1@example.com');
  await page.getByLabel('Kata sandi', { exact: true }).fill(env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto('/tickets?search=View+UX');
  await expect(page.locator('.ticket-table tbody tr')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Daftar', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const switchView = async (label, value) => {
    await page
      .getByRole('group', { name: 'Tampilan tiket' })
      .getByRole('button', { name: label, exact: true })
      .click();
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    if (value) await expect(page).toHaveURL(new RegExp(`view=${value}`));
  };
  await switchView('Kanban', 'kanban');
  await expect(page.locator('.kanban-ticket')).toHaveCount(4);
  await expect(page.locator('.kanban-column')).toHaveCount(4);
  await page.getByRole('combobox', { name: /Filter status/ }).selectOption('OPEN');
  await expect(page.locator('.kanban-ticket')).toHaveCount(2);
  await switchView('Timeline', 'timeline');
  await expect(page.locator('.timeline-row')).toHaveCount(2);
  await expect(page.getByRole('combobox', { name: /Filter status/ })).toHaveValue('OPEN');
  await page.getByRole('button', { name: 'Reset Filter', exact: true }).first().click();
  await expect(page).toHaveURL(/view=timeline/);
  await expect(page.getByRole('combobox', { name: /Filter status/ })).toHaveValue('');
  await page.getByRole('searchbox', { name: 'Cari nomor atau judul tiket' }).fill('View UX');
  await expect(page.locator('.timeline-row')).toHaveCount(4);
  await switchView('Detail / Alur', 'stepper');
  await expect(page.locator('.stepper-ticket-choice')).toHaveCount(4);
  await switchView('Daftar');
  await expect(page.locator('.ticket-table tbody tr')).toHaveCount(4);
  pass(
    'Four views share filtered tickets; switching preserves filters and reset preserves the selected view.',
  );

  await switchView('Kanban', 'kanban');
  const card = (ticket) => page.locator('.kanban-ticket').filter({ hasText: ticket.ticketNumber });
  await card(active).getByRole('link', { name: active.ticketNumber, exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Preview Tiket' })).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(page.getByRole('dialog', { name: 'Preview Tiket' })).toHaveCount(0);
  await expect(page).toHaveURL(/view=kanban/);
  await expect(page.getByRole('searchbox', { name: 'Cari nomor atau judul tiket' })).toHaveValue('View UX');
  await expect(card(active).getByText('Belum dibaca', { exact: true })).toBeVisible();
  pass('Kanban preview closes outside without losing view/search or marking the ticket read.');

  await page.route(`**/api/v1/tickets/${active.id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      const latest = (await request(base, support, 'GET', `/tickets/${active.id}`)).body.data;
      assert.equal(
        (
          await request(base, support, 'PATCH', `/tickets/${active.id}`, {
            version: latest.version,
            priority: 'URGENT',
          })
        ).status,
        200,
      );
    }
    await route.continue();
  });
  await page
    .getByLabel(`Ubah status ${active.ticketNumber}`, { exact: true })
    .selectOption('IN_PROGRESS');
  await expect(page.getByRole('alert').filter({ hasText: 'Tiket sudah berubah' })).toBeVisible();
  await expect(card(active)).toContainText('Mendesak');
  assert.equal(
    (await request(base, support, 'GET', `/tickets/${active.id}`)).body.data.status,
    'OPEN',
  );
  await page.unroute(`**/api/v1/tickets/${active.id}`);
  await page
    .getByLabel(`Ubah status ${active.ticketNumber}`, { exact: true })
    .selectOption('IN_PROGRESS');
  await expect(
    page
      .getByRole('region', { name: 'Kolom Diproses' })
      .locator('.kanban-ticket')
      .filter({ hasText: active.ticketNumber }),
  ).toBeVisible();
  assert.equal(
    (await request(base, support, 'GET', `/tickets/${active.id}`)).body.data.status,
    'IN_PROGRESS',
  );
  pass(
    'Kanban handles stale-version conflicts without overwriting a newer edit and saves a retried status change.',
  );

  await card(dragged).dragTo(page.getByRole('region', { name: 'Kolom Diproses' }));
  await expect(
    page
      .getByRole('region', { name: 'Kolom Diproses' })
      .locator('.kanban-ticket')
      .filter({ hasText: dragged.ticketNumber }),
  ).toBeVisible();
  assert.equal(
    (await request(base, support, 'GET', `/tickets/${dragged.id}`)).body.data.status,
    'IN_PROGRESS',
  );
  pass('Dragging an open card to In Progress persists a real workflow update.');
  await page
    .getByLabel(`Ubah status ${active.ticketNumber}`, { exact: true })
    .selectOption('RESOLVED');
  await expect(
    page
      .getByRole('region', { name: 'Kolom Selesai' })
      .locator('.kanban-ticket')
      .filter({ hasText: active.ticketNumber }),
  ).toBeVisible();
  await page
    .getByLabel(`Ubah status ${active.ticketNumber}`, { exact: true })
    .selectOption('CLOSED');
  await expect(page.locator('.confirmation-dialog')).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(page.locator('.confirmation-dialog')).toHaveCount(0);
  assert.equal(
    (await request(base, support, 'GET', `/tickets/${active.id}`)).body.data.status,
    'RESOLVED',
  );
  await page
    .getByLabel(`Ubah status ${active.ticketNumber}`, { exact: true })
    .selectOption('IN_PROGRESS');
  await expect(
    page
      .getByRole('region', { name: 'Kolom Diproses' })
      .locator('.kanban-ticket')
      .filter({ hasText: active.ticketNumber }),
  ).toBeVisible();
  assert.equal(
    (await request(base, support, 'GET', `/tickets/${active.id}`)).body.data.resolvedAt,
    null,
  );
  pass(
    'Closing requires confirmation; outside cancels safely and reopening clears the old resolution timestamp.',
  );
  assert.equal(
    (await request(base, support, 'POST', `/tickets/${active.id}/unread`, {})).status,
    201,
  );
  await page.reload();

  await switchView('Timeline', 'timeline');
  await expect(page.locator('.timeline-row')).toHaveCount(4);
  await expect(page.getByText('Rentang waktu aktual', { exact: false })).toBeVisible();
  const timelineActive = page.locator('.timeline-row').filter({ hasText: active.ticketNumber });
  await expect(timelineActive).toContainText('Hari ini');
  await timelineActive.locator('.timeline-bar').click();
  await expect(page.getByRole('dialog', { name: 'Preview Tiket' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Preview Tiket' })).toHaveCount(0);
  await expect(page).toHaveURL(/view=timeline/);
  pass(
    'Timeline draws actual elapsed intervals and bars open preview while preserving timeline context.',
  );

  await switchView('Detail / Alur', 'stepper');
  await page.locator('.stepper-ticket-choice').filter({ hasText: active.ticketNumber }).click();
  await expect(page.locator('.stepper-detail-heading h2')).toHaveText(active.subject);
  await expect(page.locator('.workflow-history')).toContainText('Dibuka kembali');
  await expect(page.locator('.workflow-stepper [aria-current="step"]')).toContainText('Diproses');
  await expect(page.locator('.workflow-history li')).toHaveCount(4);
  await expect(page.locator('.stepper-detail-heading')).toContainText('Belum dibaca');
  await page.getByRole('link', { name: 'Buka Detail', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tickets/${active.id}$`));
  await page.locator('.breadcrumb').getByRole('link', { name: 'Semua Tiket', exact: true }).click();
  await expect(page).toHaveURL(/view=stepper/);
  await expect(page.locator('.stepper-detail-heading h2')).toHaveText(active.subject);
  pass(
    'Stepper shows actual ordered history/reopening and full detail returns to the same selected ticket/view.',
  );

  await page.route(`**/api/v1/tickets/${active.id}/activities`, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        message: 'Riwayat belum tersedia karena server sedang bermasalah. Coba lagi.',
      }),
    }),
  );
  await page.reload();
  await expect(page.locator('.stepper-ticket-detail .error-state')).toBeVisible();
  await page.unroute(`**/api/v1/tickets/${active.id}/activities`);
  await page
    .locator('.stepper-ticket-detail .error-state')
    .getByRole('button', { name: 'Coba Lagi', exact: true })
    .click();
  await expect(page.locator('.workflow-history li')).toHaveCount(4);
  pass('Stepper history failures explain the cause and retry restores the recorded workflow.');

  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [value, label, selector] of [
      ['list', 'Daftar', '.ticket-table'],
      ['kanban', 'Kanban', '.ticket-kanban'],
      ['timeline', 'Timeline', '.ticket-timeline'],
      ['stepper', 'Detail / Alur', '.stepper-detail-heading'],
    ]) {
      await page.goto(`/tickets?search=View+UX${value === 'list' ? '' : `&view=${value}`}`);
      await expect(page.locator(selector)).toBeVisible();
      await expect(page.locator('.pagination > span')).toContainText('4 tiket');
      if (value === 'stepper') await expect(page.locator('.workflow-history')).toBeVisible();
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${value} overflow at ${width}`,
      );
      await audit(`${value} ${width}`);
      await page.evaluate(() => window.scrollTo(0, 0));
      if ([1440, 390].includes(width))
        await page.screenshot({
          path: `test-results/screenshots/ticket-${value}-${width}.png`,
          fullPage: true,
        });
      const viewControl =
        width < 768
          ? page.getByRole('combobox', { name: 'Tampilan tiket', exact: true })
          : page.getByRole('button', { name: label, exact: true });
      await viewControl.focus();
      await expect(viewControl).toBeFocused();
      if (width < 768) await expect(viewControl).toHaveValue(value);
      if (value === 'kanban' || value === 'timeline') {
        const region = page.locator(
          value === 'kanban' ? '.ticket-kanban' : '.ticket-timeline-scroll',
        );
        await region.focus();
        await expect(region).toBeFocused();
      }
    }
    pass(
      `All four views pass text contrast, keyboard focus and contained horizontal scrolling at ${width}px.`,
    );
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await db.query(
    "INSERT INTO tickets (id,ticket_number,subject,description,requester_id,category_id,created_at,updated_at) SELECT gen_random_uuid()::text,'HD-VIEW-PAGE-' || g,'Pagination view ' || g,'Fixture khusus pagination view tiket.', $1,$2,now(),now() FROM generate_series(1,123) g",
    [owner.user.id, category],
  );
  for (const view of ['kanban', 'timeline', 'stepper']) {
    await page.goto(`/tickets?view=${view}&search=Pagination+view`);
    await expect(page.locator('.pagination > span')).toContainText('1–100 dari 123 tiket');
    await page.getByRole('button', { name: 'Halaman berikutnya', exact: true }).click();
    await expect(page.locator('.pagination > span')).toContainText('101–123 dari 123 tiket');
    await expect(page).toHaveURL(/page=2/);
    await page.getByRole('button', { name: 'Halaman sebelumnya', exact: true }).click();
    await expect(page.locator('.pagination > span')).toContainText('1–100 dari 123 tiket');
  }
  pass(
    'Kanban, timeline and stepper paginate beyond 100 filtered tickets with honest page counts.',
  );
  await page.goto('/tickets?view=unknown&search=View+UX');
  await expect(page.locator('.ticket-table tbody tr')).toHaveCount(4);
  await page.goto('/my-tickets?view=kanban');
  await expect(page.getByRole('group', { name: 'Tampilan tiket' })).toHaveCount(0);
  pass('Invalid view URLs fall back safely; My Tickets keeps the established list experience.');
  assert.deepEqual(errors, []);
  pass(
    'No unexpected browser console/runtime errors during view switching, mutations and navigation.',
  );
  await writeFile(
    'test-results/ticket-views-report.json',
    JSON.stringify({ date: new Date().toISOString(), checks, contrast, errors }, null, 2),
  );
  console.log(`Ticket views: ${checks.length} checks passed.`);
} finally {
  if (browser) await browser.close();
  if (vite) vite.kill('SIGTERM');
  await server.close();
}
