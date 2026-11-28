import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import https from 'node:https';
import http from 'node:http';
import { chromium, request as playwrightRequest } from '@playwright/test';

// All projects, credentials and volumes belong to this disposable recovery test.
const work = await mkdtemp(join(tmpdir(), 'lapor-recovery-'));
const project = `lapor-recovery-${Date.now()}`;
const projects = [project, `${project}-restored`];
const checks = [];
let upstream, browser, client;
let loadMetrics;
const password = randomBytes(24).toString('base64url');
function command(binary, args, input) {
  const result = spawnSync(binary, args, { input, maxBuffer: 30 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${binary} ${args.slice(0, 2).join(' ')} failed:\n${result.stdout?.toString().slice(-8000)}\n${result.stderr?.toString().slice(-4000)}`);
  return result.stdout;
}
const pass = message => { checks.push(message); console.log(`PASS ${checks.length}: ${message}`); };
const compose = (name, args, input) => command('docker', ['compose', '--project-directory', process.cwd(), '--env-file', join(work, 'env'), '-p', name, '-f', resolve('docker-compose.yml'), '-f', resolve('docker-compose.prod.yml'), '-f', join(work, name === project ? 'source.yml' : 'restore.yml'), ...args], input);
const proxy = https.createServer({}, (incoming, outgoing) => {
  const target = http.request({ hostname: '127.0.0.1', port: upstream, path: incoming.url, method: incoming.method, headers: { ...incoming.headers, 'x-forwarded-for': incoming.socket.remoteAddress, 'x-forwarded-proto': 'https' } }, result => {
    outgoing.writeHead(result.statusCode, result.headers); result.pipe(outgoing);
  });
  target.on('error', () => { outgoing.writeHead(502); outgoing.end(); });
  incoming.pipe(target);
});
try {
  command('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(work, 'key.pem'), '-out', join(work, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost']);
  proxy.setSecureContext({ key: await readFile(join(work, 'key.pem')), cert: await readFile(join(work, 'cert.pem')) });
  await new Promise(done => proxy.listen(0, '127.0.0.1', done));
  const origin = `https://localhost:${proxy.address().port}`;
  await writeFile(join(work, 'env'), `POSTGRES_PASSWORD=${randomBytes(24).toString('hex')}\nSESSION_SECRET=${randomBytes(32).toString('hex')}\nFRONTEND_URL=${origin}\nTRUST_PROXY_HOPS=2\nDEMO_MODE=false\n`, { mode: 0o600 });
  const ports = '    ports: !override\n      - "127.0.0.1::80"\n';
  await writeFile(join(work, 'source.yml'), `services:\n  frontend:\n${ports}`);
  await writeFile(join(work, 'restore.yml'), `services:\n  backend:\n    image: ${project}-backend\n  frontend:\n    image: ${project}-frontend\n${ports}`);
  compose(project, ['up', '-d', '--build', '--wait', '--wait-timeout', '180']);
  const portOf = name => Number(compose(name, ['port', 'frontend', '80']).toString().trim().split(':').at(-1));
  upstream = portOf(project);
  const indexResponse = await fetch(`http://127.0.0.1:${upstream}/`);
  assert.equal(indexResponse.status, 200);
  assert.match(indexResponse.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
  assert.equal(indexResponse.headers.get('referrer-policy'), 'same-origin');
  client = await playwrightRequest.newContext({ baseURL: origin + '/api/v1', ignoreHTTPSErrors: true });
  assert.equal((await client.get(origin + '/api/v1/health')).status(), 200);
  pass('Clean Docker images start in production mode behind a local HTTPS proxy.');
  compose(project, ['exec', '-T', 'backend', 'node', 'dist/src/commands/bootstrap-admin.js'], JSON.stringify({ name: 'Recovery Admin', email: 'recovery@example.test', password }));
  const loginResponse = await client.post(origin + '/api/v1/auth/login', { data: { email: 'recovery@example.test', password } });
  assert.equal(loginResponse.status(), 200);
  const auth = (await loginResponse.json()).data;
  const cookies = (await client.storageState()).cookies;
  assert(cookies.some(cookie => cookie.secure && cookie.httpOnly && cookie.sameSite === 'Strict'));
  const mutation = (method, path, data) => client.fetch(origin + '/api/v1' + path, { method, data, headers: { 'x-csrf-token': auth.csrfToken } });
  const csrfFailure = await client.post(origin + '/api/v1/categories', { data: { name: 'No CSRF' } });
  assert.equal(csrfFailure.status(), 403);
  const category = await mutation('POST', '/categories', { name: 'Recovery evidence' });
  assert.equal(category.status(), 201); const categoryId = (await category.json()).data.id;
  const ticket = await mutation('POST', '/tickets', { subject: 'Recovery DB and private image', description: 'Production smoke test of real persistent storage.', category_id: categoryId });
  assert.equal(ticket.status(), 201); const saved = (await ticket.json()).data;
  const require = createRequire(resolve('apps/backend/package.json'));
  const png = await require('sharp')({ create: { width: 80, height: 40, channels: 3, background: '#2255cc' } }).png().toBuffer();
  const comment = await client.post(origin + `/api/v1/tickets/${saved.id}/comments`, { headers: { 'x-csrf-token': auth.csrfToken }, multipart: { body: 'Image survives full recovery.', images: { name: 'recovery.png', mimeType: 'image/png', buffer: png } } });
  assert.equal(comment.status(), 201); const reply = (await comment.json()).data;
  const imageUrl = origin + `/api/v1/tickets/${saved.id}/comments/${reply.id}/images/${reply.attachments[0].id}`;
  const original = await client.get(imageUrl); assert.equal(original.status(), 200);
  const digest = data => createHash('sha256').update(data).digest('hex');
  const imageHash = digest(await original.body());
  assert.equal(original.headers()['cache-control'], 'private, no-store');
  pass('Secure session, CSRF protection, ticket, comment and private image work through HTTPS.');
  for (const [role, dashboardStatus, reportStatus, ticketStatus] of [
    ['IT_SUPPORT', 200, 200, 200],
    ['EMPLOYEE', 403, 403, 404],
  ]) {
    const email = `recovery-${role.toLowerCase().replace('_', '-')}@example.test`;
    assert.equal((await mutation('POST', '/users', { name: `Recovery ${role}`, email, password, role })).status(), 201);
    const roleClient = await playwrightRequest.newContext({ ignoreHTTPSErrors: true });
    try {
      assert.equal((await roleClient.post(origin + '/api/v1/auth/login', { data: { email, password } })).status(), 200);
      assert.equal((await roleClient.get(origin + '/api/v1/dashboard/summary')).status(), dashboardStatus);
      const today = new Date().toISOString().slice(0, 10);
      assert.equal((await roleClient.get(origin + `/api/v1/reports/weekly?from=${today}&to=${today}`)).status(), reportStatus);
      assert.equal((await roleClient.get(origin + `/api/v1/tickets/${saved.id}`)).status(), ticketStatus);
      assert.equal((await roleClient.get(origin + '/api/v1/tasks')).status(), 200);
    } finally {
      await roleClient.dispose();
    }
  }
  pass('Employee and IT Support sessions enforce their production ticket, reporting and Tasks permissions.');
  const stranger = await playwrightRequest.newContext({ ignoreHTTPSErrors: true });
  assert.equal((await stranger.get(imageUrl)).status(), 401); await stranger.dispose();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, storageState: await client.storageState() });
  const page = await context.newPage(); await page.goto(origin + `/tickets/${saved.id}`);
  await page.getByRole('heading', { name: /Recovery DB and private image/ }).waitFor();
  await page.locator('.comment-gallery img').first().waitFor();
  loadMetrics = await page.evaluate(() => ({
    domContentLoadedMs: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,
    scripts: performance.getEntriesByType('resource').filter(entry => entry.name.includes('/assets/') && entry.name.endsWith('.js')).map(entry => ({ file: new URL(entry.name).pathname.split('/').at(-1), encodedBytes: entry.encodedBodySize, durationMs: entry.duration })),
  }));
  assert(loadMetrics.scripts.length > 1);
  assert(!loadMetrics.scripts.some(script => /^(dashboard|reports|users|tickets)-/.test(script.file)));
  await mkdir('test-results/screenshots', { recursive: true });
  await page.screenshot({ path: 'test-results/screenshots/docker-production-https.png', fullPage: true });
  pass('Built frontend opens the actual ticket and image in Chrome over HTTPS.');
  compose(project, ['restart', 'backend']);
  for (let i = 0; i < 120; i++) {
    try { if ((await client.get(origin + '/api/v1/health')).ok()) break; } catch {}
    await new Promise(done => setTimeout(done, 250));
  }
  assert.equal((await client.get(origin + '/api/v1/auth/me')).status(), 200);
  assert.equal(digest(await (await client.get(imageUrl)).body()), imageHash);
  pass('Container restart preserves session, conversation and image bytes.');
  // Stop writes while copying both stores so the recovery point is consistent.
  compose(project, ['stop', 'frontend', 'backend']);
  const countsQuery = 'SELECT (SELECT count(*) FROM tickets), (SELECT count(*) FROM comments), (SELECT count(*) FROM comment_attachments), (SELECT count(*) FROM ticket_activities), (SELECT count(*) FROM audit_logs)';
  const counts = name => compose(name, ['exec', '-T', 'postgres', 'psql', '-U', 'lapor_ya', '-d', 'lapor_ya', '-Atc', countsQuery]).toString().trim();
  const originalCounts = counts(project);
  const dump = compose(project, ['exec', '-T', 'postgres', 'pg_dump', '-U', 'lapor_ya', '-d', 'lapor_ya', '-Fc']);
  const archive = compose(project, ['run', '--rm', '--no-deps', '-T', 'backend', 'tar', '-cf', '-', '-C', '/app/var/comment-images', '.']);
  compose(projects[1], ['up', '-d', '--no-build', '--wait', '--wait-timeout', '120', 'postgres']);
  compose(projects[1], ['exec', '-T', 'postgres', 'pg_restore', '-U', 'lapor_ya', '-d', 'lapor_ya', '--no-owner'], dump);
  compose(projects[1], ['run', '--rm', '--no-deps', '-T', 'backend', 'tar', '-xf', '-', '-C', '/app/var/comment-images'], archive);
  compose(projects[1], ['up', '-d', '--no-build', '--wait', '--wait-timeout', '180']);
  upstream = portOf(projects[1]);
  assert.equal(counts(projects[1]), originalCounts);
  assert.equal((await client.get(origin + '/api/v1/auth/me')).status(), 200);
  const restoredComments = await (await client.get(origin + `/api/v1/tickets/${saved.id}/comments`)).json();
  assert.equal(restoredComments.data[0].id, reply.id);
  const restoredImage = await client.get(imageUrl); assert.equal(restoredImage.status(), 200);
  assert.equal(digest(await restoredImage.body()), imageHash);
  const nextTicket = await mutation('POST', '/tickets', { subject: 'New ticket after restore', description: 'Sequence and write path work after complete recovery.', category_id: categoryId });
  assert.equal(nextTicket.status(), 201);
  assert(Number((await nextTicket.json()).data.ticketNumber.replace('HD-', '')) > Number(saved.ticketNumber.replace('HD-', '')));
  await page.reload(); await page.getByRole('heading', { name: /Recovery DB and private image/ }).waitFor();
  pass('New PostgreSQL and media volumes restore matching metadata, image hash, session and ticket sequence.');
  const migrations = Number(compose(projects[1], ['exec', '-T', 'postgres', 'psql', '-U', 'lapor_ya', '-d', 'lapor_ya', '-Atc', 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL']).toString().trim());
  assert(migrations > 0);
  await writeFile('test-results/docker-report.json', JSON.stringify({ date: new Date().toISOString(), checks, imageHash, migrations, independentVolumes: true, rowCounts: originalCounts, loadMetrics, secureCookie: true, externalProductionDomain: 'not tested' }, null, 2));
} finally {
  await browser?.close(); await client?.dispose();
  await new Promise(done => proxy.close(done));
  for (const name of projects.reverse()) {
    try { compose(name, ['down', '--volumes', '--remove-orphans']); } catch (error) { console.error(error.message); }
  }
  await rm(work, { recursive: true, force: true });
}
