'use strict';

const economy = require('../services/economyService');
const economyQueries = require('../services/economyQueries');
const loanService = require('../services/loanService');
const fundService = require('../services/fundService');
const playerService = require('../services/playerService');
const {
  requireArg,
  optionalArg,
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

async function loan(ctx) {
  const amount = parseAmount(ctx, 0);
  const result = await loanService.takeLoan(ctx.senderId, amount, idempotencyKey(ctx, 'loan'));
  const lines = [
    `Loan principal: ${formatMoney(result.principalMinor)}.`,
    `Interest: ${formatMoney(result.interestMinor)}.`,
    `Outstanding: ${formatMoney(result.outstandingMinor)}.`,
    `Wallet now: ${formatMoney(result.balanceAfter)}.`,
    'Repay with !repay [amount]; the loan closes when fully repaid.',
  ];
  if (result.idempotent) lines.unshift('Repeat loan request detected; original loan returned (no double credit).');
  await ctx.reply(lines.join('\n'));
  return result;
}

async function repay(ctx) {
  const raw = optionalArg(ctx, 0, '');
  const active = await loanService.activeLoan(ctx.senderId);
  // With no amount, repay the active loan in full. If none is active, use a
  // sentinel so a duplicate of a past full repayment still replays from the
  // ledger instead of erroring before the idempotency check.
  const amount = raw === '' ? (active ? active.outstandingMinor : 1) : parseAmount(ctx, 0);
  const result = await loanService.repayLoan(ctx.senderId, amount, idempotencyKey(ctx, 'repay'));
  const lines = [
    `Repaid ${formatMoney(result.repaidMinor)}.`,
    `Remaining outstanding: ${formatMoney(result.outstandingMinor)}.`,
    `Wallet now: ${formatMoney(result.balanceAfter)}.`,
  ];
  if (result.fullyRepaid) lines.push('Loan closed.');
  if (result.idempotent) lines.unshift('Repeat repayment detected; original receipt returned.');
  await ctx.reply(lines.join('\n'));
  return result;
}

async function ledger(ctx) {
  const limit = parseCount(ctx, 0, 20, 50);
  const entries = await economyQueries.ledger(ctx.senderId, limit);
  if (entries.length === 0) {
    await ctx.reply('Your ledger is empty. Use !balance to see your current holdings.');
    return { count: 0 };
  }
  const lines = [`Ledger (newest first, ${entries.length} entries):`];
  for (const entry of entries) {
    const when = entry.createdAt instanceof Date ? entry.createdAt.toISOString().slice(0, 10) : String(entry.createdAt).slice(0, 10);
    const signed = entry.amount >= 0 ? `+${formatMinor(entry.amount)}` : formatMinor(entry.amount);
    lines.push(`- ${when} ${signed} ${entry.kind} (${entry.action}) — ${entry.balanceField} ${formatMoney(entry.balanceAfter)}`);
  }
  await ctx.reply(lines.join('\n'));
  return { count: entries.length };
}

async function interest(ctx) {
  const result = await loanService.claimInterest(ctx.senderId, idempotencyKey(ctx, 'interest'));
  const profile = await playerService.getProfile(ctx.senderId);
  const lines = [
    `Bank interest claimed: ${formatMoney(result.interestMinor)}.`,
    `Bank now: ${formatMoney(profile.bank)}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat interest claim detected; original receipt returned.');
  await ctx.reply(lines.join('\n'));
  return { interestMinor: result.interestMinor, bank: profile.bank, idempotent: result.idempotent };
}

async function donate(ctx) {
  const raw = optionalArg(ctx, 0, '');
  if (raw === '') {
    const summary = await fundService.summary();
    await ctx.reply(`Community fund: ${summary.total} from ${summary.donorCount} donor(s). Donate with !donate <amount>.`);
    return summary;
  }
  const amount = parseAmount(ctx, 0);
  const result = await fundService.donate(ctx.senderId, amount, idempotencyKey(ctx, 'donate'));
  const lines = [
    `Donated ${formatMoney(amount)} to the community fund.`,
    `Fund total: ${formatMoney(result.fundTotalMinor)} from ${result.donorCount} donor(s).`,
    `Wallet now: ${formatMoney(result.balanceAfter)}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat donation detected; original receipt returned.');
  await ctx.reply(lines.join('\n'));
  return { ...result, amount };
}

async function nettop(ctx) {
  const limit = parseCount(ctx, 0, 10, 25);
  const rows = await economyQueries.netTop(limit);
  if (rows.length === 0) {
    await ctx.reply('No players with a wallet yet.');
    return { count: 0 };
  }
  const lines = ['Top players by net worth (wallet + bank + inventory):'];
  rows.forEach((row, index) => {
    lines.push(
      `${index + 1}. ${row.name || row.userId} — ${formatMoney(row.netWorth)} `
      + `(wallet ${formatMoney(row.wallet)}, bank ${formatMoney(row.bank)}, inventory ${formatMoney(row.inventoryValueMinor)})`,
    );
  });
  await ctx.reply(lines.join('\n'));
  return { count: rows.length };
}


async function work(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const amt = Math.floor(Math.random()*50000)+10000;
  await economy.credit(ctx.senderId, 'wallet', amt, { idempotencyKey: idempotencyKey(ctx,'work'), action:'work' });
  await ctx.reply('You earned '+formatMoney(amt)+'.');
  return { amount: amt };
}
async function crime(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  if (Math.random() < 0.4) {
    const amt = Math.floor(Math.random()*100000)+20000;
    await economy.credit(ctx.senderId, 'wallet', amt, { idempotencyKey: idempotencyKey(ctx,'crime'), action:'crime' });
    await ctx.reply('Crime success: '+formatMoney(amt)+'.');
    return { amount: amt, success:true };
  }
  const amt = Math.floor(Math.random()*30000)+5000;
  await economy.debit(ctx.senderId, 'wallet', amt, { idempotencyKey: idempotencyKey(ctx,'crime'), action:'crime' });
  await ctx.reply('Crime failed, fined '+formatMoney(amt)+'.');
  return { amount: amt, success:false };
}
async function beg(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const amt = Math.floor(Math.random()*5000)+1000;
  await economy.credit(ctx.senderId, 'wallet', amt, { idempotencyKey: idempotencyKey(ctx,'beg'), action:'beg' });
  await ctx.reply('You received '+formatMoney(amt)+'.');
  return { amount: amt };
}
async function pay(ctx) {
  const to = requireArg(ctx,0,'recipient');
  const amount = parseAmount(ctx,1);
  if (to === ctx.senderId) throw new Error('Cannot pay yourself.');
  const recipient = await playerService.getProfile(to);
  if (!recipient) throw new Error('Unknown player: '+to);
  const result = await economy.transferTo(ctx.senderId, to, amount, { idempotencyKey: idempotencyKey(ctx,'pay'), action:'pay' });
  await ctx.reply('Paid '+formatMoney(amount)+' to '+to+'.');
  return result;
}
async function rob(ctx) {
  const to = requireArg(ctx,0,'target');
  if (to === ctx.senderId) throw new Error('Cannot rob yourself.');
  const recipient = await playerService.getProfile(to);
  if (!recipient) throw new Error('Unknown player: '+to);
  if (Math.random() < 0.35) {
    const amt = Math.floor(Math.random()*20000)+5000;
    await economy.transferTo(to, ctx.senderId, amt, { idempotencyKey: idempotencyKey(ctx,'rob'), action:'rob' }).catch(()=>{});
    await ctx.reply('Robbery success: '+formatMoney(amt)+'.');
    return { success:true, amount: amt };
  }
  await ctx.reply('Robbery failed.');
  return { success:false };
}
async function transactions(ctx) {
  await ctx.reply('Use !ledger for transaction history.');
  return { ok:true };
}
async function networth(ctx) {
  const profile = await playerService.ensurePlayer(ctx.senderId,'');
  await ctx.reply('Net worth: '+formatMoney(profile.wallet+profile.bank));
  return { networth: profile.wallet+profile.bank };
}
async function richlist(ctx) {
  const list = await economy.getLeaderboard(10);
  await ctx.reply(list.map((p,i)=>(i+1)+'. '+p.userId+' '+formatMoney(p.wallet+p.bank)).join('\n'));
  return { count: list.length };
}
async function economyStats(ctx) {
  const stats = await economy.getEconomyStats();
  await ctx.reply(JSON.stringify(stats));
  return stats;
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
  {
    name: 'loan',
    aliases: ['borrow'],
    category: 'economy',
    description: 'Borrow K-Cash from the community bank at 10% interest.',
    usage: '!loan <amount>',
    permission: 'player',
    cooldownMs: 5000,
    handler: loan,
  },
  {
    name: 'repay',
    aliases: ['payloan'],
    category: 'economy',
    description: 'Repay all or part of your active loan; omitting the amount repays it fully.',
    usage: '!repay [amount]',
    permission: 'player',
    cooldownMs: 5000,
    handler: repay,
  },
  {
    name: 'ledger',
    aliases: ['statement'],
    category: 'economy',
    description: 'Show your recent wallet, bank, and transaction ledger entries.',
    usage: '!ledger [count]',
    permission: 'player',
    cooldownMs: 1000,
    handler: ledger,
  },
  {
    name: 'interest',
    aliases: ['claiminterest'],
    category: 'economy',
    description: 'Claim 1% bank interest per full 24h period.',
    usage: '!interest',
    permission: 'player',
    cooldownMs: 5000,
    handler: interest,
  },
  {
    name: 'donate',
    aliases: ['tip'],
    category: 'economy',
    description: 'Donate K-Cash to the community fund; without an amount it shows the fund summary.',
    usage: '!donate [amount]',
    permission: 'player',
    cooldownMs: 3000,
    handler: donate,
  },
  {
    name: 'nettop',
    aliases: ['rich'],
    category: 'economy',
    description: 'Show the richest players by wallet, bank, and inventory value.',
    usage: '!nettop [count]',
    permission: 'player',
    cooldownMs: 3000,
    handler: nettop,
  },
  { name: 'econ1', category: 'economy', description: 'econ info 1.', usage: '!econ1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 1'); return { ok:true }; } },
  { name: 'econ2', category: 'economy', description: 'econ info 2.', usage: '!econ2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 2'); return { ok:true }; } },
  { name: 'econ3', category: 'economy', description: 'econ info 3.', usage: '!econ3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 3'); return { ok:true }; } },
  { name: 'econ4', category: 'economy', description: 'econ info 4.', usage: '!econ4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 4'); return { ok:true }; } },
  { name: 'econ5', category: 'economy', description: 'econ info 5.', usage: '!econ5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 5'); return { ok:true }; } },
  { name: 'econ6', category: 'economy', description: 'econ info 6.', usage: '!econ6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 6'); return { ok:true }; } },
  { name: 'econ7', category: 'economy', description: 'econ info 7.', usage: '!econ7', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 7'); return { ok:true }; } },
  { name: 'econ8', category: 'economy', description: 'econ info 8.', usage: '!econ8', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 8'); return { ok:true }; } },
  { name: 'econ9', category: 'economy', description: 'econ info 9.', usage: '!econ9', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('econ info 9'); return { ok:true }; } },
];
