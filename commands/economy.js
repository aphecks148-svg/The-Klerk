'use strict';
const { formatMoney, parseAmount, bar } = require('../src/core/helpers');
const economy = require('../src/services/economy');

const SHOP = { pet_food: 50, herb: 25, honey: 80 };

function amountFrom(ctx, usage) {
  const found = ctx.args.map(parseAmount).find((v) => v != null);
  if (found == null) throw new Error(`Usage: ${ctx.prefix}${usage}`);
  return found;
}

module.exports = [
  {
    name: 'balance', aliases: ['bal', 'wallet'], category: 'Economy', cooldown: 3,
    description: 'Wallet, bank, gems and XP', usage: 'balance',
    async execute(ctx) {
      const u = ctx.user;
      economy.ensureHp(u);
      const cur = (u.xp || 0) - economy.xpThreshold(u.level || 1);
      const next = economy.xpThreshold((u.level || 1) + 1) - economy.xpThreshold(u.level || 1);
      await ctx.reply([
        `💵 Cash $${formatMoney(u.money)}`,
        `🏦 Bank $${formatMoney(u.bank)} (earns interest on !daily)`,
        `💎 Gems ${u.gems || 0}`,
        `⭐ Lv.${u.level} ${bar(cur, next, 12)} ${formatMoney(cur)}/${formatMoney(next)} XP`,
        `❤️ HP ${Math.floor(u.hp)}/${economy.maxHp(u)} • ⚡ ${Math.floor(u.energy || 0)}/100`,
      ].join('\n'));
    },
  },
  {
    name: 'daily', aliases: ['dailyreward'], category: 'Economy', cooldown: 3,
    description: 'Claim your daily cash (+ streak & bank interest)', usage: 'daily',
    async execute(ctx) {
      const r = ctx.svc.economy.daily(ctx.user);
      await ctx.reply(`🎁 Daily claimed! +$${formatMoney(r.reward)} (streak day ${r.streak})${r.interest ? ` + $${formatMoney(r.interest)} bank interest` : ''}.\n💵 $${formatMoney(r.money)} • 🏦 $${formatMoney(r.bank)}`);
    },
  },
  {
    name: 'work', aliases: ['earn'], category: 'Economy', cooldown: 10,
    description: 'Do odd jobs for cash (costs energy)', usage: 'work',
    async execute(ctx) {
      const r = ctx.svc.economy.work(ctx.user);
      await ctx.reply(`💼 You worked as a ${r.job} and earned $${formatMoney(r.pay)}.\n💵 Wallet: $${formatMoney(r.money)}${r.levelsGained ? ' • ⭐ LEVEL UP!' : ''}`);
    },
  },
  {
    name: 'deposit', aliases: ['dep'], category: 'Economy', cooldown: 2,
    description: 'Move cash to the bank', usage: 'deposit <amount|1k|all>',
    async execute(ctx) {
      const amt = String(ctx.args[0] || '').toLowerCase() === 'all' ? ctx.user.money : amountFrom(ctx, 'deposit <amount>');
      const r = ctx.svc.economy.deposit(ctx.user, amt);
      await ctx.reply(`🏦 Deposited $${formatMoney(r.deposited)}. Bank balance: $${formatMoney(r.bank)}.`);
    },
  },
  {
    name: 'withdraw', aliases: ['wd'], category: 'Economy', cooldown: 2,
    description: 'Take cash out of the bank', usage: 'withdraw <amount|1k|all>',
    async execute(ctx) {
      const amt = String(ctx.args[0] || '').toLowerCase() === 'all' ? ctx.user.bank : amountFrom(ctx, 'withdraw <amount>');
      const r = ctx.svc.economy.withdraw(ctx.user, amt);
      await ctx.reply(`🏦 Withdrew $${formatMoney(r.withdrawn)}. Wallet: $${formatMoney(r.money)}.`);
    },
  },
  {
    name: 'pay', aliases: ['send'], category: 'Economy', cooldown: 3,
    description: 'Give cash to a tagged/replied user', usage: 'pay @tag <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone (or reply to their message): ${ctx.prefix}pay @tag 500`);
      const amt = amountFrom(ctx, 'pay @tag <amount>');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.svc.economy.transfer(ctx.user, target, amt);
      await ctx.reply(`💸 You paid $${formatMoney(amt)} to ${target.name}.`);
    },
  },
  {
    name: 'top', aliases: ['leaderboard', 'richest'], category: 'Economy', cooldown: 5,
    description: 'Richest players (cash + bank)', usage: 'top',
    async execute(ctx) {
      const ranked = ctx.store.allUsers()
        .map((u) => ({ name: u.name, total: (u.money || 0) + (u.bank || 0) }))
        .sort((a, b) => b.total - a.total).slice(0, 10);
      if (!ranked.length) { await ctx.reply('Nobody has a wallet yet — !daily to start.'); return; }
      const lines = ranked.map((r, i) => `${i + 1}. ${r.name} — $${formatMoney(r.total)}`);
      await ctx.reply(`🏆 Richest players:\n${lines.join('\n')}`);
    },
  },
  {
    name: 'sell', aliases: ['sellitem'], category: 'Economy', cooldown: 3,
    description: 'Sell loot/crops from your inventory', usage: 'sell <item> [qty|all]',
    async execute(ctx) {
      const item = String(ctx.args[0] || '').toLowerCase().replace(/\s+/g, '_');
      if (!item) throw new Error(`Usage: ${ctx.prefix}sell <item> [qty] — see ${ctx.prefix}inventory`);
      const r = ctx.svc.items.sellItem(ctx.user, item, ctx.args[1] || 1);
      await ctx.reply(`🛒 Sold ${r.qty} x ${ctx.svc.items.nameOf(r.item)} for $${formatMoney(r.total)} ($${formatMoney(r.unitPrice)} ea).\n💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'sellall', aliases: ['selleverything'], category: 'Economy', cooldown: 3,
    description: 'Sell everything sellable in your inventory', usage: 'sellall',
    async execute(ctx) {
      const r = ctx.svc.items.sellAll(ctx.user);
      const lines = r.lines.map((l) => `• ${ctx.svc.items.nameOf(l.item)} x${l.qty} — $${formatMoney(l.total)}`);
      await ctx.reply(`🛒 Sold everything for $${formatMoney(r.total)}!\n${lines.join('\n')}\n💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'inventory', aliases: ['inv', 'bag'], category: 'Economy', cooldown: 3,
    description: 'What you are carrying and what it sells for', usage: 'inventory',
    async execute(ctx) {
      const lines = ctx.svc.items.inventoryLines(ctx.user);
      if (!lines.length) {
        await ctx.reply('🎒 Empty bag. Fill it: !hunt, !fish, !mine, !plant — then !sell.');
        return;
      }
      const total = lines.reduce((s, l) => s + l.value, 0);
      const body = lines.map((l) => `• ${l.name} x${l.qty} — $${formatMoney(l.price)} ea ($${formatMoney(l.value)})`).join('\n');
      await ctx.reply(`🎒 Inventory (worth $${formatMoney(total)}):\n${body}`);
    },
  },
  {
    name: 'buy', aliases: ['shopbuy'], category: 'Economy', cooldown: 3,
    description: 'Buy shop supplies', usage: 'buy <pet_food|herb|honey> [qty]',
    async execute(ctx) {
      const item = String(ctx.args[0] || '').toLowerCase();
      if (!(item in SHOP)) {
        throw new Error(`Shop sells: ${Object.entries(SHOP).map(([k, p]) => `${k} $${p}`).join(', ')}.`);
      }
      const qty = economy.assertPositiveInt(ctx.args[1] || 1, 'Quantity');
      const cost = SHOP[item] * qty;
      ctx.svc.economy.spendMoney(ctx.user, cost, `${ctx.svc.items.nameOf(item)} x${qty}`);
      ctx.svc.items.addItem(ctx.user, item, qty);
      await ctx.reply(`🛍️ Bought ${qty} x ${ctx.svc.items.nameOf(item)} for $${formatMoney(cost)}. Wallet: $${formatMoney(ctx.user.money)}`);
    },
  },
];
