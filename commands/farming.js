'use strict';
const farming = require('../src/services/farming');
const items = require('../src/services/items');
const { formatMoney, duration } = require('../src/core/helpers');
const cards = require('../src/cards');

module.exports = [
  {
    name: 'farm', aliases: ['farmstatus', 'garden'], category: 'Farming', cooldown: 3,
    description: 'Your farm plots and what is growing', usage: 'farm',
    async execute(ctx) {
      const s = ctx.svc.farming.status(ctx.user);
      if (!s.plots.length) {
        await ctx.reply(`🌱 Empty farm (${s.maxPlots} plots). Plant something: ${ctx.prefix}plant carrot`);
        return;
      }
      const img = cards.renderFarm(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🚜 Farm (${s.plots.length}/${s.maxPlots} plots):\n${s.plots.map((p) => p.ready ? `${p.emoji} ${p.label} — READY!` : `${p.emoji} ${p.label} — ready in ${duration(p.remainingMs)}`).join('\n')}${s.plots.some((p) => p.ready) ? `\nHarvest with ${ctx.prefix}harvest!` : ''}`);
      } else {
        const lines = s.plots.map((p) => p.ready
          ? `${p.emoji} ${p.label} — READY!`
          : `${p.emoji} ${p.label} — ready in ${duration(p.remainingMs)}`);
        await ctx.reply(`🚜 Farm (${s.plots.length}/${s.maxPlots} plots):\n${lines.join('\n')}${s.plots.some((p) => p.ready) ? `\nHarvest with ${ctx.prefix}harvest!` : ''}`);
      }
    },
  },
  {
    name: 'plant', aliases: ['seed'], category: 'Farming', cooldown: 3,
    description: 'Plant a crop (buy seeds, wait, harvest)', usage: 'plant <crop>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}plant <crop> — see ${ctx.prefix}crops`);
      const plot = ctx.svc.farming.plant(ctx.user, ctx.args[0]);
      const crop = farming.CROPS[plot.crop];
      await ctx.reply(`${crop.emoji} Planted ${crop.label}! Ready in ${crop.growMin} min — harvest with ${ctx.prefix}harvest.`);
    },
  },
  {
    name: 'harvest', aliases: ['pick'], category: 'Farming', cooldown: 3,
    description: 'Harvest anything that is ready', usage: 'harvest',
    async execute(ctx) {
      const r = ctx.svc.farming.harvest(ctx.user);
      const lines = r.harvested.map((h) => `• ${h.label} x${h.qty}${h.bonus ? ' (hoe bonus +1 🔧)' : ''}`);
      await ctx.reply(`🧺 Harvested:\n${lines.join('\n')}\nSell them with ${ctx.prefix}sell <item> or ${ctx.prefix}sellall.`);
    },
  },
  {
    name: 'crops', aliases: ['croplist', 'seedshop'], category: 'Farming', cooldown: 3,
    description: 'Crops you can grow, seed prices and grow times', usage: 'crops',
    async execute(ctx) {
      const lines = Object.entries(farming.CROPS).map(([key, c]) => {
        const sell = items.PRICES[key] || 0;
        const profit = sell * c.yieldQty - c.seed;
        return `${c.emoji} ${key} — seed $${formatMoney(c.seed)}, ${c.growMin}m, yields ${c.yieldQty} (sells $${formatMoney(sell)} ea, profit ~$${formatMoney(profit)})`;
      });
      await ctx.reply(`🌾 Crops:\n${lines.join('\n')}\nPlant with ${ctx.prefix}plant <crop>`);
    },
  },
  {
    name: 'farmstats', aliases: ['farmstat'], category: 'Farming', cooldown: 3,
    description: 'Detailed farm statistics and plot capacity', usage: 'farmstats',
    async execute(ctx) {
      const s = ctx.svc.farming.farmStats(ctx.user);
      const status = ctx.svc.farming.status(ctx.user);
      const ready = status.plots.filter((p) => p.ready).length;
      const img = cards.renderFarm(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🚜 Farm Stats:\n📊 Plots: ${s.plots}/${s.maxPlots} (${ready} ready to harvest)\n🐾 Animals: ${s.animals}\n🧺 Total harvests: ${s.harvests}\n🌾 Farm level: Lv.${s.level}`);
      } else {
        await ctx.reply(
          `🚜 Farm Stats:\n` +
          `📊 Plots: ${s.plots}/${s.maxPlots} (${ready} ready to harvest)\n` +
          `🐾 Animals: ${s.animals}\n` +
          `🧺 Total harvests: ${s.harvests}\n` +
          `🌾 Farm level: Lv.${s.level}`
        );
      }
    },
  },
  {
    name: 'seeds', aliases: ['seedlist'], category: 'Farming', cooldown: 3,
    description: 'All seeds available to buy', usage: 'seeds',
    async execute(ctx) {
      const lines = Object.entries(farming.CROPS).map(([key, c]) => `${c.emoji} ${key} — $${formatMoney(c.seed)} per seed`);
      await ctx.reply(`🌱 Seeds:\n${lines.join('\n')}\nBuy and plant with ${ctx.prefix}plant <crop>.`);
    },
  },
  {
    name: 'buyseed', aliases: ['seedbuy'], category: 'Farming', cooldown: 3,
    description: 'Buy seeds for a specific crop', usage: 'buyseed <crop> [qty]',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}buyseed <crop> [qty] — see ${ctx.prefix}seeds`);
      const crop = farming.CROPS[String(ctx.args[0] || '').toLowerCase()];
      if (!crop) throw new Error(`Unknown crop "${ctx.args[0]}". See ${ctx.prefix}seeds.`);
      const qty = ctx.svc.economy.assertPositiveInt(ctx.args[1] || 1, 'Quantity');
      const cost = crop.seed * qty;
      ctx.svc.economy.spendMoney(ctx.user, cost, `${crop.label} seeds x${qty}`);
      ctx.svc.items.addItem(ctx.user, String(ctx.args[0]).toLowerCase(), qty);
      await ctx.reply(`🛒 Bought ${qty} x ${crop.label} seeds for $${formatMoney(cost)}. Plant with ${ctx.prefix}plant ${ctx.args[0]}. Wallet: $${formatMoney(ctx.user.money)}`);
    },
  },
  {
    name: 'sellcrop', aliases: ['sellcrops'], category: 'Farming', cooldown: 3,
    description: 'Sell a specific harvested crop', usage: 'sellcrop <crop> [qty|all]',
    async execute(ctx) {
      const item = String(ctx.args[0] || '').toLowerCase().replace(/\s+/g, '_');
      if (!item) throw new Error(`Usage: ${ctx.prefix}sellcrop <crop> [qty] — see ${ctx.prefix}inventory`);
      const have = ctx.svc.items.countItem(ctx.user, item);
      if (!have) throw new Error(`You don't have any ${item} to sell.`);
      const qtyArg = String(ctx.args[1] || '').toLowerCase();
      const qty = qtyArg === 'all' ? have : ctx.svc.economy.assertPositiveInt(ctx.args[1] || 1, 'Quantity');
      if (qty > have) throw new Error(`You only have ${have} x ${item}.`);
      const r = ctx.svc.items.sellItem(ctx.user, item, qty);
      await ctx.reply(`🛒 Sold ${r.qty} x ${ctx.svc.items.nameOf(r.item)} for $${formatMoney(r.total)}.\n💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'watercrop', aliases: [], category: 'Farming', cooldown: 5,
    description: 'Water a crop to make it grow faster (weather dependent)', usage: 'watercrop <crop>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}watercrop <crop>`);
      const r = ctx.svc.farming.waterCrop(ctx.user, ctx.args[0]);
      await ctx.reply(`💧 Watered your ${r.crop}! Weather: ${r.weather}.\n⏱️ Ready in ${r.remainingMs ? Math.ceil(r.remainingMs / 60000) + ' min' : 'now — !harvest'}.`);
    },
  },
  {
    name: 'fertilize', aliases: ['fert'], category: 'Farming', cooldown: 5,
    description: 'Fertilize a crop to speed up growth ($50)', usage: 'fertilize <crop>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}fertilize <crop>`);
      const r = ctx.svc.farming.fertilize(ctx.user, ctx.args[0]);
      await ctx.reply(`🧪 Fertilized your ${r.crop} for $${formatMoney(r.cost)}.\n⏱️ Ready in ${r.remainingMs ? Math.ceil(r.remainingMs / 60000) + ' min' : 'now — !harvest'}.`);
    },
  },
  {
    name: 'livestock', aliases: ['animals', 'barn'], category: 'Farming', cooldown: 3,
    description: 'Your farm animals and their products', usage: 'livestock',
    async execute(ctx) {
      const u = ctx.user;
      if (!u.farm || !u.farm.animals) { await ctx.reply('🐾 No animals yet. Buy one with !buyanimal <cow|chicken|sheep|pig|bee>.'); return; }
      const lines = ['🐾 Your livestock:'];
      for (const [key, count] of Object.entries(u.farm.animals)) {
        if (key.endsWith('_lastFed') || key.endsWith('_lastProduced')) continue;
        const animal = farming.ANIMALS[key];
        if (!animal) continue;
        const lastFed = u.farm.animals[`${key}_lastFed`] || 0;
        const now = Date.now();
        const hungry = (now - lastFed) > animal.produceMin * 60000;
        lines.push(`${animal.emoji} ${animal.label} x${count}${hungry ? ' 🍽️ hungry — !feedanimals' : ''}`);
      }
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'buyanimal', aliases: ['purchaseanimal', 'buyfarmanimal'], category: 'Farming', cooldown: 3,
    description: 'Buy a farm animal', usage: 'buyanimal <cow|chicken|sheep|pig|bee>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        const lines = Object.entries(farming.ANIMALS).map(([k, a]) => `${a.emoji} ${k} — $${formatMoney(a.price)}`);
        await ctx.reply(`🐾 Animals for sale:\n${lines.join('\n')}\nBuy with ${ctx.prefix}buyanimal <animal>.`);
        return;
      }
      const r = ctx.svc.farming.buyAnimal(ctx.user, ctx.args[0]);
      const animal = farming.ANIMALS[r.animal];
      await ctx.reply(`${animal.emoji} You bought a ${animal.label}! You now have ${r.count}. Feed with ${ctx.prefix}feedanimals. Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'feedanimals', aliases: ['feedanimal', 'feedlivestock'], category: 'Farming', cooldown: 3,
    description: 'Feed all your farm animals', usage: 'feedanimals',
    async execute(ctx) {
      const r = ctx.svc.farming.feedAnimals(ctx.user);
      await ctx.reply(`🍖 Fed ${r.fed} animals for $${formatMoney(r.cost)}. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'milk', aliases: ['collectmilk'], category: 'Farming', cooldown: 3,
    description: 'Collect milk from your cows', usage: 'milk',
    async execute(ctx) {
      const r = ctx.svc.farming.collectProducts(ctx.user, { product: 'milk' });
      const milk = r.collected.find((c) => c.product === 'milk');
      if (!milk) { await ctx.reply('🥛 No milk ready — feed your cows with !feedanimals and wait.'); return; }
      await ctx.reply(`🥛 Collected ${milk.qty} x Milk for $${formatMoney(milk.value)}. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'eggs', aliases: ['collecteggs'], category: 'Farming', cooldown: 3,
    description: 'Collect eggs from your chickens', usage: 'eggs',
    async execute(ctx) {
      const r = ctx.svc.farming.collectProducts(ctx.user, { product: 'eggs' });
      const eggs = r.collected.find((c) => c.product === 'eggs');
      if (!eggs) { await ctx.reply('🥚 No eggs ready — feed your chickens with !feedanimals and wait.'); return; }
      await ctx.reply(`🥚 Collected ${eggs.qty} x Eggs for $${formatMoney(eggs.value)}. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'collectproducts', aliases: ['harvestanimals', 'animalproducts'], category: 'Farming', cooldown: 3,
    description: 'Collect all ready animal products (milk, eggs, wool, honey, truffles)', usage: 'collectproducts',
    async execute(ctx) {
      const r = ctx.svc.farming.collectProducts(ctx.user);
      const lines = r.collected.map((c) => `• ${c.label} x${c.qty} — $${formatMoney(c.value)}`);
      await ctx.reply(`📦 Collected products:\n${lines.join('\n')}\n💰 Total: $${formatMoney(r.totalValue)} • 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'weather', aliases: ['farmweather'], category: 'Farming', cooldown: 3,
    description: 'Current farm weather (affects crop growth)', usage: 'weather',
    async execute(ctx) {
      const w = ctx.svc.farming.weather();
      const tips = {
        sunny: 'Crops grow 20% faster! ☀️',
        rainy: 'Normal growth. 🌧️',
        drought: 'Crops grow 50% slower. Water them with !watercrop. 🏜️',
        storm: 'Crops grow slower and may take damage. ⛈️',
      };
      await ctx.reply(`${w.emoji} Farm weather: ${w.label}\n${tips[w.key]}`);
    },
  },
  {
    name: 'beehive', aliases: ['bees', 'apiary'], category: 'Farming', cooldown: 3,
    description: 'Buy a beehive for honey production', usage: 'beehive',
    async execute(ctx) {
      const r = ctx.svc.farming.buyAnimal(ctx.user, 'bee');
      const animal = farming.ANIMALS.bee;
      await ctx.reply(`${animal.emoji} You bought a ${animal.label}! You now have ${r.count}. Collect honey with ${ctx.prefix}collectproducts or ${ctx.prefix}honey. Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'honey', aliases: ['collecthoney'], category: 'Farming', cooldown: 3,
    description: 'Collect honey from your beehives', usage: 'honey',
    async execute(ctx) {
      const r = ctx.svc.farming.collectProducts(ctx.user, { product: 'honey' });
      const honey = r.collected.find((c) => c.product === 'honey');
      if (!honey) { await ctx.reply('🍯 No honey ready — feed your bees with !feedanimals and wait.'); return; }
      await ctx.reply(`🍯 Collected ${honey.qty} x Honey for $${formatMoney(honey.value)}. 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'farmrank', aliases: ['farmleaderboard'], category: 'Farming', cooldown: 5,
    description: 'Farming leaderboard — most harvests and animals', usage: 'farmrank',
    async execute(ctx) {
      const users = ctx.store.allUsers();
      const ranked = users
        .map((u) => ({ name: u.name, id: u.id, harvests: u.stats.harvests || 0, animals: u.farm && u.farm.animals ? Object.entries(u.farm.animals).filter(([k]) => !k.endsWith('_lastFed') && !k.endsWith('_lastProduced')).reduce((sum, [, v]) => sum + v, 0) : 0 }))
        .sort((a, b) => b.harvests - a.harvests || b.animals - a.animals).slice(0, 10);
      if (!ranked.length) { await ctx.reply('No farmers yet — start with !plant carrot.'); return; }
      const pics = {};
      for (const r of ranked) {
        pics[r.id] = await cards.fetchProfilePic(r.id);
      }
      const img = await cards.renderFarmRank(ranked, ctx.user.name, pics);
      if (img) {
        await ctx.replyAttachment(img, `🏆 Farming Leaderboard — #1 ${ranked[0].name} (${ranked[0].harvests} harvests)`);
      } else {
        const lines = ranked.map((r, i) => `${i + 1}. ${r.name} — ${r.harvests} harvests, ${r.animals} animals`);
        await ctx.reply(`🏆 Farming Leaderboard:\n${lines.join('\n')}`);
      }
    },
  },
  {
    name: 'buyland', aliases: ['land', 'farmupgrade', 'expandfarm'], category: 'Farming', cooldown: 3,
    description: 'Buy more farm land for extra plots', usage: 'buyland',
    async execute(ctx) {
      const r = ctx.svc.farming.buyLand(ctx.user);
      await ctx.reply(`📈 Farm expanded! You now have ${r.extraPlots} extra plots (${r.maxPlots} total). Cost: $${formatMoney(r.cost)}. Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'farmtend', aliases: ['tendfarm'], category: 'Farming', cooldown: 5,
    description: 'Harvest all ready plots and auto-sell the crops', usage: 'farmtend',
    async execute(ctx) {
      const r = ctx.svc.farming.harvest(ctx.user);
      if (!r.harvested.length) {
        await ctx.reply(`🚜 Nothing ready to tend — plant with ${ctx.prefix}plant <crop>.`);
        return;
      }
      let totalSold = 0;
      const lines = [];
      for (const h of r.harvested) {
        const sell = ctx.svc.items.sellItem(ctx.user, h.crop, h.qty);
        totalSold += sell.total;
        lines.push(`• ${h.label} x${h.qty} → $${formatMoney(sell.total)}${h.bonus ? ' (hoe bonus)' : ''}`);
      }
      await ctx.reply(`🚜 Farm tended!\n${lines.join('\n')}\n💰 Sold for $${formatMoney(totalSold)}. 💵 Wallet: $${formatMoney(ctx.user.money)}`);
    },
  },
];
