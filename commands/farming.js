'use strict';
const farming = require('../src/services/farming');
const items = require('../src/services/items');
const { formatMoney, duration } = require('../src/core/helpers');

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
      const lines = s.plots.map((p) => p.ready
        ? `${p.emoji} ${p.label} — READY!`
        : `${p.emoji} ${p.label} — ready in ${duration(p.remainingMs)}`);
      await ctx.reply(`🚜 Farm (${s.plots.length}/${s.maxPlots} plots):\n${lines.join('\n')}${s.plots.some((p) => p.ready) ? `\nHarvest with ${ctx.prefix}harvest!` : ''}`);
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
];
