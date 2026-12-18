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
    if (r.lucky) lines.push('🍀 Lucky! Your skill turned that drop into a rare find!');
    lines.push(`🧰 +1 ${r.name} (sells $${formatMoney(r.sellPrice)}) — !sell ${r.item} when ready.`);
    if (r.bonusLoot) lines.push(`🔧 ${r.tool.tierLabel} bonus: +1 ${r.bonusLoot.name}${r.bonusLoot.rare ? ' ✨ RARE!' : ''}! Upgrade with !upgrade.`);
    lines.push(`🎯 ${kind} Lv.${r.skillLevel}${r.skillGained ? ' 🎉 LEVEL UP!' : ''} • ⚡ ${r.energyLeft}/100`);
    const w = r.weather;
    if (w) lines.push(`${w.emoji} Weather: ${w.label} — ${w.key === 'sunny' ? 'rare boost!' : w.key === 'storm' ? 'rare chance down.' : ''}`);
    await ctx.reply(lines.join('\n'));
  },
}));
