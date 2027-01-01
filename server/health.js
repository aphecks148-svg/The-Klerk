'use strict';

const express = require('express');

/**
 * Express health/status endpoints.
 *
 * /health/live proves the process is alive. /health and /health/ready include
 * dependency/connection state; readiness is 503 until the WhatsApp connection
 * is online (or WA_ENABLED=false and the process is intentionally idle).
 */
function createHealthApp({ getStatus = () => ({}), ready = () => false } = {}) {
  const app = express();
  app.use(express.json());

  app.get('/health/live', (req, res) => {
    res.json({ status: 'ok', live: true });
  });

  app.get('/health', (req, res) => {
    const isReady = Boolean(ready());
    const status = getStatus();
    res.status(isReady ? 200 : 503).json({
      status: isReady ? 'ok' : 'degraded',
      ready: isReady,
      ...status,
    });
  });

  app.get('/health/ready', (req, res) => {
    const isReady = Boolean(ready());
    res.status(isReady ? 200 : 503).json({ ready: isReady });
  });

  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  return app;
}

module.exports = { createHealthApp };
