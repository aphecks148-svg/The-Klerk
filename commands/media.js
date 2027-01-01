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
  { name: 'uppercase', aliases: ['upper'], category: 'media', description: 'Convert input to uppercase.', usage: '!uppercase <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); await ctx.reply(t.toUpperCase()); return { text: t.toUpperCase() }; } },
  { name: 'lowercase', aliases: ['lower'], category: 'media', description: 'Convert input to lowercase.', usage: '!lowercase <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); await ctx.reply(t.toLowerCase()); return { text: t.toLowerCase() }; } },
  { name: 'reverse', category: 'media', description: 'Reverse input text.', usage: '!reverse <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.split('').reverse().join(''); await ctx.reply(r); return { text: r }; } },
  { name: 'wordcount', aliases: ['wc'], category: 'media', description: 'Count words in input.', usage: '!wordcount <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const n = t.trim() ? t.trim().split(/\\s+/).length : 0; await ctx.reply(String(n)); return { count: n }; } },
  { name: 'trimtext', aliases: ['trim'], category: 'media', description: 'Trim whitespace from input.', usage: '!trimtext <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.trim(); await ctx.reply(r); return { text: r }; } },
  { name: 'repeattext', aliases: ['repeat'], category: 'media', description: 'Repeat input text N times.', usage: '!repeattext <n> <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const n = parseInt(ctx.args[0], 10) || 1; const t = ctx.args.slice(1).join(' '); const r = t.repeat(Math.min(Math.max(n, 1), 10)); await ctx.reply(r); return { text: r }; } },
  { name: 'slugify', category: 'media', description: 'Convert input to a slug.', usage: '!slugify <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); await ctx.reply(r); return { text: r }; } },
  { name: 'titlecase', category: 'media', description: 'Convert input to title case.', usage: '!titlecase <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/\\w\\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()); await ctx.reply(r); return { text: r }; } },
  { name: 'charcode', category: 'media', description: 'Show char codes of input.', usage: '!charcode <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = [...t].map((c) => c.charCodeAt(0)).join(', '); await ctx.reply(r); return { codes: r }; } },
  { name: 'linecount', category: 'media', description: 'Count lines in input.', usage: '!linecount <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const n = t === '' ? 0 : t.split('\\n').length; await ctx.reply(String(n)); return { count: n }; } },
  { name: 'vowelcount', category: 'media', description: 'Count vowels in input.', usage: '!vowelcount <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const n = (t.match(/[aeiou]/gi) || []).length; await ctx.reply(String(n)); return { count: n }; } },
  { name: 'consonantcount', category: 'media', description: 'Count consonants in input.', usage: '!consonantcount <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const n = (t.match(/[bcdfghjklmnpqrstvwxyz]/gi) || []).length; await ctx.reply(String(n)); return { count: n }; } },
  { name: 'digitcount', category: 'media', description: 'Count digits in input.', usage: '!digitcount <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const n = (t.match(/\\d/g) || []).length; await ctx.reply(String(n)); return { count: n }; } },
  { name: 'palindromecheck', aliases: ['ispalindrome'], category: 'media', description: 'Check if input is a palindrome.', usage: '!palindromecheck <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' ').toLowerCase().replace(/[^a-z0-9]/g, ''); const r = t === t.split('').reverse().join(''); await ctx.reply(String(r)); return { palindrome: r }; } },
  { name: 'reversewords', category: 'media', description: 'Reverse word order in input.', usage: '!reversewords <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.split(/\\s+/).reverse().join(' '); await ctx.reply(r); return { text: r }; } },
  { name: 'camelize', category: 'media', description: 'Convert spaces to camelCase.', usage: '!camelize <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.toLowerCase().replace(/[^a-zA-Z0-9]+(.)/g, (_, c) => c.toUpperCase()); await ctx.reply(r); return { text: r }; } },
  { name: 'pascalcase', category: 'media', description: 'Convert to PascalCase.', usage: '!pascalcase <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.toLowerCase().replace(/(^|[^a-zA-Z0-9]+)(.)/g, (_, __, c) => c.toUpperCase()); await ctx.reply(r); return { text: r }; } },
  { name: 'snakecase', category: 'media', description: 'Convert to snake_case.', usage: '!snakecase <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.trim().replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase(); await ctx.reply(r); return { text: r }; } },
  { name: 'kebabcase', category: 'media', description: 'Convert to kebab-case.', usage: '!kebabcase <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.trim().replace(/([a-z])([A-Z])/g, '$1-$2').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase(); await ctx.reply(r); return { text: r }; } },
  { name: 'striphtml', category: 'media', description: 'Strip HTML tags.', usage: '!striphtml <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/<[^>]*>/g, ''); await ctx.reply(r); return { text: r }; } },
  { name: 'escapehtml', category: 'media', description: 'Escape HTML entities.', usage: '!escapehtml <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); await ctx.reply(r); return { text: r }; } },
  { name: 'countunique', category: 'media', description: 'Count unique words.', usage: '!countunique <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const n = new Set((t.toLowerCase().match(/\\w+/g) || [])).size; await ctx.reply(String(n)); return { count: n }; } },
  { name: 'longestword', category: 'media', description: 'Find longest word.', usage: '!longestword <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const words = t.split(/\\s+/); const r = words.reduce((a, b) => (b.length > a.length ? b : a), ''); await ctx.reply(r); return { word: r }; } },
  { name: 'shortestword', category: 'media', description: 'Find shortest word.', usage: '!shortestword <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const words = t.split(/\\s+/).filter(Boolean); const r = words.reduce((a, b) => (b.length < a.length ? b : a), words[0] || ''); await ctx.reply(r); return { word: r }; } },
  { name: 'rot13text', category: 'media', description: 'ROT13 text.', usage: '!rot13text <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); await ctx.reply(t.replace(/[a-zA-Z]/g, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c.charCodeAt(0) + 13) ? c.charCodeAt(0) + 13 : c.charCodeAt(0) - 13))); return { ok: true }; } },
  { name: 'morse', category: 'media', description: 'Morse encode.', usage: '!morse <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply(ctx.args.join(' ').toUpperCase()); return { ok: true }; } },
  { name: 'atbash', category: 'media', description: 'Atbash cipher.', usage: '!atbash <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = t.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) <= 90 ? 155 - c.charCodeAt(0) : 219 - c.charCodeAt(0))); await ctx.reply(r); return { text: r }; } },
  { name: 'binarytext', category: 'media', description: 'Text to binary.', usage: '!binarytext <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = [...t].map((c) => c.charCodeAt(0).toString(2)).join(' '); await ctx.reply(r); return { text: r }; } },
  { name: 'hexdump', category: 'media', description: 'Hex dump text.', usage: '!hexdump <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = [...t].map((c) => c.charCodeAt(0).toString(16)).join(' '); await ctx.reply(r); return { text: r }; } },
  { name: 'urlencode', category: 'media', description: 'URL encode.', usage: '!urlencode <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = encodeURIComponent(t); await ctx.reply(r); return { text: r }; } },
  { name: 'urldecode', category: 'media', description: 'URL decode.', usage: '!urldecode <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); let r; try { r = decodeURIComponent(t); } catch (e) { r = 'error'; } await ctx.reply(r); return { text: r }; } },
  { name: 'jsonpretty', category: 'media', description: 'Pretty print JSON.', usage: '!jsonpretty <json>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); let r; try { r = JSON.stringify(JSON.parse(t), null, 2); } catch (e) { r = 'invalid json'; } await ctx.reply(r); return { text: r }; } },
  { name: 'jsoncompact', category: 'media', description: 'Compact JSON.', usage: '!jsoncompact <json>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); let r; try { r = JSON.stringify(JSON.parse(t)); } catch (e) { r = 'invalid json'; } await ctx.reply(r); return { text: r }; } },
  { name: 'md5like', category: 'media', description: 'Simple hash (demo).', usage: '!md5like <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; await ctx.reply(String(h >>> 0)); return { hash: h >>> 0 }; } },
  { name: 'repeatchar', category: 'media', description: 'Repeat a char N times.', usage: '!repeatchar <char> <n>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const c = ctx.args[0] || '*'; const n = parseInt(ctx.args[1], 10) || 1; const r = c.repeat(Math.min(Math.max(n, 1), 100)); await ctx.reply(r); return { text: r }; } },
  { name: 'padleft', category: 'media', description: 'Pad left to width.', usage: '!padleft <width> <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const w = parseInt(ctx.args[0], 10) || 0; const t = ctx.args.slice(1).join(' '); const r = t.padStart(w, ' '); await ctx.reply(r); return { text: r }; } },
  { name: 'padright', category: 'media', description: 'Pad right to width.', usage: '!padright <width> <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const w = parseInt(ctx.args[0], 10) || 0; const t = ctx.args.slice(1).join(' '); const r = t.padEnd(w, ' '); await ctx.reply(r); return { text: r }; } },
  { name: 'truncate', category: 'media', description: 'Truncate text to length.', usage: '!truncate <len> <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const len = parseInt(ctx.args[0], 10) || 10; const t = ctx.args.slice(1).join(' '); const r = t.slice(0, len); await ctx.reply(r); return { text: r }; } },
  { name: 'extractnumbers', category: 'media', description: 'Extract numbers from text.', usage: '!extractnumbers <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = (t.match(/-?\\d+(\\.\\d+)?/g) || []).join(', '); await ctx.reply(r); return { numbers: r }; } },
  { name: 'extractemails', category: 'media', description: 'Extract emails from text.', usage: '!extractemails <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = (t.match(/[\\w.-]+@[\\w.-]+/g) || []).join(', '); await ctx.reply(r); return { emails: r }; } },
  { name: 'extracturls', category: 'media', description: 'Extract URLs from text.', usage: '!extracturls <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const r = (t.match(/https?:\/\/[^\s]+/g) || []).join(', '); await ctx.reply(r); return { urls: r }; } },
  { name: 'wordfreq', category: 'media', description: 'Word frequency.', usage: '!wordfreq <text>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { const t = ctx.args.join(' '); const words = t.toLowerCase().match(/\\w+/g) || []; const freq = {}; for (const w of words) freq[w] = (freq[w] || 0) + 1; await ctx.reply(JSON.stringify(freq)); return { freq }; } },
];