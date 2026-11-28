import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { login, request, testServer, browserCookie } from '../tests/harness.mjs';

const server = await testServer();
const origin = 'http://localhost:5174';
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5174', '--strictPort'], {
  cwd: 'apps/frontend',
  env: { ...server.env, API_TARGET: server.base.replace('/api/v1', '') },
  stdio: 'ignore',
});
let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(origin, { signal: AbortSignal.timeout(500) })).ok; }
    catch { return false; }
  }, { timeout: 12000 }).toBe(true);
  const owner = await login(server.base, 'employee1@example.com', server.env.SEED_PASSWORD);
  const colleague = await login(server.base, 'employee2@example.com', server.env.SEED_PASSWORD);
  const create = async (title, fields = {}) => {
    const response = await request(server.base, owner, 'POST', '/tasks', { title, priority: 'HIGH', ...fields });
    assert.equal(response.status, 201);
    return response.body.data;
  };
  const [first, second] = [await create('QA timer one'), await create('QA timer two')];
  await create('QA WIB day one', { scheduled_start: '2028-01-01T05:00:00Z', scheduled_end: '2028-01-01T06:00:00Z' });
  await create('QA WIB day two', { scheduled_start: '2028-01-02T05:00:00Z', scheduled_end: '2028-01-02T06:00:00Z' });
  const now = Date.now();
  await create('QA due reminder', {
    scheduled_start: new Date(now + 600_000).toISOString(),
    scheduled_end: new Date(now + 3_600_000).toISOString(),
    reminder_minutes: 30,
  });
  assert.equal((await request(server.base, colleague, 'POST', `/tasks/${first.id}/timer/start`, {})).status, 404);
  const colleagueList = await request(server.base, colleague, 'GET', '/tasks');
  assert.deepEqual(colleagueList.body.data, []);
  console.log('PASS: tasks and timers are private per account.');

  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 } });
  await context.addCookies([browserCookie(owner.cookie, origin)]);
  const page = await context.newPage();
  await page.goto('/tasks');
  const taskRow = name => page.locator('.task-row').filter({ hasText: name });
  await expect(taskRow('QA due reminder')).toContainText('Perlu diingat');
  await expect(page.getByRole('status').filter({ hasText: 'QA due reminder' })).toBeVisible();
  const add = page.getByRole('button', { name: 'Tambah task' });
  await add.click();
  await expect(page.getByRole('textbox', { name: /Judul task/ })).toBeFocused();
  await mkdir('test-results/screenshots', { recursive: true });
  await page.screenshot({ path: 'test-results/screenshots/tasks-form-390.png', fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(add).toBeFocused();
  console.log('PASS: reminders render and announce; new-task form returns keyboard focus on cancel.');

  await taskRow('QA timer one').getByRole('button', { name: 'Mulai' }).click();
  await expect(taskRow('QA timer one').getByRole('button', { name: 'Jeda' })).toBeVisible();
  await page.reload();
  await expect(taskRow('QA timer one').getByRole('button', { name: 'Jeda' })).toBeVisible();
  await taskRow('QA timer two').getByRole('button', { name: 'Mulai' }).click();
  await page.getByRole('button', { name: 'Jeda dan mulai' }).click();
  await expect(taskRow('QA timer two').getByRole('button', { name: 'Jeda' })).toBeVisible();
  await expect(taskRow('QA timer one').getByRole('button', { name: 'Mulai' })).toBeVisible();
  assert.equal((await request(server.base, owner, 'GET', '/tasks')).body.activeTimer.id, second.id);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/screenshots/tasks-timer-1440.png', fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  console.log('PASS: timer survives reload and switching pauses the prior timer.');

  await page.clock.install({ time: new Date('2028-01-01T16:59:40Z') });
  await page.reload();
  await page.getByRole('button', { name: 'Hari ini' }).click();
  await expect(taskRow('QA WIB day one')).toBeVisible();
  await expect(taskRow('QA WIB day two')).toHaveCount(0);
  await page.clock.fastForward(35_000);
  await expect(taskRow('QA WIB day two')).toBeVisible();
  await expect(taskRow('QA WIB day one')).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh CSV' }).click(),
  ]);
  const csv = await readFile(await download.path(), 'utf8');
  assert(csv.includes('QA WIB day two') && !csv.includes('QA WIB day one'));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log('PASS: the date preset and CSV follow the next WIB day without reload; mobile layout fits.');
} finally {
  await browser?.close();
  vite.kill();
  await server.close();
}
