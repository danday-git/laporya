import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { login, testServer } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';

const baseline = process.argv.includes('--baseline');
const interactionsOnly = process.argv.includes('--interactions-only');
const server = await testServer();
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5174'], {
  cwd: process.cwd() + '/apps/frontend',
  env: { ...server.env, API_TARGET: 'http://127.0.0.1:3001' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const baseURL = 'http://localhost:5174';
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(baseURL)).ok) break;
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 100));
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const checks = [],
  contrast = [],
  errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await mkdir('test-results/screenshots', { recursive: true });
const pass = (name) => {
  checks.push(name);
  console.log(`PASS ${checks.length}: ${name}`);
};
async function capture(name) {
  await page.screenshot({
    path: `test-results/screenshots/polish-${baseline ? 'before' : 'after'}-${name}.png`,
    fullPage: true,
  });
}
async function audit(name, target = page) {
  const result = await auditTextContrast(target);
  contrast.push({ name, ...result });
  expect(result.failures, name).toEqual([]);
  expect(
    await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    `${name}: page overflow`,
  ).toBe(true);
  const main = target.locator('main');
  await expect(main.locator('h1')).toHaveCount(1);
  const unlabeled = await target.evaluate(() =>
    [...document.querySelectorAll('input:not([type="hidden"]),select,textarea')]
      .filter(
        (el) =>
          el.checkVisibility({ checkVisibilityCSS: true }) &&
          !el.labels?.length &&
          !el.getAttribute('aria-label') &&
          !el.getAttribute('aria-labelledby'),
      )
      .map((el) => el.outerHTML.slice(0, 140)),
  );
  expect(unlabeled, `${name}: labels`).toEqual([]);
}
try {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Masuk ke Aplikasi' })).toBeVisible();
  await capture('login-1440');
  if (!baseline) {
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await audit(`login-${width}`);
      if (width === 390) await capture('login-390');
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    pass('Login main heading and labels remain visible on desktop and mobile.');
  }
  await page.getByLabel('Email', { exact: true }).fill('admin@example.com');
  await page.getByLabel('Kata sandi', { exact: true }).fill(server.env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page).toHaveURL('/dashboard');
  const ticket = (
    await server.db.query(
      "SELECT id FROM tickets WHERE status='IN_PROGRESS' ORDER BY ticket_number LIMIT 1",
    )
  ).rows[0];
  const routes = [
    ['dashboard', '/dashboard'],
    ['tickets', '/tickets'],
    ['kanban', '/tickets?view=kanban'],
    ['timeline', '/tickets?view=timeline'],
    ['stepper', '/tickets?view=stepper'],
    ['detail', `/tickets/${ticket.id}`],
    ['create', '/tickets/new'],
    ['users', '/admin/users'],
    ['categories', '/admin/categories'],
    ['groups', '/admin/groups'],
    ['activity', '/activity'],
    ['settings', '/settings'],
    ['reminders', '/reminders'],
    ['portal', '/my-tickets'],
  ];
  for (const width of interactionsOnly
    ? []
    : baseline
      ? [1440, 390]
      : [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, path] of routes) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('main .loading')).toHaveCount(0);
      if (width === 1440 || width === 390) await capture(`${name}-${width}`);
      if (!baseline) await audit(`${name}-${width}`);
    }
    pass(
      `${routes.length} routes at ${width}px${baseline ? ': baseline captured' : ': contrast, labels and containment'}`,
    );
  }
  if (!baseline) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/tickets');
    await page.getByRole('button', { name: 'Notifikasi', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Notifikasi', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Notifikasi', exact: true })).toBeFocused();
    pass('Notification Escape restores trigger focus.');
    await page.goto(`/tickets/${ticket.id}`);
    await page.getByRole('tab', { name: 'Percakapan' }).focus();
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Aktivitas', exact: true })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.getByRole('tab', { name: 'Percakapan' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Aktivitas', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Percakapan' })).toBeFocused();
    pass('Ticket tabs support Home, End and existing arrow navigation.');
    await page.goto('/tickets/new');
    await page.getByRole('button', { name: 'Kirim Tiket', exact: true }).click();
    await expect(page.locator('.validation-summary')).toBeFocused();
    await page.locator('.validation-summary a').first().click();
    await expect(page.getByLabel('Judul kendala *', { exact: true })).toBeFocused();
    await audit('creation validation summary');
    pass('Failed ticket form focuses linked summary and retains inline errors.');
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Tambah Pengguna', exact: true }).click();
    await page.getByRole('button', { name: 'Buat Pengguna', exact: true }).click();
    await expect(page.locator('.validation-summary')).toBeFocused();
    await audit('user validation dialog');
    await capture('user-dialog-1440');
    await page.getByRole('button', { name: 'Tutup dialog' }).click();
    pass('User form validation/dialog remain keyboard accessible.');
    await page.setViewportSize({ width: 320, height: 740 });
    await page.getByRole('button', { name: 'Tambah Pengguna', exact: true }).click();
    await page.getByRole('button', { name: 'Buat Pengguna', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Tambah Pengguna', exact: true });
    await capture('user-dialog-320');
    for (const control of await dialog.locator('input,select').all()) {
      await control.focus();
      const visibility = await control.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const header = el.closest('dialog').querySelector('.dialog-title').getBoundingClientRect();
        const footer = el.closest('dialog').querySelector('.dialog-footer').getBoundingClientRect();
        return {
          id: el.id,
          top: rect.top,
          bottom: rect.bottom,
          headerBottom: header.bottom,
          footerTop: footer.top,
          visible: rect.top >= header.bottom - 1 && rect.bottom <= footer.top + 1,
        };
      });
      expect(visibility, JSON.stringify(visibility)).toMatchObject({ visible: true });
    }
    await audit('small-screen user dialog');
    await capture('user-dialog-320');
    await page.getByRole('button', { name: 'Tutup dialog' }).click();
    pass('Small dialog scrolling keeps focused fields clear of header and actions.');
    await page.goto('/tickets?status=OPEN');
    expect(
      await page.locator('.filter-group select').evaluateAll((controls) =>
        controls.every((el) => {
          const context = document.createElement('canvas').getContext('2d');
          const style = getComputedStyle(el);
          context.font = style.font;
          return (
            context.measureText(el.selectedOptions[0].text).width <=
            el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 1
          );
        }),
      ),
    ).toBe(true);
    await page.getByRole('button', { name: 'Filter lainnya', exact: true }).click();
    await expect(page.getByLabel('Dibuat dari tanggal', { exact: true })).toBeVisible();
    await audit('small-screen expanded filters');
    await page.getByRole('button', { name: 'Filter lainnya', exact: true }).click();
    await page
      .getByRole('combobox', { name: 'Tampilan tiket', exact: true })
      .selectOption('kanban');
    await expect(page).toHaveURL(/status=OPEN&view=kanban/);
    await expect(page.getByRole('region', { name: 'Papan Kanban tiket' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Tampilan tiket', exact: true }).selectOption('list');
    await expect(page).toHaveURL(/\/tickets\?status=OPEN$/);
    await page.getByRole('button', { name: 'Notifikasi', exact: true }).click();
    await audit('small-screen notification popup');
    await capture('notifications-320');
    await page.keyboard.press('Escape');
    pass('Mobile view picker preserves filters and notification panel stays in viewport.');
    await page.goto(`/tickets/${ticket.id}`);
    await page.getByRole('link', { name: 'Penanganan', exact: true }).click();
    await expect(page.locator('#ticket-properties')).toBeInViewport();
    pass('Mobile detail links directly to existing handling controls.');
    await page.goto('/admin/groups');
    await page.getByRole('button', { name: 'Buat Grup', exact: true }).click();
    await expect(page.locator('.validation-summary')).toBeFocused();
    await page.locator('.validation-summary a').last().click();
    await expect(page.locator('#group-members')).toBeFocused();
    pass('Group form errors link to the name and member selection.');
    for (const email of ['support1@example.com', 'employee1@example.com']) {
      const auth = await login(server.base, email, server.env.SEED_PASSWORD);
      const roleContext = await browser.newContext({
        baseURL,
        viewport: { width: 390, height: 900 },
      });
      const split = auth.cookie.indexOf('=');
      await roleContext.addCookies([
        { name: auth.cookie.slice(0, split), value: auth.cookie.slice(split + 1), url: baseURL },
      ]);
      const rolePage = await roleContext.newPage();
      rolePage.on('pageerror', (error) => errors.push(error.message));
      await rolePage.goto(email.startsWith('support') ? '/team' : '/my-tickets');
      await expect(rolePage.locator('main h1')).toBeVisible();
      await expect(rolePage.locator('main .loading')).toHaveCount(0);
      await audit(`role-${auth.user.role}`, rolePage);
      await roleContext.close();
    }
    pass('Support team and employee portal remain accessible under their actual roles.');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tickets?view=kanban');
    await expect(page.locator('main h1')).toBeVisible();
    await page.setViewportSize({ width: 768, height: 390 });
    await audit('landscape reduced motion');
    pass('Landscape and reduced motion keep content accessible.');
    expect(errors).toEqual([]);
    pass('No browser runtime errors.');
    await writeFile(
      `test-results/ui-polish${interactionsOnly ? '-interactions' : ''}-report.json`,
      JSON.stringify({ checks, contrast, errors }, null, 2),
    );
  }
} finally {
  await context.close();
  await browser.close();
  vite.kill('SIGTERM');
  await server.close();
}
