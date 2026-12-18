'use strict';
const cards = require('../src/cards');

const RARITY_NAME = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary' };

function rarityEmoji(r) {
  return { common: '⚪', uncommon: '🟢', rare: '🟡', legendary: '🔴' }[r] || '⚪';
}

module.exports = [
  {
    name: 'pokemon', aliases: ['pokemons'], category: 'Pokemon', cooldown: 3,
    description: 'View your pokemon collection', usage: 'pokemon [page]',
    async execute(ctx) {
      const u = ctx.user;
      const list = u.pokemon || [];
      if (!list.length) {
        await ctx.reply(`🎒 You have no pokemon yet. Wait for a pokemon to spawn in this chat, then reply with its name to catch it!\nAuto-spawns every 15 minutes (use ${ctx.prefix}pokestop to pause).`);
        return;
      }
      const img = cards.renderPokemon(ctx.user);
      if (img) {
        const page = Math.max(1, ctx.svc.economy.assertPositiveInt(ctx.args[0] || 1, 'Page'));
        await ctx.replyAttachment(img, `🐾 ${u.name}'s Pokemon (${list.length} total)`);
      } else {
        const page = Math.max(1, ctx.svc.economy.assertPositiveInt(ctx.args[0] || 1, 'Page'));
        const perPage = 10;
        const totalPages = Math.ceil(list.length / perPage);
        const start = (page - 1) * perPage;
        const slice = list.slice(start, start + perPage);
        const lines = slice.map((p, i) => `${start + i + 1}. ${rarityEmoji(p.rarity)} ${p.emoji} ${p.name} — CP ${p.cp} • ${p.type}`).join('\n');
        await ctx.reply(`🐾 ${u.name}'s Pokemon (${list.length} total)\n${lines}\nPage ${page}/${totalPages} — ${ctx.prefix}pokemon <page>`);
      }
    },
  },
  {
    name: 'pokestats', aliases: ['pokestat', 'pstats'], category: 'Pokemon', cooldown: 3,
    description: 'Your pokemon statistics', usage: 'pokestats',
    async execute(ctx) {
      const s = ctx.svc.pokemon.stats(ctx.user);
      const rarityLines = Object.entries(s.counts || {}).map(([r, c]) => `  ${rarityEmoji(r)} ${RARITY_NAME[r]}: ${c}`).join('\n') || '  None';
      await ctx.reply(
        `📊 Pokemon Stats for ${ctx.user.name}\n` +
        `🎯 Total caught: ${s.total}\n` +
        `💎 Average CP: ${s.avgCp}\n` +
        `💪 Total CP: ${s.totalCp}\n` +
        `🐾 Strongest: ${s.strongest ? `${s.strongest.emoji} ${s.strongest.name} (CP ${s.strongest.cp})` : 'None'}\n` +
        `By rarity:\n${rarityLines}`
      );
    },
  },
  {
    name: 'pokestop', aliases: ['pokestart', 'togglepokemon', 'pokemonstop'], category: 'Pokemon', cooldown: 3,
    description: 'Toggle auto-pokemon spawn in this chat (group admin)', usage: 'pokestop',
    async execute(ctx) {
      const cur = ctx.group.settings.pokemonAutoSpawn !== false;
      ctx.group.settings.pokemonAutoSpawn = !cur;
      await ctx.reply(cur ? '⏸️ Auto-pokemon spawn paused in this chat.' : '▶️ Auto-pokemon spawn resumed (every 15 min).');
    },
  },
  {
    name: 'pokespawn', aliases: ['spawnpoke', 'forcepokemon'], category: 'Pokemon', cooldown: 5,
    description: 'Manually spawn a pokemon now (owner only)', usage: 'pokespawn',
    permission: 'owner',
    async execute(ctx) {
      const spawn = ctx.svc.pokemon.spawn(ctx.group, Math.random, Date.now());
      await ctx.reply(
        `🦄 Manual spawn!\n${spawn.emoji} A wild ${spawn.name} (${spawn.rarity}) has appeared!\n` +
        `Type its name to catch it. Expires in ${pokemon.SPAWN_WINDOW_MIN} minutes.`
      );
    },
  },
  {
    name: 'pokerelease', aliases: ['releasepoke'], category: 'Pokemon', cooldown: 3,
    description: 'Release a pokemon from your collection', usage: 'pokerelease <name>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}pokerelease <name>`);
      const released = ctx.svc.pokemon.release(ctx.user, ctx.args[0]);
      await ctx.reply(`👋 Released ${released.emoji} ${released.name} (CP ${released.cp}).`);
    },
  },
  {
    name: 'poketop', aliases: ['pokeleaderboard'], category: 'Pokemon', cooldown: 5,
    description: 'Top pokemon collectors', usage: 'poketop',
    async execute(ctx) {
      const users = ctx.store.allUsers()
        .filter((u) => (u.pokemonCaught || 0) > 0)
        .map((u) => ({ id: u.id, name: u.name, caught: u.pokemonCaught || 0, total: (u.pokemon || []).length }))
        .sort((a, b) => b.caught - a.caught || b.total - a.total).slice(0, 10);
      if (!users.length) { await ctx.reply('No pokemon caught yet — start catching!'); return; }
      const pics = {};
      for (const u of users) {
        pics[u.id] = await cards.fetchProfilePic(u.id);
      }
      const img = await cards.renderPokeTop(users, ctx.user.name, pics);
      if (img) {
        await ctx.replyAttachment(img, `🏆 Pokemon Leaderboard — #1 ${users[0].name} (${users[0].caught} caught)`);
      } else {
        const lines = users.map((u, i) => `${i + 1}. ${u.name} — ${u.caught} caught (${u.total} in box)`).join('\n');
        await ctx.reply(`🏆 Pokemon Leaderboard:\n${lines}`);
      }
    },
  },
  {
    name: 'pokedex', aliases: ['pokedexlist', 'pokelist'], category: 'Pokemon', cooldown: 3,
    description: 'List all pokemon that can spawn', usage: 'pokedex',
    async execute(ctx) {
      const list = ctx.svc.pokemon.list();
      const lines = list.map((p) => `${rarityEmoji(p.rarity)} ${p.emoji} ${p.name} — ${p.type} (${RARITY_NAME[p.rarity]}, catch ${(p.catchRate * 100).toFixed(0)}%)`).join('\n');
      await ctx.reply(`📖 Pokedex (${list.length} pokemon):\n${lines}\nCatch them when they spawn in chat!`);
    },
  },
];
