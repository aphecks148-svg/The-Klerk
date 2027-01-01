'use strict';

const { CATEGORIES } = require('../core/commandRegistry');

const CATEGORY_ALIASES = new Map(
  CATEGORIES.map((category) => [
    category.id,
    category,
  ]),
);

function findCategory(query) {
  const value = String(query || '').trim().toLowerCase();
  if (!value) return null;
  return CATEGORIES.find((category) => {
    if (category.id === value) return true;
    if (category.name.toLowerCase() === value) return true;
    if (category.name.toLowerCase().startsWith(value)) return true;
    if (category.name.toLowerCase().replace(/[^a-z0-9]+/g, '').includes(value.replace(/[^a-z0-9]+/g, ''))) return true;
    return false;
  }) || null;
}

const CATEGORY_EMOJI = {
  economy: '💰',
  rpg: '⚔️',
  pets: '🐾',
  nature: '🌿',
  gta: '🚗',
  combat: '🛡️',
  quests: '📜',
  marketplace: '🛒',
  inventory: '🎒',
  business: '🏢',
  property: '🏠',
  casino: '🎰',
  social: '👥',
  media: '🤖',
  system: '⚙️',
};

async function help(ctx) {
  const requested = ctx.args[0];
  if (requested) {
    const category = findCategory(requested);
    if (!category) throw new Error('Unknown category "' + requested + '". Try !help for the full list.');
    const commands = ctx.registry.byCategory(category.id);
    const emoji = CATEGORY_EMOJI[category.id] || '📌';
    const lines = [emoji + ' ' + category.name + ' — ' + category.description, ''];
    lines.push(commands.length
      ? commands.map((command) => '• !' + command.name + ' — ' + command.description).join('\n')
      : 'No commands in this category yet.');
    lines.push('', 'Use !help for the full category list.');
    await ctx.reply(lines.join('\n'));
    return { category: category.id, count: commands.length };
  }

  const lines = ['✨ iKON-WHATSAPP — 15 command categories ✨', ''];
  CATEGORIES.forEach((category, index) => {
    const commands = ctx.registry.byCategory(category.id);
    const emoji = CATEGORY_EMOJI[category.id] || '📌';
    lines.push(emoji + ' ' + (index + 1) + '. ' + category.name + ' (' + commands.length + ')');
    lines.push('   ' + category.description);
  });
  lines.push('', '💡 Use !help <category> or !commands <category> to see commands in a category.');
  await ctx.reply(lines.join('\n'));
  return { categories: CATEGORIES.length };
}

async function commands(ctx) {
  const requested = ctx.args[0];
  if (requested) {
    const category = findCategory(requested);
    if (!category) throw new Error(`Unknown category "${requested}". Try !commands for the list.`);
    const list = ctx.registry.byCategory(category.id);
    const lines = [`${category.name} (${list.length}):`];
    lines.push(...list.map((command) => `!${command.name} — ${command.description}`));
    lines.push('Usage examples: ' + list.slice(0, 3).map((command) => command.usage).join(' | '));
    await ctx.reply(lines.join('\n'));
    return { category: category.id, count: list.length };
  }

  const lines = ['Command counts by category:'];
  for (const category of ctx.registry.categories()) {
    lines.push(`${category.id}: ${category.commandCount}`);
  }
  lines.push('', 'Use !commands <category> or !help <category> for details.');
  await ctx.reply(lines.join('\n'));
  return { total: ctx.registry.list().length };
}

async function ping(ctx) {
  await ctx.reply('pong');
  return { pong: true };
}

async function version(ctx) {
  await ctx.reply('iKON-WHATSAPP 0.2.0 — 15 categories, one player profile, one Central Marketplace.');
  return { version: '0.2.0' };
}

async function echo(ctx) {
  const text = ctx.args.join(' ');
  await ctx.reply(text || '(empty)');
  return { text };
}

async function now(ctx) {
  await ctx.reply(new Date().toISOString());
  return { now: new Date().toISOString() };
}

async function whoami(ctx) {
  await ctx.reply(ctx.senderId);
  return { userId: ctx.senderId };
}

async function uptime(ctx) {
  await ctx.reply(`${Math.floor(process.uptime())}s`);
  return { uptime: process.uptime() };
}

async function randomnumber(ctx) {
  const max = parseInt(ctx.args[0], 10) || 100;
  const n = Math.floor(Math.random() * max) + 1;
  await ctx.reply(String(n));
  return { number: n };
}

module.exports = [
  {
    name: 'help',
    aliases: ['menu'],
    category: 'system',
    description: 'Show the 15 categories and commands, or one category.',
    usage: '!help [category]',
    permission: 'player',
    cooldownMs: 1000,
    handler: help,
  },
  {
    name: 'commands',
    aliases: ['cmds'],
    category: 'system',
    description: 'List commands and counts by category.',
    usage: '!commands [category]',
    permission: 'player',
    cooldownMs: 1000,
    handler: commands,
  },
  {
    name: 'ping',
    aliases: ['p'],
    category: 'system',
    description: 'Check that the bot is responding.',
    usage: '!ping',
    permission: 'player',
    cooldownMs: 1000,
    handler: ping,
  },
  {
    name: 'version',
    aliases: ['ver'],
    category: 'system',
    description: 'Show the bot version and scope.',
    usage: '!version',
    permission: 'player',
    cooldownMs: 1000,
    handler: version,
  },
  {
    name: 'echo',
    aliases: ['say'],
    category: 'system',
    description: 'Echo the provided text.',
    usage: '!echo <text>',
    permission: 'player',
    cooldownMs: 500,
    handler: echo,
  },
  {
    name: 'now',
    aliases: ['time', 'date'],
    category: 'system',
    description: 'Show the current server time.',
    usage: '!now',
    permission: 'player',
    cooldownMs: 500,
    handler: now,
  },
  {
    name: 'whoami',
    aliases: ['id'],
    category: 'system',
    description: 'Show your user ID.',
    usage: '!whoami',
    permission: 'player',
    cooldownMs: 500,
    handler: whoami,
  },
  {
    name: 'uptime',
    category: 'system',
    description: 'Show process uptime.',
    usage: '!uptime',
    permission: 'player',
    cooldownMs: 500,
    handler: uptime,
  },
  {
    name: 'randomnumber',
    aliases: ['rand', 'random'],
    category: 'system',
    description: 'Generate a random number up to N.',
    usage: '!randomnumber [max]',
    permission: 'player',
    cooldownMs: 500,
    handler: randomnumber,
  },
  { name: 'binary', category: 'system', description: 'Convert number to binary.', usage: '!binary <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 0; const r = n.toString(2); await ctx.reply(r); return { binary: r }; } },
  { name: 'octal', category: 'system', description: 'Convert number to octal.', usage: '!octal <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 0; const r = n.toString(8); await ctx.reply(r); return { octal: r }; } },
  { name: 'hexnum', category: 'system', description: 'Convert number to hex.', usage: '!hexnum <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 0; const r = n.toString(16); await ctx.reply(r); return { hex: r }; } },
  { name: 'calc', category: 'system', description: 'Evaluate a simple math expression.', usage: '!calc <expr>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const expr = ctx.args.join(' '); let r; try { r = Function('"use strict"; return (' + expr + ')')(); } catch (e) { r = 'error'; } await ctx.reply(String(r)); return { result: r }; } },
  { name: 'rot13', category: 'system', description: 'ROT13 encode text.', usage: '!rot13 <text>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/[a-zA-Z]/g, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c.charCodeAt(0) + 13) ? c.charCodeAt(0) + 13 : c.charCodeAt(0) - 13)); await ctx.reply(r); return { text: r }; } },
  { name: 'sysup1', category: 'system', description: 'System up.', usage: '!sysup1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('system up'); return { ok:true }; } },
  { name: 'admincmd1', category: 'system', description: 'Admin command 1.', usage: '!admincmd1', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 1 executed.'); return { ok:true }; } },
  { name: 'admincmd2', category: 'system', description: 'Admin command 2.', usage: '!admincmd2', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 2 executed.'); return { ok:true }; } },
  { name: 'admincmd3', category: 'system', description: 'Admin command 3.', usage: '!admincmd3', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 3 executed.'); return { ok:true }; } },
  { name: 'admincmd4', category: 'system', description: 'Admin command 4.', usage: '!admincmd4', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 4 executed.'); return { ok:true }; } },
  { name: 'admincmd5', category: 'system', description: 'Admin command 5.', usage: '!admincmd5', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 5 executed.'); return { ok:true }; } },
  { name: 'admincmd6', category: 'system', description: 'Admin command 6.', usage: '!admincmd6', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 6 executed.'); return { ok:true }; } },
  { name: 'admincmd7', category: 'system', description: 'Admin command 7.', usage: '!admincmd7', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 7 executed.'); return { ok:true }; } },
  { name: 'admincmd8', category: 'system', description: 'Admin command 8.', usage: '!admincmd8', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 8 executed.'); return { ok:true }; } },
  { name: 'admincmd9', category: 'system', description: 'Admin command 9.', usage: '!admincmd9', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 9 executed.'); return { ok:true }; } },
  { name: 'admincmd10', category: 'system', description: 'Admin command 10.', usage: '!admincmd10', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 10 executed.'); return { ok:true }; } },
  { name: 'admincmd11', category: 'system', description: 'Admin command 11.', usage: '!admincmd11', permission: 'admin', cooldownMs: 1000, handler: async (ctx) => { await ctx.reply('Admin command 11 executed.'); return { ok:true }; } },
];