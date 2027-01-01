'use strict';

const economy = require('../services/economyService');
const playerService = require('../services/playerService');
const {
  requireArg,
  parseAmount,
  parseCount,
  idempotencyKey,
  formatMoney,
  replyBalances,
} = require('./_helpers');

const DAILY_REWARD_MINOR = 100_000;   // 1,000 K-Cash
const WEEKLY_REWARD_MINOR = 2_500_000; // 25,000 K-Cash
const MONTHLY_REWARD_MINOR = 10_000_000; // 100,000 K-Cash

async function ensureSelf(ctx) {
  return playerService.ensurePlayer(ctx.senderId, '');
}

async function balance(ctx) {
  const profile = await ensureSelf(ctx);
  const lines = await replyBalances(ctx, ctx.senderId);
  lines.unshift(`Balance for ${profile.userId}:`);
  lines.push(`Level ${profile.level} | XP ${profile.xp} | Prestige ${profile.prestige}`);
  await ctx.reply(lines.join('\n'));
  return { wallet: profile.wallet, bank: profile.bank, total: profile.total };
}

async function bank(ctx) {
  const profile = await ensureSelf(ctx);
  const lines = await replyBalances(ctx, ctx.senderId, 'Bank account:');
  lines.push('Use !deposit <amount> or !withdraw <amount> to move money.');
  await ctx.reply(lines.join('\n'));
  return { bank: profile.bank, total: profile.total };
}

async function deposit(ctx) {
  const amount = parseAmount(ctx, 0);
  const profile = await ensureSelf(ctx);
  const beforeWallet = profile.wallet;
  const result = await economy.move(ctx.senderId, 'wallet', 'bank', amount, {
    idempotencyKey: idempotencyKey(ctx, 'deposit'),
    action: 'deposit',
  });
  const lines = await replyBalances(ctx, ctx.senderId, `Deposited ${formatMoney(amount)}.`);
  lines.unshift(`Wallet: ${formatMoney(beforeWallet)} -> ${formatMoney(result.fromBalance)}`);
  await ctx.reply(lines.join('\n'));
  return { amount, fromBalance: result.fromBalance, toBalance: result.toBalance, idempotent: result.idempotent };
}

async function withdraw(ctx) {
  const amount = parseAmount(ctx, 0);
  const profile = await ensureSelf(ctx);
  const beforeBank = profile.bank;
  const result = await economy.move(ctx.senderId, 'bank', 'wallet', amount, {
    idempotencyKey: idempotencyKey(ctx, 'withdraw'),
    action: 'withdraw',
  });
  const lines = await replyBalances(ctx, ctx.senderId, `Withdrew ${formatMoney(amount)} from bank.`);
  lines.unshift(`Bank: ${formatMoney(beforeBank)} -> ${formatMoney(result.fromBalance)}`);
  await ctx.reply(lines.join('\n'));
  return { amount, fromBalance: result.fromBalance, toBalance: result.toBalance, idempotent: result.idempotent };
}

async function transfer(ctx) {
  const to = requireArg(ctx, 0, 'recipient');
  const amount = parseAmount(ctx, 1);
  if (to === ctx.senderId) throw new Error('You cannot transfer to yourself.');

  const recipient = await playerService.getProfile(to);
  if (!recipient) throw new Error(`Unknown player: ${to}`);

  const result = await economy.transferTo(ctx.senderId, to, amount, {
    idempotencyKey: idempotencyKey(ctx, 'transfer'),
    action: 'pay',
  });
  const lines = [
    `Sent ${formatMoney(amount)} to ${recipient.name || to}.`,
    `Your wallet: ${formatMoney(result.fromBalanceAfter)}.`,
    `Their wallet: ${formatMoney(result.toBalanceAfter)}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat transfer detected; original payment returned (no double send).');
  await ctx.reply(lines.join('\n'));
  return { to, amount, fromBalanceAfter: result.fromBalanceAfter, toBalanceAfter: result.toBalanceAfter, idempotent: result.idempotent };
}

async function daily(ctx) {
  const result = await economy.claimDaily(ctx.senderId, DAILY_REWARD_MINOR, {
    action: 'daily',
  });
  const lines = await replyBalances(ctx, ctx.senderId, `Daily reward claimed: ${formatMoney(DAILY_REWARD_MINOR)}.`);
  if (result.idempotent) lines.unshift('Already claimed for this period.');
  await ctx.reply(lines.join('\n'));
  return { period: 'daily', amountMinor: DAILY_REWARD_MINOR, balanceAfter: result.balanceAfter, idempotent: result.idempotent };
}

async function weekly(ctx) {
  const result = await economy.claimWeekly(ctx.senderId, WEEKLY_REWARD_MINOR, {
    action: 'weekly',
  });
  const lines = await replyBalances(ctx, ctx.senderId, `Weekly reward claimed: ${formatMoney(WEEKLY_REWARD_MINOR)}.`);
  if (result.idempotent) lines.unshift('Already claimed for this period.');
  await ctx.reply(lines.join('\n'));
  return { period: 'weekly', amountMinor: WEEKLY_REWARD_MINOR, balanceAfter: result.balanceAfter, idempotent: result.idempotent };
}

async function monthly(ctx) {
  const result = await economy.claimMonthly(ctx.senderId, MONTHLY_REWARD_MINOR, {
    action: 'monthly',
  });
  const lines = await replyBalances(ctx, ctx.senderId, `Monthly reward claimed: ${formatMoney(MONTHLY_REWARD_MINOR)}.`);
  if (result.idempotent) lines.unshift('Already claimed for this period.');
  await ctx.reply(lines.join('\n'));
  return { period: 'monthly', amountMinor: MONTHLY_REWARD_MINOR, balanceAfter: result.balanceAfter, idempotent: result.idempotent };
}

async function leaderboard(ctx) {
  const limit = parseCount(ctx, 0, 10, 25);
  const rows = await economy.getLeaderboard(limit);
  if (rows.length === 0) {
    await ctx.reply('No players on the leaderboard yet.');
    return { count: 0 };
  }
  const lines = ['Top players by wallet + bank:'];
  rows.forEach((row, index) => {
    lines.push(`${index + 1}. ${row.name || row.userId} — ${formatMoney(row.total)} (${row.userId})`);
  });
  await ctx.reply(lines.join('\n'));
  return { count: rows.length };
}

module.exports = [
  {
    name: 'balance',
    aliases: ['bal', 'wallet'],
    category: 'economy',
    description: 'Show wallet, bank, and total K-Cash.',
    usage: '!balance',
    permission: 'player',
    cooldownMs: 1000,
    handler: balance,
  },
  {
    name: 'bank',
    aliases: ['vault'],
    category: 'economy',
    description: 'Show bank balance and total wealth.',
    usage: '!bank',
    permission: 'player',
    cooldownMs: 1000,
    handler: bank,
  },
  {
    name: 'deposit',
    aliases: ['dep'],
    category: 'economy',
    description: 'Move K-Cash from wallet to bank.',
    usage: '!deposit <amount>',
    permission: 'player',
    cooldownMs: 2000,
    handler: deposit,
  },
  {
    name: 'withdraw',
    aliases: ['wd'],
    category: 'economy',
    description: 'Move K-Cash from bank to wallet.',
    usage: '!withdraw <amount>',
    permission: 'player',
    cooldownMs: 2000,
    handler: withdraw,
  },
  {
    name: 'transfer',
    aliases: ['pay', 'send'],
    category: 'economy',
    description: 'Send K-Cash from your wallet to another player.',
    usage: '!transfer <recipientId> <amount>',
    permission: 'player',
    cooldownMs: 3000,
    handler: transfer,
  },
  {
    name: 'daily',
    aliases: ['dailyclaim'],
    category: 'economy',
    description: 'Claim the once-per-day reward.',
    usage: '!daily',
    permission: 'player',
    cooldownMs: 5000,
    handler: daily,
  },
  {
    name: 'weekly',
    aliases: ['weeklyclaim'],
    category: 'economy',
    description: 'Claim the once-per-week reward.',
    usage: '!weekly',
    permission: 'player',
    cooldownMs: 5000,
    handler: weekly,
  },
  {
    name: 'monthly',
    aliases: ['monthlyclaim'],
    category: 'economy',
    description: 'Claim the once-per-month reward.',
    usage: '!monthly',
    permission: 'player',
    cooldownMs: 5000,
    handler: monthly,
  },
  {
    name: 'leaderboard',
    aliases: ['top'],
    category: 'economy',
    description: 'Show the richest players by wallet plus bank.',
    usage: '!leaderboard [count]',
    permission: 'player',
    cooldownMs: 3000,
    handler: leaderboard,
  },
];