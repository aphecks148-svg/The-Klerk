'use strict';

const { randomUUID } = require('crypto');
const { formatMinor, parseMoneyToMinor } = require('../core/money');
const playerService = require('../services/playerService');

/**
 * Shared command helpers. Handlers stay gameplay-only: they validate args,
 * call services, and reply through the neutral router reply function.
 */
function requireArg(ctx, index, label = 'value') {
  const value = ctx.args[index];
  if (value === undefined || value === '') {
    throw new Error(`Usage: ${ctx.command.usage}`);
  }
  return value;
}

function optionalArg(ctx, index, fallback = '') {
  const value = ctx.args[index];
  return value === undefined || value === '' ? fallback : value;
}

function parseAmount(ctx, index) {
  const raw = requireArg(ctx, index, 'amount');
  try {
    return parseMoneyToMinor(raw);
  } catch (err) {
    throw new Error(`Invalid amount "${raw}". Use K-Cash like 100, 10k, 500k, 1m. (${err.message})`);
  }
}

function parseCount(ctx, index, fallback = 1, max = 1000) {
  const raw = optionalArg(ctx, index, String(fallback));
  if (!/^\d+$/.test(raw)) throw new Error(`Expected a positive whole number, got "${raw}".`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Quantity must be a positive whole number.');
  if (value > max) throw new Error(`Quantity cannot exceed ${max}.`);
  return value;
}

/**
 * Stable idempotency key derived from the WhatsApp message. A retried delivery
 * of the same message therefore cannot debit twice; a new message is a new action.
 */
function idempotencyKey(ctx, action) {
  const parts = [ctx.senderId, ctx.chatId, ctx.messageId].filter(
    (value) => typeof value === 'string' && value.trim() !== '',
  );
  const base = parts.length === 3 ? parts.join(':') : `${parts.join(':')}:${randomUUID()}`;
  return `${base}:${action}`;
}

function formatMoney(minor) {
  return `${formatMinor(minor)} K-Cash`;
}

async function replyBalances(ctx, userId, prefix = '') {
  const profile = await require('../services/playerService').getProfile(userId);
  if (!profile) throw new Error('Player profile not found.');
  const lines = [];
  if (prefix) lines.push(prefix);
  lines.push(`Wallet: ${formatMoney(profile.wallet)}`);
  lines.push(`Bank: ${formatMoney(profile.bank)}`);
  lines.push(`Total: ${formatMoney(profile.total)}`);
  return lines;
}

function inventoryLines(inventory, limit = 30) {
  if (inventory.items.length === 0) return ['Your inventory is empty.'];
  const lines = [`Inventory (${inventory.items.length} item types, value ${inventory.totalValue} K-Cash):`];
  for (const entry of inventory.items.slice(0, limit)) {
    const bits = [`!${entry.itemId}`, `x${entry.qty}`, `${entry.value} K-Cash`];
    if (entry.durability != null) bits.push(`durability ${entry.durability}/${entry.maxDurability}`);
    if (entry.fuel != null) bits.push(`fuel ${entry.fuel}/${entry.maxFuel}`);
    if (entry.route) bits.push(entry.route);
    lines.push(`- ${bits.join(' | ')}`);
  }
  if (inventory.items.length > limit) lines.push(`... and ${inventory.items.length - limit} more types.`);
  if (inventory.unknownCount > 0) lines.push(`${inventory.unknownCount} unknown item type(s) need catalog review.`);
  return lines;
}

function productLines(products) {
  if (products.length === 0) return ['The Central Marketplace has no products available.'];
  return products.map((product) =>
    `!${product.productId} — ${product.name} — ${product.grantQty}x ${product.itemName} — ${product.price} K-Cash (max ${product.maxPurchaseQty})`
  );
}

function purchaseLines(product, result) {
  const lines = [];
  if (result.idempotent) lines.push('Repeat checkout detected; original receipt returned (no double charge).');
  lines.push(`Purchased ${result.qty}x ${product.name}.`);
  lines.push(`Granted ${result.grantQty}x ${product.itemName} (${result.itemId}).`);
  lines.push(`Paid ${formatMoney(result.totalMinor)}. Wallet now: ${formatMoney(result.balanceAfter)}.`);
  return lines;
}

module.exports = {
  requireArg,
  optionalArg,
  parseAmount,
  parseCount,
  idempotencyKey,
  formatMoney,
  replyBalances,
  inventoryLines,
  productLines,
  purchaseLines,
};