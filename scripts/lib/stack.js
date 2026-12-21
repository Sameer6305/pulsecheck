/**
 * Starts and stops the local PulseCheck stack for the screenshot and demo scripts:
 * MongoDB (docker compose), the demo target, the API and the built client (vite preview).
 */
const { spawn, execFileSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const API_URL = 'http://localhost:4000';
const APP_URL = 'http://localhost:4173';
const TARGET_URL = 'http://localhost:4100';

const children = [];

function log(message) {
  process.stdout.write(`[stack] ${message}\n`);
}

function run(command, args, options = {}) {
  execFileSync(command, args, { cwd: ROOT, stdio: 'inherit', ...options });
}

function start(name, command, args, { cwd = ROOT, env = {} } = {}) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const collect = (chunk) => {
    output += chunk;
    if (output.length > 20000) output = output.slice(-20000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('exit', (code) => {
    if (code && !child.stopping) log(`${name} exited with code ${code}\n${output}`);
  });
  children.push({ name, child });
  return child;
}

async function waitFor(url, label, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${label} did not become ready at ${url}`);
}

async function startStack({ seed = true, scheduler = false, build = true } = {}) {
  log('Starting MongoDB (docker compose)…');
  run('docker', ['compose', 'up', '-d', '--wait', 'mongo']);

  if (seed) {
    log('Seeding demo data…');
    run('npm', ['--prefix', 'server', 'run', 'seed', '--silent']);
  }

  if (build) {
    log('Building the client…');
    run('npm', ['--prefix', 'client', 'run', 'build', '--silent']);
  }

  log('Starting demo target, API and client preview…');
  start('demo-target', process.execPath, ['scripts/demo-target.js']);
  start('api', process.execPath, ['server/src/server.js'], {
    env: { ENABLE_SCHEDULER: scheduler ? 'true' : 'false', NODE_ENV: 'development' },
  });
  start(
    'client',
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'],
    { cwd: path.join(ROOT, 'client') },
  );

  await waitFor(`${TARGET_URL}/health`, 'demo target');
  await waitFor(`${API_URL}/api/health`, 'API');
  await waitFor(APP_URL, 'client');
  log('Stack is up.');
}

async function stopStack() {
  for (const { child } of children.reverse()) {
    child.stopping = true;
    child.kill('SIGINT');
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
  log('Stack stopped (MongoDB container left running).');
}

module.exports = { ROOT, API_URL, APP_URL, TARGET_URL, startStack, stopStack, log };
