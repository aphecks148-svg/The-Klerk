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
      const late = r.lateFee ? ` ⚠️ Late fee on debt: $${formatMoney(r.lateFee)}` : '';
      const swept = r.swept ? ` 🏦 Swept $${formatMoney(r.swept)} to bank` : '';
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
      const late = r.lateFee ? ` ⚠️ Late fee on debt: $${formatMoney(r.lateFee)}` : '';
      if (img) {
        await ctx.replyAttachment(img, `💼 You worked as a ${r.job} and earned $${formatMoney(r.pay)}.\n💵 Wallet: $${formatMoney(r.money)}${r.levelsGained ? ' • ⭐ LEVEL UP!' : ''}${late}`);
      } else {
        await ctx.reply(`💼 You worked as a ${r.job} and earned $${formatMoney(r.pay)}.\n💵 Wallet: $${formatMoney(r.money)}${r.levelsGained ? ' • ⭐ LEVEL UP!' : ''}${late}`);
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
      for (const r of ranked) { pics[r.id] = await cards.fetchProfilePic(r.id); }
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
      for (const r of ranked) { pics[r.id] = await cards.fetchProfilePic(r.id); }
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
      const late = r.lateFee ? ` ⚠️ Late fee on debt: $${formatMoney(r.lateFee)}` : '';
      if (img) {
        await ctx.replyAttachment(img, r.success ? `🙏 Someone took pity and gave you $${formatMoney(r.amount)}.${late}` : `🙁 Nobody gave you anything today. Try again later.${late}`);
      } else {
        if (r.success) {
          await ctx.reply(`🙏 Someone took pity and gave you $${formatMoney(r.amount)}. 💵 Wallet: $${formatMoney(r.money)}${late}`);
        } else {
          await ctx.reply(`🙁 Nobody gave you anything today. Try again later. ⚡ Energy spent.${late}`);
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
      for (const [itemKey, qty] of Object.entries(u.inventory || {})) {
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
      const lines = ctx.svc.economy.JOBS.map((j) => `${j.name} — $${formatMoney(j.min)}–$${formatMoney(j.max)}`);
      await ctx.reply(`💼 Available jobs:\n${lines.join('\n')}\nWork one with ${ctx.prefix}work.`);
    },
  },
  {
    name: 'interest', aliases: ['bankinterest'], category: 'Economy', cooldown: 3,
    description: 'Bank interest rate and what you would earn on !daily', usage: 'interest',
    async execute(ctx) {
      const rate = ctx.config.tuning.bankInterestRate;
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
      const rng = Math.random;
      const cost = 25;
      ctx.svc.economy.spendEnergy(ctx.user, cost, { now: Date.now() });
      const roll = rng();
      let found = false;
      let amount = 0;
      let message;
      if (roll < 0.10) {
        amount = 5000;
        ctx.svc.economy.addMoney(ctx.user, amount);
        message = `💎 You found a treasure chest! +$${formatMoney(amount)}`;
        found = true;
      } else if (roll < 0.30) {
        amount = 1000;
        ctx.svc.economy.addMoney(ctx.user, amount);
        message = `🪙 You found some coins: +$${formatMoney(amount)}`;
        found = true;
      } else if (roll < 0.60) {
        message = `🪨 Just a rock. Nothing valuable.`;
      }
      ctx.svc.economy.addXP(ctx.user, 5);
      const img = await cards.renderTreasure(ctx.user, { found, amount, money: ctx.user.money, message });
      if (img) {
        await ctx.replyAttachment(img, message + ` ⚡ Energy: ${Math.floor(ctx.user.energy || 0)}/100`);
      } else {
        await ctx.reply(`${message}\n⚡ Energy: ${Math.floor(ctx.user.energy || 0)}/100 • 💵 Wallet: $${formatMoney(ctx.user.money)}`);
      }
    },
  },
  {
    name: 'lottery', aliases: ['lotto'], category: 'Economy', cooldown: 5,
    description: 'Buy a $500 lottery ticket — random multiplier payout', usage: 'lottery',
    async execute(ctx) {
      const r = ctx.svc.economy.lottery(ctx.user);
      const won = r.payout > 0;
      const text = won
        ? `🎉 ${r.label}! Won +$${formatMoney(r.payout)}!`
        : `😞 No win this time. Lost $${formatMoney(r.cost)}.`;
      const img = await cards.renderLottery(ctx.user, { payout: r.payout, cost: r.cost, money: ctx.user.money });
      if (img) {
        await ctx.replyAttachment(img, `${text}\n💵 Wallet: $${formatMoney(ctx.user.money)}`);
      } else {
        await ctx.reply(`${text}\n💵 Wallet: $${formatMoney(ctx.user.money)}`);
      }
    },
  },
  {
    name: 'lotterystats', aliases: ['lottostats'], category: 'Economy', cooldown: 3,
    description: 'Your lottery stats — tickets bought, wins, biggest payout', usage: 'lotterystats',
    async execute(ctx) {
      const u = ctx.user;
      const s = u.stats || {};
      const tickets = s.lotteries || 0;
      const wins = s.gambleWins || 0;
      const biggest = s.lotteryBiggestWin || 0;
      const totalWon = s.lotteryTotalWon || 0;
      const spent = tickets * 500;
      const net = totalWon - spent;
      const winRate = tickets ? ((wins / tickets) * 100).toFixed(1) : '0';
      const lines = [
        '🎟️ Your Lottery Stats:',
        `Tickets bought: ${tickets}`,
        `Wins: ${wins} (${winRate}% win rate)`,
        `Biggest payout: $${formatMoney(biggest)}`,
        `Total won: $${formatMoney(totalWon)}`,
        `Total spent: $${formatMoney(spent)}`,
        `Net: ${net >= 0 ? '+' : ''}$${formatMoney(net)}`,
      ];
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'lotterytop', aliases: ['lottop'], category: 'Economy', cooldown: 5,
    description: 'Top lottery winners by biggest payout', usage: 'lotterytop',
    async execute(ctx) {
      const ranked = ctx.store.allUsers()
        .map((u) => ({ id: u.id, name: u.name, biggest: (u.stats && u.stats.lotteryBiggestWin) || 0, tickets: (u.stats && u.stats.lotteries) || 0 }))
        .filter((r) => r.biggest > 0)
        .sort((a, b) => b.biggest - a.biggest).slice(0, 10);
      if (!ranked.length) { await ctx.reply('No lottery winners yet — buy a ticket with !lottery.'); return; }
      const lines = ranked.map((r, i) => `${i + 1}. ${r.name} — biggest win $${formatMoney(r.biggest)} (${r.tickets} tickets)`);
      await ctx.reply(`🏆 Top Lottery Winners:\n${lines.join('\n')}`);
    },
  },
  {
    name: 'coins', aliases: ['coinbalance', 'cbal'], category: 'Economy', cooldown: 3,
    description: 'Your coin balance — premium currency for crates', usage: 'coins',
    async execute(ctx) {
      const u = ctx.user;
      const coins = u.coins || 0;
      const money = u.money || 0;
      const lines = [
        `🪙 Your Coins: ${coins}`,
        `💵 Wallet: $${formatMoney(money)}`,
        '',
        `Buy coins: ${ctx.prefix}buycoins <amount> ($${100} per coin)`,
        `Sell coins: ${ctx.prefix}sellcoins <amount> ($${50} per coin)`,
        `Open crates: ${ctx.prefix}crate <wooden|silver|gold|diamond>`,
      ];
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'buycoins', aliases: ['purchasecoins'], category: 'Economy', cooldown: 3,
    description: 'Buy coins with cash', usage: 'buycoins <amount>',
    async execute(ctx) {
      const qty = parseInt(ctx.args[0], 10);
      if (!qty || qty <= 0) throw new Error(`Usage: ${ctx.prefix}buycoins <amount>`);
      const r = ctx.svc.economy.buyCoins(ctx.user, qty);
      await ctx.reply(`🪙 Bought ${r.coins} coin(s) for $${formatMoney(r.cost)}!\n💵 Wallet: $${formatMoney(r.money)} • 🪙 Coins: ${r.coinsTotal}`);
    },
  },
  {
    name: 'sellcoins', aliases: ['sellcoin'], category: 'Economy', cooldown: 3,
    description: 'Sell coins for cash', usage: 'sellcoins <amount>',
    async execute(ctx) {
      const qty = parseInt(ctx.args[0], 10);
      if (!qty || qty <= 0) throw new Error(`Usage: ${ctx.prefix}sellcoins <amount>`);
      const r = ctx.svc.economy.sellCoins(ctx.user, qty);
      await ctx.reply(`🪙 Sold ${r.coins} coin(s) for $${formatMoney(r.total)}!\n💵 Wallet: $${formatMoney(r.money)} • 🪙 Coins left: ${r.coinsLeft}`);
    },
  },
  {
    name: 'crateshop', aliases: ['cratelist', 'cratestore'], category: 'Economy', cooldown: 3,
    description: 'View available crates and their coin costs', usage: 'crateshop',
    async execute(ctx) {
      const crates = ctx.svc.crates.list();
      const lines = ['📦 Crate Shop — open with !crate <type> (costs coins):'];
      for (const [key, c] of Object.entries(crates)) {
        lines.push(`${c.emoji} ${c.label} — ${c.cost} coins\n   ${c.desc}`);
      }
      lines.push('');
      lines.push(`Your coins: ${ctx.user.coins || 0}`);
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'crate', aliases: ['open', 'opencrate'], category: 'Economy', cooldown: 5,
    description: 'Open a crate for random loot (costs coins)', usage: 'crate <wooden|silver|gold|diamond>',
    async execute(ctx) {
      const type = (ctx.args[0] || '').toLowerCase();
      const valid = Object.keys(ctx.svc.crates.list());
      if (!valid.includes(type)) {
        throw new Error(`Usage: ${ctx.prefix}crate <${valid.join('|')}>`);
      }
      const r = ctx.svc.crates.open(ctx.user, type);
      const lines = [
        `${r.crate.emoji} Opened ${r.crate.label} for ${r.cost} coins!`,
        '',
      ];
      for (const item of r.items) {
        lines.push(`${item.rare ? '✨ ' : ''}+1 ${item.name}${item.rare ? ' (RARE!)' : ''}`);
      }
      lines.push(`🪙 Coins left: ${r.coinsLeft}`);
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'scratch', aliases: ['scratchcard'], category: 'Economy', cooldown: 3,
    description: 'Scratch card — $200, instant win or lose', usage: 'scratch',
    async execute(ctx) {
      const rng = Math.random;
      const cost = 200;
      ctx.svc.economy.spendMoney(ctx.user, cost, 'scratch card');
      const roll = rng();
      let payout = 0;
      let text;
      if (roll < 0.02) { payout = cost * 100; text = `💎 JACKPOT SCRATCH! $${formatMoney(payout)}!`; }
      else if (roll < 0.10) { payout = cost * 10; text = `🎉 Scratch win! $${formatMoney(payout)}!`; }
      else if (roll < 0.25) { payout = cost * 3; text = `✨ You scratched $${formatMoney(payout)}!`; }
      else if (roll < 0.45) { payout = cost; text = `💰 You broke even: $${formatMoney(payout)} back.`; }
      else { text = `😞 Scratch card lost. -$${formatMoney(cost)}.`; }
      if (payout > 0) ctx.svc.economy.addMoney(ctx.user, payout);
      const img = await cards.renderScratch(ctx.user, { payout, cost, money: ctx.user.money });
      if (img) {
        await ctx.replyAttachment(img, text);
      } else {
        await ctx.reply(`${text}\n💵 Wallet: $${formatMoney(ctx.user.money)}`);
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
      const late = r.lateFee ? ` ⚠️ Late fee added: $${formatMoney(r.lateFee)}` : '';
      if (r.remaining <= 0) {
        await ctx.reply(`✅ Loan paid off in full! You paid $${formatMoney(r.paid)}. 💵 Wallet: $${formatMoney(r.money)}${late}`);
      } else {
        await ctx.reply(`💸 Paid $${formatMoney(r.paid)} toward your loan. Remaining debt: $${formatMoney(r.remaining)}.\n💵 Wallet: $${formatMoney(r.money)}${late}`);
      }
    },
  },
  {
    name: 'digtreasure', aliases: ['treasure2'], category: 'Economy', cooldown: 5,
    description: 'Dig for buried treasure (costs $50 + energy)', usage: 'treasure',
    async execute(ctx) {
      const r = ctx.svc.economy.treasure(ctx.user);
      const text = r.amount > 0 ? `🏆 You found $${formatMoney(r.amount)}!` : (r.item ? `🪨 You dug up a ${ctx.svc.items.nameOf(r.item)}.` : '💨 Nothing found this time.');
      await ctx.reply(`${text}\n💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'pickpocket', aliases: ['steal'], category: 'Economy', cooldown: 8,
    description: 'Try to pickpocket a random stranger (risky)', usage: 'pickpocket',
    async execute(ctx) {
      const r = ctx.svc.economy.pickpocket(ctx.user);
      if (r.success) await ctx.reply(`🤫 You lifted $${formatMoney(r.amount)}. 💵 Wallet: $${formatMoney(r.money)}`);
      else await ctx.reply(`🚨 Caught! Fined $${formatMoney(r.fine)} and jailed ${r.jailMinutes}m. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'sellgems', aliases: ['sellgem'], category: 'Economy', cooldown: 3,
    description: 'Sell gems for cash ($20,000 each)', usage: 'sellgems <amount>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}sellgems <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Gem amount');
      const r = ctx.svc.economy.sellGems(ctx.user, amt);
      await ctx.reply(`💎 Sold ${r.sold} gems. +$${formatMoney(r.gained)}. 💵 Wallet: $${formatMoney(r.money)} • Gems: ${r.gems}`);
    },
  },
  {
    name: 'buygems', aliases: ['buygem'], category: 'Economy', cooldown: 3,
    description: 'Buy gems with cash ($25,000 each)', usage: 'buygems <amount>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}buygems <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Gem amount');
      const r = ctx.svc.economy.buyGems(ctx.user, amt);
      await ctx.reply(`💎 Bought ${r.bought} gems. 💵 Wallet: $${formatMoney(r.money)} • Gems: ${r.gems}`);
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
  {
    name: 'business', aliases: ['biz', 'businesses'], category: 'Economy', cooldown: 3,
    description: 'View all businesses you can buy and which you own', usage: 'business',
    async execute(ctx) {
      const r = ctx.svc.businesses.businessList(ctx.user);
      const lines = r.all.map((b) =>
        `${b.emoji} ${b.label} — $${formatMoney(b.price)} → $${formatMoney(b.income)}/daily${b.owned ? ' ✅ owned' : ''}`
      );
      await ctx.reply(`🏢 Businesses:\n${lines.join('\n')}\nDaily income: $${formatMoney(r.income.total)} (${r.income.count} owned)\nBuy with ${ctx.prefix}buybusiness <name>.`);
    },
  },
  {
    name: 'buybusiness', aliases: ['bizbuy'], category: 'Economy', cooldown: 3,
    description: 'Buy a business for passive daily income', usage: 'buybusiness <name>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}buybusiness <name>`);
      const r = ctx.svc.businesses.buyBusiness(ctx.user, ctx.args[0]);
      await ctx.reply(`🏢 Bought ${r.label}! Passive income: $${formatMoney(r.income)}/day. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'property', aliases: ['prop', 'realestate'], category: 'Economy', cooldown: 3,
    description: 'View all properties you can buy and which you own', usage: 'property',
    async execute(ctx) {
      const r = ctx.svc.properties.propertyList(ctx.user);
      const lines = r.all.map((p) =>
        `${p.emoji} ${p.label} — $${formatMoney(p.price)} → $${formatMoney(p.income)}/day rent${p.owned ? ' ✅ owned' : ''}`
      );
      await ctx.reply(`🏘️ Properties:\n${lines.join('\n')}\nDaily rent: $${formatMoney(r.rent.total)} (${r.rent.count} owned)\nBuy with ${ctx.prefix}buyproperty <name>.`);
    },
  },
  {
    name: 'buyproperty', aliases: ['propbuy'], category: 'Economy', cooldown: 3,
    description: 'Buy a property for passive daily rent', usage: 'buyproperty <name>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}buyproperty <name>`);
      const r = ctx.svc.properties.buyProperty(ctx.user, ctx.args[0]);
      await ctx.reply(`🏘️ Bought ${r.label}! Passive rent: $${formatMoney(r.income)}/day. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'crypto', aliases: ['cryptoprices', 'coinmarket'], category: 'Economy', cooldown: 3,
    description: "View today's crypto prices", usage: 'crypto',
    async execute(ctx) {
      const r = ctx.svc.crypto.todayPrices();
      const lines = r.map((c) =>
        `${c.emoji} ${c.name} ($${c.coinId}): $${c.price.toFixed(2)} ${c.changePct >= 0 ? '▲' : '▼'}${(c.changePct).toFixed(1)}%`
      );
      await ctx.reply(`₿ Crypto Market:\n${lines.join('\n')}\nTrade with ${ctx.prefix}buycrypto <coin> <usd> / ${ctx.prefix}sellcrypto <coin> <usd|all>.`);
    },
  },
  {
    name: 'buycrypto', aliases: ['cryptobuy'], category: 'Economy', cooldown: 3,
    description: 'Buy crypto with USD', usage: 'buycrypto <coin> <usd>',
    async execute(ctx) {
      if (!ctx.args[0] || !ctx.args[1]) throw new Error(`Usage: ${ctx.prefix}buycrypto <coin> <usd>`);
      const coinId = String(ctx.args[0]).toUpperCase();
      const usd = ctx.svc.economy.assertPositiveInt(ctx.args[1], 'USD amount');
      const r = ctx.svc.crypto.buyCrypto(ctx.user, coinId, usd);
      await ctx.reply(`₿ Bought ${r.coins.toFixed(6)} ${r.coinId} @ $${r.price.toFixed(2)} for $${formatMoney(r.spent)}. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'sellcrypto', aliases: ['cryptosell'], category: 'Economy', cooldown: 3,
    description: 'Sell crypto for USD', usage: 'sellcrypto <coin> <usd|all>',
    async execute(ctx) {
      if (!ctx.args[0] || !ctx.args[1]) throw new Error(`Usage: ${ctx.prefix}sellcrypto <coin> <usd|all>`);
      const coinId = String(ctx.args[0]).toUpperCase();
      const r = ctx.svc.crypto.sellCrypto(ctx.user, coinId, ctx.args[1]);
      await ctx.reply(`📉 Sold ${r.coins.toFixed(6)} ${r.coinId} @ $${r.price.toFixed(2)} for $${formatMoney(r.proceeds)}. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'cryptoportfolio', aliases: ['cryptoholdings'], category: 'Economy', cooldown: 3,
    description: 'View your crypto portfolio', usage: 'cryptoportfolio',
    async execute(ctx) {
      const r = ctx.svc.crypto.portfolio(ctx.user);
      if (!r.rows.length) { await ctx.reply('📉 No crypto holdings. Buy with !buycrypto.'); return; }
      const lines = r.rows.map((x) => `${x.emoji} ${x.name} (${x.coinId}): ${x.coins.toFixed(6)} × $${x.price.toFixed(2)} = $${formatMoney(x.value)}`);
      await ctx.reply(`📊 Crypto Portfolio ($${formatMoney(r.totalValue)}):\n${lines.join('\n')}`);
    },
  },
];
