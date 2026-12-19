'use strict';
const { formatMoney } = require('../src/core/helpers');
const cards = require('../src/cards');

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
      const img = cards.renderStats(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `⚔️ ${u.name} — Lv.${u.level} • ❤️ HP ${Math.floor(ps.hp)}/${ps.maxHp} • 🗡️ ATK ${ps.atk} • 🛡️ DEF ${ps.def}`);
      } else {
        await ctx.reply([
          `⚔️ ${u.name} — Lv.${u.level}`,
          `❤️ HP ${Math.floor(ps.hp)}/${ps.maxHp} • 🗡️ ATK ${ps.atk} • 🛡️ DEF ${ps.def}`,
          `⚡ Energy ${Math.floor(u.energy || 0)}/100 • 🔫 Weapon: ${u.weapon || 'none'}`,
          `🏅 Battles won: ${u.stats.battlesWon || 0} • Bosses: ${u.stats.bossesBeat || 0}`,
        ].join('\n'));
      }
    },
  },
  {
    name: 'battle', aliases: ['fight', 'monster'], category: 'RPG', cooldown: 10,
    description: 'Battle a monster (costs energy, damages HP)', usage: 'battle',
    async execute(ctx) {
      const r = ctx.svc.rpg.battle(ctx.user);
      const img = await cards.renderBattle(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🏆 VICTORY in ${r.rounds} rounds! +$${formatMoney(r.money)} +${r.xp} XP${r.gems ? ` +${r.gems}💎` : ''}${r.loot ? ` • loot: ${r.loot.name}` : ''}` : `💀 Defeated in ${r.rounds} rounds... +${r.xp} XP. !heal up and try again.`);
      } else {
        await ctx.reply(battleText(ctx, r));
      }
    },
  },
  {
    name: 'boss', aliases: ['dailyboss', 'raidboss'], category: 'RPG', cooldown: 10,
    description: 'Fight today\'s boss for gems and big cash (once/day)', usage: 'boss',
    async execute(ctx) {
      const r = ctx.svc.rpg.battle(ctx.user, { boss: true });
      const img = await cards.renderBattle(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🏆 VICTORY in ${r.rounds} rounds! +$${formatMoney(r.money)} +${r.xp} XP${r.gems ? ` +${r.gems}💎` : ''}${r.loot ? ` • loot: ${r.loot.name}` : ''}` : `💀 Defeated in ${r.rounds} rounds... +${r.xp} XP. !heal up and try again.`);
      } else {
        await ctx.reply(battleText(ctx, r));
      }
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
  {
    name: 'usepotion', aliases: ['potion', 'drinkpotion'], category: 'RPG', cooldown: 3,
    description: 'Use a healing potion to restore 50% HP', usage: 'usepotion',
    async execute(ctx) {
      const r = ctx.svc.rpg.usePotion(ctx.user);
      await ctx.reply(`🧪 You drank a healing potion and restored ${r.healed} HP! ❤️ ${r.hp}/${r.maxHp}`);
    },
  },
  {
    name: 'duel', aliases: ['fightplayer', 'pvp'], category: 'RPG', cooldown: 10,
    description: 'Duel another player for cash and arena rating', usage: 'duel @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag who you want to duel: ${ctx.prefix}duel @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      if (!target) throw new Error('Target user not found.');
      const r = ctx.svc.rpg.duel(ctx.user, target);
      const pics = {};
      try { pics[ctx.user.id] = await cards.fetchProfilePic(ctx.user.id); } catch (_) { /* ignore */ }
      try { pics[target.id] = await cards.fetchProfilePic(target.id); } catch (_) { /* ignore */ }
      const img = await cards.renderDuel(ctx.user, target, r);
      const outcome = r.draw ? '⏱️ Draw — time ran out, both pets still standing!' : r.win ? `🏆 You won! +$${formatMoney(r.reward)} +15 XP` : `💀 You lost...`;
      if (img) {
        await ctx.replyAttachment(img, outcome);
      } else {
        const lines = [
          `⚔️ Duel: ${ctx.user.name} vs ${target.name}`,
          ...r.log,
          outcome,
          `❤️ Your HP: ${Math.floor(r.hpLeft)}/${r.maxHp} • ${target.name}'s HP: ${Math.floor(r.targetHpLeft)}/${r.maxHp}`,
          `🏆 Arena rating: ${ctx.user.arenaRating || 1000}`,
        ];
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'duelchallenge', aliases: ['stakeduel', 'betduel'], category: 'RPG', cooldown: 15,
    description: 'Duel another player with a cash stake — winner takes the pot', usage: 'duelchallenge @tag <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag who you want to duel: ${ctx.prefix}duelchallenge @tag <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'Stake');
      if (amt < 500) throw new Error('Minimum stake is $500.');
      if ((ctx.user.money || 0) < amt) throw new Error(`You don't have $${formatMoney(amt)} to stake.`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      if (!target) throw new Error('Target user not found.');
      if ((target.money || 0) < amt) throw new Error(`${target.name} doesn't have $${formatMoney(amt)} to stake.`);
      // Both combatants need an active pet with learned skills before any money moves.
      const myPet = ctx.svc.pets.activePet(ctx.user);
      const theirPet = ctx.svc.pets.activePet(target);
      if (!myPet) throw new Error(`You need an active pet to duel — adopt one with !adopt.`);
      if (!theirPet) throw new Error(`${target.name} has no active pet to duel.`);
      if ((myPet.skills || []).length === 0) throw new Error(`${myPet.name} knows no skills — teach some with !petskills learn.`);
      if ((theirPet.skills || []).length === 0) throw new Error(`${theirPet.name} knows no skills.`);
      // Lock both stakes, run the duel, winner takes the pot.
      ctx.svc.economy.spendMoney(ctx.user, amt, `duel stake vs ${target.name}`);
      ctx.svc.economy.spendMoney(target, amt, `duel stake vs ${ctx.user.name}`);
      let r;
      try {
        r = ctx.svc.rpg.duel(ctx.user, target);
      } catch (err) {
        // Refund both stakes if the duel cannot run.
        ctx.svc.economy.addMoney(ctx.user, amt);
        ctx.svc.economy.addMoney(target, amt);
        throw err;
      }
      const pot = amt * 2;
      if (r.win) {
        ctx.svc.economy.addMoney(ctx.user, pot);
      } else {
        ctx.svc.economy.addMoney(target, pot);
      }
      const showXP = (ctx.user.settings && ctx.user.settings.showXP) !== false;
      const xpLine = showXP ? ` +15 XP` : '';
      const img = await cards.renderDuel(ctx.user, target, r);
      const outcome = r.win
        ? `🏆 You won! Took $${formatMoney(pot)} from ${target.name}.${xpLine}`
        : `💀 You lost... $${formatMoney(amt)} went to ${target.name}.`;
      if (img) {
        await ctx.replyAttachment(img, outcome);
      } else {
        await ctx.reply(`⚔️ Staked duel ($${formatMoney(amt)} each): ${ctx.user.name} vs ${target.name}\n${r.log.join('\n')}\n${outcome}\n🏆 Your arena rating: ${ctx.user.arenaRating || 1000}`);
      }
    },
  },
  {
    name: 'arena', aliases: ['arenarank', 'pvprank'], category: 'RPG', cooldown: 5,
    description: 'Arena leaderboard — top duelists by rating', usage: 'arena',
    async execute(ctx) {
      const ranked = ctx.svc.rpg.arenaRanking(ctx.store.allUsers());
      if (!ranked.length) { await ctx.reply('No duelists yet — !duel someone to enter the arena!'); return; }
      const pics = {};
      for (const r of ranked.slice(0, 10)) {
        const u = ctx.store.allUsers().find((x) => x.name === r.name);
        if (u) pics[u.id] = await cards.fetchProfilePic(u.id);
      }
      const img = await cards.renderArena(ranked, ctx.user.name, pics);
      if (img) {
        await ctx.replyAttachment(img, `🏆 Arena Leaderboard — #1 ${ranked[0].name} (${ranked[0].rating} rating)`);
      } else {
        const lines = ranked.map((r, i) => `${i + 1}. ${r.name} — ${r.rating} rating (${r.wins}W/${r.losses}L)`);
        await ctx.reply(`🏆 Arena Leaderboard:\n${lines.join('\n')}\nYour rating: ${ctx.user.arenaRating || 1000}`);
      }
    },
  },
  {
    name: 'monsterhunt', aliases: ['huntmonster'], category: 'RPG', cooldown: 10,
    description: 'Hunt a specific monster type', usage: 'monsterhunt <name>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        await ctx.reply(`🐉 Monsters to hunt:\n${ctx.svc.rpg.MONSTERS.map((m) => `${m.emoji} ${m.name}`).join(', ')}\nUsage: ${ctx.prefix}monsterhunt <name>`);
        return;
      }
      const r = ctx.svc.rpg.monsterHunt(ctx.user, ctx.args[0]);
      const lines = [
        r.win ? `🏆 You defeated the ${r.monster.emoji} ${r.monster.name} (Lv.${r.monster.level}) in ${r.rounds} rounds! +$${formatMoney(r.money)} +${r.xp} XP${r.gems ? ` +${r.gems}💎` : ''}${r.loot ? ` • loot: ${r.loot.name}` : ''}`
          : `💀 The ${r.monster.emoji} ${r.monster.name} (Lv.${r.monster.level}) defeated you in ${r.rounds} rounds... +${r.xp} XP. !heal up!`,
        ...r.log,
        `❤️ HP ${Math.floor(r.hpLeft)}/${r.maxHp}`,
      ];
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'summon', aliases: ['summoning'], category: 'RPG', cooldown: 15,
    description: 'Summon a powerful monster for big rewards', usage: 'summon',
    async execute(ctx) {
      const r = ctx.svc.rpg.summon(ctx.user);
      const lines = [
        `🔮 You summoned a ${r.monster.emoji} ${r.monster.name} (Lv.${r.monster.level})!`,
        ...r.log,
        r.win ? `🏆 Victory! +$${formatMoney(r.money)} +${r.xp} XP${r.gems ? ` +${r.gems}💎` : ''}${r.loot ? ` • loot: ${r.loot.name}` : ''}`
          : `💀 Defeated in ${r.rounds} rounds... +${r.xp} XP. !heal up!`,
        `❤️ HP ${Math.floor(r.hpLeft)}/${r.maxHp}`,
      ];
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'raid', aliases: ['groupraid'], category: 'RPG', cooldown: 10,
    description: 'Join today\'s raid boss fight (once/day, big rewards)', usage: 'raid',
    async execute(ctx) {
      const r = ctx.svc.rpg.raid(ctx.user);
      const lines = [
        `👹 RAID: ${r.monster.emoji} ${r.monster.name} (Lv.${r.monster.level})`,
        ...r.log,
        r.win ? `🏆 RAID CLEARED! +$${formatMoney(r.money)} +${r.xp} XP +3💎${r.loot ? ` • loot: ${r.loot.name}` : ''}`
          : `💀 RAID FAILED in ${r.rounds} rounds... +${r.xp} XP. !heal up!`,
        `❤️ HP ${Math.floor(r.hpLeft)}/${r.maxHp}`,
      ];
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'guildcreate', aliases: ['createguild'], category: 'RPG', cooldown: 3,
    description: 'Create a guild', usage: 'guildcreate <name>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}guildcreate <name>`);
      const g = ctx.svc.rpg.guildCreate(ctx.user, ctx.args[0]);
      await ctx.reply(`🏰 Guild "${g.name}" created! You are the leader. Members can join with ${ctx.prefix}guildjoin ${g.id}.`);
    },
  },
  {
    name: 'guildjoin', aliases: ['joinguild'], category: 'RPG', cooldown: 3,
    description: 'Join a guild by ID', usage: 'guildjoin <id>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}guildjoin <guild id>`);
      const g = ctx.svc.rpg.guildJoin(ctx.user, ctx.args[0]);
      await ctx.reply(`🏰 You joined guild "${g.name}"!`);
    },
  },
  {
    name: 'guildleave', aliases: ['leaveguild'], category: 'RPG', cooldown: 3,
    description: 'Leave your current guild', usage: 'guildleave',
    async execute(ctx) {
      const left = ctx.svc.rpg.guildLeave(ctx.user);
      await ctx.reply(`🏰 You left guild "${left.name}".`);
    },
  },
  {
    name: 'guildinfo', aliases: ['guild', 'myguild'], category: 'RPG', cooldown: 3,
    description: 'Show your guild info and members', usage: 'guildinfo',
    async execute(ctx) {
      const info = ctx.svc.rpg.guildInfo(ctx.user);
      const byId = new Map(ctx.store.allUsers().map((u) => [String(u.id), u]));
      const members = info.members.map((m) => ({
        id: String(m.id),
        name: (byId.get(String(m.id)) || {}).name || m.id,
        role: m.role || (String(m.id) === String(info.g.owner) ? 'leader' : 'member'),
      }));
      const img = await cards.renderGuildCard(info.g, members, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🏰 ${info.g.name} — ${members.length}/20 members`);
      } else {
        const lines = [
          `🏰 Guild: ${info.g.name} (ID: ${info.g.id})`,
          `👑 Leader: <@${info.g.owner}>`,
          `👥 Members: ${info.members.length}/20`,
        ];
        for (const m of members) {
          lines.push(`  ${m.role === 'leader' ? '👑' : '👤'} ${m.name} (${m.role === 'leader' ? 'Leader' : 'Member'})`);
        }
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'monsterdex', aliases: ['monsters', 'bestiary'], category: 'RPG', cooldown: 3,
    description: 'Catalog of all monsters you can fight', usage: 'monsterdex',
    async execute(ctx) {
      const lines = ctx.svc.rpg.MONSTERS.map((m) => `${m.emoji} ${m.name}`).join(', ');
      await ctx.reply(`🐉 Monster Dex:\n${lines}\nFight them with ${ctx.prefix}battle or hunt specific ones with ${ctx.prefix}monsterhunt <name>.`);
    },
  },
  {
    name: 'worldboss', aliases: ['wb', 'globalboss'], category: 'RPG', cooldown: 10,
    description: 'Alias for the daily boss fight', usage: 'worldboss',
    async execute(ctx) {
      const r = ctx.svc.rpg.battle(ctx.user, { boss: true });
      const img = await cards.renderBattle(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🏆 VICTORY in ${r.rounds} rounds! +$${formatMoney(r.money)} +${r.xp} XP${r.gems ? ` +${r.gems}💎` : ''}${r.loot ? ` • loot: ${r.loot.name}` : ''}` : `💀 Defeated in ${r.rounds} rounds... +${r.xp} XP. !heal up and try again.`);
      } else {
        await ctx.reply(battleText(ctx, r));
      }
    },
  },
];
