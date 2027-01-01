# iKON-WHATSAPP — Stage 1

A separate WhatsApp RPG/social bot, built from the gameplay ideas in the existing
Facebook Messenger bot `aphecks148-svg/iKON-BOT-v25-Ultra-`.

**Stage 1 status: repository audit + WhatsApp transport skeleton.** Gameplay,
database, economy, inventory, and the Central Marketplace are not implemented
yet. `AUDIT.md` contains the source audit and the gaps that shape the design.

## Transport disclaimer

This bot uses **Baileys**, an unofficial WhatsApp Web/multi-device automation
client. It is **not** the official Meta WhatsApp Business Cloud API. That means
no official SLA or guarantees, possible account restrictions/locks, phone-based
pairing, and behavior that can change without notice. Do not describe it as an
official Meta integration. The transport is isolated in `whatsapp/` so an official
Cloud API adapter can replace it later without changing gameplay code.

## Structure

```
index.js                 health server + WhatsApp lifecycle
config/                  environment-only configuration
core/logger.js           redacted structured logging
core/errorHandler.js     async failure boundary
whatsapp/
  connection.js          Baileys lifecycle, reconnect, QR
  adapter.js             Baileys -> neutral event
  events.js              event wiring/detach
  messages.js            send text/reply/reaction
  media.js               media download
  interactive.js         numbered text menus (text fallback)
server/health.js         Express /health, /health/live, /health/ready
tests/                   node:test suite
```

## Run

```bash
npm install
cp .env.example .env     # then set WA_AUTH_DIR / WA_PRINT_QR as needed
npm start
```

First run needs a WhatsApp QR pairing. Set `WA_PRINT_QR=true` to print it, or
scan the QR shown by the client. Auth files live in `./auth` and are git-ignored.

Health:

- `GET /health/live` — process alive
- `GET /health` — status; 503 until WhatsApp is online (unless `WA_ENABLED=false`)
- `GET /health/ready` — readiness flag

## Tests

```bash
npm test
```

The suite covers adapter normalization (text, replies, groups, media, envelopes),
message/reaction payloads, numbered menus, event wiring/detach, connection
lifecycle, health readiness, redaction, and the error boundary. It uses fake
sockets and does not contact WhatsApp or Facebook.

## Environment

See `.env.example`. All secrets/config come from environment variables. There
are no hard-coded credentials. `WA_AUTH_DIR` contains session data and must not
be committed.

## What is deliberately not here yet

Database models, the central economy, inventory, marketplace, quests, business,
property, commands, permissions beyond transport, and the 15-category registry
are Stage 2+. They will be built in stages with tests, not as placeholder
commands presented as finished features.
