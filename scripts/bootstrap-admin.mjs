import { spawn } from 'node:child_process';
const { BOOTSTRAP_NAME: name, BOOTSTRAP_EMAIL: email, BOOTSTRAP_PASSWORD: password } = process.env;
if (!name || !email || !password)
  throw new Error('Isi BOOTSTRAP_NAME, BOOTSTRAP_EMAIL, BOOTSTRAP_PASSWORD di file env privat.');
const docker = process.argv.includes('--docker');
const child = docker
  ? spawn(
      'docker',
      [
        'compose',
        '-p',
        process.env.COMPOSE_PROJECT || 'lapor-ya',
        '--env-file',
        process.env.COMPOSE_ENV_FILE || '.env.prod',
        'exec',
        '-T',
        'backend',
        'node',
        'dist/src/commands/bootstrap-admin.js',
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    )
  : spawn(process.execPath, ['apps/backend/dist/src/commands/bootstrap-admin.js'], {
      stdio: ['pipe', 'inherit', 'inherit'],
    });
child.stdin.end(JSON.stringify({ name, email, password }));
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
