import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { mkdtemp, cp, readdir, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { Pool } = require('../apps/backend/node_modules/pg');
assert(process.env.DATABASE_URL, 'Use a disposable test PostgreSQL cluster.');
const url = new URL(process.env.DATABASE_URL); url.pathname = '/postgres';
const admin = new Pool({ connectionString: url.toString() });
const name = `lapor_upgrade_${randomUUID().replaceAll('-', '')}`;
url.pathname = `/${name}`;
const db = new Pool({ connectionString: url.toString() });
const work = await mkdtemp(join(tmpdir(), 'lapor-upgrade-'));
const lastLegacyMigration = '20261015000005_workspace_sla';
const tasksMigration = '20261117000000_personal_tasks';
const originalChatMigration = '20261125000002_workspace_chat';
const migrationsDir = 'apps/backend/prisma/migrations';
let created = false;
const migrate = schema => {
  const result = spawnSync(process.execPath, ['apps/backend/node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema', schema], { env: { ...process.env, DATABASE_URL: url.toString() }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
};
try {
  await admin.query(`CREATE DATABASE "${name}"`); created = true;
  await cp('apps/backend/prisma/schema.prisma', join(work, 'schema.prisma'));
  await mkdir(join(work, 'migrations'));
  const migrationNames = (await readdir(migrationsDir, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  assert(migrationNames.includes(lastLegacyMigration));
  assert(migrationNames.includes(tasksMigration));
  for (const entry of ['migration_lock.toml', ...migrationNames.filter(name => name <= lastLegacyMigration)]) {
    await cp(join(migrationsDir, entry), join(work, 'migrations', entry), { recursive: true });
  }
  migrate(join(work, 'schema.prisma'));
  assert.equal((await db.query("SELECT to_regclass('personal_tasks') AS tasks")).rows[0].tasks, null);
  const [user, category, ticket, comment] = Array.from({ length: 4 }, () => randomUUID());
  await db.query("INSERT INTO users(id,name,email,password_hash,role,updated_at) VALUES($1,'Legacy Support','legacy@example.test','not-a-login-hash','IT_SUPPORT',now())", [user]);
  await db.query("INSERT INTO sessions(sid,sess,expire) VALUES('legacy-fixture',$1,now() + interval '8 hours')", [JSON.stringify({ user: { id: user } })]);
  await db.query("INSERT INTO categories(id,name,updated_at) VALUES($1,'Legacy category',now())", [category]);
  await db.query("INSERT INTO tickets(id,ticket_number,subject,description,requester_id,category_id,updated_at) VALUES($1,'HD-1001','Existing ticket','Existing description',$2,$3,now())", [ticket, user, category]);
  await db.query("INSERT INTO comments(id,body,ticket_id,author_id) VALUES($1,'Existing public reply',$2,$3)", [comment, ticket, user]);
  await db.query("INSERT INTO ticket_activities(id,ticket_id,actor_id,action,field_name,new_value) VALUES($1,$2,$3,'LINKED','related_ticket','HD-1002')", [randomUUID(), ticket, user]);
  await db.query("UPDATE tickets SET created_at='2026-01-01', priority='LOW' WHERE id=$1", [ticket]);
  await db.query(`INSERT INTO ticket_activities(id,ticket_id,actor_id,action,field_name,old_value,new_value,created_at) VALUES
    ($1,$4,$5,'UPDATED','status','IN_PROGRESS','RESOLVED','2026-01-03'),
    ($2,$4,$5,'UPDATED','priority','HIGH','LOW','2026-01-04'),
    ($3,$4,$5,'UPDATED','status','IN_PROGRESS','RESOLVED','2026-02-03')`,
    [randomUUID(), randomUUID(), randomUUID(), ticket, user]);
  await db.query(`INSERT INTO notifications (id,recipient_id,ticket_id,kind,title,message)
    VALUES ($1,$3,$4,'TICKET_UPDATED','HD-1001: tiket terkait ditambahkan','HD-1002'),
           ($2,$3,$4,'TICKET_UPDATED','Other update','HD-1002')`, [randomUUID(), randomUUID(), user, ticket]);
  for (const entry of migrationNames.filter(name => name > lastLegacyMigration && name <= originalChatMigration)) {
    await cp(join(migrationsDir, entry), join(work, 'migrations', entry), { recursive: true });
  }
  migrate(join(work, 'schema.prisma'));
  const [other, group, direct, message] = Array.from({ length: 4 }, () => randomUUID());
  await db.query("INSERT INTO users(id,name,email,role,updated_at) VALUES($1,'History member','history@example.test','EMPLOYEE',now())", [other]);
  await db.query("INSERT INTO chat_threads(id,title,direct_key,message_count,updated_at) VALUES ($1,'Legacy group',NULL,1,now()),($2,NULL,$3,0,now())", [group, direct, [user, other].sort().join(':')]);
  await db.query('INSERT INTO chat_members(thread_id,user_id) VALUES ($1,$3),($1,$4),($2,$3),($2,$4)', [group, direct, user, other]);
  await db.query("INSERT INTO chat_messages(id,thread_id,author_id,client_id,sequence,body) VALUES ($1,$2,$3,$4,1,'Existing group message')", [message, group, user, randomUUID()]);
  migrate(resolve('apps/backend/prisma/schema.prisma'));
  assert.deepEqual((await db.query('SELECT owner_id,deleted_at FROM chat_threads WHERE id=$1', [group])).rows[0], { owner_id: user, deleted_at: null });
  assert.equal((await db.query('SELECT owner_id FROM chat_threads WHERE id=$1', [direct])).rows[0].owner_id, null);
  assert.deepEqual((await db.query('SELECT joined_after_sequence,archived_at FROM chat_members WHERE thread_id=$1 AND user_id=$2', [group, other])).rows[0], { joined_after_sequence: 0, archived_at: null });
  assert.deepEqual((await db.query('SELECT body,edited_at,deleted_at FROM chat_messages WHERE id=$1', [message])).rows[0], { body: 'Existing group message', edited_at: null, deleted_at: null });
  const preserved = (await db.query('SELECT t.subject,t.client_request_id,t.request_fingerprint,c.body,c.author_role_at_creation FROM tickets t JOIN comments c ON c.ticket_id=t.id WHERE t.id=$1 AND c.id=$2', [ticket, comment])).rows[0];
  assert.deepEqual(preserved, { subject: 'Existing ticket', client_request_id: null, request_fingerprint: null, body: 'Existing public reply', author_role_at_creation: null });
  assert.equal((await db.query('SELECT auth_version FROM users WHERE id=$1', [user])).rows[0].auth_version, 0);
  assert.deepEqual((await db.query('SELECT password_hash, email_verified, image FROM users WHERE id=$1', [user])).rows[0], {
    password_hash: 'not-a-login-hash', email_verified: false, image: null,
  });
  assert.equal((await db.query("SELECT COUNT(*)::int AS count FROM sessions WHERE sid='legacy-fixture'")).rows[0].count, 0);
  assert.equal((await db.query("SELECT to_regclass('auth_sessions') AS sessions")).rows[0].sessions, 'auth_sessions');
  assert.deepEqual((await db.query("SELECT action,new_value FROM ticket_activities WHERE ticket_id=$1 AND action='LINKED'", [ticket])).rows, [{ action: 'LINKED', new_value: null }]);
  assert.deepEqual((await db.query('SELECT resolved_at::date::text, priority FROM ticket_resolutions WHERE ticket_id=$1', [ticket])).rows, [
    { resolved_at: '2026-01-03', priority: 'HIGH' },
  ]);
  assert.deepEqual((await db.query('SELECT message FROM notifications WHERE ticket_id=$1 ORDER BY title', [ticket])).rows.map(row => row.message), [
    'Buka bagian Tiket terkait untuk melihat daftar yang bisa Anda akses.',
    'HD-1002',
  ]);
  assert.equal((await db.query("SELECT to_regclass('personal_tasks') AS tasks")).rows[0].tasks, 'personal_tasks');
  const indexes = (await db.query("SELECT indexdef FROM pg_indexes WHERE tablename = 'personal_tasks'")).rows;
  assert(indexes.some(({ indexdef }) => indexdef.includes('UNIQUE') && indexdef.includes('timer_started_at IS NOT NULL')), 'Partial index protects the single active timer.');
  migrate(resolve('apps/backend/prisma/schema.prisma'));
  const applied = await db.query('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name');
  assert.deepEqual(applied.rows.map(row => row.migration_name), migrationNames);
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/migration-upgrade-report.json', JSON.stringify({ date: new Date().toISOString(), checks: ['Upgrade preserves ticket/comment data and leaves unknown historic roles null.', 'Existing users receive an auth version and only historical counterpart copies are redacted.', 'First historical resolution and its priority are recovered from activity.', 'A pre-Tasks database gains the Tasks table and the single-timer constraint.', 'Better Auth preserves existing password hashes and invalidates legacy sessions.', 'An existing chat group receives an owner and preserves its history and memberships.', 'Repeated migrate deploy applies every named migration exactly once.'] }, null, 2));
  console.log('Migration upgrade: 7 checks passed.');
} finally {
  await db.end();
  if (created) await admin.query(`DROP DATABASE "${name}"`);
  await admin.end(); await rm(work, { recursive: true, force: true });
}
