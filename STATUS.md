# iKON-WHATSAPP — Stage 2 database and central economy status

Stage 1 (audit + WhatsApp transport) is complete: 19 transport tests pass with
fake sockets, and the app serves `/health` without a WhatsApp session.

Stage 2 adds persistence and the central economy. All 16 Stage 2 tests pass against
an in-memory MongoDB replica set (transactions require a replica set).

## Implemented

- `db/mongo.js` — Mongo connect/disconnect and ready-state helper. `index.js`
  connects on startup, requires `MONGODB_URI` when WhatsApp is enabled, reports
  database state in `/health`, and disconnects on shutdown.
- `models/User.js` — one profile per WhatsApp participant ID: name, level, XP,
  prestige, wallet/bank in integer minor units, claim timers, and neutral stats.
  No chat-scoped player records.
- `models/Transaction.js` — append-only ledger with signed amounts, resulting
  balance, balance field, counterparty, metadata, and a unique
  `(userId, idempotencyKey)` index.
- `models/RewardClaim.js` — one document per player/period; `_id` is the
  idempotency key.
- `services/playerService.js` — `ensurePlayer` upserts by player ID and never
  overwrites an existing name or balance; `getProfile` returns a plain profile.
- `services/economyService.js` — atomic `credit`, `debit`, `move`, and bounded
  `claimReward`/`claimDaily`/`claimWeekly`/`claimMonthly`.
  - Debits and source-side moves are conditional on sufficient balance.
  - Moves debit and credit both sides plus two ledger rows in one transaction.
  - Duplicate idempotency keys return the original result instead of paying twice.
  - Concurrent duplicates (including claims) are covered by tests.
  - Invalid amounts, keys, periods, and fields fail before writes.
  - `formatMinor` emits `10k`, `500k`, `1m`, `5b`, `2t` using integer minor units.

## Verification

- `npm test`: 35 tests pass (19 transport, 16 economy/player).
- Smoke: `WA_ENABLED=false PORT=... node index.js` serves HTTP 200 on `/health`.
- Startup with `WA_ENABLED=true` and no `MONGODB_URI` exits with a clear error
  rather than running an unusable bot.

## Not implemented yet

Inventory, equipment, the Central Marketplace/product registry and checkout,
pets, vehicles, cards, quests/missions, businesses, properties, casinos, social
features, commands, permissions/cooldowns, and the 15-category registry are
Stage 3+. They must be implemented and tested with the one-economy/one-inventory
guarantees, not stubbed as finished features.