'use strict';
const cards = require('../src/cards');
const economy = require('../src/services/economy');
const { formatMoney, bar, duration, moneyOf } = require('../src/core/helpers');

/** Transient song search results per user — cleared after use or on new search. */
const songSearchResults = new Map(); // userID -> [{title, artist, url, source}]

async function playAudio(ctx, url, title, artist) {
  try {
    const res = await fetch(url, { timeout: 20000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > 25 * 1024 * 1024) throw new Error('Audio file too large (max 25MB).');
    await ctx.replyAttachment(buffer, `🎵 Now playing: ${title}${artist ? ` — ${artist}` : ''}`);
  } catch (err) {
    await ctx.reply(`❌ Couldn't load audio: ${err.message}`);
  }
}

function profileText(ctx) {
  const u = ctx.user;
  economy.ensureHp(u);
  const showXP = (u.settings && u.settings.showXP) !== false;
  const cur = showXP ? (u.xp || 0) - economy.xpThreshold(u.level || 1) : 0;
  const next = showXP ? economy.xpThreshold((u.level || 1) + 1) - economy.xpThreshold(u.level || 1) : 0;
  const skillLine = Object.entries(u.skills || {})
    .map(([s, xp]) => `${s} Lv.${economy.skillLevel(xp)}`).join(' • ');
  const lines = [
    `👤 ${u.name} — Lv.${u.level}${showXP ? ` ${bar(cur, next, 12)} ${cur.toLocaleString('en-US')}/${next.toLocaleString('en-US')} XP` : ''}`,
    `💵 Cash ${moneyOf(u, u.money)} • 🏦 Bank ${moneyOf(u, u.bank)} • 💎 ${u.gems || 0}`,
    `❤️ HP ${Math.floor(u.hp)}/${economy.maxHp(u)} • ⚡ Energy ${Math.floor(u.energy || 0)}/100`,
  ];
  if (showXP && skillLine) lines.push(`🎯 ${skillLine}`);
  if (u.pet && u.pet.name) lines.push(`🐾 Pet: ${u.pet.name}`);
  const pet = (ctx.svc.pets.activePet(u));
  if (pet) lines.push(`🐾 Pet: ${pet.name} (Lv.${pet.level})`);
  if (u.car || u.weapon) lines.push(`🚗 Car: ${u.car || 'none'} • 🔫 Weapon: ${u.weapon || 'none'}`);
  if ((u.wanted || 0) > 0) lines.push(`⭐ Wanted level: ${u.wanted}`);
  if (ctx.svc.gta.isJailed(u)) lines.push('⛓️ Currently in jail — !bribe to get out.');
  if (u.partner) lines.push(`💍 Partner: ${u.partner.name}`);
  if (u.bestie) lines.push(`👯 Bestie: ${u.bestie.name}`);
  const badges = checkBadges(u);
  if (badges.length) lines.push(`🏆 Badges: ${badges.length} earned`);
  return lines.join('\n');
}

function checkBadges(u) {
  const s = u.stats || {};
  const badges = [];
  const money = (u.money || 0) + (u.bank || 0);
  if ((s.daily || 0) >= 1) badges.push({ id: 'first_steps', emoji: '👣', name: 'First Steps', desc: 'Claimed your first daily' });
  if ((s.worked || 0) >= 10) badges.push({ id: 'worker', emoji: '💼', name: 'Worker', desc: 'Worked 10 times' });
  if (((s.slots || 0) + (s.dice || 0) + (s.coinflips || 0) + (s.rps || 0)) >= 10) badges.push({ id: 'gambler', emoji: '🎰', name: 'Gambler', desc: 'Played 10 casino games' });
  if (((s.hunt || 0) + (s.fish || 0) + (s.mine || 0)) >= 25) badges.push({ id: 'hunter', emoji: '🏹', name: 'Hunter', desc: 'Gathered 25 times' });
  if ((s.harvests || 0) >= 20) badges.push({ id: 'farmer', emoji: '🚜', name: 'Farmer', desc: 'Harvested 20 crops' });
  if ((s.crimes || 0) >= 50) badges.push({ id: 'crime_lord', emoji: '🕵️', name: 'Crime Lord', desc: 'Committed 50 crimes' });
  if ((s.petsCaught || 0) >= 10) badges.push({ id: 'pet_master', emoji: '🐾', name: 'Pet Master', desc: 'Caught 10 pets' });
  if ((s.duelsWon || 0) >= 10) badges.push({ id: 'duelist', emoji: '⚔️', name: 'Duelist', desc: 'Won 10 duels' });
  if (money >= 1000000) badges.push({ id: 'tycoon', emoji: '💰', name: 'Tycoon', desc: 'Net worth $1,000,000+' });
  if (u.partner || u.bestie) badges.push({ id: 'socialite', emoji: '💞', name: 'Socialite', desc: 'Has a partner or bestie' });
  return badges;
}

module.exports = [
  {
    name: 'ping', aliases: ['pong'], category: 'System', cooldown: 2,
    description: 'Check the bot is alive', usage: 'ping',
    async execute(ctx) {
      const t = Date.now();
      await ctx.reply(`🏓 Pong! Bot is alive — ${Date.now() - t}ms`);
    },
  },
  {
    name: 'count', aliases: ['cmdcount', 'commandcount'], category: 'System', cooldown: 3,
    description: 'Count loaded commands by category', usage: 'count',
    async execute(ctx) {
      const { list } = ctx.registry;
      const byCat = new Map();
      for (const c of list) {
        if (!byCat.has(c.category)) byCat.set(c.category, 0);
        byCat.set(c.category, byCat.get(c.category) + 1);
      }
      const catIcons = {
        admin: '🛡️', ai: '🤖', economy: '💰', farming: '🌾', games: '🎰',
        gta: '🚗', gathering: '🏹', pets: '🐾', pokemon: '🦄', quests: '📜',
        rpg: '⚔️', settings: '⚙️', social: '👯', system: '⚡',
      };
      const lines = [`📊 ${ctx.config.botName || 'The Klerk'} — ${list.length} commands across ${byCat.size} categories · prefix: ${ctx.prefix}`];
      lines.push('');
      for (const [cat, n] of [...byCat.entries()].sort((a, b) => b[1] - a[1])) {
        lines.push(`  ${catIcons[cat] || '📂'} ${cat}: ${n}`);
      }
      lines.push('');
      lines.push('💡 Use !help <category> to see commands in a category.');
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'sing', aliases: ['song', 'audio'], category: 'System', cooldown: 10,
    description: 'Search and play a song by title and artist (Groq-powered)', usage: 'sing <title> [artist] | pick <n> | list',
    async execute(ctx) {
      const sub = String(ctx.args[0] || '').toLowerCase();

      // !sing pick <n> — select from search results
      if (sub === 'pick') {
        const n = Number(ctx.args[1]);
        if (!n || n < 1) throw new Error(`Usage: ${ctx.prefix}sing pick <number>`);
        const results = songSearchResults.get(ctx.senderID) || [];
        const item = results[n - 1];
        if (!item) throw new Error(`No result #${n}. Use ${ctx.prefix}sing list to see results.`);
        songSearchResults.delete(ctx.senderID);
        await playAudio(ctx, item.url, item.title, item.artist);
        return;
      }

      // !sing list — show search results
      if (sub === 'list') {
        const results = songSearchResults.get(ctx.senderID) || [];
        if (!results.length) { await ctx.reply('No search results yet. Run `!sing <title> [artist]` first.'); return; }
        const lines = results.map((r, i) => `${i + 1}. ${r.title} — ${r.artist} (${r.source})`).join('\n');
        await ctx.reply(`🎵 Search results:\n${lines}\n\nReply \`${ctx.prefix}sing pick <number>\` to play one.`);
        return;
      }

      // !sing <title> [artist] — search and play
      const title = ctx.rawArgs.trim();
      if (!title) throw new Error(`Usage: ${ctx.prefix}sing <title> [artist] | pick <n> | list`);

      // Parse title and optional artist (after "by" or "-")
      let artist = '';
      const byMatch = title.match(/\s+(by|-)\s+(.+)$/i);
      if (byMatch) {
        title = title.slice(0, byMatch.index).trim();
        artist = byMatch[2].trim();
      }

      await ctx.reply(`🔍 Searching for "${title}"${artist ? ` by ${artist}` : ''}…`);

      // Use Groq to generate search queries for where to find the audio
      let searchQueries = [];
      try {
        const groqPrompt = `The user wants to listen to the song "${title}"${artist ? ` by ${artist}` : ''}. Generate 3 different search queries or likely direct MP3/audio URLs where this song might be found. Return ONLY a JSON array of strings, no other text. Example: ["https://example.com/song.mp3", "query: song title artist", "query: song title official audio"]`;
        const groqRes = await ctx.svc.ai.ask(groqPrompt, { system: 'You are a helpful assistant that finds audio sources. Return only valid JSON arrays.' });
        try { searchQueries = JSON.parse(groqRes); } catch { searchQueries = [groqRes]; }
      } catch {
        // Groq not available — fall back to direct title search
      }

      // Also add a direct query fallback
      if (!searchQueries.length) {
        searchQueries = [`query: ${title} ${artist}`.trim()];
      }

      // Try each query until one works
      let played = false;
      const candidates = [];
      for (const q of searchQueries) {
        if (played) break;
        try {
          const url = q.startsWith('http') ? q : null;
          if (url) {
            const res = await fetch(url, { timeout: 15000 });
            if (res.ok && res.headers.get('content-type') && /audio|mpeg|mp3/.test(res.headers.get('content-type'))) {
              const buffer = Buffer.from(await res.arrayBuffer());
              if (buffer.length > 25 * 1024 * 1024) throw new Error('Audio file too large');
              await ctx.replyAttachment(buffer, `🎵 Now playing: ${title}${artist ? ` — ${artist}` : ''}`);
              played = true;
              break;
            }
          } else {
            // It's a search query — store as a candidate for user to pick
            candidates.push({ title, artist, url: q, source: 'groq-search' });
          }
        } catch {
          // try next
        }
      }

      if (played) return;

      // If we have candidates (search queries without direct URLs), store for selection
      if (candidates.length) {
        songSearchResults.set(ctx.senderID, candidates);
        const lines = candidates.map((r, i) => `${i + 1}. ${r.title} — ${r.artist}\n   ${r.url}`).join('\n');
        await ctx.reply(`🎵 Found ${candidates.length} possible match${candidates.length > 1 ? 'es' : ''}:\n${lines}\n\nReply \`${ctx.prefix}sing pick <number>\` to play one, or \`${ctx.prefix}sing list\` to see them again.`);
        return;
      }

      await ctx.reply(`❌ Couldn't find audio for "${title}"${artist ? ` by ${artist}` : ''}. Try a direct URL: ${ctx.prefix}sing <mp3_url>`);
    },
  },
  {
    name: 'help', aliases: ['menu', 'commands'], category: 'System',
    description: 'List commands, optionally for one category', usage: 'help [category]',
    async execute(ctx) {
      const { list } = ctx.registry;
      const wanted = (ctx.args[0] || '').toLowerCase();
      const byCat = new Map();
      for (const c of list) {
        if (!byCat.has(c.category)) byCat.set(c.category, []);
        byCat.get(c.category).push(c);
      }

      // Category emojis + savage taglines.
      const catIcons = {
        admin: '🛡️', ai: '🤖', economy: '💰', farming: '🌾', games: '🎰',
        gta: '🚗', gathering: '🏹', pets: '🐾', pokemon: '🦄', quests: '📜',
        rpg: '⚔️', settings: '⚙️', social: '👯', system: '⚡',
      };
      const savage = {
        admin: 'God-mode commands — only for those who think they own the chat.',
        ai: 'Talk to a brain that costs more than your data plan.',
        economy: 'Learn how not to be broke — your wallet will thank you.',
        farming: 'Grow something besides your regrets.',
        games: 'Lose money faster than a casino.',
        gta: 'Commit crimes from your couch.',
        gathering: 'Hunt, fish, mine like you\'re surviving the apocalypse.',
        pets: 'Adopt something that won\'t leave you.',
        pokemon: 'Catch \'em all and still be single.',
        quests: 'Do chores for fake money.',
        rpg: 'Battle monsters because real life is too easy.',
        settings: 'Pretend you\'re configuring something important.',
        social: 'Find friends you don\'t have in real life.',
        system: 'The basics — like how to read this help menu.',
      };

      const bold = (s) => {
        const map = {
          'a':'𝐚','b':'𝐛','c':'𝐜','d':'𝐝','e':'𝐞','f':'𝐟','g':'𝐠','h':'𝐡',
          'i':'𝐢','j':'𝐣','k':'𝐤','l':'𝐥','m':'𝐦','n':'𝐧','o':'𝐨','p':'𝐩',
          'q':'𝐪','r':'𝐫','s':'𝐬','t':'𝐭','u':'𝐮','v':'𝐯','w':'𝐰','x':'𝐱',
          'y':'𝐲','z':'𝐳','A':'𝐀','B':'𝐁','C':'𝐂','D':'𝐃','E':'𝐄','F':'𝐅',
          'G':'𝐆','H':'𝐇','I':'𝐈','J':'𝐉','K':'𝐊','L':'𝐋','M':'𝐌','N':'𝐍',
          'O':'𝐎','P':'𝐏','Q':'𝐐','R':'𝐑','S':'𝐒','T':'𝐓','U':'𝐔','V':'𝐕',
          'W':'𝐖','X':'𝐗','Y':'𝐘','Z':'𝐙','0':'𝟎','1':'𝟏','2':'𝟐','3':'𝟑',
          '4':'𝟒','5':'𝟓','6':'𝟔','7':'𝟕','8':'𝟖','9':'𝟗',' ':' ',
        };
        return String(s).split('').map((ch) => map[ch] || ch).join('');
      };

      const p = ctx.prefix;
      const botName = ctx.config.botName || 'The Klerk';

      if (wanted) {
        const matched = [...byCat.entries()].filter(([cat]) => cat.toLowerCase() === wanted);
        if (!matched.length) {
          const cats = [...byCat.keys()].map((c) => `${p}help ${c}`).join(' · ');
          return await ctx.reply(
            `❌ No category "${ctx.args[0]}". Available:\n${cats}`
          );
        }
        const [catName, cmds] = matched[0];
        const icon = catIcons[catName] || '📂';
        const maxDisplay = (ctx.user.settings && ctx.user.settings.maxDisplay) || 50;
        const shown = cmds.slice(0, maxDisplay);
        const lines = [];
        lines.push(`┌─ ${bold(botName)} — ${bold(catName.toUpperCase())} ─${'─'.repeat(Math.max(0, 30 - catName.length))}┐`);
        lines.push(`│ ${icon} ${cmds.length} commands · prefix: ${p} · savage: ${savage[catName]} │`);
        lines.push('├─');
        for (const c of shown) {
          const usage = c.usage ? ` ${c.usage}` : '';
          const desc = c.description ? `  └ ${c.description}` : '';
          lines.push(`│ ${p}${c.name}${usage}`);
          if (desc) lines.push(`│ ${desc}`);
        }
        if (cmds.length > maxDisplay) lines.push(`│ …and ${cmds.length - maxDisplay} more`);
        lines.push('└─');
        lines.push('');
        lines.push(`💡 Tip: ${p}help <category> — e.g. ${p}help economy`);
        return await ctx.reply(lines.join('\n').slice(0, 12000));
      }

      // No category: beautiful category grid.
      const lines = [];
      lines.push(`┌─ ${bold(botName)} ─${'─'.repeat(Math.max(0, 40 - botName.length))}┐`);
      lines.push(`│ ${list.length} commands · ${byCat.size} categories · prefix: ${p} │`);
      lines.push('├──────────────────────────────────────────┤');
      lines.push(`│ ${bold('📂 CATEGORIES')}                                                │`);
      lines.push('├──────────────────────────────────────────┤');
      for (const [cat] of [...byCat.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const icon = catIcons[cat] || '📂';
        const count = byCat.get(cat).length;
        const tagline = savage[cat] || '';
        lines.push(`│ ${icon} ${p}help ${cat.padEnd(14)} │ ${count} cmd${count === 1 ? '' : 's'} · ${tagline} │`);
      }
      lines.push('├──────────────────────────────────────────┤');
      lines.push(`│ 💡 ${bold('TIP')}: ${p}help <category> — e.g. ${p}help economy                                │`);
      lines.push('│ 🗡️ Don\'t be shy. The commands won\'t bite. Much.                                         │');
      lines.push('└──────────────────────────────────────────┘');
      await ctx.reply(lines.join('\n').slice(0, 12000));
    },
  },
  {
    name: 'uptime', aliases: ['up'], category: 'System', cooldown: 5,
    description: 'How long the bot has been online', usage: 'uptime',
    async execute(ctx) {
      await ctx.reply(`⏱️ ONLINE — Up for ${duration(Date.now() - ctx.engine.startedAt)} · ${ctx.registry.list.length} commands loaded`);
    },
  },
  {
    name: 'id', aliases: ['uid'], category: 'System', cooldown: 5,
    description: 'Show your / a tagged user\'s Facebook id and this thread id', usage: 'id [@tag|reply]',
    async execute(ctx) {
      const target = ctx.targetID() || ctx.senderID;
      const u = { id: target, name: target === ctx.senderID ? ctx.user.name : ctx.targetName('them') };
      const img = await cards.renderUserId(u, ctx.threadID);
      if (img) {
        await ctx.replyAttachment(img, `🪪 ${u.name} (${u.id})\n🧵 Thread: ${ctx.threadID}`);
      } else {
        await ctx.reply(`🪪 USER ID\n─────────\n👤 Name: ${u.name}\n🆔 User ID: ${target}\n🧵 Thread ID: ${ctx.threadID}${target !== ctx.senderID ? `\n🎯 Target: ${ctx.targetName('them')}` : ''}`);
      }
    },
  },
  {
    name: 'profile', aliases: ['me', 'stats-card'], category: 'System', cooldown: 5,
    description: 'Your player card (canvas image when available)', usage: 'profile',
    async execute(ctx) {
      const text = profileText(ctx);
      let img = null;
      try { img = cards.renderProfile(ctx.user); } catch { img = null; }
      if (img) await ctx.replyAttachment(img, text);
      else await ctx.reply(text);
    },
  },
  {
    name: 'energy', aliases: ['nrj'], category: 'System', cooldown: 3,
    description: 'Your current energy and HP with the regen rate', usage: 'energy',
    async execute(ctx) {
      const u = ctx.user;
      ctx.svc.economy.regen(u); // apply passive regen since last action
      const img = await cards.renderEnergy(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `⚡ Energy: ${Math.floor(u.energy || 0)}/100 • ❤️ HP: ${Math.floor(u.hp || ctx.svc.economy.maxHp(u))}/${ctx.svc.economy.maxHp(u)}`);
      } else {
        const maxHp = ctx.svc.economy.maxHp(u);
        await ctx.reply(
          `⚡ Energy: ${Math.floor(u.energy || 0)}/100 (regens ${ctx.config.tuning.energyRegenPerMin}/min)\n` +
          `❤️ HP: ${Math.floor(u.hp || maxHp)}/${maxHp}\n` +
          `Energy is spent on hunt/fish/mine, battles, jobs and crime. Rest to refill.`
        );
      }
    },
  },
  {
    name: 'skills', aliases: ['skill'], category: 'System', cooldown: 3,
    description: 'Your skill levels (hunt, fish, mine, farm, gta, rpg)', usage: 'skills',
    async execute(ctx) {
      const u = ctx.user;
      const img = await cards.renderSkills(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🎯 Your skills: ${Object.entries(u.skills || {}).map(([s, xp]) => `${s} Lv.${ctx.svc.economy.skillLevel(xp)}`).join(' • ') || 'None yet'}`);
      } else {
        const lines = ['🎯 Your skills:'];
        let any = false;
        for (const [skill, xp] of Object.entries(u.skills || {})) {
          const lvl = ctx.svc.economy.skillLevel(xp);
          lines.push(`  ${skill}: Lv.${lvl} (${(xp || 0).toLocaleString('en-US')} XP)`);
          any = true;
        }
        if (!any) lines.push('  None yet — hunt, fish, mine, farm, do GTA jobs or battle to gain XP.');
        lines.push('💡 Each gathering level gives +1% lucky rare chance (cap 20%).');
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'badges', aliases: ['achievements'], category: 'System', cooldown: 3,
    description: 'Your earned milestone badges', usage: 'badges',
    async execute(ctx) {
      const badges = checkBadges(ctx.user);
      if (!badges.length) {
        await ctx.reply(`🏆 No badges yet — keep playing to earn them! Try ${ctx.prefix}daily, ${ctx.prefix}work, ${ctx.prefix}plant, ${ctx.prefix}crime, ${ctx.prefix}duel.`);
        return;
      }
      const lines = badges.map((b) => `${b.emoji} ${b.name} — ${b.desc}`);
      await ctx.reply(`🏆 ${ctx.user.name}'s badges (${badges.length}):\n${lines.join('\n')}`);
    },
  },
  {
    name: 'bank', aliases: ['balance-bank'], category: 'Economy', cooldown: 3,
    description: 'Bank balance and daily interest', usage: 'bank',
    async execute(ctx) {
      const u = ctx.user;
      const interest = Math.floor((u.bank || 0) * ctx.config.tuning.bankInterestRate);
      const img = await cards.renderBank(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🏦 Bank: $${(u.bank || 0).toLocaleString('en-US')} • 💵 Wallet: $${(u.money || 0).toLocaleString('en-US')} • 📈 Interest: $${interest}`);
      } else {
        await ctx.reply(
          `🏦 Bank: $${(u.bank || 0).toLocaleString('en-US')}\n` +
          `💵 Wallet: $${(u.money || 0).toLocaleString('en-US')}\n` +
          `📈 Daily interest (on !daily): $${interest} at ${(ctx.config.tuning.bankInterestRate * 100)}%\n` +
          `Move cash with ${ctx.prefix}deposit <amt> / ${ctx.prefix}withdraw <amt>.`
        );
      }
    },
  },
  {
    name: 'pinterest', aliases: ['pins', 'pinimg'], category: 'System', cooldown: 10,
    description: 'Search Pinterest for images', usage: 'pinterest <query>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}pin <search query>`);
      const query = encodeURIComponent(ctx.args.join(' '));
      const url = `https://www.pinterest.com/search/pins/?q=${query}`;

      let html;
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
          },
        });
        if (!res.ok) throw new Error(`Pinterest returned HTTP ${res.status}`);
        html = await res.text();
      } catch (err) {
        throw new Error(`Pinterest search failed: ${err.message}`);
      }

      // Extract image URLs from Pinterest HTML
      const images = [];
      const imgRegex = /https:\/\/i\.pinimg\.com\/[^\s"\\]+/g;
      let match;
      while ((match = imgRegex.exec(html)) !== null && images.length < 10) {
        images.push(match[0]);
      }

      if (images.length === 0) {
        throw new Error('No images found. Try a different search term.');
      }

      const lines = [`📌 Pinterest results for "${ctx.args.join(' ')}" (${images.length} found):`];
      images.forEach((img, i) => {
        lines.push(`${i + 1}. ${img}`);
      });
      lines.push('', '💡 Tap any link to open the image.');
      await ctx.reply(lines.join('\n'));
    },
  },
];
