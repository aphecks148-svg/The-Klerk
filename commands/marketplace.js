'use strict';

const marketplace = require('../services/marketplaceService');
const marketplaceBrowse = require('../services/marketplaceBrowseService');
const playerService = require('../services/playerService');
const {
  requireArg,
  optionalArg,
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

async function search(ctx) {
  const args = ctx.args.slice();
  let limit = 20;
  if (args.length > 1 && /^\d+$/.test(args[args.length - 1])) {
    limit = parseCount(ctx, args.length - 1, 20, 50);
    args.pop();
  }
  const query = args.join(' ').trim();
  if (!query) throw new Error(`Usage: ${ctx.command.usage}`);

  const products = marketplaceBrowse.searchProducts(query, limit);
  if (products.length === 0) {
    await ctx.reply(`No Marketplace products match "${query}". Use !market for the full catalog.`);
    return { count: 0 };
  }
  const lines = productLines(products);
  lines.unshift(`Central Marketplace search for "${query}" (${products.length} results):`);
  await ctx.reply(lines.join('\n'));
  return { count: products.length };
}

async function wishlist(ctx) {
  const productId = optionalArg(ctx, 0, '');
  if (productId === '') {
    const entries = await marketplaceBrowse.listWishlist(ctx.senderId);
    if (entries.length === 0) {
      await ctx.reply('Your wishlist is empty. Add products with !wishlist <productId>.');
      return { count: 0 };
    }
    const lines = [`Your wishlist (${entries.length}):`];
    for (const entry of entries) {
      const product = entry.product;
      lines.push(`!${product.productId} — ${product.name} — ${formatMoney(product.priceMinor)} each (max ${product.maxPurchaseQty})`);
    }
    await ctx.reply(lines.join('\n'));
    return { count: entries.length };
  }

  const result = await marketplaceBrowse.addWishlist(ctx.senderId, productId.toLowerCase());
  const lines = result.already
    ? [`!${result.productId} is already on your wishlist.`]
    : [`Added !${result.productId} to your wishlist.`];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function unwishlist(ctx) {
  const productId = requireArg(ctx, 0, 'productId').toLowerCase();
  const result = await marketplaceBrowse.removeWishlist(ctx.senderId, productId);
  const lines = result.removed
    ? [`Removed !${productId} from your wishlist.`]
    : [`!${productId} was not on your wishlist.`];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function limits(ctx) {
  const products = marketplaceBrowse.productLimits();
  const lines = ['Central Marketplace purchase limits:'];
  for (const product of products) {
    lines.push(
      `!${product.productId} — ${formatMoney(product.priceMinor)} each, max ${product.maxPurchaseQty}, `
      + `grants ${product.grantQty}x ${product.itemName} (item stack ${product.itemMaxStack}).`,
    );
  }
  await ctx.reply(lines.join('\n'));
  return { count: products.length };
}

async function browse(ctx) {
  const category = optionalArg(ctx, 0, '');
  const products = marketplaceBrowse.browseProducts(category);
  const lines = productLines(products);
  lines.unshift(
    category
      ? `Central Marketplace — ${products.length} products matching "${category}":`
      : `Central Marketplace — ${products.length} products:`,
  );
  await ctx.reply(lines.join('\n'));
  return { count: products.length, category: category || null };
}

async function sales(ctx) {
  const limit = parseCount(ctx, 0, 10, 50);
  const rows = await marketplaceBrowse.mySales(ctx.senderId, limit);
  if (rows.length === 0) {
    await ctx.reply('No sales yet. Sell inventory with !sell <itemId> [qty].');
    return { count: 0 };
  }
  const lines = [`Recent sales (newest first, ${rows.length}):`];
  for (const row of rows) {
    lines.push(
      `- ${row.itemId} x${row.qty} — gross ${formatMoney(row.grossMinor)}, `
      + `fee ${formatMoney(row.feeMinor)}, net ${formatMoney(row.netMinor)} — wallet ${formatMoney(row.balanceAfter)}`,
    );
  }
  await ctx.reply(lines.join('\n'));
  return { count: rows.length };
}

async function compareitem(ctx) {
  const ids = ctx.args.filter(Boolean);
  if (ids.length < 2) throw new Error('Usage: !compareitem <itemId1> <itemId2>');
  const [a, b] = ids;
  const [pa, pb] = await Promise.all([marketplace.getProduct(a), marketplace.getProduct(b)]);
  if (!pa) throw new Error('Unknown item: '+a);
  if (!pb) throw new Error('Unknown item: '+b);
  await ctx.reply(`${pa.name}: ${formatMoney(pa.priceMinor)}\n${pb.name}: ${formatMoney(pb.priceMinor)}`);
  return { a: pa.name, b: pb.name };
}

async function cancelorder(ctx) {
  requireArg(ctx, 0, 'orderId');
  throw new Error('Order cancellation is not supported by the current marketplace service.');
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
  {
    name: 'search',
    aliases: ['find'],
    category: 'marketplace',
    description: 'Search Central Marketplace products by name, ID, category, or item ID.',
    usage: '!search <query> [limit]',
    permission: 'player',
    cooldownMs: 1000,
    handler: search,
  },
  {
    name: 'wishlist',
    aliases: ['wl'],
    category: 'marketplace',
    description: 'Add a product to your wishlist, or list it when no product ID is given.',
    usage: '!wishlist [productId]',
    permission: 'player',
    cooldownMs: 1000,
    handler: wishlist,
  },
  {
    name: 'unwishlist',
    aliases: ['removewish'],
    category: 'marketplace',
    description: 'Remove a product from your wishlist.',
    usage: '!unwishlist <productId>',
    permission: 'player',
    cooldownMs: 1000,
    handler: unwishlist,
  },
  {
    name: 'limits',
    aliases: [],
    category: 'marketplace',
    description: 'Show purchase price, quantity cap, grant amount, and item stack for every product.',
    usage: '!limits',
    permission: 'player',
    cooldownMs: 1000,
    handler: limits,
  },
  {
    name: 'browse',
    aliases: [],
    category: 'marketplace',
    description: 'List Central Marketplace products, optionally filtered by category.',
    usage: '!browse [category]',
    permission: 'player',
    cooldownMs: 1000,
    handler: browse,
  },
  {
    name: 'sales',
    aliases: [],
    category: 'marketplace',
    description: 'Show recent inventory sales recorded by the Central Marketplace sell path.',
    usage: '!sales [count]',
    permission: 'player',
    cooldownMs: 1000,
    handler: sales,
  },
  { name: 'marketsearch', category: 'marketplace', description: 'Marketplace info.', usage: '!marketinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !market.'); return { ok: true }; } },
  { name: 'marketcategory', category: 'marketplace', description: 'Browse info.', usage: '!browseinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !browse.'); return { ok: true }; } },
  { name: 'marketitem', category: 'marketplace', description: 'Search info.', usage: '!searchinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !search.'); return { ok: true }; } },
  { name: 'trade', category: 'marketplace', description: 'Sell info.', usage: '!sellinfo2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !sellitem.'); return { ok: true }; } },
  { name: 'price', category: 'marketplace', description: 'Wishlist info.', usage: '!wishlistinfo2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !wishlist.'); return { ok: true }; } },
  { name: 'marketstock', category: 'marketplace', description: 'Unwishlist info.', usage: '!unwishlistinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !unwishlist.'); return { ok: true }; } },
  { name: 'marketfeatured', category: 'marketplace', description: 'History info.', usage: '!historyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !history.'); return { ok: true }; } },
  { name: 'markethistory', category: 'marketplace', description: 'Sales info.', usage: '!salesinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !sales.'); return { ok: true }; } },
  { name: 'marketorders', category: 'marketplace', description: 'Compare info.', usage: '!compareinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !compare.'); return { ok: true }; } },
  { name: 'cancelorder', category: 'marketplace', description: 'Cancel an order.', usage: '!cancelorder <orderId>', permission: 'player', cooldownMs: 2000, handler: cancelorder },
  { name: 'compareitem', category: 'marketplace', description: 'Compare two marketplace items.', usage: '!compareitem <itemId1> <itemId2>', permission: 'player', cooldownMs: 2000, handler: compareitem },
];