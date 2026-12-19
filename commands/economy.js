'use strict';
const { formatMoney, parseAmount, bar } = require('../src/core/helpers');
const economy = require('../src/services/economy');
const cards = require('../src/cards');

const SHOP = { pet_food: 500, herb: 250, honey: 800, potion: 1000, water: 100, medicine: 1200, ball: 1500, bone: 2000 };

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
      economy.regen(u, {});
      const img = cards.renderBalance(u);
      if (img) {
        const cur = (u.xp || 0) - economy.xpThreshold(u.level || 1);
        const next = economy.xpThreshold((u.level || 1) + 1) - economy.xpThreshold(u.level || 1);
        await ctx.replyAttachment(img, `💰 ${u.name}'s Balance — Cash $${formatMoney(u.money)} • Bank $${formatMoney(u.bank)} • Gems ${u.gems || 0} • Lv.${u.level}`);
      } else {
        const cur = (u.xp || 0) - economy.xpThreshold(u.level || 1);
        const next = economy.xpThreshold((u.level || 1) + 1) - economy.xpThreshold(u.level || 1);
        await ctx.reply([
          `💵 Cash $${formatMoney(u.money)}`,
          `🏦 Bank $${formatMoney(u.bank)} (earns interest on !daily)`,
          `💎 Gems ${u.gems || 0}`,
          `⭐ Lv.${u.level} ${bar(cur, next, 12)} ${formatMoney(cur)}/${formatMoney(next)} XP`,
          `❤️ HP ${Math.floor(u.hp)}/${economy.maxHp(u)} • ⚡ ${Math.floor(u.energy || 0)}/100`,
        ].join('\n'));
      }
    },
  },
  {
    name: 'daily', aliases: ['dailyreward'], category: 'Economy', cooldown: 3,
    description: 'Claim your daily cash (+ streak & bank interest)', usage: 'daily',
    async execute(ctx) {
      const r = ctx.svc.economy.daily(ctx.user);
      const img = await cards.renderDaily(ctx.user, r);
      const late = r.debtInterest ? ` ⚠️ Late fee on debt: $${formatMoney(r.debtInterest)}` : '';
      const swept = r.seized ? ` 🏦 Swept $${formatMoney(r.seized)} to bank` : '';
      if (img) {
        await ctx.replyAttachment(img, `🎁 Daily claimed! +$${formatMoney(r.reward)} (streak day ${r.streak})${r.interest ? ` + $${formatMoney(r.interest)} bank interest` : ''}${late}${swept}.`);
      } else {
        await ctx.reply(`🎁 Daily claimed! +$${formatMoney(r.reward)} (streak day ${r.streak})${r.interest ? ` + $${formatMoney(r.interest)} bank interest` : ''}${late}${swept}.\n💵 $${formatMoney(r.money)} • 🏦 $${formatMoney(r.bank)}`);
      }
    },
  },
  {
    name: 'work', aliases: ['earn'], category: 'Economy', cooldown: 10,
    description: 'Do odd jobs for cash (costs energy)', usage: 'work',
    async execute(ctx) {
      const r = ctx.svc.economy.work(ctx.user);
      const img = await cards.renderWork(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `💼 You worked as a ${r.job} and earned $${formatMoney(r.pay)}.\n💵 Wallet: $${formatMoney(r.money)}${r.levelsGained ? ' • ⭐ LEVEL UP!' : ''}`);
      } else {
        await ctx.reply(`💼 You worked as a ${r.job} and earned $${formatMoney(r.pay)}.\n💵 Wallet: $${formatMoney(r.money)}${r.levelsGained ? ' • ⭐ LEVEL UP!' : ''}`);
      }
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
    name: 'pay', aliases: ['send', 'transfer'], category: 'Economy', cooldown: 3,
    description: 'Give cash to a tagged/replied user', usage: 'pay @tag <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone (or reply to their message): ${ctx.prefix}pay @tag 500`);
      const amt = amountFrom(ctx, 'pay @tag <amount>');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      if (!target) throw new Error(`Target user not found.`);
      ctx.svc.economy.transfer(ctx.user, target, amt);
      const img = await cards.renderPay(ctx.user, target, amt);
      if (img) {
        await ctx.replyAttachment(img, `💸 You paid $${formatMoney(amt)} to ${target.name}. Wallet: $${formatMoney(ctx.user.money)}`);
      } else {
        await ctx.reply(`💸 You paid $${formatMoney(amt)} to ${target.name}. Wallet: $${formatMoney(ctx.user.money)}`);
      }
    },
  },
  {
    name: 'top', aliases: ['leaderboard', 'richest'], category: 'Economy', cooldown: 5,
    description: 'Richest players (cash + bank)', usage: 'top',
    async execute(ctx) {
      const ranked = ctx.store.allUsers()
        .map((u) => ({ id: u.id, name: u.name, total: (u.money || 0) + (u.bank || 0) }))
        .sort((a, b) => b.total - a.total).slice(0, 10);
      if (!ranked.length) { await ctx.reply('Nobody has a wallet yet — !daily to start.'); return; }
      const pics = {};
      for (const r of ranked) {
        try {
          pics[r.id] = await cards.fetchProfilePic(r.id);
        } catch (_) {
          pics[r.id] = '';
        }
      }
      const img = await cards.renderTop(ranked, ctx.user.name, pics);
      if (img) {
        await ctx.replyAttachment(img, `🏆 Richest players — #1 ${ranked[0].name} ($${formatMoney(ranked[0].total)})`);
      } else {
        const lines = ranked.map((r, i) => `${i + 1}. ${r.name} — $${formatMoney(r.total)}`);
        await ctx.reply(`🏆 Richest players:\n${lines.join('\n')}`);
      }
    },
  },
  {
    name: 'traderrank', aliases: ['merchanttop'], category: 'Economy', cooldown: 5,
    description: 'Top sellers — total earned from !sell / !sellall', usage: 'traderrank',
    async execute(ctx) {
      const users = ctx.store.allUsers();
      const ranked = users
        .map((u) => ({ id: u.id, name: u.name, sold: u.stats.soldTotal || 0 }))
        .filter((r) => r.sold > 0)
        .sort((a, b) => b.sold - a.sold).slice(0, 10);
      if (!ranked.length) { await ctx.reply('No traders yet — sell something with !sell or !sellall.'); return; }
      const pics = {};
      for (const r of ranked) {
        try {
          pics[r.id] = await cards.fetchProfilePic(r.id);
        } catch (_) {
          pics[r.id] = '';
        }
      }
      const img = await cards.renderTop(ranked.map((r) => ({ ...r, total: r.sold })), ctx.user.name, pics);
      if (img) {
        await ctx.replyAttachment(img, `💰 Top Traders — #1 ${ranked[0].name} ($${formatMoney(ranked[0].sold)} sold)`);
      } else {
        const lines = ranked.map((r, i) => `${i + 1}. ${r.name} — $${formatMoney(r.sold)} sold`);
        await ctx.reply(`💰 Top Traders:\n${lines.join('\n')}`);
      }
    },
  },
  {
    name: 'sell', aliases: ['sellitem'], category: 'Economy', cooldown: 3,
    description: 'Sell loot/crops from your inventory', usage: 'sell <item> [qty|all]',
    async execute(ctx) {
      const item = String(ctx.args[0] || '').trim().toLowerCase();
      if (!item) throw new Error(`Usage: ${ctx.prefix}sell <item> [qty] — see ${ctx.prefix}inventory`);
      const qty = ctx.args[1] ? Number(ctx.args[1]) : 1;
      if (isNaN(qty) || qty < 1) throw new Error(`Invalid quantity: ${ctx.args[1] || 1}`);
      const r = ctx.svc.items.sellItem(ctx.user, item, qty);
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
      const img = await cards.renderInventory(ctx.user, lines, total, lines.length);
      if (img) {
        await ctx.replyAttachment(img, `🎒 Inventory (worth $${formatMoney(total)}):\n${lines.map((l) => `• ${l.name} x${l.qty} — $${formatMoney(l.price)} ea`).join('\n')}`);
      } else {
        const body = lines.map((l) => `• ${l.name} x${l.qty} — $${formatMoney(l.price)} ea ($${formatMoney(l.value)})`).join('\n');
        await ctx.reply(`🎒 Inventory (worth $${formatMoney(total)}):\n${body}`);
      }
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
  {
    name: 'weekly', aliases: ['weekpay'], category: 'Economy', cooldown: 3,
    description: 'Claim a bigger weekly reward (once per week)', usage: 'weekly',
    async execute(ctx) {
      const r = ctx.svc.economy.weekly(ctx.user);
      const img = await cards.renderWeekly(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `📅 Weekly claimed! +$${formatMoney(r.reward)}.\n💵 Wallet: $${formatMoney(r.money)}`);
      } else {
        await ctx.reply(`📅 Weekly claimed! +$${formatMoney(r.reward)}.\n💵 Wallet: $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'monthly', aliases: ['monthpay'], category: 'Economy', cooldown: 3,
    description: 'Claim a large monthly reward (once per month)', usage: 'monthly',
    async execute(ctx) {
      const r = ctx.svc.economy.monthly(ctx.user);
      const img = await cards.renderMonthly(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `🗓️ Monthly claimed! +$${formatMoney(r.reward)}.\n💵 Wallet: $${formatMoney(r.money)}`);
      } else {
        await ctx.reply(`🗓️ Monthly claimed! +$${formatMoney(r.reward)}.\n💵 Wallet: $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'beg', aliases: ['panhandle'], category: 'Economy', cooldown: 3,
    description: 'Beg for spare change (costs energy, 50% success)', usage: 'beg',
    async execute(ctx) {
      const r = ctx.svc.economy.beg(ctx.user);
      const img = await cards.renderBeg(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.success ? `🙏 Someone took pity and gave you $${formatMoney(r.amount)}.` : `🙁 Nobody gave you anything today. Try again later.`);
      } else {
        if (r.success) {
          await ctx.reply(`🙏 Someone took pity and gave you $${formatMoney(r.amount)}. 💵 Wallet: $${formatMoney(r.money)}`);
        } else {
          await ctx.reply(`🙁 Nobody gave you anything today. Try again later. ⚡ Energy spent.`);
        }
      }
    },
  },
  {
    name: 'networth', aliases: ['worth', 'total'], category: 'Economy', cooldown: 3,
    description: 'Your total net worth (cash, bank, inventory, pets, car, weapon)', usage: 'networth',
    async execute(ctx) {
      const u = ctx.user;
      const money = u.money || 0;
      const bank = u.bank || 0;
      const PRICES = ctx.svc.items.PRICES || {};
      let inventoryValue = 0;
      const inventory = u.inventory || {};
      for (const [itemKey, qty] of Object.entries(inventory)) {
        if (PRICES[itemKey]) inventoryValue += PRICES[itemKey] * qty;
      }
      const petValue = (u.pets || []).reduce((sum, p) => sum + 500 * (p.level || 1), 0);
      const carValue = u.car ? 50000 : 0;
      const weaponValue = u.weapon ? 20000 : 0;
      const total = money + bank + inventoryValue + petValue + carValue + weaponValue;
      const img = cards.renderNetworth(u);
      if (img) {
        await ctx.replyAttachment(img, `💰 ${u.name}'s Net Worth — $${formatMoney(total)}`);
      } else {
        await ctx.reply(
          `💰 Net Worth: $${formatMoney(total)}\n` +
          `💵 Cash $${formatMoney(money)} • 🏦 Bank $${formatMoney(bank)}\n` +
          `🎒 Inventory $${formatMoney(inventoryValue)} • 🐾 Pets $${formatMoney(petValue)}\n` +
          `🚗 Car $${formatMoney(carValue)} • 🔫 Weapon $${formatMoney(weaponValue)}`
        );
      }
    },
  },
  {
    name: 'jobs', aliases: ['joblist'], category: 'Economy', cooldown: 3,
    description: 'List available street jobs and pay ranges', usage: 'jobs',
    async execute(ctx) {
      const jobs = ctx.svc.economy.JOBS || [];
      const lines = jobs.map((j) => `${j.name} — $${formatMoney(j.min)}–$${formatMoney(j.max)}`);
      await ctx.reply(`💼 Available jobs:\n${lines.join('\n')}\nWork one with ${ctx.prefix}work.`);
    },
  },
  {
    name: 'interest', aliases: ['bankinterest'], category: 'Economy', cooldown: 3,
    description: 'Bank interest rate and what you would earn on !daily', usage: 'interest',
    async execute(ctx) {
      const rate = ctx.config.tuning.bankInterestRate || 0.01;
      const interest = Math.floor((ctx.user.bank || 0) * rate);
      await ctx.reply(
        `📈 Bank interest: ${(rate * 100).toFixed(2)}% per !daily claim\n` +
        `🏦 Your bank: $${formatMoney(ctx.user.bank)} → interest: $${formatMoney(interest)}`
      );
    },
  },
  {
    name: 'jackpot', aliases: ['jack'], category: 'Economy', cooldown: 5,
    description: 'Buy a $1,000 jackpot ticket — 2% chance to win $25,000', usage: 'jackpot',
    async execute(ctx) {
      const r = ctx.svc.economy.jackpot(ctx.user);
      const img = await cards.renderJackpot(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🎰 JACKPOT! You won $${formatMoney(r.payout)}!` : `🎰 No jackpot this time — lost $${formatMoney(r.cost)}.\n💵 Wallet: $${formatMoney(r.money)}`);
      } else {
        if (r.win) {
          await ctx.reply(`🎰 JACKPOT! You won $${formatMoney(r.payout)}! 💵 Wallet: $${formatMoney(r.money)}`);
        } else {
          await ctx.reply(`🎰 No jackpot this time — lost $${formatMoney(r.cost)}. 💵 Wallet: $${formatMoney(r.money)}`);
        }
      }
    },
  },
  {
    name: 'treasure', aliases: ['dig'], category: 'Economy', cooldown: 5,
    description: 'Dig for treasure — energy cost, random loot', usage: 'treasure',
    async execute(ctx) {
      const r = ctx.svc.economy.treasure(ctx.user);
      ctx.svc.economy.spendMoney(ctx.user, 50, 'treasure dig');
      let message = '';
      if (r.kind === 'chest' && r.amount > 0) message = `🏆 You found $${formatMoney(r.amount)}!`;
      else if (r.kind === 'coins' && r.amount > 0) message = `🪙 You found some coins: +$${formatMoney(r.amount)}`;
      else if (r.kind === 'rock') message = `🪨 Just a rock. Nothing valuable.`;
      else if (r.kind === 'empty') message = '💨 Nothing found this time.';
      const img = await cards.renderTreasure(ctx.user, { found: r.kind !== 'empty', amount: r.amount, money: ctx.user.money, message });
      if (img) {
        await ctx.replyAttachment(img, message + ` ⚡ Energy: ${r.energyLeft}/100`);
      } else {
        await ctx.reply(`${message}\n⚡ Energy: ${r.energyLeft}/100 • 💵 Wallet: $${formatMoney(ctx.user.money)}`);
      }
    },
  },
  {
    name: 'lottery', aliases: ['lotto'], category: 'Economy', cooldown: 5,
    description: 'Buy a $500 lottery ticket — random multiplier payout', usage: 'lottery',
    async execute(ctx) {
      const r = ctx.svc.economy.lottery(ctx.user);
      const img = await cards.renderLottery(ctx.user, { payout: r.payout, cost: r.cost, money: ctx.user.money });
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🎉 ${r.label}! $${formatMoney(r.payout)}!` : `🎰 No win this time. Lost $${formatMoney(r.cost)}.`);
      } else {
        await ctx.reply(`${r.win ? `🎉 ${r.label}! $${formatMoney(r.payout)}!` : `🎰 No win this time. Lost $${formatMoney(r.cost)}.`}\n💵 Wallet: $${formatMoney(ctx.user.money)}`);
      }
    },
  },
  {
    name: 'scratch', aliases: ['scratchcard'], category: 'Economy', cooldown: 3,
    description: 'Scratch card — $200, instant win or lose', usage: 'scratch',
    async execute(ctx) {
      const r = ctx.svc.economy.scratch(ctx.user);
      const img = await cards.renderScratch(ctx.user, { payout: r.payout, cost: r.cost, money: ctx.user.money });
      if (img) {
        await ctx.replyAttachment(img, r.win ? `💎 ${r.label}! $${formatMoney(r.payout)}!` : `🎉 ${r.label}! $${formatMoney(r.payout)}!`);
      } else {
        await ctx.reply(`${r.win ? `💎 ${r.label}! $${formatMoney(r.payout)}!` : `🎉 ${r.label}! $${formatMoney(r.payout)}!`}\n💵 Wallet: $${formatMoney(ctx.user.money)}`);
      }
    },
  },
  {
    name: 'loan', aliases: ['borrow'], category: 'Economy', cooldown: 3,
    description: 'Take out a loan (max $100,000, 7 days to repay)', usage: 'loan <amount>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}loan <amount> — max $100,000`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Loan amount');
      const r = ctx.svc.economy.loan(ctx.user, amt);
      const due = new Date(ctx.user.debtUntil).toLocaleString('en-US');
      await ctx.reply(`🏦 Loan approved: +$${formatMoney(r.amount)} cash.\n📋 Debt: $${formatMoney(r.debt)} — due by ${due}.\nPay back with ${ctx.prefix}loanpay <amount>.`);
    },
  },
  {
    name: 'loanpay', aliases: ['repay'], category: 'Economy', cooldown: 3,
    description: 'Pay back part or all of your loan', usage: 'loanpay <amount>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}loanpay <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Repayment amount');
      const r = ctx.svc.economy.loanpay(ctx.user, amt);
      if (r.remaining <= 0) {
        await ctx.reply(`✅ Loan paid off in full! You paid $${formatMoney(r.paid)}. 💵 Wallet: $${formatMoney(r.money)}`);
      } else {
        await ctx.reply(`💸 Paid $${formatMoney(r.paid)} toward your loan. Remaining debt: $${formatMoney(r.remaining)}.\n💵 Wallet: $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'digtreasure', aliases: ['treasure2'], category: 'Economy', cooldown: 5,
    description: 'Dig for buried treasure (costs $50 + energy)', usage: 'treasure',
    async execute(ctx) {
      ctx.svc.economy.spendMoney(ctx.user, 50, 'treasure dig');
      const r = ctx.svc.economy.treasure(ctx.user);
      let text = '';
      if (r.kind === 'chest' && r.amount > 0) text = `🏆 You found $${formatMoney(r.amount)}!`;
      else if (r.kind === 'coins' && r.amount > 0) text = `🪙 You found some coins: +$${formatMoney(r.amount)}`;
      else if (r.kind === 'rock') text = `🪨 Just a rock. Nothing valuable.`;
      else if (r.kind === 'empty') text = '💨 Nothing found this time.';
      await ctx.reply(`${text}\n💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'pickpocket', aliases: ['steal'], category: 'Economy', cooldown: 8,
    description: 'Try to pickpocket a random stranger (risky)', usage: 'pickpocket',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone (or reply to their message): ${ctx.prefix}pickpocket @tag`);
      const victim = ctx.store.getUser(targetID, ctx.targetName('them'));
      const r = ctx.svc.economy.pickpocket(ctx.user, victim);
      if (r.success) await ctx.reply(`🤫 You lifted $${formatMoney(r.stolen)} from ${r.victimName}. 💵 Wallet: $${formatMoney(r.money)}`);
      else await ctx.reply(`🚨 Caught! Fined $${formatMoney(r.fine)} and jailed ${Math.round(r.jailedMs/60000)}m. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'sellgems', aliases: ['sellgem'], category: 'Economy', cooldown: 3,
    description: 'Sell gems for cash ($20,000 each)', usage: 'sellgems <amount>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}sellgems <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Gem amount');
      const r = ctx.svc.economy.sellGems(ctx.user, amt);
      await ctx.reply(`💎 Sold ${r.gems} gems. +$${formatMoney(r.total)}. 💵 Wallet: $${formatMoney(r.money)} • Gems: ${r.gemsLeft}`);
    },
  },
  {
    name: 'buygems', aliases: ['buygem'], category: 'Economy', cooldown: 3,
    description: 'Buy gems with cash ($25,000 each)', usage: 'buygems <amount>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}buygems <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Gem amount');
      const r = ctx.svc.economy.buyGems(ctx.user, amt);
      await ctx.reply(`💎 Bought ${r.gems} gems. 💵 Wallet: $${formatMoney(r.money)} • Gems: ${r.gemsTotal}`);
    },
  },
  {
    name: 'stocks', aliases: ['stockboard', 'market'], category: 'Economy', cooldown: 3,
    description: "View today's stock prices", usage: 'stocks',
    async execute(ctx) {
      const r = ctx.svc.stocks.todayPrices(Date.now());
      const lines = Object.entries(r).map(([t, p]) => `${t}: $${formatMoney(p)}`);
      await ctx.reply(`📈 Today's market:\n${lines.join('\n')}\nTrade with ${ctx.prefix}buyshare <ticker> <shares> / ${ctx.prefix}sellshare <ticker> <shares>.`);
    },
  },
  {
    name: 'buyshare', aliases: ['buystock'], category: 'Economy', cooldown: 3,
    description: 'Buy shares of a stock', usage: 'buyshare <ticker> <shares>',
    async execute(ctx) {
      if (!ctx.args[0] || !ctx.args[1]) throw new Error(`Usage: ${ctx.prefix}buyshare <ticker> <shares>`);
      const ticker = String(ctx.args[0]).toUpperCase();
      const shares = ctx.svc.economy.assertPositiveInt(ctx.args[1], 'Shares');
      const r = ctx.svc.stocks.buyStock(ctx.user, ticker, shares);
      await ctx.reply(`📈 Bought ${r.shares} x ${r.ticker} @ $${formatMoney(r.price)} (fee $${formatMoney(r.fee)}). 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'sellshare', aliases: ['sellstock'], category: 'Economy', cooldown: 3,
    description: 'Sell shares of a stock', usage: 'sellshare <ticker> <shares>',
    async execute(ctx) {
      if (!ctx.args[0] || !ctx.args[1]) throw new Error(`Usage: ${ctx.prefix}sellshare <ticker> <shares>`);
      const ticker = String(ctx.args[0]).toUpperCase();
      const shares = ctx.svc.economy.assertPositiveInt(ctx.args[1], 'Shares');
      const r = ctx.svc.stocks.sellStock(ctx.user, ticker, shares);
      await ctx.reply(`📉 Sold ${r.shares} x ${r.ticker} @ $${formatMoney(r.price)} (fee $${formatMoney(r.fee)}). P/L: $${formatMoney(r.profit)}. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'portfolio', aliases: ['holdings'], category: 'Economy', cooldown: 3,
    description: 'View your stock portfolio', usage: 'portfolio',
    async execute(ctx) {
      const r = ctx.svc.stocks.portfolio(ctx.user);
      if (!r.rows.length) { await ctx.reply('📉 No holdings. Buy with !buyshare.'); return; }
      const lines = r.rows.map((x) => `${x.emoji} ${x.ticker} x${x.shares} — $${formatMoney(x.value)} (P/L $${formatMoney(x.profit)})`);
      await ctx.reply(`📊 Portfolio ($${formatMoney(r.totalValue)}, P/L $${formatMoney(r.profit)}):\n${lines.join('\n')}`);
    },
  },
];
