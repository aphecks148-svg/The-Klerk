'use strict';
const gathering = require('../src/services/gathering');
const items = require('../src/services/items');
const economy = require('../src/services/economy');
const tools = require('../src/services/tools');
const { formatMoney } = require('../src/core/helpers');

const FLAVOR = {
  hunt: { emoji: '🏹', verb: 'You stalk the wilds', find: 'You caught' },
  fish: { emoji: '🎣', verb: 'You cast your line', find: 'You reeled in' },
  mine: { emoji: '⛏️', verb: 'You swing your pickaxe', find: 'You mined' },
  forage: { emoji: '🌿', verb: 'You forage through the undergrowth', find: 'You gathered' },
  scavenge: { emoji: '🗑️', verb: 'You dig through the trash', find: 'You turned up' },
  prospect: { emoji: '⛏️', verb: 'You prospect the earth', find: 'You uncovered' },
};

/* ---------------- standard dynamic commands (hunt, fish, mine) ---------------- */
const standard = Object.keys(gathering.KINDS)
  .filter((k) => ['hunt', 'fish', 'mine'].includes(k))
  .map((kind) => ({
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

/* ---------------- forage: wild plants and herbs (low energy) ---------------- */
const forage = {
  name: 'forage', category: 'Gathering', cooldown: 5,
  description: 'Forage for wild plants and herbs (low energy, trains foraging)',
  usage: 'forage',
  async execute(ctx) {
    const user = ctx.user;
    economy.spendEnergy(user, 5);

    const table = [
      ['berry', 30], ['herb', 25], ['stick', 20], ['rabbit_meat', 10], ['venison', 8],
      ['boar_hide', 4], ['deer_antler', 2, true], ['wolf_pelt', 1, true],
    ];
    const loot = items.pickWeighted(table);
    items.addItem(user, loot.item, 1);

    const skill = economy.addSkillXp(user, 'forage', 8);
    economy.addXP(user, 2);

    const lines = [
      `${FLAVOR.forage.emoji} ${FLAVOR.forage.verb}... ${FLAVOR.forage.find} ${loot.item === 'stick' ? 'a stick' : items.nameOf(loot.item)}!${loot.rare ? ' ✨ RARE FIND!' : ''}`,
      `🧰 +1 ${items.nameOf(loot.item)} (sells $${formatMoney(items.PRICES[loot.item] || 0)}) — !sell ${loot.item} when ready.`,
      `🎯 Foraging Lv.${skill.level}${skill.gained ? ' 🎉 LEVEL UP!' : ''} • ⚡ ${Math.floor(user.energy)}/100`,
    ];
    await ctx.reply(lines.join('\n'));
  },
};

/* ---------------- scavenge: trash diving for cash and junk ---------------- */
const scavenge = {
  name: 'scavenge', category: 'Gathering', cooldown: 5,
  description: 'Scavenge through trash and ruins for scrap and occasional treasures',
  usage: 'scavenge',
  async execute(ctx) {
    const user = ctx.user;
    economy.spendEnergy(user, 8);

    const roll = Math.random();
    let foundCash = 0;
    let item = null;

    if (roll < 0.40) {
      foundCash = economy.randInt(Math.random, 10, 200);
      economy.addMoney(user, foundCash);
    } else if (roll < 0.70) {
      const junk = [
        ['old_boot', 40], ['rock', 25], ['coal', 20], ['iron_ore', 10],
        ['copper_ore', 4], ['silver_ore', 1], ['gold_ore', 0.5, true], ['diamond', 0.1, true],
      ];
      const loot = items.pickWeighted(junk);
      items.addItem(user, loot.item, 1);
      item = loot.item;
    }

    const skill = economy.addSkillXp(user, 'scavenge', 6);
    economy.addXP(user, 1);

    const lines = [`🗑️ You dig through the trash...`];
    if (foundCash) {
      lines.push(`💰 Found $${formatMoney(foundCash)} in loose change!`);
    } else if (item) {
      const price = items.PRICES[item] || 0;
      lines.push(`🧰 Found ${items.nameOf(item)}!${price >= 1000 ? ' ✨ VALUABLE!' : ''} (sells $${formatMoney(price)}) — !sell ${item} when ready.`);
    } else {
      lines.push('Nothing but garbage this time.');
    }
    lines.push(`🎯 Scavenging Lv.${skill.level}${skill.gained ? ' 🎉 LEVEL UP!' : ''} • ⚡ ${Math.floor(user.energy)}/100`);
    await ctx.reply(lines.join('\n'));
  },
};

/* ---------------- prospect: dig for ores and gems with a pickaxe ---------------- */
const prospect = {
  name: 'prospect', category: 'Gathering', cooldown: 8,
  description: 'Prospect for precious gems and ores (higher energy, pickaxe bonus)',
  usage: 'prospect',
  async execute(ctx) {
    const user = ctx.user;
    economy.spendEnergy(user, 15);

    const tool = tools.toolOf(user, 'mine');
    const table = [
      ['rock', 15], ['coal', 20], ['iron_ore', 25], ['copper_ore', 20],
      ['silver_ore', 12], ['gold_ore', 6, true], ['diamond', 2, true], ['emerald', 1, true],
    ];

    let bonusLoot = null;
    if (tool.bonus > 0 && Math.random() < tool.bonus / 100) {
      const b = items.pickWeighted(table);
      items.addItem(user, b.item, 1);
      bonusLoot = { item: b.item, name: items.nameOf(b.item), rare: b.rare };
    }

    const loot = items.pickWeighted(table);
    items.addItem(user, loot.item, 1);

    const skill = economy.addSkillXp(user, 'mine', 12);
    economy.addXP(user, 3);

    const lines = [
      `${FLAVOR.prospect.emoji} ${FLAVOR.prospect.verb}... ${FLAVOR.prospect.find} ${loot.item === 'rock' ? 'a rock' : items.nameOf(loot.item)}!${loot.rare ? ' ✨ RARE FIND!' : ''}`,
      `🧰 +1 ${items.nameOf(loot.item)} (sells $${formatMoney(items.PRICES[loot.item] || 0)}) — !sell ${loot.item} when ready.`,
    ];
    if (bonusLoot) {
      lines.push(`🔧 ${tool.tierLabel} bonus: +1 ${bonusLoot.name}${bonusLoot.rare ? ' ✨ RARE!' : ''}!`);
    }
    lines.push(`🎯 Mining Lv.${skill.level}${skill.gained ? ' 🎉 LEVEL UP!' : ''} • ⚡ ${Math.floor(user.energy)}/100`);
    await ctx.reply(lines.join('\n'));
  },
};

/* ---------------- gatherstats: view gathering skill levels and totals ---------------- */
const gatherstats = {
  name: 'gatherstats', aliases: ['gatheringstats', 'gs'], category: 'Gathering', cooldown: 3,
  description: 'View your gathering skill levels and totals',
  usage: 'gatherstats',
  async execute(ctx) {
    const user = ctx.user;
    const skills = user.skills || {};
    const stats = user.stats || {};

    const activities = [
      { key: 'hunt', label: 'Hunting', emoji: '🏹' },
      { key: 'fish', label: 'Fishing', emoji: '🎣' },
      { key: 'mine', label: 'Mining', emoji: '⛏️' },
      { key: 'forage', label: 'Foraging', emoji: '🌿' },
      { key: 'scavenge', label: 'Scavenging', emoji: '🗑️' },
      { key: 'prospect', label: 'Prospecting', emoji: '⛏️' },
    ];

    const lines = ['📊 Your Gathering Stats:'];
    for (const a of activities) {
      const level = economy.skillLevel(skills[a.key] || 0);
      const xp = skills[a.key] || 0;
      const total = stats[a.key] || 0;
      lines.push(`${a.emoji} ${a.label}: Lv.${level} (${xp} xp) • ${total} trips`);
    }
    lines.push('');
    lines.push('💡 Use !hunt, !fish, !mine, !forage, !scavenge, !prospect to gather.');
    lines.push('🔧 Upgrade tools with !upgrade <rod|pickaxe|bow> for bonus loot.');
    await ctx.reply(lines.join('\n'));
  },
};

module.exports = [...standard, forage, scavenge, prospect, gatherstats];
