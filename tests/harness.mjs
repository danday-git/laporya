import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url);
const { Pool } = require('../apps/backend/node_modules/pg');
export async function testServer({ publicDemo = false } = {}) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL wajib diisi untuk pengujian.');
  const url = new URL(process.env.DATABASE_URL);
  const database = `lapor_ya_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
  const attachmentStorage = await mkdtemp(resolve(tmpdir(), 'lapor-ya-media-test-'));
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = new Pool({ connectionString: adminUrl.toString() });
  url.pathname = `/${database}`;
  const env = {
    ...process.env,
    DATABASE_URL: url.toString(),
    SESSION_SECRET: randomBytes(32).toString('hex'),
    SEED_PASSWORD: randomBytes(20).toString('base64url'),
    PORT: process.env.TEST_API_PORT || '3001',
    NODE_ENV: 'test',
    FRONTEND_URL: 'http://localhost:5174',
    // The public demo keeps DEMO_MODE off; it has its own flag and guard.
    DEMO_MODE: publicDemo ? 'false' : 'true',
    ...(publicDemo ? { PUBLIC_DEMO: 'true', DEMO_RESET: 'true' } : {}),
    ATTACHMENT_STORAGE_DIR: attachmentStorage,
  };
  const db = new Pool({ connectionString: url.toString() });
  const base = `http://127.0.0.1:${env.PORT}/api/v1`;
  let child;
  let log = '';
  let created = false;
  async function start() {
    log = '';
    const coverage = process.env.BACKEND_V8_COVERAGE ?? process.env.NODE_V8_COVERAGE;
    const args = coverage
      ? ['--import', resolve('tests/coverage-hook.mjs'), 'dist/src/main.js']
      : ['dist/src/main.js'];
    child = spawn(process.execPath, args, {
      cwd: resolve('apps/backend'), env: { ...env, ...(coverage ? { NODE_V8_COVERAGE: coverage } : {}) }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (b) => { log += b; });
    child.stderr.on('data', (b) => { log += b; });
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) break;
      try {
        if (log.includes('Application is running on:') &&
          (await fetch(base + '/health', { signal: AbortSignal.timeout(1000) })).ok) return;
      } catch { /* Wait for the isolated server only. */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Test server gagal start: ' + log);
  }
  async function stop() {
    const processToStop = child;
    if (!processToStop || processToStop.exitCode !== null || processToStop.signalCode !== null) return;
    await new Promise((resolveExit) => {
      const timer = setTimeout(() => processToStop.kill('SIGKILL'), 3000);
      processToStop.once('exit', () => { clearTimeout(timer); resolveExit(); });
      processToStop.kill('SIGTERM');
    });
  }
  async function close() {
    try {
      await stop();
      await db.end();
      if (created) {
        await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()', [database]);
        await admin.query(`DROP DATABASE "${database}"`);
        created = false;
      }
    } finally {
      await admin.end();
      await rm(attachmentStorage, { recursive: true, force: true });
    }
  }
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    created = true;
    const migrate = spawnSync(process.execPath, [
      'apps/backend/node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema', 'apps/backend/prisma/schema.prisma',
    ], { env, encoding: 'utf8' });
    if (migrate.status !== 0) throw new Error(migrate.stderr || migrate.stdout);
    const seed = spawnSync(process.execPath, ['apps/backend/dist/prisma/seed.js'], { env, encoding: 'utf8' });
    if (seed.status !== 0) throw new Error(seed.stderr || seed.stdout);
    await start();
  } catch (error) {
    await close();
    throw error;
  }
  return {
    base, env, db, log: () => log,
    async restart() { await stop(); await start(); },
    close,
  };
}
export async function login(base, email, password) {
  const response = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`Login test gagal: ${response.status}`);
  return {
    user: body.data.user,
    cookie: response.headers.get('set-cookie').split(';')[0],
    csrf: body.data.csrfToken,
  };
}
export function browserCookie(cookie, url) {
  const separator = cookie.indexOf('=');
  return { name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url };
}
export async function request(base, auth, method, path, body, headers = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(auth ? { cookie: auth.cookie, 'x-csrf-token': auth.csrf } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}
