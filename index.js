'use strict';
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { loadCommands } = require('./src/core/loader');
const { Store } = require('./src/core/store');
const { createEngine, connectMessenger } = require('./src/engine');
const { startServer } = require('./src/server');

async function main() {
  const store = new Store(
    config.storePath,
    { starterMoney: config.tuning.starterMoney, energyMax: config.tuning.energyMax },
  ).load();

  const registry = loadCommands(path.join(__dirname, 'commands'));
  const engine = createEngine({ config, registry, store });
  const server = startServer({ config, registry, isLoggedIn: () => !!engine.botID });

  console.log(`[${config.botName}] ${registry.list.length} commands loaded, prefix "${config.prefix}"`);
  if (!config.ownerIds.length) {
    console.log('[BOOT] WARNING: ADMIN_IDS is empty — nobody can use owner commands. Set it in .env.');
  }
  if (config.mongoUri) {
    console.log('[BOOT] MONGO_URI set — Mongoose schemas are in src/db/models.js (phase 2 adapter). JSON store active for now.');
  }

  const hasAppState = !!String(config.appstate || '').trim()
    || fs.existsSync(path.resolve(config.appstatePath || './appstate.json'));
  if (!hasAppState) {
    console.log('[BOOT] No APPSTATE found — health server is up, Messenger login skipped. See README "Setup".');
    return;
  }

  try {
    await connectMessenger(config, engine, {
      onLogin: () => console.log(`[${config.botName}] online — try ${config.prefix}ping in Messenger`),
    });
  } catch (err) {
    console.error(`[BOOT] ${err.message} — health server stays up.`);
  }

  const shutdown = () => {
    console.log('[BOOT] shutting down, saving store…');
    store.save();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref?.();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  main().catch((err) => { console.error('[BOOT] fatal:', err); process.exit(1); });
}

module.exports = { main };
