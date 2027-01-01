# iKON-WHATSAPP — Stage 3

A separate WhatsApp RPG/social bot, built from the gameplay ideas in the existing
Facebook Messenger bot `aphecks148-svg/iKON-BOT-v25-Ultra-`.

**Stage 1 status: repository audit + WhatsApp transport skeleton (complete and tested).**
**Stage 2 status: database, player profiles, and a central atomic economy (complete and tested).**
**Stage 3 status: single item catalog, one inventory per player, atomic item operations, and idempotent transfers (complete and tested).**
**Stage 4 status: Central Marketplace product registry and atomic idempotent checkout (complete and tested).**

Quests, business, property, commands, permissions beyond transport, and the
15-category registry are Stage 5+ and will be built with tests, not as placeholder
commands presented as finished features.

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
core/money.js             shared integer minor-unit formatter (10k, 500k, 1m, 5b, 2t)
core/transactions.js      shared MongoDB transaction runner
data/itemCatalog.js       single catalog: names, values, stacks, routes, trade rules
data/marketplaceCatalog.js central product registry (bundles, prices, limits)
db/mongo.js              Mongo connect/disconnect/ready state
models/User.js           one profile per WhatsApp participant (wallet/bank)
models/Transaction.js    append-only money ledger with unique idempotency keys
models/RewardClaim.js    one document per player/period reward claim
models/InventoryItem.js  one row per player/item, unique (userId, itemId)
models/ItemTransfer.js   append-only idempotent item-transfer ledger
models/Purchase.js       one document per checkout, _id is the idempotency key
services/playerService.js  ensure/get player profiles (never overwrite money/name)
services/economyService.js atomic credit/debit/move/claim with idempotency
services/inventoryService.js atomic add/remove/use/repair/refuel, valued view, transfers
services/marketplaceService.js atomic idempotent checkout + purchase history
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

The inventory suite runs against the same in-memory replica set and covers: catalog
uniqueness/validation and the Business/Property exclusion, one merged stack per
player/item, stack limits, conditional removals with empty-stack deletion,
durability/break/repair, vehicle fuel and refuel, catalog-resolved values and
routes (inventory/equipment/vehicle), unknown rows valued at zero, atomic and
idempotent item transfers with recipient stack limits, concurrent adds/removes,
and concurrent same-item additions creating one row.

The marketplace suite runs against the same in-memory replica set and covers: 19-product
registry validation, Business/Property exclusion, enriched price-sorted listings,
wallet debit plus inventory grant plus ledger row, duplicate and concurrent duplicate
purchases paying exactly once, insufficient-funds and stack-limit rollback with no
writes, invalid products/quantities/keys, newest-first purchase history with limits,
and concurrent different purchases settling atomically.

## Data guarantees

- One `User` document per WhatsApp participant ID; chat IDs are never player IDs.
- Money is integer minor units (100 minor = 1 K-Cash); no floats. `formatMinor`
  emits `10k`, `500k`, `1m`, `5b`, `2t`.
- Every debit/transfer is conditional on sufficient balance inside a MongoDB
  transaction, so balances cannot go negative. Every movement writes an append-only
  `Transaction` row with the resulting balance; unique
  `(userId, idempotencyKey)` makes duplicate requests idempotent.
- `move` writes both ledger rows atomically; failures roll back both balances.
- Daily/weekly/monthly claims use a `RewardClaim` document whose `_id` is the
  idempotency key, so retries and concurrent duplicates pay once.
- Profiles are upserted by player ID and never overwrite an existing name or
  balance.
- One `InventoryItem` row per `(userId, itemId)` via a unique index; stacks merge
  and cannot exceed the catalog stack limit. Removal is conditional and deletes
  empty rows, so quantities never go negative and no duplicate stacks appear.
- The catalog is the only source of item names, values, stack limits, durability,
  fuel, and trade rules. Unknown inventory rows render as zero-value unknown items
  instead of crashing.
- Durable items use durability, vehicles use fuel, and consumables use quantity;
  use/repair/refuel/spendFuel are conditional and atomic.
- Item transfers are one transaction: both balances, the recipient stack check,
  and the `ItemTransfer` idempotency record commit together. Retries and concurrent
  duplicates move the same units once.
- Business Empire and Properties & Real Estate are service-owned assets, not catalog
  items, inventory rows, or tradable item transfers.
- The Central Marketplace has one product registry. Business/Property assets are not
  products and cannot be purchased by ID; every product references a catalog item
  that is actually purchasable.
- A checkout is one transaction: conditional wallet debit, append-only ledger row,
  inventory grant, and Purchase idempotency record. Any failure rolls back all four.
- Purchase `_id` is the idempotency key; duplicate and concurrent duplicates return
  the original receipt without charging or granting twice.
- Checkouts debit wallet only (never bank) and enforce recipient stack limits at
  grant time, rolling back the charge if the stack would overflow.

## Environment

See `.env.example`. All secrets/config come from environment variables. There
are no hard-coded credentials. `WA_AUTH_DIR` contains session data and must not
be committed.

## What is deliberately not here yet

Quests, business, property, commands, permissions/cooldowns, and the 15-category
registry are Stage 5+. They will be built in stages with tests, not as placeholder
commands presented as finished features.
