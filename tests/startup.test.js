'use strict';

/**
 * Process-level smoke tests: boot the real entrypoint, verify the health
 * endpoints and registry log, and verify the fail-fast guard when WhatsApp is
 * enabled without MongoDB. Then shut down gracefully.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(port, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return await res.json();
      lastError = new Error(`health returned ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw lastError || new Error('server did not become healthy');
}

async function startBot(extraEnv = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      WA_ENABLED: 'false',
      MONGODB_URI: '',
      DB_NAME: 'ikon-whatsapp-startup-test',
      LOG_LEVEL: 'info',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  const exited = new Promise((resolve) => {
    child.on('exit', (code, signal) => resolve({ code, signal }));
  });
  return { child, port, output: () => output, exited };
}

test('entrypoint boots idle, serves health, logs the registry, and shuts down cleanly', async (t) => {
  const { child, port, output, exited } = await startBot();
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  });

  const body = await waitForHealth(port);
  assert.equal(body.ready, true);
  assert.equal(body.wa, 'disabled');
  assert.equal(body.db, 'disabled');
  assert.equal(body.version, '0.1.0');

  const live = await fetch(`http://127.0.0.1:${port}/health/live`);
  assert.equal(live.status, 200);
  assert.equal((await live.json()).live, true);

  const ready = await fetch(`http://127.0.0.1:${port}/health/ready`);
  assert.equal(ready.status, 200);
  assert.equal((await ready.json()).ready, true);

  const logged = output();
  assert.match(logged, /Command registry loaded/);
  assert.match(logged, /"commands":115/);
  assert.match(logged, /"categories":15/);
  assert.match(logged, /HTTP server listening/);

  child.kill('SIGTERM');
  const { code, signal } = await exited;
  assert.equal(signal, null);
  assert.equal(code, 0);
});

test('entrypoint refuses to start WhatsApp without MongoDB instead of failing silently', async (t) => {
  const { child, output, exited } = await startBot({ WA_ENABLED: 'true', MONGODB_URI: '' });
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  });

  const { code } = await exited;
  assert.equal(code, 1);
  assert.match(output(), /MONGODB_URI is required when WA_ENABLED=true/);
});