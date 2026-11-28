import { spawnSync } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
const directory = resolve('apps/backend/.coverage/raw');
await rm(directory, { recursive: true, force: true });
await mkdir(directory, { recursive: true });
for (const script of ['integration', 'audit-regression', 'comment-media-checks', 'followup-checks', 'user-crud-checks', 'tasks-checks']) {
  const result = spawnSync(process.execPath, [`scripts/${script}.mjs`], {
    env: { ...process.env, BACKEND_V8_COVERAGE: directory }, stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const report = spawnSync(process.execPath, ['node_modules/c8/bin/c8.js', 'report'], {
  cwd: resolve('apps/backend'),
  stdio: 'inherit',
});
process.exitCode = report.status ?? 1;
