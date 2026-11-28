import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
if (!existsSync('.env.local'))
  throw new Error('Siapkan .env.local mengikuti README.md sebelum menjalankan aplikasi.');
const processes = [
  spawn('npm', ['run', 'start:dev'], { cwd: 'apps/backend', stdio: 'inherit' }),
  spawn('npm', ['run', 'dev'], { cwd: 'apps/frontend', stdio: 'inherit' }),
];
const stop = () => {
  for (const child of processes) child.kill('SIGTERM');
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of processes)
  child.on('exit', (code) => {
    if (code) {
      stop();
      process.exitCode = code;
    }
  });
