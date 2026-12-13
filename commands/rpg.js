'use strict';
const { formatMoney } = require('../src/core/helpers');

function battleText(ctx, r) {
  const lines = [
    r.boss
      ? `👑 DAILY BOSS ${r.monster.emoji} ${r.monster.name} (Lv.${r.monster.level})`
      : `${r.monster.emoji} A wild ${r.monster.name} (Lv.${r.monster.level}) appears!`,
    ...r.log,
    r.win
      ? `🏆 VICTORY in ${r.rounds} rounds! +$${formatMoney(r.money)} +${r.xp} XP${r.gems ? ` +${r.gems}💎` : ''}${r.loot ? ` • loot: ${r.loot.name}` : ''}`
      : `💀 Defeated in ${r.rounds} rounds... +${r.xp} XP. !heal up and try again.`,
    `❤️ HP ${r.hpLeft}/${r.maxHp}`,
  ];
  return lines.join('\n');
}

module.exports = [
  {
    name: 'stats', aliases: ['rpgstats', 'mystats'], category: 'RPG', cooldown: 3,
    description: 'Your RPG stats, HP and attack', usage: 'stats',
    async execute(ctx) {
      const ps = ctx.svc.rpg.playerStats(ctx.user);
      const u = ctx.user;
      await ctx.reply([
        `⚔️ ${u.name} — Lv.${u.level}`,
        `❤️ HP ${Math.floor(ps.hp)}/${ps.maxHp} • 🗡️ ATK ${ps.atk} • 🛡️ DEF ${ps.def}`,
        `⚡ Energy ${Math.floor(u.energy || 0)}/100 • 🔫 Weapon: ${u.weapon || 'none'}`,
        `🏅 Battles won: ${u.stats.battlesWon || 0} • Bosses: ${u.stats.bossesBeat || 0}`,
      ].join('\n'));
    },
  },
  {
    name: 'battle', aliases: ['fight', 'monster'], category: 'RPG', cooldown: 10,
    description: 'Battle a monster (costs energy, damages HP)', usage: 'battle',
    async execute(ctx) {
      const r = ctx.svc.rpg.battle(ctx.user);
      await ctx.reply(battleText(ctx, r));
    },
  },
  {
    name: 'boss', aliases: ['dailyboss', 'raidboss'], category: 'RPG', cooldown: 10,
    description: 'Fight today\'s boss for gems and big cash (once/day)', usage: 'boss',
    async execute(ctx) {
      const r = ctx.svc.rpg.boss(ctx.user);
      await ctx.reply(battleText(ctx, r));
    },
  },
  {
    name: 'heal', aliases: ['healme', 'recover'], category: 'RPG', cooldown: 3,
    description: 'Heal to full HP (costs cash)', usage: 'heal',
    async execute(ctx) {
      const r = ctx.svc.rpg.heal(ctx.user);
      await ctx.reply(`💚 Healed for $${formatMoney(r.cost)}. HP ${r.hp}/${r.maxHp}.`);
    },
  },
];
