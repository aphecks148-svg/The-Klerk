# iKON-WHATSAPP — Stage 2

A separate WhatsApp RPG/social bot, built from the gameplay ideas in the existing
Facebook Messenger bot `aphecks148-svg/iKON-BOT-v25-Ultra-`.

**Stage 1 status: repository audit + WhatsApp transport skeleton (complete and tested).**
**Stage 2 status: database, player profiles, and a central atomic economy (complete and tested).**

Gameplay, inventory, the Central Marketplace, quests, business, property, commands,
permissions/cooldowns beyond transport, and the 15-category registry are Stage 3+
and will be built with tests, not as placeholder commands presented as finished
features.

## Transport disclaimer

This bot uses **Baileys**, an unofficial WhatsApp Web/multi-device automation
client. It is **not** the official Meta WhatsApp Business Cloud API. That means
no official SLA or guarantees, possible account restrictions/locks, phone-based
pairing, and behavior that can change without notice. Do not describe it as an
official Meta integration. The transport is isolated in `whatsapp/` so an official
Cloud API adapter can replace it later without changing gameplay code.

## Structure

```
index.js                 health server + DB/WhatsApp lifecycle
config/                  environment-only configuration
core/logger.js           redacted structured logging
core/errorHandler.js     async failure boundary
db/mongo.js              Mongo connect/disconnect/ready state
models/User.js           one profile per WhatsApp participant (wallet/bank)
models/Transaction.js    append-only money ledger with unique idempotency keys
models/RewardClaim.js    one document per player/period reward claim
services/playerService.js  ensure/get player profiles (never overwrite money/name)
services/economyService.js atomic credit/debit/move/claim with idempotency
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

Set `MONGODB_URI` and `DB_NAME` in `.env`. The app refuses to start with
`WA_ENABLED=true` when no database URI is configured. Health reports `db` as
`connected`, `connecting`, or `disabled`; readiness is 503 until WhatsApp is
online and, when configured, MongoDB is connected.

Health:

- `GET /health/live` — process alive
- `GET /health` — status; 503 until WhatsApp is online and MongoDB is connected
  (unless `WA_ENABLED=false`, where MongoDB is not required)
- `GET /health/ready` — readiness flag

## Tests

```bash
npm test
```

The suite covers adapter normalization (text, replies, groups, media, envelopes),
message/reaction payloads, numbered menus, event wiring/detach, connection
lifecycle, health readiness, redaction, and the error boundary. It uses fake
sockets and does not contact WhatsApp or Facebook.

The economy suite runs against an in-memory MongoDB replica set (required for
transactions) and covers: profile creation without overwriting money/names,
credit/debit/transfer ledger consistency, overdraft rejection with no partial
writes, atomic wallet↔bank moves, duplicate and concurrent duplicate credits,
debits, moves, and daily/weekly/monthly claims paying exactly once, invalid
amounts/keys/periods/fields, leaderboard/stats, UTC period keys, and compact
`10k`/`500k`/`1m`/`5b`/`2t` formatting.

## Environment

See `.env.example`. All secrets/config come from environment variables. There
are no hard-coded credentials. `WA_AUTH_DIR` contains session data and must not
be committed.

## What is deliberately not here yet

Inventory, the Central Marketplace, quests, business, property, commands,
permissions beyond transport, and the 15-category registry are Stage 3+. They
will be built in stages with tests, not as placeholder commands presented as
finished features.
