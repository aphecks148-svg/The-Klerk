'use strict';

const InventoryItem = require('../models/InventoryItem');
const ItemTransfer = require('../models/ItemTransfer');
const User = require('../models/User');
const { getItem } = require('../data/itemCatalog');
const { withTransaction } = require('../core/transactions');
const { formatMinor } = require('../core/money');

const MAX_KEY_LENGTH = 200;

class InventoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'InventoryError';
    this.code = code;
  }
}

function assertPlayerId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new InventoryError('USER_NOT_FOUND', 'A valid player userId is required.');
  }
}

async function assertUserExists(userId, session) {
  const exists = await User.exists({ userId }).session(session);
  if (!exists) throw new InventoryError('USER_NOT_FOUND', `Unknown player: ${userId}`);
}

function assertQuantity(qty) {
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    throw new InventoryError('INVALID_QUANTITY', 'Quantity must be a positive integer.');
  }
  return qty;
}

function requireItem(itemId) {
  if (typeof itemId !== 'string') {
    throw new InventoryError('INVALID_ITEM', 'itemId must be a string.');
  }
  const item = getItem(itemId);
  if (!item) throw new InventoryError('INVALID_ITEM', `Unknown item: ${itemId}`);
  return item;
}

function requireIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim() === '' || key.length > MAX_KEY_LENGTH) {
    throw new InventoryError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
  return key;
}

function defaultsFor(item) {
  return {
    durable: Boolean(item.durable),
    maxDurability: item.maxDurability || 0,
    durability: item.durable ? item.durability : 0,
    broken: false,
    fuel: item.storage === 'vehicle' ? item.fuel : null,
    maxFuel: item.storage === 'vehicle' ? item.maxFuel : 0,
    equipped: false,
  };
}

function routeForItem(item, line) {
  if (!item) return 'inventory';
  if (item.storage === 'vehicle') return 'vehicle';
  if (item.storage === 'equipment') return line.equipped ? 'equipment' : 'inventory';
  return 'inventory';
}

/**
 * Add qty of a catalog item to the player's general inventory. Stacks merge;
 * the stack limit is enforced inside the transaction. The unique
 * (userId, itemId) index means a player can never hold two rows of one item.
 */
async function addItemWithinSession(userId, itemId, qty, session) {
  await assertUserExists(userId, session);
  const item = requireItem(itemId);
  assertQuantity(qty);
  if (qty > item.maxStack) {
    throw new InventoryError('STACK_LIMIT', `Cannot stack more than ${item.maxStack} of ${item.name}.`);
  }

  const existing = await InventoryItem.findOne({ userId, itemId }).session(session).lean();
  if (existing && existing.qty + qty > item.maxStack) {
    throw new InventoryError('STACK_LIMIT', `Cannot stack more than ${item.maxStack} of ${item.name}.`);
  }

  const update = existing
    ? { $inc: { qty } }
    : { $setOnInsert: defaultsFor(item), $inc: { qty } };

  const saved = await InventoryItem.findOneAndUpdate(
    { userId, itemId },
    update,
    { new: true, upsert: !existing, setDefaultsOnInsert: true, session },
  ).lean();

  return { itemId, qty: saved.qty, maxStack: item.maxStack, line: saved };
}

async function addItem(userId, itemId, qty) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  assertQuantity(qty);
  if (qty > item.maxStack) {
    throw new InventoryError('STACK_LIMIT', `Cannot stack more than ${item.maxStack} of ${item.name}.`);
  }
  return withTransaction((session) => addItemWithinSession(userId, itemId, qty, session));
}

/**
 * Remove qty of an item. The decrement is conditional on enough stock, so an
 * insufficient removal leaves the inventory untouched and writes no partial row.
 */
async function removeItemWithinSession(userId, itemId, qty, session) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  assertQuantity(qty);

  await assertUserExists(userId, session);

  const existing = await InventoryItem.findOne({ userId, itemId }).session(session);
  if (!existing) throw new InventoryError('ITEM_NOT_FOUND', `You do not have ${item.name}.`);
  if (existing.qty < qty) {
    throw new InventoryError('INSUFFICIENT_ITEMS', `Not enough ${item.name} (have ${existing.qty}).`);
  }

  const updated = await InventoryItem.findOneAndUpdate(
    { _id: existing._id, qty: { $gte: qty } },
    { $inc: { qty: -qty } },
    { new: true, session },
  ).lean();

  if (!updated) throw new InventoryError('INSUFFICIENT_ITEMS', `Not enough ${item.name}.`);

  if (updated.qty === 0) {
    await InventoryItem.deleteOne({ _id: updated._id }, { session });
    return { itemId, removed: qty, remaining: 0, deleted: true };
  }

  return { itemId, removed: qty, remaining: updated.qty, deleted: false };
}

async function removeItem(userId, itemId, qty) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  assertQuantity(qty);

  return withTransaction((session) => removeItemWithinSession(userId, itemId, qty, session));
}

async function useOnceWithinSession(userId, itemId, session) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  if (!item.durable) {
    throw new InventoryError('NOT_DURABLE', `${item.name} is a consumable and cannot be used as a reusable tool.`);
  }

  await assertUserExists(userId, session);

  const doc = await InventoryItem.findOne({ userId, itemId }).session(session);
  if (!doc) throw new InventoryError('ITEM_NOT_FOUND', `You do not have ${item.name}.`);
  if (doc.qty < 1) throw new InventoryError('INSUFFICIENT_ITEMS', `No ${item.name} left.`);
  if (doc.broken || doc.durability <= 0) {
    throw new InventoryError('BROKEN', `${item.name} is broken; repair it first.`);
  }

  const nextDurability = doc.durability - 1;
  const updated = await InventoryItem.findOneAndUpdate(
    { _id: doc._id, durability: doc.durability, broken: doc.broken },
    { $set: { durability: nextDurability, broken: nextDurability <= 0 } },
    { new: true, session },
  ).lean();

  if (!updated) throw new InventoryError('CONFLICT', 'The item changed while being used; retry.');

  return {
    ok: true,
    itemId,
    remaining: updated.durability,
    broken: updated.broken,
    qty: updated.qty,
  };
}

/**
 * Use one durable item: consume one durability point. Broken items stay in the
 * inventory until repaired; consumables must not be used this way.
 */
async function useOnce(userId, itemId) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  if (!item.durable) {
    throw new InventoryError('NOT_DURABLE', `${item.name} is a consumable and cannot be used as a reusable tool.`);
  }

  return withTransaction(async (session) => {
    await assertUserExists(userId, session);

    const doc = await InventoryItem.findOne({ userId, itemId }).session(session);
    if (!doc) throw new InventoryError('ITEM_NOT_FOUND', `You do not have ${item.name}.`);
    if (doc.qty < 1) throw new InventoryError('INSUFFICIENT_ITEMS', `No ${item.name} left.`);
    if (doc.broken || doc.durability <= 0) {
      throw new InventoryError('BROKEN', `${item.name} is broken; repair it first.`);
    }

    const nextDurability = doc.durability - 1;
    const updated = await InventoryItem.findOneAndUpdate(
      { _id: doc._id, durability: doc.durability, broken: doc.broken },
      { $set: { durability: nextDurability, broken: nextDurability <= 0 } },
      { new: true, session },
    ).lean();

    if (!updated) throw new InventoryError('CONFLICT', 'The item changed while being used; retry.');

    return {
      ok: true,
      itemId,
      remaining: updated.durability,
      broken: updated.broken,
      qty: updated.qty,
    };
  });
}

/**
 * Consume qty of a non-durable item. Durable items must use useOnce/repair so
 * their durability state is not silently destroyed.
 */
async function consumeItem(userId, itemId, qty = 1) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  assertQuantity(qty);
  if (item.durable) {
    throw new InventoryError('NOT_CONSUMABLE', `${item.name} is durable and cannot be consumed this way.`);
  }
  return removeItem(userId, itemId, qty);
}

/** Repair a durable item to full condition. Never affects qty or fuel. */
async function repair(userId, itemId) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  if (!item.durable) {
    throw new InventoryError('NOT_DURABLE', `${item.name} is a consumable and cannot be repaired.`);
  }

  return withTransaction(async (session) => {
    await assertUserExists(userId, session);

    const doc = await InventoryItem.findOne({ userId, itemId }).session(session);
    if (!doc) throw new InventoryError('ITEM_NOT_FOUND', `You do not have ${item.name}.`);
    if (!doc.broken && doc.durability >= item.maxDurability) {
      return { ok: false, reason: 'already_perfect', itemId, durability: doc.durability };
    }

    const updated = await InventoryItem.findOneAndUpdate(
      { _id: doc._id },
      { $set: { durability: item.maxDurability, broken: false } },
      { new: true, session },
    ).lean();

    return { ok: true, itemId, durability: updated.durability, broken: updated.broken };
  });
}

/** Refuel a vehicle to its catalog capacity. Never affects durability or qty. */
async function refuel(userId, itemId) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  if (item.storage !== 'vehicle') {
    throw new InventoryError('NOT_VEHICLE', `${item.name} is not a vehicle.`);
  }

  return withTransaction(async (session) => {
    await assertUserExists(userId, session);

    const doc = await InventoryItem.findOne({ userId, itemId }).session(session);
    if (!doc) throw new InventoryError('ITEM_NOT_FOUND', `You do not have ${item.name}.`);
    if (doc.fuel == null) throw new InventoryError('NOT_VEHICLE', `${item.name} is not a vehicle.`);
    if (doc.fuel >= item.maxFuel) {
      return { ok: false, reason: 'already_full', itemId, fuel: doc.fuel, maxFuel: item.maxFuel };
    }

    const updated = await InventoryItem.findOneAndUpdate(
      { _id: doc._id, fuel: doc.fuel },
      { $set: { fuel: item.maxFuel } },
      { new: true, session },
    ).lean();

    if (!updated) throw new InventoryError('CONFLICT', 'The vehicle changed while refueling; retry.');

    return { ok: true, itemId, fuel: updated.fuel, maxFuel: updated.maxFuel };
  });
}

async function spendFuelWithinSession(userId, itemId, amount, session) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  if (item.storage !== 'vehicle') {
    throw new InventoryError('NOT_VEHICLE', `${item.name} is not a vehicle.`);
  }
  assertQuantity(amount);

  await assertUserExists(userId, session);

  const doc = await InventoryItem.findOne({ userId, itemId }).session(session);
  if (!doc) throw new InventoryError('ITEM_NOT_FOUND', `You do not have ${item.name}.`);
  if (doc.fuel == null) throw new InventoryError('NOT_VEHICLE', `${item.name} is not a vehicle.`);
  if (doc.fuel < amount) {
    throw new InventoryError('INSUFFICIENT_FUEL', `Not enough fuel (have ${doc.fuel}, need ${amount}).`);
  }

  const updated = await InventoryItem.findOneAndUpdate(
    { _id: doc._id, fuel: doc.fuel },
    { $inc: { fuel: -amount } },
    { new: true, session },
  ).lean();

  if (!updated) throw new InventoryError('CONFLICT', 'The vehicle changed while fuel was spent; retry.');

  return { ok: true, itemId, fuel: updated.fuel, spent: amount };
}

/** Spend fuel from a vehicle. Never affects durability or qty. */
async function spendFuel(userId, itemId, amount = 1) {
  assertPlayerId(userId);
  const item = requireItem(itemId);
  if (item.storage !== 'vehicle') {
    throw new InventoryError('NOT_VEHICLE', `${item.name} is not a vehicle.`);
  }
  assertQuantity(amount);

  return withTransaction((session) => spendFuelWithinSession(userId, itemId, amount, session));
}

/** Resolve a player's inventory against the catalog, including market value. */
async function getInventory(userId) {
  assertPlayerId(userId);

  const exists = await User.exists({ userId });
  if (!exists) throw new InventoryError('USER_NOT_FOUND', `Unknown player: ${userId}`);

  const docs = await InventoryItem.find({ userId }).sort({ itemId: 1 }).lean();

  const items = docs.map((doc) => {
    const item = getItem(doc.itemId);
    const valueMinor = item ? doc.qty * item.valueMinor : 0;
    return {
      itemId: doc.itemId,
      name: item ? item.name : 'Unknown item',
      category: item ? item.category : 'Uncatalogued',
      kind: item ? item.kind : 'unknown',
      rarity: item ? item.rarity : 'unknown',
      qty: doc.qty,
      valueMinor,
      value: formatMinor(valueMinor),
      durable: Boolean(doc.durable),
      maxDurability: doc.maxDurability,
      durability: doc.durability,
      broken: Boolean(doc.broken),
      fuel: doc.fuel,
      maxFuel: doc.maxFuel,
      equipped: Boolean(doc.equipped),
      route: routeForItem(item, doc),
      tradable: item ? item.tradable : false,
      purchasable: item ? item.purchasable : false,
      unknown: !item,
    };
  });

  const totalValueMinor = items.reduce((sum, entry) => sum + entry.valueMinor, 0);

  return {
    userId,
    items,
    totalValueMinor,
    totalValue: formatMinor(totalValueMinor),
    unknownCount: items.filter((entry) => entry.unknown).length,
  };
}

async function getInventoryValue(userId) {
  const inventory = await getInventory(userId);
  return inventory.totalValueMinor;
}

/**
 * Move qty of an item between two players atomically. Both sides, the unique
 * transfer record, and any stack-limit checks commit together or not at all.
 */
async function transferItem(fromUserId, toUserId, itemId, qty, options = {}) {
  assertPlayerId(fromUserId);
  assertPlayerId(toUserId);
  if (fromUserId === toUserId) {
    throw new InventoryError('SAME_USER', 'Cannot transfer to the same player.');
  }
  const item = requireItem(itemId);
  assertQuantity(qty);
  if (qty > item.maxStack) {
    throw new InventoryError('STACK_LIMIT', `Cannot stack more than ${item.maxStack} of ${item.name}.`);
  }
  const { idempotencyKey } = options;
  requireIdempotencyKey(idempotencyKey);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withTransaction(async (session) => {
        const existing = await ItemTransfer.findById(idempotencyKey).session(session);
        if (existing) {
          return {
            ok: true,
            idempotent: true,
            fromUserId: existing.fromUserId,
            toUserId: existing.toUserId,
            itemId: existing.itemId,
            qty: existing.qty,
            transferId: String(existing._id),
          };
        }

        await Promise.all([
          assertUserExists(fromUserId, session),
          assertUserExists(toUserId, session),
        ]);

        const source = await InventoryItem.findOne({ userId: fromUserId, itemId }).session(session);
        if (!source || source.qty < qty) {
          throw new InventoryError('INSUFFICIENT_ITEMS', `Not enough ${item.name} to transfer.`);
        }

        const destination = await InventoryItem.findOne({ userId: toUserId, itemId }).session(session);
        if (destination && destination.qty + qty > item.maxStack) {
          throw new InventoryError('STACK_LIMIT', `Cannot stack more than ${item.maxStack} of ${item.name} for the recipient.`);
        }

        const updatedSource = await InventoryItem.findOneAndUpdate(
          { _id: source._id, qty: { $gte: qty } },
          { $inc: { qty: -qty } },
          { new: true, session },
        );

        if (!updatedSource) throw new InventoryError('INSUFFICIENT_ITEMS', `Not enough ${item.name} to transfer.`);

        if (updatedSource.qty === 0) {
          await InventoryItem.deleteOne({ _id: updatedSource._id }, { session });
        }

        if (destination) {
          await InventoryItem.updateOne({ _id: destination._id }, { $inc: { qty } }, { session });
        } else {
          await InventoryItem.updateOne(
            { userId: toUserId, itemId },
            { $setOnInsert: defaultsFor(item), $inc: { qty } },
            { upsert: true, setDefaultsOnInsert: true, session },
          );
        }

        await ItemTransfer.create(
          [
            {
              _id: idempotencyKey,
              fromUserId,
              toUserId,
              itemId,
              qty,
            },
          ],
          { session },
        );

        return {
          ok: true,
          idempotent: false,
          fromUserId,
          toUserId,
          itemId,
          qty,
          fromRemaining: updatedSource.qty,
          toQty: destination ? destination.qty + qty : qty,
          transferId: idempotencyKey,
        };
      });
    } catch (err) {
      if (err && err.code === 11000) {
        const existing = await ItemTransfer.findById(idempotencyKey).lean();
        if (existing) {
          return {
            ok: true,
            idempotent: true,
            fromUserId: existing.fromUserId,
            toUserId: existing.toUserId,
            itemId: existing.itemId,
            qty: existing.qty,
            transferId: String(existing._id),
          };
        }
      }
      throw err;
    }
  }

  throw new InventoryError('DUPLICATE_IN_PROGRESS', 'The transfer is still being processed; retry shortly.');
}

module.exports = {
  InventoryError,
  addItem,
  addItemWithinSession,
  removeItem,
  removeItemWithinSession,
  consumeItem,
  useOnce,
  useOnceWithinSession,
  repair,
  refuel,
  spendFuel,
  spendFuelWithinSession,
  getInventory,
  getInventoryValue,
  transferItem,
  routeForItem,
  defaultsFor,
};