import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text());
});
await mkdir('docs/screenshots', { recursive: true });
try {
  await page.goto('http://localhost:5173/login');
  await page.getByLabel('Email', { exact: true }).fill('admin@example.com');
  await page
    .getByLabel('Kata sandi', { exact: true })
    .fill(process.env.ADMIN_TRIAL_PASSWORD || process.env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await page.getByRole('heading', { name: 'Ringkasan', exact: true }).waitFor();
  await page.screenshot({ path: 'docs/screenshots/overview-desktop.png', fullPage: true });
  for (const [route, name, heading] of [
    ['/tickets', 'tickets-desktop', 'Semua Tiket'],
    ['/tickets/new', 'create-desktop', 'Buat Tiket'],
    ['/my-tickets', 'mine-desktop', 'Tiket Saya'],
    ['/admin/users', 'users-desktop', 'Tim & Pengguna'],
    ['/admin/categories', 'categories-desktop', 'Kategori Layanan'],
    ['/settings', 'settings-desktop', 'Pengaturan Akun'],
  ]) {
    await page.goto('http://localhost:5173' + route);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: true });
  }
  await page.goto('http://localhost:5173/tickets');
  await page.locator('.ticket-number').first().click();
  await page.getByRole('heading', { name: 'Detail Tiket', exact: true }).waitFor();
  await page.screenshot({ path: 'docs/screenshots/detail-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://localhost:5173/tickets');
  await page.getByRole('heading', { name: 'Semua Tiket', exact: true }).waitFor();
  await page.screenshot({ path: 'docs/screenshots/tickets-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Buka navigasi' }).click();
  await page.getByRole('button', { name: 'Tutup navigasi' }).click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  console.log(JSON.stringify({ screenshots: 9, pageErrors: errors, mobileOverflow: overflow }));
} finally {
  await browser.close();
}
