'use strict';

const mongoose = require('mongoose');

/**
 * One line per player/item. The unique (userId, itemId) index is the
 * "one general inventory" guarantee at the database level: a player can never
 * hold two stacks of the same item, and every mutation is conditional/atomic.
 */
const inventoryItemSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    itemId: { type: String, required: true, index: true },
    qty: { type: Number, required: true, min: 0 },

    // Runtime state resolved from the catalog on insertion; the catalog remains
    // the source of truth for value, name, and trade rules.
    durable: { type: Boolean, default: false },
    maxDurability: { type: Number, default: 0, min: 0 },
    durability: { type: Number, default: 0, min: 0 },
    broken: { type: Boolean, default: false },
    fuel: { type: Number, default: null, min: 0 },
    maxFuel: { type: Number, default: 0, min: 0 },
    equipped: { type: Boolean, default: false },
  },
  { timestamps: true },
);

inventoryItemSchema.index({ userId: 1, itemId: 1 }, { unique: true });
inventoryItemSchema.index({ userId: 1, qty: -1 });

module.exports = mongoose.models.InventoryItem || mongoose.model('InventoryItem', inventoryItemSchema);