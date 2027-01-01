# iKON-WHATSAPP — Stage 4 Central Marketplace status

Stage 1 (audit + WhatsApp transport): 19 tests passing with fake sockets.
Stage 2 (database, player profiles, central economy): 16 tests passing.
Stage 3 (item catalog, one inventory, atomic operations, idempotent transfers): 11 tests passing.
Stage 4 (Central Marketplace registry and checkout): 12 tests passing.

Full suite: **58 tests passing** against in-memory MongoDB replica sets where
transactions are required.

## Implemented

- `data/marketplaceCatalog.js` — one Central Marketplace registry of 19 priced
  bundles. Each product references a catalog item, grants a fixed quantity, has a
  minor-unit price and per-purchase quantity cap, and carries a description.
  Startup validation rejects duplicate IDs, unknown/non-purchasable items,
  Business/Property items or categories, non-positive prices/quantities, and
  missing names/descriptions. Business Empire and Properties & Real Estate are
  not products and cannot be purchased by ID.
- `models/Purchase.js` — one document per successful checkout. The `_id` is the
  caller's idempotency key; the document records buyer, product, granted quantity,
  unit/total price, resulting wallet balance, and timestamp. Unique indexes support
  buyer and product history.
- `services/marketplaceService.js`:
  - `listProducts` / `getProduct` enrich the registry with item name, category,
    rarity, storage route, catalog value, formatted price, and quantity limits;
    listings are price-sorted.
  - `purchase` runs one transaction: conditional wallet debit -> append-only
    `Transaction` row -> inventory grant via `addItemWithinSession` -> Purchase
    idempotency record. Any failure rolls back all four. Duplicate and concurrent
    duplicates return the original receipt; insufficient funds and stack limits
    leave no purchase/ledger/inventory changes.
  - `getPurchaseHistory` returns newest-first receipts with a bounded limit.
  - Checkouts debit wallet only (never bank) and enforce recipient stack limits at
    grant time.

## Verification

- 12 marketplace tests pass, including concurrent duplicate purchases (exactly one
  charge/grant), sequential duplicates, concurrent different purchases, insufficient
  funds, stack-limit rollback, invalid products/quantities/keys, unknown buyers,
  purchase history ordering/limits, and Business/Product ID rejection.
- Full suite: 58 passing.

## Not implemented yet

Quests/missions, businesses, properties, casinos, social features, commands,
permissions/cooldowns, and the 15-category registry are Stage 5+. Purchase flows
now provide the idempotency/checkout pattern those features must reuse; they must
be implemented and tested, not stubbed as finished features.