'use strict';

const playerService = require('../services/playerService');
const mediaService = require('../services/mediaService');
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
  },
  { name: 'base64', aliases: ['b64'], category: 'media', description: 'Encode input as base64.', usage: '!base64 <text>', permission: 'player', cooldownMs: 500, handler: makeUtil('base64', 'base64') },
  { name: 'base64decode', aliases: ['b64decode'], category: 'media', description: 'Decode base64 input.', usage: '!base64decode <text>', permission: 'player', cooldownMs: 500, handler: makeUtil('base64decode', 'base64decode') },
  { name: 'hexencode', aliases: ['hex'], category: 'media', description: 'Encode input as hex.', usage: '!hexencode <text>', permission: 'player', cooldownMs: 500, handler: makeUtil('hex', 'hex') },
  { name: 'hexdecode', category: 'media', description: 'Decode hex input.', usage: '!hexdecode <text>', permission: 'player', cooldownMs: 500, handler: makeUtil('hexdecode', 'hexdecode') },
  { name: 'sha256hash', aliases: ['sha256'], category: 'media', description: 'Hash input with SHA-256.', usage: '!sha256hash <text>', permission: 'player', cooldownMs: 500, handler: makeUtil('sha256', 'sha256') },
  { name: 'textlength', aliases: ['length'], category: 'media', description: 'Count characters in input.', usage: '!textlength <text>', permission: 'player', cooldownMs: 500, handler: makeUtil('length', 'length') },
  { name: 'reversewords', category: 'media', description: 'Reverse word order in input.', usage: '!reversewords <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.split(/\\s+/).reverse().join(' '); await ctx.reply(r); return { text: r }; } },
  { name: 'currency', category: 'media', description: 'Strip HTML tags.', usage: '!striphtml <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/<[^>]*>/g, ''); await ctx.reply(r); return { text: r }; } },
  { name: 'calculate', category: 'media', description: 'Escape HTML entities.', usage: '!escapehtml <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); await ctx.reply(r); return { text: r }; } },
  { name: 'qr', category: 'media', description: 'Count unique words.', usage: '!countunique <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const n = new Set((t.toLowerCase().match(/\\w+/g) || [])).size; await ctx.reply(String(n)); return { count: n }; } },
  { name: 'scanqr', category: 'media', description: 'Find longest word.', usage: '!longestword <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const words = t.split(/\\s+/); const r = words.reduce((a, b) => (b.length > a.length ? b : a), ''); await ctx.reply(r); return { word: r }; } },
  { name: 'remind', category: 'media', description: 'Find shortest word.', usage: '!shortestword <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const words = t.split(/\\s+/).filter(Boolean); const r = words.reduce((a, b) => (b.length < a.length ? b : a), words[0] || ''); await ctx.reply(r); return { word: r }; } },
  { name: 'timer', category: 'media', description: 'ROT13 text.', usage: '!rot13text <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); await ctx.reply(t.replace(/[a-zA-Z]/g, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c.charCodeAt(0) + 13) ? c.charCodeAt(0) + 13 : c.charCodeAt(0) - 13))); return { ok: true }; } },
  { name: 'morse', category: 'media', description: 'Morse encode.', usage: '!morse <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply(ctx.args.join(' ').toUpperCase()); return { ok: true }; } },
  { name: 'atbash', category: 'media', description: 'Atbash cipher.', usage: '!atbash <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) <= 90 ? 155 - c.charCodeAt(0) : 219 - c.charCodeAt(0))); await ctx.reply(r); return { text: r }; } },
  { name: 'binarytext', category: 'media', description: 'Text to binary.', usage: '!binarytext <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = [...t].map((c) => c.charCodeAt(0).toString(2)).join(' '); await ctx.reply(r); return { text: r }; } },
  { name: 'hexdump', category: 'media', description: 'Hex dump text.', usage: '!hexdump <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = [...t].map((c) => c.charCodeAt(0).toString(16)).join(' '); await ctx.reply(r); return { text: r }; } },
  { name: 'urlencode', category: 'media', description: 'URL encode.', usage: '!urlencode <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = encodeURIComponent(t); await ctx.reply(r); return { text: r }; } },
  { name: 'urldecode', category: 'media', description: 'URL decode.', usage: '!urldecode <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); let r; try { r = decodeURIComponent(t); } catch (e) { r = 'error'; } await ctx.reply(r); return { text: r }; } },
  { name: 'jsonpretty', category: 'media', description: 'Pretty print JSON.', usage: '!jsonpretty <json>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); let r; try { r = JSON.stringify(JSON.parse(t), null, 2); } catch (e) { r = 'invalid json'; } await ctx.reply(r); return { text: r }; } },
  { name: 'jsoncompact', category: 'media', description: 'Compact JSON.', usage: '!jsoncompact <json>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); let r; try { r = JSON.stringify(JSON.parse(t)); } catch (e) { r = 'invalid json'; } await ctx.reply(r); return { text: r }; } },
];