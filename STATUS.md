# iKON-WHATSAPP — Stage 3 inventory and item integrity status

Stage 1 (audit + WhatsApp transport) is complete: 19 transport tests pass with
fake sockets, and the app serves `/health` without a WhatsApp session.

Stage 2 (database, player profiles, central economy) is complete: 16 tests pass
against an in-memory MongoDB replica set, including atomic/idempotent credits,
debits, moves, and claims.

Stage 3 adds the single item catalog and the one-inventory guarantee. All 11 Stage
3 tests pass. The full suite is 46 tests passing.

## Implemented

- `data/itemCatalog.js` — one frozen catalog of 24 items across gameplay
  categories. Each item has name, category, kind, rarity, integer minor-unit value,
  stack limit, storage route (inventory/equipment/vehicle), durability/fuel
  defaults, acquisition rule, drop rate, tradability, and purchasability. The
  catalog rejects duplicates, invalid values/stacks/rarities, non-purchasable
  items marked purchasable, and any Business/Property category or `business_`/`property_`
  item ID. Business Empire and Properties & Real Estate are not inventory items.
- `models/InventoryItem.js` — one row per `(userId, itemId)` with a unique index,
  quantity, durability/fuel state, and equipped flag. The unique index makes
  duplicate stacks impossible at the database level.
- `models/ItemTransfer.js` — append-only transfer ledger whose `_id` is the caller's
  idempotency key.
- `core/money.js` / `core/transactions.js` — shared formatter and transaction runner
  used by the economy and inventory services.
- `services/inventoryService.js`:
  - `addItem`: merges into one stack, enforces the catalog stack limit, initializes
    catalog-derived durability/fuel/equipped state, and runs in a transaction with
    a player-exists check.
  - `removeItem`: conditional decrement, insufficient-stock error, deletes the row
    at zero, and never writes a partial state.
  - `useOnce`: durable items only, rejects broken/consumable items, decrements one
    durability point, and flags the item broken at zero.
  - `repair`: restores a durable item to full condition and reports
    `already_perfect` when no repair is needed; never touches qty/fuel.
  - `refuel` / `spendFuel`: vehicle-only, fuel-conditional, and atomic; refuel
    reports `already_full`, spend rejects insufficient fuel without a partial change.
  - `getInventory` / `getInventoryValue`: resolves every row through the catalog,
    computes total minor-unit value, marks unknown rows zero-value, and exposes the
    route (`inventory`, `equipment` when equipped, or `vehicle`).
  - `transferItem`: one transaction checks both players, source stock, recipient
    stack limit, decrements the source, inserts/increments the destination, and
    writes the `ItemTransfer` idempotency record. Duplicate and concurrent duplicates
    return the original result; insufficient stock or stack limits leave both sides
    unchanged.

## Verification

- `npm test`: 46 tests pass (19 transport, 16 economy/player, 11 inventory/catalog).
- Inventory tests include concurrent same-item additions (one row, combined qty),
  concurrent adds/removes, duplicate and concurrent item transfers, stack-limit
  rejection, and no partial writes on failed transfers.

## Not implemented yet

The Central Marketplace/product registry and checkout, quests/missions, pets,
vehicles-as-gameplay, businesses, properties, casinos, social features, commands,
permissions/cooldowns, and the 15-category registry are Stage 4+. They must be
implemented and tested with the one-economy/one-inventory guarantees, not stubbed
as finished features. Purchase flows will add a checkout idempotency boundary and
call these inventory primitives atomically.