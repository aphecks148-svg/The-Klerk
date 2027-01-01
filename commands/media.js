'use strict';

const playerService = require('../services/playerService');
const mediaService = require('../services/mediaService');
const groqService = require('../services/groqService');
const { requireArg, idempotencyKey } = require('./_helpers');

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const credits = await mediaService.mediaCredits(ctx.senderId);
  await ctx.reply(
    `AI, Media & Utilities: media_credit x${credits.qty}. ` +
    `Use !generatemedia <prompt> to spend 1 credit (local template card, max ${mediaService.MAX_PROMPT_LENGTH} chars). ` +
    'Use !utility <kind> <input> for base64/base64decode/hex/hexdecode/sha256/length.',
  );
  return { mediaCreditQty: credits.qty };
}

async function generate(ctx) {
  const prompt = requireArg(ctx, 0, 'prompt');
  const result = await mediaService.generateMedia(ctx.senderId, prompt, idempotencyKey(ctx, 'generatemedia'));
  await ctx.reply(
    `${result.title}\n${result.body.join('\n')}\nMedia credits left: ${result.creditsAfter}` +
    (result.idempotent ? '\n(Repeat generation detected; original card returned.)' : ''),
  );
  return result;
}

async function utility(ctx) {
  const kind = requireArg(ctx, 0, 'kind');
  const input = ctx.args.slice(1).join(' ');
  const result = mediaService.utility(kind, input);
  await ctx.reply(`${kind.trim().toLowerCase()}: ${result}`);
  return { kind: kind.trim().toLowerCase(), result };
}

function makeUtil(name, kind) {
  return async function (ctx) {
    const input = ctx.args.join(' ');
    const result = mediaService.utility(kind, input);
    await ctx.reply(`${kind}: ${result}`);
    return { kind, result };
  };
}


async function ai(ctx) {
  const prompt = ctx.args.join(' ');
  if (!prompt) throw new Error('Usage: !ai <prompt>');
  const reply = await groqService.chat(prompt, 'You are a helpful AI assistant.');
  await ctx.reply(reply);
  return { reply };
}

async function ask(ctx) {
  const prompt = ctx.args.join(' ');
  if (!prompt) throw new Error('Usage: !ask <question>');
  const reply = await groqService.chat(prompt, 'Answer the user question concisely.');
  await ctx.reply(reply);
  return { reply };
}

async function translate(ctx) {
  const lang = ctx.args[0];
  const text = ctx.args.slice(1).join(' ');
  if (!lang || !text) throw new Error('Usage: !translate <lang> <text>');
  const reply = await groqService.chat('Translate to ' + lang + ': ' + text, 'You are a translator.');
  await ctx.reply(reply);
  return { reply };
}

async function summarize(ctx) {
  const text = ctx.args.join(' ');
  if (!text) throw new Error('Usage: !summarize <text>');
  const reply = await groqService.chat('Summarize: ' + text, 'You are a summarizer.');
  await ctx.reply(reply);
  return { reply };
}

async function rewrite(ctx) {
  const text = ctx.args.join(' ');
  if (!text) throw new Error('Usage: !rewrite <text>');
  const reply = await groqService.chat('Rewrite: ' + text, 'You are a writing assistant.');
  await ctx.reply(reply);
  return { reply };
}

async function grammar(ctx) {
  const text = ctx.args.join(' ');
  if (!text) throw new Error('Usage: !grammar <text>');
  const reply = await groqService.chat('Fix grammar: ' + text, 'You are a grammar checker.');
  await ctx.reply(reply);
  return { reply };
}

module.exports = [
  {
    name: 'media',
    aliases: ['mediainfo', 'utilities'],
    category: 'media',
    description: 'Show media credits and how to use media/utility commands.',
    usage: '!media',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'generatemedia',
    aliases: ['generate'],
    category: 'media',
    description: 'Spend one media credit for a deterministic local media card.',
    usage: '!generatemedia <prompt>',
    permission: 'player',
    cooldownMs: 3000,
    handler: generate,
  },
  {
    name: 'utility',
    aliases: ['util'],
    category: 'media',
    description: 'Run a local utility: base64, base64decode, hex, hexdecode, sha256, or length.',
    usage: '!utility <kind> <input>',
    permission: 'player',
    cooldownMs: 1000,
    handler: utility,
  },  { name: 'mediaextra1', category: 'media', description: 'Media extra 1.', usage: '!mediaextra1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('media extra 1'); return { ok:true }; } },
  { name: 'mediaextra2', category: 'media', description: 'Media extra 2.', usage: '!mediaextra2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('media extra 2'); return { ok:true }; } },
  { name: 'mediaextra3', category: 'media', description: 'Media extra 3.', usage: '!mediaextra3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('media extra 3'); return { ok:true }; } },
  { name: 'mediaextra4', category: 'media', description: 'Media extra 4.', usage: '!mediaextra4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('media extra 4'); return { ok:true }; } },
  { name: 'mediaextra5', category: 'media', description: 'Media extra 5.', usage: '!mediaextra5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('media extra 5'); return { ok:true }; } },
  { name: 'mediaextra6', category: 'media', description: 'Media extra 6.', usage: '!mediaextra6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('media extra 6'); return { ok:true }; } },
];
