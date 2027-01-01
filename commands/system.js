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
];