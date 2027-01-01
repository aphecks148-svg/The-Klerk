'use strict';

const { runActivity } = require('../core/gameplayEngine');
const inventoryService = require('./inventoryService');
const { creditWithinSession } = require('./economyService');
const { getItem } = require('../data/itemCatalog');

const SELL_FEE_RATE = 0.5;

class SellError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SellError';
    this.code = code;
  }
}

/**
 * Sell inventory at catalog value minus a 50% fee. The item removal, wallet
 * credit, and sale ledger entry commit together; retries return the original
 * receipt.
 */
async function sellItem(userId, itemId, qty, idempotencyKey) {
  const item = getItem(itemId);
  if (!item) throw new SellError('INVALID_ITEM', `Unknown item "${itemId}".`);

  const grossMinor = item.valueMinor * qty;
  const feeMinor = Math.floor(grossMinor * SELL_FEE_RATE);
  const netMinor = grossMinor - feeMinor;
  if (netMinor <= 0) throw new SellError('INVALID_VALUE', 'This item cannot be sold for a positive amount.');

  return runActivity({
    userId,
    activity: `inventory.sell:${itemId}`,
    idempotencyKey,
    roll: () => ({
      itemId,
      qty,
      grossMinor,
      feeMinor,
      netMinor,
    }),
    apply: async (session, doc) => {
      const result = doc.result;
      const removed = await inventoryService.removeItemWithinSession(
        userId,
        result.itemId,
        result.qty,
        session,
      );
      const credit = await creditWithinSession(userId, result.netMinor, session, {
        action: 'inventory.sell',
        idempotencyKey: `${idempotencyKey}:ledger`,
        metadata: {
          itemId: result.itemId,
          qty: result.qty,
          grossMinor: result.grossMinor,
          feeMinor: result.feeMinor,
          netMinor: result.netMinor,
        },
      });
      return {
        itemId: result.itemId,
        qty: result.qty,
        grossMinor: result.grossMinor,
        feeMinor: result.feeMinor,
        netMinor: result.netMinor,
        balanceAfter: credit.balanceAfter,
        removed: removed.removed,
        deleted: removed.deleted,
      };
    },
  });
}

module.exports = { SellError, SELL_FEE_RATE, sellItem };