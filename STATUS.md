# iKON-WHATSAPP — Stage 5 Command Registry status

Stage 1 (audit + WhatsApp transport): 19 tests passing with fake sockets.
Stage 2 (database, player profiles, central economy): 16 tests passing.
Stage 3 (item catalog, one inventory, atomic operations, idempotent transfers): 11 tests passing.
Stage 4 (Central Marketplace registry and checkout): 12 tests passing.
Stage 5 (15-category registry, permissions/cooldowns, router/gateway, working commands): 15 tests passing.

Full suite: **79 tests passing** against in-memory MongoDB replica sets where
transactions are required.

## Implemented

- `core/commandRegistry.js` — exactly 15 frozen categories with the required
  names/order, command and alias uniqueness, category/permission/cooldown
  validation, immutable command records, resolution by name or alias, and
  per-category listing/counts. Registration is fail-fast; `createRegistry` runs
  a full assertion pass.
- `core/permissions.js` — ranks player < moderator < admin < owner,
  `resolveRole`, `ensurePermission`, and comma/array/set ID parsing.
  `OWNER_IDS`/`ADMIN_IDS`/`MODERATOR_IDS` come from the environment.
- `core/cooldowns.js` — injectable per-sender/per-command cooldowns with lazy
  expiry, exact remaining time, reset/clear, and validation.
- `core/router.js` — neutral `!`/`/` command parsing, alias resolution, permission
  denial, per-sender cooldowns, argument arrays, handler error capture, and
  user-facing replies. Handlers never see transport objects.
- `core/gateway.js` — maps a normalized WhatsApp event to a router call and supplies
  a `send(chatId, text)` reply callback. Ignores own messages and non-commands.
- `index.js` — builds the registry at startup (fails fast on a malformed command),
  logs command/category counts, and routes live WhatsApp messages through the
  gateway. With `WA_ENABLED=false` the app still starts and serves health.
- `commands/` — 23 working commands across five categories, all wired to the
  economy, inventory, and marketplace services:
  - Economy & Banking (9): `balance`/`bal`/`wallet`, `bank`/`vault`,
    `deposit`/`dep`, `withdraw`/`wd`, `transfer`/`pay`/`send`, `daily`,
    `weekly`, `monthly`, `leaderboard`/`top`.
  - Inventory & Crafting (6): `inventory`/`inv`/`i`, `value`/`worth`, `use`/`useitem`,
    `drop`/`discard`, `repair`/`fix`, `refuel`/`fuel`.
  - Central Marketplace (3): `market`/`shop`/`store`, `buy`/`purchase`,
    `history`/`purchases`.
  - RPG & Progression (1): `profile`/`me`/`player`.
  - Group, Admin & System (4): `help`/`menu`, `commands`/`cmds`, `ping`/`p`,
    `version`/`ver`.
- `commands/_helpers.js` — argument validation, K-Cash parsing/formatting,
  stable message-ID idempotency keys, and consistent inventory/marketplace text.
- `core/money.js` — amount parsing now treats bare integers as K-Cash
  (`100` = 100 K-Cash) and suffixes as multipliers (`10k`, `500k`, `1m`, `5b`,
  `2t`), matching the display format.
- `models/MoneyTransfer.js` — one document per player-to-player transfer; `_id` is
  the caller's idempotency key and stores both resulting balances.
- `services/economyService.js` — added `transferTo`: one transaction with a
  conditional sender debit, recipient credit, two append-only ledger rows, and the
  MoneyTransfer idempotency record; duplicates/concurrent duplicates return the
  original result; insufficient/unknown/self transfers write nothing.

## Verification

- 15 command tests pass: registry shape (15 categories, 23 commands, unique
  identities), malformed-definition rejection, alias routing, unknown/non-command
  input, player/moderator/admin/owner permissions, per-sender cooldowns without
  blocking others, balance/deposit/withdraw/transfer with duplicate and concurrent
  safety, insufficient-funds rollback, invalid amounts/missing arguments, inventory
  use/repair/drop, marketplace buy/history with duplicate and insufficient-funds
  cases, K-Cash parsing, help/commands coverage of all 15 categories, and gateway
  dispatch while ignoring non-commands and own messages.
- Full suite: 79 passing (19 transport + 16 economy/player + 11 inventory/catalog
  + 12 marketplace + 15 commands).
- Startup smoke with `WA_ENABLED=false`: loads 23 commands/15 categories, serves
  `/health` 200/ready.

## Not implemented yet

Quests/missions, businesses, properties, casinos, social features, and media/AI
gameplay are Stage 6+. The ten remaining categories are registered with zero
commands; `!help`/`!commands` report that honestly. They must be implemented and
tested, not stubbed as finished features.