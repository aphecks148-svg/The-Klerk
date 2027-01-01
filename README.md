# iKON-WHATSAPP — Stage 6

A separate WhatsApp RPG/social bot, built from the gameplay ideas in the existing
Facebook Messenger bot `aphecks148-svg/iKON-BOT-v25-Ultra-`.

**Stage 1 status: repository audit + WhatsApp transport skeleton (complete and tested).**
**Stage 2 status: database, player profiles, and a central atomic economy (complete and tested).**
**Stage 3 status: single item catalog, one inventory per player, atomic item operations, and idempotent transfers (complete and tested).**
**Stage 4 status: Central Marketplace product registry and atomic idempotent checkout (complete and tested).**
**Stage 5 status: 15-category command registry, permissions, cooldowns, neutral router/gateway, and working commands wired to economy/inventory/marketplace (complete and tested).**
**Stage 6 status: Business Empire and Properties & Real Estate service layers, level-50 ceilings, atomic purchases/upgrades, and capped/idempotent income collection (complete and tested).**

Quests, casino, social, and media gameplay, plus the Business/Property commands
that expose the Stage 6 services, are Stage 7+ and will be built with tests, not
as placeholder commands presented as finished features. The 15-category registry
is in place from Stage 5; categories without commands yet report zero counts
through `!help`/`!commands`.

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
core/money.js             shared integer minor-unit formatter and K-Cash parser (10k, 500k, 1m, 5b, 2t)
core/assetMath.js         level-50 asset cost/income math and catalog validation
core/transactions.js      shared MongoDB transaction runner
core/permissions.js       role ranks (player/moderator/admin/owner) and permission checks
core/cooldowns.js         injectable per-sender/per-command cooldown store
core/commandRegistry.js   exactly 15 categories, command/alias uniqueness, metadata validation
core/router.js            neutral command router: parse, permissions, cooldowns, errors
core/gateway.js           WhatsApp-event -> router adapter with a transport send callback
commands/                 command definitions and handlers (economy, inventory, marketplace, rpg, system)
data/itemCatalog.js       single catalog: names, values, stacks, routes, trade rules
data/marketplaceCatalog.js central product registry (bundles, prices, limits)
data/businessCatalog.js    five business types, level-50 costs/incomes, formatted listings
data/propertyCatalog.js     four property types, level-50 costs/incomes, formatted listings
db/mongo.js              Mongo connect/disconnect/ready state
models/User.js           one profile per WhatsApp participant (wallet/bank)
models/Transaction.js    append-only money ledger with unique idempotency keys
models/RewardClaim.js    one document per player/period reward claim
models/InventoryItem.js  one row per player/item, unique (userId, itemId)
models/ItemTransfer.js   append-only idempotent item-transfer ledger
models/Purchase.js       one document per checkout, _id is the idempotency key
models/MoneyTransfer.js   one document per player-to-player transfer, _id is the idempotency key
models/Business.js        one owned business per player/type, level 1-50, invested, last collection
models/Property.js        one owned property per player/type, level 1-50, invested, last collection
models/IncomeClaim.js     one settled income interval per asset/start/end, _id is the idempotency key
services/playerService.js  ensure/get player profiles (never overwrite money/name)
services/economyService.js atomic credit/debit/move/claim with idempotency
services/inventoryService.js atomic add/remove/use/repair/refuel, valued view, transfers
services/marketplaceService.js atomic idempotent checkout + purchase history
services/assetService.js    generic atomic asset purchase/upgrade/ownership/listing
services/incomeService.js   capped, atomic, claim-idempotent income settlement
services/businessService.js Business Empire catalog operations and commands boundary
services/propertyService.js Properties & Real Estate catalog operations and command boundary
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

The command suite runs against the same replica set and covers: the 15-category
registry shape and 23 commands, unique names/aliases, rejection of malformed
definitions, alias routing, unknown/non-command input, role permissions,
per-sender cooldowns, balance/deposit/withdraw/transfer idempotency and rollback,
invalid amounts and missing arguments, inventory use/repair/drop, marketplace buy
and history with duplicate and insufficient-funds cases, K-Cash amount parsing,
and gateway dispatch of normalized WhatsApp events while ignoring non-commands and
own messages. Full suite: **86 tests passing**.

The estate suite runs against the same in-memory replica set and covers: five
business and four property catalog entries with level-50 ceilings and safe
level-50 costs/incomes, atomic business/property purchases and upgrades,
duplicate/concurrent idempotency, asset-level idempotency for a repeated buy,
insufficient-funds/unknown-asset/max-level rollbacks with no writes, collection
of exact intervals, the 12-hour per-call cap with remainder collection across
multiple calls, claim IDs that include the interval end (regression for a
backwards timer reset), concurrent duplicate collections settling once,
isolation from inventory and the Central Marketplace, and wallet-ledger balance
after purchases, upgrades, and income.

## Commands (Stage 5)

The registry enforces exactly 15 categories and rejects duplicate names/aliases
at startup. `!help` lists all categories; `!help <category>` details one;
`!commands [category]` lists counts or commands. Player commands are available to
everyone; owner/admin/moderator IDs come from `OWNER_IDS`/`ADMIN_IDS`/
`MODERATOR_IDS`. Every command has a per-sender cooldown. Mutating commands derive
an idempotency key from the WhatsApp message ID, so a retry of the same message
cannot double-charge, double-transfer, or double-grant items.

Working commands:

- **Economy & Banking:** `balance`/`bal`/`wallet`, `bank`/`vault`, `deposit`/`dep`,
  `withdraw`/`wd`, `transfer`/`pay`/`send`, `daily`, `weekly`, `monthly`,
  `leaderboard`/`top`.
- **Inventory & Crafting:** `inventory`/`inv`/`i`, `value`/`worth`, `use`/`useitem`,
  `drop`/`discard`, `repair`/`fix`, `refuel`/`fuel`.
- **Central Marketplace:** `market`/`shop`/`store`, `buy`/`purchase`,
  `history`/`purchases`. 19 bundles are listed; Business Empire and Properties &
  Real Estate are not products.
- **RPG & Progression:** `profile`/`me`/`player` (level, XP, prestige, stats, balances).
- **Group, Admin & System:** `help`/`menu`, `commands`/`cmds`, `ping`/`p`,
  `version`/`ver`.

The other ten categories are registered but have no gameplay commands yet; that
is Stage 6+ work and will be added with tests.

## Business & Property (Stage 6)

Business Empire and Properties & Real Estate are service-owned asset systems.
They are separate from the single player inventory and from the Central
Marketplace: no business or property is an `InventoryItem`, a catalog item, or a
Marketplace product, and they cannot be bought or sold by product/item ID.

Each player can own one of each business type (5) and one of each property type
(4). Every asset has a level from 1 to 50. Purchase and upgrade costs are
exponential, and income scales with level:

| Asset | Entry cost (K-Cash) | Cost growth | Level-1 income/hour | Income growth |
| --- | ---: | ---: | ---: | ---: |
| Mining Franchise | 50k | 1.30x | 600 | 1.25x |
| Agricultural Collective | 80k | 1.32x | 900 | 1.26x |
| Restaurant Group | 120k | 1.31x | 1,500 | 1.27x |
| Manufacturing Plant | 200k | 1.35x | 2,500 | 1.28x |
| Logistics Network | 350k | 1.38x | 5,000 | 1.30x |
| Land Parcel | 60k | 1.30x | 400 | 1.22x |
| Apartment Building | 150k | 1.33x | 1,200 | 1.26x |
| House Portfolio | 250k | 1.36x | 2,200 | 1.28x |
| Commercial Tower | 600k | 1.45x | 7,000 | 1.32x |

Costs are integer minor units internally (100 minor = 1 K-Cash). The level-50
upgrade costs are deliberately enormous (for example, the Commercial Tower's
final upgrade is about 4.84e15 minor, the Logistics Network's is about
2.50e14 minor, and the Manufacturing Plant's is about 4.87e13 minor), while
level-1 income is small relative to entry cost. That makes
early ownership expensive but approachable, mid-game upgrades a real commitment,
and max-level upgrades effectively end-game goals. Catalog validation rejects
any config whose level-50 cost/income is not a safe integer or whose ceiling is
not 50, so the ceiling cannot be accidentally widened.

Purchases and upgrades are one MongoDB transaction: conditional wallet debit,
append-only `Transaction` ledger row, and the ownership document with the new
level/invested total. Duplicate and concurrent duplicates with the same
idempotency key return the original result; buying an asset the player already
owns is idempotent even with a new key. Insufficient funds, unknown assets, and
level-50 upgrades leave all balances, ledgers, and ownership unchanged.

Income is settled on demand. A collection is one transaction: wallet credit,
asset `lastCollectedAt` advance, and an `IncomeClaim` record. The claim ID
includes both the interval start and end, so a repeated or retrying collection
cannot double-credit, and a backwards timer correction cannot collide with an
older claim that started at the same timestamp. One collection covers at most
12 hours; longer absence is collected in 12-hour chunks on subsequent calls, so
time is neither lost nor paid as one enormous lump. Unowned assets, invalid
assets, and unknown players return errors without writes.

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
- Player-to-player transfers use a `MoneyTransfer` document whose `_id` is the
  idempotency key; duplicate and concurrent duplicates move the same units once
  and write exactly two ledger rows.
- Command mutations are idempotent per WhatsApp message ID; the router also
  enforces role permissions and per-sender cooldowns before running a handler.
- Business Empire and Properties & Real Estate are separate per-player/per-type
  asset collections with levels 1-50, cumulative investment, and last-collection
  timestamps. They are not inventory rows, catalog items, or Marketplace products.
- Asset purchase/upgrade is one transaction: conditional wallet debit, append-only
  ledger row, and ownership document with the new level/invested total. Duplicate
  and concurrent duplicates return the original result; owning an asset already
  is idempotent even with a new key. Level 50 upgrades are rejected without writes.
- Income settlement is one transaction: wallet credit, asset timer advance, and
  an `IncomeClaim` whose `_id` includes the interval start and end. One call covers
  at most 12 hours; longer absence is collected in 12-hour chunks on later calls.
  Duplicate/concurrent collections for one interval cannot double-credit.

## Environment

See `.env.example`. All secrets/config come from environment variables. There
are no hard-coded credentials. `WA_AUTH_DIR` contains session data and must not
be committed.

## What is deliberately not here yet

Quests, casino, social, and media gameplay are Stage 7+. Business/Property
services are Stage 6 and complete, but their commands are Stage 7; the ten
remaining categories are registered with zero command counts rather than
pretending features exist.
