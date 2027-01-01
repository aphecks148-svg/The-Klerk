'use strict';

const { config } = require('./config');
const { createLogger } = require('./core/logger');
const { createHealthApp } = require('./server/health');
const { createConnection } = require('./whatsapp/connection');
const { sendText } = require('./whatsapp/messages');
const { connectMongo, disconnectMongo } = require('./db/mongo');
const { buildCommandRegistry } = require('./commands');
const { CooldownStore } = require('./core/cooldowns');
const { createGateway } = require('./core/gateway');

async function main() {
  const logger = createLogger(config.LOG_LEVEL);
  const startedAt = new Date();
  const waState = { status: config.WA_ENABLED ? 'starting' : 'disabled', paired: false };
  const dbState = { enabled: Boolean(config.MONGODB_URI), connected: false };

  if (config.WA_ENABLED && !config.MONGODB_URI) {
    logger.error('MONGODB_URI is required when WA_ENABLED=true');
    process.exit(1);
  }

  if (dbState.enabled) {
    try {
      await connectMongo(config.MONGODB_URI, config.DB_NAME);
      dbState.connected = true;
      logger.info('MongoDB connected', { dbName: config.DB_NAME });
    } catch (err) {
      logger.error('MongoDB connection failed', { error: err.message });
      process.exit(1);
    }
  }

  const app = createHealthApp({
    getStatus: () => ({
      uptime: Number(process.uptime().toFixed(3)),
      version: '0.1.0',
      wa: waState.status,
      paired: waState.paired,
      db: dbState.connected ? 'connected' : dbState.enabled ? 'connecting' : 'disabled',
      startedAt: startedAt.toISOString(),
    }),
    ready: () =>
      (!config.WA_ENABLED || waState.status === 'online') &&
      (!dbState.enabled || dbState.connected),
  });

  const server = app.listen(config.PORT, config.HOST, () => {
    logger.info('HTTP server listening', { host: config.HOST, port: config.PORT });
  });

  let connection = null;
  const cooldowns = new CooldownStore();
  const registry = buildCommandRegistry();
  const gateway = createGateway({
    registry,
    cooldowns,
    ownerIds: config.OWNER_IDS,
    adminIds: config.ADMIN_IDS,
    moderatorIds: config.MODERATOR_IDS,
    logger,
    send: async (chatId, text) => {
      if (!connection || !connection.socket) throw new Error('WhatsApp socket is not ready.');
      await sendText(connection.socket, chatId, text);
    },
  });
  logger.info('Command registry loaded', {
    commands: registry.list().length,
    categories: registry.categories().length,
  });

  if (config.WA_ENABLED) {
    connection = await createConnection({
      authDir: config.WA_AUTH_DIR,
      logger,
      onMessage: (event) => {
        // Stage 5: normalized WhatsApp events enter the neutral gateway, which
        // routes them to the registry and replies through the transport only.
        gateway.handleEvent(event).catch((err) => {
          logger.error('gateway failed', { id: event.id, error: err && err.message });
        });
      },
      onConnection: (status) => {
        waState.status = status.status;
        if (status.status === 'online' || status.status === 'qr') waState.paired = status.status === 'online';
        logger.info('WhatsApp connection', { status: status.status, reason: status.reason || null });
      },
      reconnectBaseMs: config.WA_RECONNECT_BASE_MS,
      reconnectMaxMs: config.WA_RECONNECT_MAX_MS,
      printQR: config.WA_PRINT_QR,
    }).catch((err) => {
      logger.error('WhatsApp connection failed to start', { error: err.message });
      waState.status = 'error';
      return null;
    });
  }

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down', { signal });
    if (connection) await connection.stop();
    if (dbState.enabled) await disconnectMongo();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Fatal startup error:', err && err.message ? err.message : err);
    process.exit(1);
  });
}

module.exports = { main };
