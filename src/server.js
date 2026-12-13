'use strict';
const http = require('http');

/**
 * Health/status server for Render/Railway uptime checks. Uses Express when
 * installed, otherwise a zero-dependency node:http fallback with the same
 * routes — the bot must boot (and answer /health) even before npm install.
 */
function startServer({ config = {}, registry, isLoggedIn = () => false } = {}) {
  const port = Number(config.port || process.env.PORT || 3000);
  const payload = () => ({
    ok: true,
    bot: config.botName || 'The Klerk',
    prefix: config.prefix || '!',
    commands: registry ? registry.list.length : 0,
    loggedIn: !!isLoggedIn(),
    uptimeSec: Math.round(process.uptime()),
  });

  let expressOk = false;
  try {
    // eslint-disable-next-line global-require
    const express = require('express');
    const app = express();
    app.get('/', (req, res) => res.json(payload()));
    app.get('/health', (req, res) => res.json(payload()));
    const server = app.listen(port, () => console.log(`[server] listening on ${port}`));
    expressOk = true;
    return server;
  } catch {
    expressOk = false;
  }
  void expressOk;

  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload()));
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'not found' }));
    }
  });
  server.listen(port, () => console.log(`[server] listening on ${port} (http fallback)`));
  return server;
}

module.exports = { startServer };
