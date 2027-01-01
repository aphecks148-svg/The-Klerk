'use strict';

const marketplace = require('../services/marketplaceService');
const playerService = require('../services/playerService');
const {
  requireArg,
  parseCount,
  idempotencyKey,
  formatMoney,
  productLines,
  purchaseLines,
} = require('./_helpers');

async function market(ctx) {
  const products = marketplace.listProducts();
  const lines = productLines(products);
  lines.unshift(`Central Marketplace — ${products.length} products. Business Empire and Properties & Real Estate are not sold here.`);
  await ctx.reply(lines.join('\n'));
  return { count: products.length };
}

async function buy(ctx) {
  const productId = requireArg(ctx, 0, 'productId').toLowerCase();
  const qty = parseCount(ctx, 1, 1, 100);
  const product = marketplace.getProduct(productId);
  if (!product) throw new Error(`Unknown product "${productId}". Use !market to list products.`);

  const result = await marketplace.purchase({
    buyerId: ctx.senderId,
    productId,
    qty,
    idempotencyKey: idempotencyKey(ctx, 'buy'),
  });
  const lines = purchaseLines(product, result);
  lines.push(`Purchase ID: ${result.purchaseId}.`);
  await ctx.reply(lines.join('\n'));
  return {
    purchaseId: result.purchaseId,
    productId,
    qty: result.qty,
    totalMinor: result.totalMinor,
    balanceAfter: result.balanceAfter,
    idempotent: result.idempotent,
  };
}

async function history(ctx) {
  const limit = parseCount(ctx, 0, 10, 50);
  const rows = await marketplace.getPurchaseHistory(ctx.senderId, limit);
  if (rows.length === 0) {
    await ctx.reply('No purchases yet. Use !market to browse the Central Marketplace.');
    return { count: 0 };
  }
  const lines = ['Purchase history (newest first):'];
  for (const row of rows) {
    const when = row.createdAt instanceof Date ? row.createdAt.toISOString().slice(0, 10) : String(row.createdAt).slice(0, 10);
    lines.push(`- ${when} — ${row.productId} x${row.qty} — ${formatMoney(row.totalMinor)} — wallet ${formatMoney(row.balanceAfter)}`);
  }
  lines.push(`Showing ${rows.length} of your purchases.`);
  await ctx.reply(lines.join('\n'));
  return { count: rows.length };
}

module.exports = [
  {
    name: 'market',
    aliases: ['shop', 'store'],
    category: 'marketplace',
    description: 'List every product in the one Central Marketplace.',
    usage: '!market',
    permission: 'player',
    cooldownMs: 1000,
    handler: market,
  },
  {
    name: 'buy',
    aliases: ['purchase'],
    category: 'marketplace',
    description: 'Buy a Central Marketplace bundle with wallet K-Cash.',
    usage: '!buy <productId> [qty]',
    permission: 'player',
    cooldownMs: 3000,
    handler: buy,
  },
  {
    name: 'history',
    aliases: ['purchases'],
    category: 'marketplace',
    description: 'Show recent Central Marketplace purchases.',
    usage: '!history [count]',
    permission: 'player',
    cooldownMs: 1000,
    handler: history,
  },
];