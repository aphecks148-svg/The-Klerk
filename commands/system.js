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

async function help(ctx) {
  const requested = ctx.args[0];
  if (requested) {
    const category = findCategory(requested);
    if (!category) throw new Error(`Unknown category "${requested}". Try !help for the full list.`);
    const commands = ctx.registry.byCategory(category.id);
    const lines = [`${category.name} — ${category.description}`];
    lines.push(commands.length
      ? commands.map((command) => `!${command.name} — ${command.description}`).join('\n')
      : 'No commands in this category yet.');
    lines.push('Use !commands for the full command list.');
    await ctx.reply(lines.join('\n'));
    return { category: category.id, count: commands.length };
  }

  const lines = ['iKON-WHATSAPP — 15 command categories.'];
  CATEGORIES.forEach((category, index) => {
    const commands = ctx.registry.byCategory(category.id);
    lines.push(
      `${index + 1}. ${category.name} (${commands.length}) — ${category.description}` +
      (commands.length ? ` Commands: ${commands.map((command) => `!${command.name}`).join(', ')}` : ' Commands: none yet.'),
    );
  });
  lines.push('', 'Use !help <category> or !commands [category].');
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
  { name: 'flipcoin', aliases: ['coinflip'], category: 'system', description: 'Flip a coin.', usage: '!flipcoin', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const r = Math.random() < 0.5 ? 'heads' : 'tails'; await ctx.reply(r); return { result: r }; } },
  { name: 'rolldice', aliases: ['dice'], category: 'system', description: 'Roll a six-sided die.', usage: '!rolldice', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = Math.floor(Math.random() * 6) + 1; await ctx.reply(String(n)); return { roll: n }; } },
  { name: 'choose', category: 'system', description: 'Choose between options.', usage: '!choose a | b', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const opts = ctx.args.join(' ').split('|').map((s) => s.trim()).filter(Boolean); const r = opts[Math.floor(Math.random() * opts.length)] || ''; await ctx.reply(r); return { choice: r }; } },
  { name: 'timestamp', category: 'system', description: 'Current Unix timestamp.', usage: '!timestamp', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = Date.now(); await ctx.reply(String(n)); return { timestamp: n }; } },
  { name: 'uuidgen', aliases: ['uuid'], category: 'system', description: 'Generate a UUID.', usage: '!uuidgen', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const r = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2); await ctx.reply(r); return { uuid: r }; } },
  { name: 'binary', category: 'system', description: 'Convert number to binary.', usage: '!binary <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 0; const r = n.toString(2); await ctx.reply(r); return { binary: r }; } },
  { name: 'octal', category: 'system', description: 'Convert number to octal.', usage: '!octal <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 0; const r = n.toString(8); await ctx.reply(r); return { octal: r }; } },
  { name: 'hexnum', category: 'system', description: 'Convert number to hex.', usage: '!hexnum <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 0; const r = n.toString(16); await ctx.reply(r); return { hex: r }; } },
  { name: 'calc', category: 'system', description: 'Evaluate a simple math expression.', usage: '!calc <expr>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const expr = ctx.args.join(' '); let r; try { r = Function('"use strict"; return (' + expr + ')')(); } catch (e) { r = 'error'; } await ctx.reply(String(r)); return { result: r }; } },
  { name: 'rot13', category: 'system', description: 'ROT13 encode text.', usage: '!rot13 <text>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/[a-zA-Z]/g, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c.charCodeAt(0) + 13) ? c.charCodeAt(0) + 13 : c.charCodeAt(0) - 13)); await ctx.reply(r); return { text: r }; } },
  { name: 'baseconvert', category: 'system', description: 'Convert number between bases.', usage: '!baseconvert <n> <from> <to>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], parseInt(ctx.args[1], 10) || 10); const r = n.toString(parseInt(ctx.args[2], 10) || 10); await ctx.reply(r); return { result: r }; } },
  { name: 'fact', category: 'system', description: 'Factorial.', usage: '!fact <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { let n = parseInt(ctx.args[0], 10) || 0; let r = 1; for (let i = 2; i <= n; i++) r *= i; await ctx.reply(String(r)); return { result: r }; } },
  { name: 'fib', category: 'system', description: 'Fibonacci.', usage: '!fib <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { let n = parseInt(ctx.args[0], 10) || 0; let a = 0, b = 1; for (let i = 0; i < n; i++) { [a, b] = [b, a + b]; } await ctx.reply(String(a)); return { result: a }; } },
  { name: 'primecheck', category: 'system', description: 'Prime check.', usage: '!primecheck <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 0; let isPrime = n > 1; for (let i = 2; i * i <= n; i++) if (n % i === 0) { isPrime = false; break; } await ctx.reply(String(isPrime)); return { prime: isPrime }; } },
  { name: 'gcd', category: 'system', description: 'GCD of two numbers.', usage: '!gcd <a> <b>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { let a = parseInt(ctx.args[0], 10) || 0, b = parseInt(ctx.args[1], 10) || 0; while (b) { [a, b] = [b, a % b]; } await ctx.reply(String(Math.abs(a))); return { result: Math.abs(a) }; } },
  { name: 'lcm', category: 'system', description: 'LCM of two numbers.', usage: '!lcm <a> <b>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { let a = parseInt(ctx.args[0], 10) || 0, b = parseInt(ctx.args[1], 10) || 0; const g = (x, y) => { while (y) [x, y] = [y, x % y]; return Math.abs(x); }; const r = Math.abs(a * b) / (g(a, b) || 1); await ctx.reply(String(r)); return { result: r }; } },
  { name: 'sqrt', category: 'system', description: 'Square root.', usage: '!sqrt <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseFloat(ctx.args[0]) || 0; const r = Math.sqrt(n); await ctx.reply(String(r)); return { result: r }; } },
  { name: 'pow', category: 'system', description: 'Power.', usage: '!pow <base> <exp>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const b = parseFloat(ctx.args[0]) || 0, e = parseFloat(ctx.args[1]) || 0; const r = Math.pow(b, e); await ctx.reply(String(r)); return { result: r }; } },
  { name: 'log', category: 'system', description: 'Natural log.', usage: '!log <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseFloat(ctx.args[0]) || 0; const r = Math.log(n); await ctx.reply(String(r)); return { result: r }; } },
  { name: 'abs', category: 'system', description: 'Absolute value.', usage: '!abs <n>', permission: 'player', cooldownMs: 300, handler: async (ctx) => { const n = parseFloat(ctx.args[0]) || 0; const r = Math.abs(n); await ctx.reply(String(r)); return { result: r }; } },
];