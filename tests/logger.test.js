'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLogger, redact } = require('../core/logger');
const { withErrorBoundary } = require('../core/errorHandler');

function captureStream() {
  const lines = { log: [], warn: [], error: [] };
  return {
    lines,
    log: (line) => lines.log.push(line),
    warn: (line) => lines.warn.push(line),
    error: (line) => lines.error.push(line),
  };
}

test('logger emits JSON and redacts secret metadata', () => {
  const stream = captureStream();
  const logger = createLogger('info', stream);
  logger.info('started', { port: 3000, password: 'hunter2', apiKey: 'abc' });

  assert.equal(stream.lines.log.length, 1);
  const entry = JSON.parse(stream.lines.log[0]);
  assert.equal(entry.level, 'info');
  assert.equal(entry.meta.port, 3000);
  assert.equal(entry.meta.password, '[redacted]');
  assert.equal(entry.meta.apiKey, '[redacted]');
});

test('logger filters levels', () => {
  const stream = captureStream();
  const logger = createLogger('warn', stream);
  logger.info('should not appear');
  logger.warn('should appear');
  assert.equal(stream.lines.log.length, 0);
  assert.equal(stream.lines.warn.length, 1);
});

test('redact handles arrays and nested objects', () => {
  assert.deepEqual(redact({ a: [{ clientSecret: 'x' }] }), { a: [{ clientSecret: '[redacted]' }] });
});

test('error boundary catches, logs, and returns fallback', async () => {
  const stream = captureStream();
  const logger = createLogger('info', stream);
  const fn = withErrorBoundary('test', async () => { throw new Error('boom'); }, logger, 'fallback');
  assert.equal(await fn(), 'fallback');
  assert.equal(stream.lines.error.length, 1);
  assert.match(stream.lines.error[0], /boom/);
});
