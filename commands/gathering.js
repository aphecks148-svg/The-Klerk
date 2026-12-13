'use strict';
const gathering = require('../src/services/gathering');
const { formatMoney } = require('../src/core/helpers');

const FLAVOR = {
  hunt: { emoji: '🏹', verb: 'You stalk the wilds', find: 'You caught' },
  fish: { emoji: '🎣', verb: 'You cast your line', find: 'You reeled in' },
  mine: { emoji: '⛏️', verb: 'You swing your pickaxe', find: 'You mined' },
};

module.exports = Object.keys(gathering.KINDS).map((kind) => ({
  name: kind, category: 'Gathering', cooldown: 5,
  description: `${gathering.KINDS[kind].label} for loot (costs energy, trains ${kind})`,
  usage: kind,
  async execute(ctx) {
    const f = FLAVOR[kind];
    const r = ctx.svc.gathering.doGather(ctx.user, kind);
    const lines = [`${f.emoji} ${f.verb}... ${f.find} ${r.name}!${r.rare ? ' ✨ RARE FIND!' : ''}`];
    lines.push(`🧰 +1 ${r.name} (sells $${formatMoney(r.sellPrice)}) — !sell ${r.item} when ready.`);
    lines.push(`🎯 ${kind} Lv.${r.skillLevel}${r.skillGained ? ' 🎉 LEVEL UP!' : ''} • ⚡ ${r.energyLeft}/100`);
    await ctx.reply(lines.join('\n'));
  },
}));
