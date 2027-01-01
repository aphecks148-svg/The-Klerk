'use strict';

const Wishlist = require('../models/Wishlist');
const Transaction = require('../models/Transaction');
const marketplace = require('./marketplaceService');
const inventoryService = require('./inventoryService');
const { getItem } = require('../data/itemCatalog');

const MAX_SEARCH_LIMIT = 50;
const MAX_SALES_LIMIT = 50;

function matchesQuery(product, query) {
  if (!query) return true;
  const haystack = [
    product.productId,
    product.name,
    product.itemId,
    product.itemName,
    product.category,
    product.description,
  ].join(' ').toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function searchProducts(query, limit = 20) {
  const safeLimit = Math.min(MAX_SEARCH_LIMIT, Math.max(1, Number.isInteger(limit) ? limit : 20));
  return marketplace.listProducts().filter((product) => matchesQuery(product, query)).slice(0, safeLimit);
}

function browseProducts(category = '') {
  const wanted = String(category || '').trim().toLowerCase();
  if (!wanted) return marketplace.listProducts();
  return marketplace.listProducts().filter((product) =>
    String(product.category || '').toLowerCase().includes(wanted));
}

function productLimits() {
  return marketplace.listProducts().map((product) => {
    const item = getItem(product.itemId);
    return {
      productId: product.productId,
      name: product.name,
      itemId: product.itemId,
      itemName: product.itemName,
      category: product.category,
      priceMinor: product.priceMinor,
      grantQty: product.grantQty,
      maxPurchaseQty: product.maxPurchaseQty,
      itemMaxStack: item ? item.maxStack : null,
      itemValueMinor: product.itemValueMinor,
    };
  });
}

async function listWishlist(userId) {
  const docs = await Wishlist.find({ userId }).sort({ createdAt: -1, _id: -1 }).lean();
  return docs.map((doc) => {
    const product = marketplace.getProduct(doc.productId);
    return {
      productId: doc.productId,
      addedAt: doc.createdAt,
      product: product || null,
    };
  }).filter((entry) => entry.product !== null);
}

async function addWishlist(userId, productId) {
  const product = marketplace.getProduct(productId);
  if (!product) throw new Error(`Unknown product "${productId}". Use !market to list products.`);
  try {
    await Wishlist.create({ userId, productId });
    return { added: true, already: false, productId };
  } catch (err) {
    if (err && err.code === 11000) {
      return { added: false, already: true, productId };
    }
    throw err;
  }
}

async function removeWishlist(userId, productId) {
  const result = await Wishlist.deleteOne({ userId, productId });
  return { removed: result.deletedCount, productId };
}

async function mySales(userId, limit = 20) {
  const safeLimit = Math.min(MAX_SALES_LIMIT, Math.max(1, Number.isInteger(limit) ? limit : 20));
  const docs = await Transaction.find({ userId, action: 'inventory.sell' })
    .sort({ createdAt: -1, _id: -1 })
    .limit(safeLimit)
    .lean();
  return docs.map((doc) => ({
    itemId: doc.metadata && doc.metadata.itemId,
    qty: doc.metadata && doc.metadata.qty,
    grossMinor: (doc.metadata && doc.metadata.grossMinor) || 0,
    feeMinor: (doc.metadata && doc.metadata.feeMinor) || 0,
    netMinor: (doc.metadata && doc.metadata.netMinor) || 0,
    balanceAfter: doc.balanceAfter,
    createdAt: doc.createdAt,
  }));
}

async function recommendations(userId, limit = 5) {
  const safeLimit = Math.min(20, Math.max(1, Number.isInteger(limit) ? limit : 5));
  const inventory = await inventoryService.getInventory(userId);
  const owned = new Set(inventory.items.map((entry) => entry.itemId));
  return marketplace.listProducts()
    .filter((product) => !owned.has(product.itemId))
    .sort((a, b) => a.priceMinor - b.priceMinor || a.productId.localeCompare(b.productId))
    .slice(0, safeLimit);
}

module.exports = {
  MAX_SEARCH_LIMIT,
  MAX_SALES_LIMIT,
  searchProducts,
  browseProducts,
  productLimits,
  listWishlist,
  addWishlist,
  removeWishlist,
  mySales,
  recommendations,
};