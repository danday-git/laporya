import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { testServer } from './harness.mjs';
const require = createRequire(import.meta.url);
const { Pool } = require('../apps/backend/node_modules/pg');
test('failed startup cleans its database, pool, process and media directory', async () => {
  assert(process.env.DATABASE_URL, 'Use a disposable PostgreSQL test cluster.');
  const url = new URL(process.env.DATABASE_URL); url.pathname = '/postgres';
  const db = new Pool({ connectionString: url.toString() });
  const occupied = createServer();
  await new Promise(resolve => occupied.listen(0, resolve));
  const beforeDatabases = (await db.query("SELECT datname FROM pg_database WHERE datname LIKE 'lapor_ya_test_%'")).rows.map(r => r.datname).sort();
  const media = async () => (await readdir(tmpdir())).filter(p => p.startsWith('lapor-ya-media-test-')).sort();
  const beforeMedia = await media();
  const previousPort = process.env.TEST_API_PORT;
  process.env.TEST_API_PORT = String(occupied.address().port);
  try {
    await assert.rejects(testServer(), /Test server gagal start/);
    assert.deepEqual((await db.query("SELECT datname FROM pg_database WHERE datname LIKE 'lapor_ya_test_%'")).rows.map(r => r.datname).sort(), beforeDatabases);
    assert.deepEqual(await media(), beforeMedia);
  } finally {
    if (previousPort === undefined) delete process.env.TEST_API_PORT; else process.env.TEST_API_PORT = previousPort;
    await new Promise(resolve => occupied.close(resolve));
    await db.end();
  }
});
