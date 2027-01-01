'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHealthApp } = require('../server/health');

test('health readiness reports 503 before ready and 200 after', async () => {
  let ready = false;
  const app = createHealthApp({
    getStatus: () => ({ uptime: 1.234, wa: 'offline' }),
    ready: () => ready,
  });

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    let res = await fetch(`${base}/health/ready`);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { ready: false });

    res = await fetch(`${base}/health`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.ready, false);
    assert.equal(body.wa, 'offline');

    ready = true;
    res = await fetch(`${base}/health/ready`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ready: true });

    res = await fetch(`${base}/health/live`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).live, true);

    res = await fetch(`${base}/nope`);
    assert.equal(res.status, 404);
  } finally {
    server.close();
  }
});
