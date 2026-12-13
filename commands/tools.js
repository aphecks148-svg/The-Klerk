'use strict';
const { formatMoney } = require('../src/core/helpers');

module.exports = [
  {
    name: 'tools', aliases: ['gear', 'toolinfo'], category: 'Economy', cooldown: 3,
    description: 'Your tool tiers and what the next upgrade costs', usage: 'tools',
    async execute(ctx) {
      const list = ctx.svc.tools.toolList(ctx.user);
      const lines = ['🧰 Your tools:'];
      for (const t of list) {
        const next = t.next ? `Next: ${t.next.label} $${formatMoney(t.next.price)} (+${t.next.bonus}%)` : 'MAX tier ⭐';
        lines.push(`${t.emoji} ${t.tierLabel} — ${t.effect}`);
        lines.push(`   ${next}`);
      }
      lines.push(`Upgrade with ${ctx.prefix}upgrade <rod|pickaxe|bow|hoe> (or the skill: fish/hunt/mine/farm).`);
      lines.push('🎯 Higher gathering skills also give +1% lucky rare chance per level (cap 20%).');
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'upgrade', aliases: ['upgradetool', 'buytool'], category: 'Economy', cooldown: 3,
    description: 'Upgrade a tool to its next tier', usage: 'upgrade <rod|pickaxe|bow|hoe>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}upgrade <rod|pickaxe|bow|hoe> — see ${ctx.prefix}tools`);
      const r = ctx.svc.tools.upgrade(ctx.user, ctx.args[0]);
      await ctx.reply(`${r.emoji} Upgraded ${r.label}: ${r.from.label} → ${r.to.label} for $${formatMoney(r.to.price)}!\nNow: ${r.effect}. Wallet: $${formatMoney(ctx.user.money)}`);
    },
  },
];
