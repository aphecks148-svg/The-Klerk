# iKON-WHATSAPP — Stage 6 Business/Property status

Stage 1 (audit + WhatsApp transport): 19 tests passing with fake sockets.
Stage 2 (database, player profiles, central economy): 16 tests passing.
Stage 3 (item catalog, one inventory, atomic operations, idempotent transfers): 11 tests passing.
Stage 4 (Central Marketplace registry and checkout): 12 tests passing.
Stage 5 (15-category registry, permissions/cooldowns, router/gateway, working commands): 15 tests passing.
Stage 6 (Business/Property services, level-50 ceilings, atomic purchases/upgrades, capped idempotent income): 7 tests passing.

Full suite: **86 tests passing** against in-memory MongoDB replica sets where
transactions are required.

## Implemented

- `core/assetMath.js` — shared level-50 asset math: exponential upgrade cost,
  level-scaled income per hour, safe-integer/safe-money validation, and catalog
  validation that every asset caps at exactly 50 and has valid positive costs,
  incomes, and growth rates.
- `data/businessCatalog.js` — five business types (Mining Franchise, Agricultural
  Collective, Restaurant Group, Manufacturing Plant, Logistics Network) with
  entry costs, cost/income growth, level-50 ceilings, and formatted listings.
  Entry costs are 50k–350k K-Cash; late upgrades are enormous
  (logistics level-50 upgrade ≈ 2.50e14 minor; commercial property level-50
  upgrade ≈ 4.84e15 minor).
- `data/propertyCatalog.js` — four property types (Land Parcel, Apartment
  Building, House Portfolio, Commercial Tower) with the same guarantees.
- `models/Business.js` and `models/Property.js` — one document per player and
  asset type, unique `(userId, assetId)`, level 1-50, cumulative
  `investedMinor`, and `lastCollectedAt`. These are separate from
  `InventoryItem`, `itemCatalog`, and Marketplace products.
- `models/IncomeClaim.js` — append-only settlement record with `_id` including
  owner type, player, asset, interval start, and interval end, plus hours, rate,
  income, and resulting wallet balance.
- `services/incomeService.js` — atomic collection: wallet credit, asset timer
  advance, and IncomeClaim record in one MongoDB transaction. One call covers at
  most 12 hours; longer absence is collected in 12-hour chunks on later calls.
  Duplicate/concurrent intervals return the original claim. The claim ID includes
  the end timestamp so a backwards timer reset cannot collide with an older claim
  that started at the same time.
- `services/assetService.js` — generic atomic purchase/upgrade/ownership logic:
  conditional wallet debit, ledger row, ownership creation/level/invested update,
  idempotency via key and asset uniqueness, and safe rollbacks. Business and
  Property are thin typed wrappers over it.
- `services/businessService.js` / `services/propertyService.js` — catalog listing,
  owned-asset listings, purchase, upgrade, and collection APIs with typed errors.
- `services/economyService.js` — added session-aware `creditWithinSession` and
  `debitWithinSession` and refactored `credit`/`debit` to use them, so estate
  income can share one transaction with the asset timer/claim. Existing money
  behavior remains covered by the 16 economy tests.

## Verification

- 7 estate tests pass: catalog/ceiling validation, atomic business purchase with
  duplicate/concurrent idempotency and asset-level idempotency, insufficient funds
  and unknown-asset rollback, upgrade costs/idempotency/concurrency, the level-50
  rejection, unowned-asset rejection, exact interval collection, the 12-hour cap
  with remainder collection, claim-ID collision regression, concurrent duplicate
  collection settling once, property parity, inventory/Marketplace isolation, and
  wallet-ledger balance after purchases/upgrades/income.
- Full suite: 86 passing (19 transport + 16 economy/player + 11 inventory/catalog
  + 12 marketplace + 15 commands + 7 estate).

## Not implemented yet

Business/Property commands (`!business`, `!buybusiness`, `!upgradebusiness`,
`!collectbusiness`, and property equivalents) are Stage 7. Quests, casino, social,
and media gameplay are also Stage 7. The services are complete and tested; they
must not be described as user-facing commands until those commands and their
tests exist.