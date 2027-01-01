'use strict';

const fs = require('fs');
const { createLogger } = require('../core/logger');
const { attachEvents } = require('./events');

async function loadBaileys() {
  const baileys = require('@whiskeysockets/baileys');
  return {
    makeWASocket: baileys.makeWASocket || baileys.default,
    useMultiFileAuthState: baileys.useMultiFileAuthState || (baileys.default && baileys.default.useMultiFileAuthState),
  };
}

async function defaultAuthState(authDir) {
  const { useMultiFileAuthState } = await loadBaileys();
  if (typeof useMultiFileAuthState !== 'function') {
    throw new Error('Baileys useMultiFileAuthState is unavailable');
  }
  return useMultiFileAuthState(authDir);
}

/**
 * Create a WhatsApp connection with injectable socket/auth-state factories so
 * the lifecycle can be tested without WhatsApp.
 *
 * The socket factory receives `{ auth }`; the auth loader returns
 * `{ state, saveCreds }`.
 */
async function createConnection({
  authDir = './auth',
  waNumber = '',
  authStateLoader,
  socketFactory,
  onMessage,
  onConnection,
  onQr,
  onCreds,
  logger,
  shouldReconnect = true,
  reconnectBaseMs = 1000,
  reconnectMaxMs = 60000,
  printQR = false,
} = {}) {
  if (typeof onMessage !== 'function') throw new Error('createConnection requires onMessage');
  const log = logger || createLogger();

  fs.mkdirSync(authDir, { recursive: true });

  let sock = null;
  let stopped = false;
  let reconnectTimer = null;
  let attempt = 0;
  let qrAnnounced = false;

  const emit = (status, extra = {}) => {
    if (onConnection) onConnection({ status, ...extra });
  };

  const announceQr = (qr) => {
    if (qrAnnounced) return;
    qrAnnounced = true;
    if (printQR) {
      try {
        const qrcodeTerminal = require('qrcode-terminal');
        qrcodeTerminal.generate(qr, { small: true });
      } catch (err) {
        log.warn('QR printing unavailable', { error: err.message });
      }
    }
    if (onQr) onQr(qr);
    emit('qr');
  };

  const scheduleReconnect = () => {
    if (!shouldReconnect || stopped || reconnectTimer) return;
    const delay = Math.min(reconnectMaxMs, reconnectBaseMs * 2 ** attempt);
    attempt += 1;
    log.warn('WhatsApp disconnected; scheduling reconnect', { delayMs: delay, attempt });
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      start();
    }, delay);
    if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref();
  };

  const handleConnection = (update) => {
    const status = update.connection || update.status;
    if (status === 'open') {
      attempt = 0;
      emit('online');
      return;
    }
    if (status === 'close') {
      const reason = update.reason ?? update.lastError?.code ?? null;
      emit('closed', { reason });
      // 428 = logout/required re-pair; retrying cannot fix it.
      if (reason === 428) {
        log.error('WhatsApp session is logged out; re-pair required.');
        emit('loggedout');
        return;
      }
      scheduleReconnect();
      return;
    }
    if (update.qr) announceQr(update.qr);
  };

  async function start() {
    if (stopped) return;
    try {
      emit('connecting');
      const auth = authStateLoader
        ? await authStateLoader(authDir)
        : await defaultAuthState(authDir);
      const make = socketFactory || (await loadBaileys()).makeWASocket;
      if (typeof make !== 'function') throw new Error('Baileys makeWASocket is unavailable');

      sock = make({ auth: auth.state, printQRInTerminal: false });
      const detach = attachEvents(sock, {
        onMessage,
        onConnection: handleConnection,
        onQr: announceQr,
        onCreds: auth.saveCreds || onCreds,
      }, log);

      // Expose detach for tests/debugging; stop() is the public shutdown path.
      sock.__detachEvents = detach;
      log.info('WhatsApp socket started');

      if (waNumber && !auth.state.creds?.registered) {
        const requestPairing = async (attempt = 1) => {
          try {
            await new Promise((r) => setTimeout(r, 4000));
            const raw = await sock.requestPairingCode(waNumber.replace(/\\D/g, ''));
            const code = raw && raw.length === 8 ? raw.slice(0, 4) + '-' + raw.slice(4) : raw;
            log.info('PAIRING CODE: ' + code);
            if (onConnection) onConnection({ status: 'pairing', code });
          } catch (err) {
            log.warn('Pairing code request failed', { error: err.message, attempt });
            if (attempt < 3) {
              setTimeout(() => requestPairing(attempt + 1), 3000);
            }
          }
        };
        requestPairing();
      }
    } catch (err) {
      log.error('Failed to start WhatsApp connection', { error: err.message });
      emit('error', { message: err.message });
      scheduleReconnect();
    }
  }

  await start();

  return {
    get socket() {
      return sock;
    },
    async stop() {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      try {
        if (sock && typeof sock.end === 'function') await sock.end('bye');
      } catch (err) {
        log.warn('Error closing WhatsApp socket', { error: err.message });
      }
      emit('stopped');
    },
  };
}

module.exports = { createConnection, loadBaileys };
