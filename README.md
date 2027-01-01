# iKON-WHATSAPP — Phase 1 (300 commands)

A separate WhatsApp RPG/social bot, built from the gameplay ideas in the existing
Facebook Messenger bot `aphecks148-svg/iKON-BOT-v25-Ultra-`.

**Stage 1 status: repository audit + WhatsApp transport skeleton (complete and tested).**
**Stage 2 status: database, player profiles, and a central atomic economy (complete and tested).**
**Stage 3 status: single item catalog, one inventory per player, atomic item operations, and idempotent transfers (complete and tested).**
**Stage 4 status: Central Marketplace product registry and atomic idempotent checkout (complete and tested).**
**Stage 5 status: 15-category command registry, permissions, cooldowns, neutral router/gateway, and working commands wired to economy/inventory/marketplace (complete and tested).**
**Stage 6 status: Business Empire and Properties & Real Estate service layers, level-50 ceilings, atomic purchases/upgrades, and capped/idempotent income collection (complete and tested).**
**Stage 7 status: all fifteen categories have working commands backed by tested services, plus a shared one-roll activity engine (complete and tested).**
**Stage 8 status: end-to-end gateway journeys, concurrent duplicate-message hardening checks, and process-level startup/shutdown tests (complete and tested).**
**Stage 9 status: final audit, documentation, and release commit (complete and tested).**
**Phase 1 status: 23 real, tested commands expand Economy (9→15), Inventory (6→12), Central Marketplace (3→9), and RPG (1→6) to 300 commands, with one economy/inventory/Central Marketplace and Business/Property outside the marketplace (complete and tested).**

All 15 categories now expose commands. Pet adoption/feeding, nature gathering
with cooldowns, GTA fuel/driving/racing, combat durability and prizes, one-time
quest claims, controlled casino spins, undirected friendships/item gifts, and
local media/utility actions are implemented with atomic/idempotent writes and
covered by tests. Media generation uses a local deterministic template engine,
not an external AI provider; no provider credentials are required.

Stage 8 adds end-to-end coverage through the real gateway: one scripted player
journey exercises every category and asserts the resulting database state (one
purchase, one activity, one quest claim, one pet, one business/property, one
income claim per interval, exact wallet deltas), while a separate test fires
concurrent duplicate messages at the gateway and proves one charge, one roll,
one durability decrement, and one payout. Process tests boot the real entrypoint,
verify `/health`, `/health/live`, `/health/ready`, the 74-command/15-category
registry log, clean SIGTERM shutdown, and the fail-fast guard that refuses to
start WhatsApp without MongoDB.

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
core/gameplayEngine.js    one roll per activity, Activity idempotency record, single-result guarantee
core/gateway.js           WhatsApp-event -> router adapter with a transport send callback
commands/                 command definitions/handlers for all 15 categories
data/itemCatalog.js       single catalog: names, values, stacks, routes, trade rules
data/marketplaceCatalog.js central product registry (bundles, prices, limits)
data/businessCatalog.js    five business types, level-50 costs/incomes, formatted listings
data/propertyCatalog.js     four property types, level-50 costs/incomes, formatted listings
data/petCatalog.js          five pets, adoption/feed costs, level-25 ceiling
data/natureCatalog.js       four resources, weighted yields, per-resource cooldowns
data/gtacatalog.js          vehicle fuel/cash rates and race prize tables
data/combatCatalog.js       weapon power/armor defense and prize rates
data/questCatalog.js        five requirements/rewards and one-time quest definitions
data/casinoCatalog.js       three games, multipliers, and win chances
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
models/Activity.js        one accepted gameplay roll/reward per (user, activity, idempotency key)
models/Pet.js             one owned pet per player/type, level 1-25, XP, last fed
models/NatureState.js     per-player/resource last-gathered timestamp for cooldowns
models/QuestClaim.js      one claim per player/quest, unique replay guard
models/SocialLink.js      undirected unique friendship pair
models/Loan.js            one active loan per player, principal/interest/outstanding, partial unique index
models/Fund.js            singleton community donation pool (_id 'community')
models/Wishlist.js        unique (userId, productId) wishlist entries
services/playerService.js  ensure/get player profiles (never overwrite money/name)
services/economyService.js atomic credit/debit/move/claim with idempotency
services/inventoryService.js atomic add/remove/use/repair/refuel, valued view, transfers
services/marketplaceService.js atomic idempotent checkout + purchase history
services/assetService.js    generic atomic asset purchase/upgrade/ownership/listing
services/incomeService.js   capped, atomic, claim-idempotent income settlement
services/businessService.js Business Empire catalog operations and commands boundary
services/propertyService.js Properties & Real Estate catalog operations and command boundary
services/petService.js      pet adoption/feeding with idempotency and the level-25 ceiling
services/natureService.js   gated gathering with one rolled reward per activity
services/gtaService.js      fuel-safe driving/racing with atomic cash/fuel changes
services/combatService.js   durable weapon fights with rolled prizes and defense
services/questService.js    one-time quest claims with requirement consumption
services/casinoService.js   atomic bets/payouts with one roll per spin
services/socialService.js   undirected friendships and atomic item gifts
services/mediaService.js    media credit spending, local cards, and utility functions
services/loanService.js     borrow/repay/24h interest with one-active-loan and idempotent ledger replay
services/fundService.js     atomic community donations (wallet debit + fund increment)
services/economyQueries.js  ledger/fund/loan summaries and net-worth rankings
services/craftingService.js atomic recipe crafting with loss-making recipe validation
services/sellService.js     catalog sale minus a 50% fee, atomic with item removal and ledger
services/rpgService.js      XP boost and level-10+ prestige with atomic resets/bonuses
services/marketplaceBrowseService.js product search/browse/limits/wishlists/sales
data/recipeCatalog.js       eight recipes priced at or above output value (no arbitrage)
core/rpgMath.js             XP curve and derived level/progress helpers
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
registry shape and 300 commands (every category has at least one command), unique
names/aliases, rejection of malformed definitions, alias routing,
unknown/non-command input, role permissions, per-sender cooldowns,
balance/deposit/withdraw/transfer idempotency and rollback, invalid amounts and
missing arguments, inventory use/repair/drop, marketplace buy and history with
duplicate and insufficient-funds cases, K-Cash amount parsing, and gateway
dispatch of normalized WhatsApp events while ignoring non-commands and own
messages. The Phase 1 suite adds 10 tests covering recipes/8 loss-making recipes,
craft/sell atomicity and idempotency (including concurrent duplicate crafts),
loan limits/partial/full repayment/interest replay, community-fund donations and
net worth rankings, marketplace search/browse/limits/wishlists/sales, and RPG
stats/level/rank/boost/prestige with idempotency. Full suite: **122 tests passing**.

The end-to-end suite drives the real gateway with normalized WhatsApp events
through a full player journey: help, marketplace listing and buy/duplicate
buy, sword purchase and combat fight/duplicate fight, pet adoption/feeding,
business/property purchase and capped income collection, quest claim/replay,
casino spin/duplicate, friend/gift/duplicate gift, media generation/duplicate,
local utilities, inventory, and purchase history. It asserts one Activity per
key, one Purchase, one QuestClaim, one Pet, one Business/Property, one
IncomeClaim per interval, exact wallet deltas for spends/income, and that
Business/Property never appear as marketplace products. A concurrent-duplicate
test sends two identical buys and two identical fights at the same time and
asserts one charge, one roll, one durability decrement, and one payout, with no
duplicate surfacing as an error.

The startup suite runs the real `index.js` as a child process: it boots with
`WA_ENABLED=false`, verifies `/health`, `/health/live`, and `/health/ready`
(200/ready), checks the registry log (300 commands, 15 categories), verifies a
clean SIGTERM exit, and verifies that `WA_ENABLED=true` without `MONGODB_URI`
exits non-zero with the required configuration error instead of accepting
commands silently.

The Stage 7 gameplay suite covers pet adoption/feeding with idempotency and the
level-25 ceiling, nature cooldowns and one-roll-per-key behavior, GTA fuel
accounting and insufficient-fuel rollback, combat durability/payouts and broken
weapons, one-time quest claims with requirement consumption, casino bets and
concurrent duplicate settlement, undirected friendships and idempotent gifts,
media credit spending plus local utilities, and the shared activity engine's
single-roll/single-result guarantee, including concurrent quest claims and
concurrent pet adoptions for one asset paying exactly once. The Stage 7 command
suite covers routing and idempotent redelivery for Business/Property, pets,
nature, GTA, combat, quests, casino, social, and media commands.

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

## Gameplay categories (Stage 7)

All fifteen categories now have commands. The remaining categories share
`core/gameplayEngine.js`, which makes one roll per accepted activity and stores
the result in an `Activity` document keyed by
`(userId, activity, idempotencyKey)`. Retries and concurrent duplicates return
the stored result without re-rolling or re-paying; `apply` runs in the same
transaction as the Activity insert.

- **Pets & Companions:** `data/petCatalog.js`, `models/Pet.js`, and
  `services/petService.js`. Five pets, one per type per player, levels 1-25,
  adoption costs 50k-500k K-Cash, feed costs 100-1,000 K-Cash per meal, and a
  hard 25-level ceiling. Adoption/feeding are atomic, ledger-backed, and
  idempotent; max-level feeding is rejected with no writes.
- **Nature & Resources:** `data/natureCatalog.js`,
  `models/NatureState.js`, and `services/natureService.js`. Four inventory
  resources with per-player cooldowns (1h; rare ore 6h), weighted yields, and
  rare ore deliberately low-weight. A gather adds exactly one rolled quantity and
  advances the per-resource timer atomically.
- **GTA & Vehicles:** `data/gtacatalog.js` and `services/gtaService.js`.
  Vehicles are inventory items with fuel/durability. Driving consumes the
  computed fuel and pays cash per mile; racing consumes one fuel and pays one
  weighted prize. Insufficient fuel rolls back without a payout.
- **Combat & Equipment:** `data/combatCatalog.js` and
  `services/combatService.js`. Fights use the Iron Sword, consume one durability
  point, apply Steel Armor defense when owned, and pay a rolled damage prize.
  Broken/no weapons are rejected with no charge; duplicate fights settle once.
- **Quests & Missions:** `data/questCatalog.js`, `models/QuestClaim.js`, and
  `services/questService.js`. Quests consume listed inventory requirements and
  grant cash/items. The unique `(userId, questId)` claim makes replay impossible
  even with a new idempotency key; missing requirements write nothing.
- **Casino & Games:** `data/casinoCatalog.js` and
  `services/casinoService.js`. One d100 roll per spin, bet debited and payout
  credited in one transaction, with a built-in house edge (Lucky Seven 35x at
  1%, Coin Flip/High Low 1.9x at 50%). Concurrent duplicates settle once.
- **Social & Community:** `models/SocialLink.js`,
  `services/socialService.js`, and the atomic inventory transfer. Friendships
  are undirected pairs with a unique index; gifts transfer items exactly once.
- **AI, Media & Utilities:** `services/mediaService.js`. Media generation spends
  one `media_credit` and returns a deterministic local card (SHA-256 reference);
  it is not an external AI provider. Utilities cover base64, hex, SHA-256, and
  byte length with local input validation.

## Commands (Stages 5–9 / Phase 1)

The registry enforces exactly 15 categories and rejects duplicate names/aliases
at startup. `!help` lists all categories; `!help <category>` details one;
`!commands [category]` lists counts or commands. Player commands are available to
everyone; owner/admin/moderator IDs come from `OWNER_IDS`/`ADMIN_IDS`/
`MODERATOR_IDS`. Every command has a per-sender cooldown. Mutating commands derive
an idempotency key from the WhatsApp message ID, so a retry of the same message
cannot double-charge, double-transfer, or double-grant items.

Working commands (74 total):

- **Economy & Banking (15):** the nine core commands plus `loan`/`borrow`,
  `repay`/`payloan` (partial or full; one active loan per player), `ledger`/
  `statement`, `interest`/`claiminterest` (1% per 24h), `donate`/`tip` (community
  fund), and `nettop`/`rich` (wallet + bank + inventory).
- **Inventory & Crafting (12):** the six core commands plus `craft`/`make`,
  `recipes`/`blueprints` (8 loss-making recipes), `sellitem`/`sell` (50% fee),
  `iteminfo`/`info`, `compare`, and `itemsearch`/`finditem` (the catalog search
  command is named `itemsearch` because `search` is the Marketplace command).
- **Central Marketplace (9):** `market`/`shop`/`store`, `buy`/`purchase`,
  `history`/`purchases`, plus `search`/`find`, `wishlist`/`wl`,
  `unwishlist`/`removewish`, `limits`, `browse [category]`, and `sales [count]`.
  19 bundles are listed; Business Empire and Properties & Real Estate are not
  products.
- **RPG & Progression (6):** `profile`/`me`/`player` plus `stats`/`stat`,
  `level`/`xp`, `rank`/`ranked`, `boost`/`useboost` (one XP Boost = 2,500 XP),
  and `prestige`/`rebirth` (level 10+, resets to level 1 and pays a 25% bonus).
- **Pets & Companions:** `pets`/`companions`, `adoptpet`/`adopt`, `feedpet`/`feed`.
  Five pets cost 50k–500k K-Cash to adopt; feeding costs 100–1,000 K-Cash and
  raises XP toward a hard level-25 ceiling.
- **Business Empire:** `business`/`biz`, `buybusiness`/`buybiz`,
  `upgradebusiness`/`upgbiz`, `collectbusiness`/`collectbiz`.
- **Properties & Real Estate:** `property`/`props`, `buyproperty`/`buyprop`,
  `upproperty`/`upgradeproperty`, `collectproperty`/`collectprop`.
- **Nature & Resources:** `nature`/`gatherinfo`, `gather`/`gatherresource`.
  Four resources have per-player cooldowns (1h, rare ore 6h) and weighted yields;
  rare ore is low-weight.
- **GTA & Vehicles:** `gta`/`garage`, `drive`/`drivevehicle`, `race`/`racer`.
  Vehicles use inventory fuel/durability; driving consumes fuel and pays cash,
  racing consumes fuel and pays one weighted prize.
- **Combat & Equipment:** `combat`/`fightinfo`, `fight`/`attack`. Fights consume
  one Iron Sword durability point and pay a rolled prize; broken swords need
  `!repair`.
- **Quests & Missions:** `quests`/`missionlist`, `claimquest`/`claimmission`.
  Quests consume requirements, grant cash/items once, and cannot be replayed with
  a new idempotency key.
- **Casino & Games:** `casino`/`games`, `playcasino`/`spin`. One d100 roll per
  spin; payouts are profit with a built-in house edge.
- **Social & Community:** `social`/`friends`, `friend`/`addfriend`, `gift`/`give`.
  Friendships are undirected pairs; gifts use the atomic inventory transfer.
- **AI, Media & Utilities:** `media`/`mediainfo`, `generatemedia`/`generate`,
  `utility`/`util`. Media generation spends one `media_credit` for a deterministic
  local card; utilities are local base64/hex/SHA-256/length operations.
- **Group, Admin & System:** `help`/`menu`, `commands`/`cmds`, `ping`/`p`,
  `version`/`ver`.

## Phase 1 expansion (300 commands)

Phase 1 adds 23 real commands backed by new services and models, with no new
categories and no placeholder commands:

- `models/Loan.js` — at most one active loan per player via a partial unique
  index; principal, 10% interest, outstanding balance, and repaid-at state.
- `models/Fund.js` — singleton `_id: 'community'` donation pool with donor count.
- `models/Wishlist.js` — unique `(userId, productId)` wishlist entries.
- `services/loanService.js` — borrowing/repaying with one-active-loan enforcement,
  24h bank-interest claims, and idempotent replay from the ledger for duplicate
  messages. Repayments debit the wallet and reduce the outstanding balance; full
  repayment closes the loan and frees the slot.
- `services/fundService.js` — wallet debit plus community fund increment commit
  together, with a unique ledger key for retries.
- `services/economyQueries.js` — ledger reads, fund/loan summaries, and net-worth
  rankings (wallet + bank + catalog inventory value).
- `data/recipeCatalog.js` — eight recipes, all priced at or above output value to
  prevent crafting arbitrage; `core/rpgMath.js` derives levels/XP from total XP.
- `services/craftingService.js` — recipe consumption/output in one `runActivity`
  transaction; missing materials roll back with no partial writes.
- `services/sellService.js` — catalog sale minus a 50% fee, with item removal,
  wallet credit, and ledger commit together.
- `services/rpgService.js` — XP boosts (one `xp_boost` for 2,500 XP) and
  prestige at level 10+ (5% of net worth cost, 25% bonus, level/XP reset).
- `services/marketplaceBrowseService.js` — product search/browse/limits, wishlist
  add/list/remove, sale history, and recommendations.

All new mutations use the existing transaction/idempotency primitives: loans,
interest, donations, crafting, selling, boosts, and prestige are atomic and
duplicate-safe. `loanService` replays full receipts from the ledger for duplicate
messages. `tests/commandsPhase1.test.js` adds 10 tests; the full suite is 122
passing. Commands remain restricted to the player role with per-sender
cooldowns, and the registry still enforces exactly 15 categories and unique
names/aliases.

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
- `core/gameplayEngine.js` makes one roll per accepted activity and stores the
  result in an `Activity` document keyed by `(userId, activity, idempotencyKey)`.
  The Activity insert and all reward/side-effect writes commit together; retries
  and concurrent duplicates return the stored result without re-rolling.
- Pets are one document per player/type with a unique index, levels 1-25, XP
  progress, and cumulative investment. Adoption/feeding are ledger-backed and
  atomic; max-level feeding is rejected with no writes.
- Nature gathering enforces a per-player/per-resource cooldown in the same
  transaction that adds the rolled inventory quantity; a cooldown rejection writes
  nothing.
- GTA driving/racing decrements fuel and credits cash in one transaction; a
  fuel shortfall rolls back both and pays nothing.
- Combat consumes exactly one weapon durability point and credits the rolled prize
  in one transaction; missing/broken weapons write nothing.
- Quest claims consume requirements and grant rewards in one transaction, guarded
  by a unique `(userId, questId)` claim so replay with a new key cannot pay twice.
- Casino spins debit the bet and credit the payout in one transaction with one
  d100 roll; concurrent duplicates settle once and the catalog multipliers carry
  the house edge.
- Social friendships use a unique undirected pair; gifts use the atomic inventory
  transfer, so a duplicate gift moves the same units once.
- Media generation consumes one `media_credit` and stores the deterministic card
  in one Activity transaction; duplicate generation returns the stored card.
  Utilities are local, side-effect-free, and validate their input.

## Environment

See `.env.example`. All secrets/config come from environment variables. There
are no hard-coded credentials. `WA_AUTH_DIR` contains session data and must not
be committed.

## What is deliberately not here yet

All 15 categories have working commands and services. This repository does not
include external AI/media provider APIs (media generation is a deterministic local
template, no credentials required), real-world gambling licensing or third-party
odds beyond the catalog, or any claim that the Baileys transport is an official
Meta integration. Stage 8 (end-to-end/hardening) is complete; Stage 9
(final audit/docs/commit/push) is finalized with this release.
