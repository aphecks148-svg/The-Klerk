'use strict';

const Purchase = require('../models/Purchase');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { withTransaction } = require('../core/transactions');
const { formatMinor } = require('../core/money');
const { getItem } = require('../data/itemCatalog');
const {
  PRODUCTS,
  PRODUCT_COUNT,
  getProduct: getCatalogProduct,
} = require('../data/marketplaceCatalog');
const { addItemWithinSession, InventoryError } = require('./inventoryService');

const MAX_MONEY = Number.MAX_SAFE_INTEGER;
const MAX_KEY_LENGTH = 200;
const MAX_HISTORY = 50;

class MarketplaceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MarketplaceError';
    this.code = code;
  }
}

function assertPlayerId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new MarketplaceError('USER_NOT_FOUND', 'A valid buyerId is required.');
  }
}

function assertQuantity(qty) {
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    throw new MarketplaceError('INVALID_QUANTITY', 'Quantity must be a positive integer.');
  }
  return qty;
}

function requireIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim() === '' || key.length > MAX_KEY_LENGTH) {
    throw new MarketplaceError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
  return key;
}

function enrichProduct(product) {
  const item = getItem(product.itemId);
  if (!item) return null;
  return {
    productId: product.productId,
    name: product.name,
    itemId: product.itemId,
    itemName: item.name,
    category: item.category,
    rarity: item.rarity,
    grantQty: product.grantQty,
    priceMinor: product.priceMinor,
    price: formatMinor(product.priceMinor),
    maxPurchaseQty: product.maxPurchaseQty,
    description: product.description,
    storage: item.storage,
    itemValueMinor: item.valueMinor * product.grantQty,
  };
}

function listProducts() {
  return Object.values(PRODUCTS)
    .map(enrichProduct)
    .filter(Boolean)
    .sort((a, b) => a.priceMinor - b.priceMinor || a.productId.localeCompare(b.productId));
}

function getProduct(productId) {
  const product = getCatalogProduct(productId);
  return product ? enrichProduct(product) : null;
}

function toReceipt(doc, idempotent) {
  return {
    ok: true,
    idempotent,
    purchaseId: String(doc._id),
    buyerId: doc.buyerId,
    productId: doc.productId,
    itemId: doc.itemId,
    qty: doc.qty,
    grantQty: doc.grantQty,
    unitPriceMinor: doc.unitPriceMinor,
    totalMinor: doc.totalMinor,
    total: formatMinor(doc.totalMinor),
    balanceAfter: doc.balanceAfterMinor,
    createdAt: doc.createdAt,
  };
}

/**
 * Buy a product bundle with one atomic, idempotent transaction:
 *   conditional wallet debit -> append-only ledger row -> inventory grant ->
 *   Purchase idempotency record. Any failure rolls back all four.
 */
async function purchase({ buyerId, productId, qty = 1, idempotencyKey } = {}) {
  assertPlayerId(buyerId);
  const product = getCatalogProduct(productId);
  if (!product) throw new MarketplaceError('INVALID_PRODUCT', `Unknown product: ${productId}`);
  assertQuantity(qty);
  if (qty > product.maxPurchaseQty) {
    throw new MarketplaceError('EXCEEDS_MAX_QUANTITY', `You can buy at most ${product.maxPurchaseQty} of ${product.name} at once.`);
  }

  const total = product.priceMinor * qty;
  const grantQty = product.grantQty * qty;
  if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_MONEY) {
    throw new MarketplaceError('INVALID_TOTAL', 'Purchase total is outside the safe money range.');
  }
  if (!Number.isSafeInteger(grantQty) || grantQty < 1) {
    throw new MarketplaceError('INVALID_QUANTITY', 'Purchase quantity is invalid.');
  }
  requireIdempotencyKey(idempotencyKey);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withTransaction(async (session) => {
        const existing = await Purchase.findById(idempotencyKey).session(session);
        if (existing) return toReceipt(existing, true);

        const buyer = await User.findOneAndUpdate(
          { userId: buyerId, wallet: { $gte: total } },
          { $inc: { wallet: -total } },
          { new: true, session },
        );

        if (!buyer) {
          const exists = await User.exists({ userId: buyerId }).session(session);
          if (!exists) throw new MarketplaceError('USER_NOT_FOUND', `Unknown buyer: ${buyerId}`);
          throw new MarketplaceError('INSUFFICIENT_FUNDS', `Not enough wallet balance (need ${formatMinor(total)}).`);
        }

        await Transaction.create([{
          userId: buyerId,
          kind: 'debit',
          action: 'marketplace.purchase',
          amount: -total,
          balanceAfter: buyer.wallet,
          balanceField: 'wallet',
          counterparty: null,
          idempotencyKey: `${idempotencyKey}:ledger`,
          metadata: {
            productId: product.productId,
            itemId: product.itemId,
            qty,
            totalMinor: total,
          },
        }], { session });

        await addItemWithinSession(buyerId, product.itemId, grantQty, session);

        const [created] = await Purchase.create([{
          _id: idempotencyKey,
          buyerId,
          productId: product.productId,
          itemId: product.itemId,
          qty,
          grantQty,
          unitPriceMinor: product.priceMinor,
          totalMinor: total,
          balanceAfterMinor: buyer.wallet,
          createdAt: new Date(),
        }], { session });

        return toReceipt(created, false);
      });
    } catch (err) {
      if (err instanceof MarketplaceError) throw err;
      if (err instanceof InventoryError) throw new MarketplaceError(err.code, err.message);
      if (err && err.code === 11000) {
        const existing = await Purchase.findById(idempotencyKey).lean();
        if (existing) return toReceipt(existing, true);
        // Another checkout may still be committing; back off and retry.
        await new Promise((resolve) => setTimeout(resolve, 25));
        continue;
      }
      throw err;
    }
  }

  throw new MarketplaceError('DUPLICATE_IN_PROGRESS', 'The purchase is still being processed; retry shortly.');
}

async function getPurchaseHistory(buyerId, limit = 10) {
  assertPlayerId(buyerId);
  const safeLimit = Math.min(MAX_HISTORY, Math.max(1, Number.isInteger(limit) ? limit : 10));
  const docs = await Purchase.find({ buyerId }).sort({ createdAt: -1, _id: -1 }).limit(safeLimit).lean();

  return docs.map((doc) => ({
    purchaseId: String(doc._id),
    productId: doc.productId,
    itemId: doc.itemId,
    qty: doc.qty,
    grantQty: doc.grantQty,
    totalMinor: doc.totalMinor,
    total: formatMinor(doc.totalMinor),
    balanceAfter: doc.balanceAfterMinor,
    createdAt: doc.createdAt,
  }));
}

module.exports = {
  MarketplaceError,
  PRODUCT_COUNT,
  listProducts,
  getProduct,
  purchase,
  getPurchaseHistory,
};