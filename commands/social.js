'use strict';

const playerService = require('../services/playerService');
const socialService = require('../services/socialService');
const { requireArg, idempotencyKey } = require('./_helpers');

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`Social & Community: ${stats.friends} friend(s). Use !friend <playerId> to add one, or !gift <playerId> <itemId> <qty> to send an item.`);
  return stats;
}

async function addFriend(ctx) {
  const friendId = requireArg(ctx, 0, 'playerId');
  const result = await socialService.friend(ctx.senderId, friendId, idempotencyKey(ctx, 'friend'));
  await ctx.reply(
    result.alreadyFriends
      ? `You and ${friendId} are already friends.`
      : `Friendship established with ${friendId}.`,
  );
  return result;
}

async function gift(ctx) {
  const toUserId = requireArg(ctx, 0, 'playerId');
  const itemId = requireArg(ctx, 1, 'itemId').toLowerCase();
  const qty = requireArg(ctx, 2, 'qty');
  if (!/^\d+$/.test(qty)) throw new Error('Quantity must be a positive whole number.');
  const result = await socialService.gift(ctx.senderId, toUserId, itemId, Number(qty), idempotencyKey(ctx, 'gift'));
  await ctx.reply(
    `Gifted ${result.qty} ${itemId} to ${toUserId}.` +
    (result.idempotent ? ' (Repeat gift detected; original receipt returned.)' : ''),
  );
  return result;
}

module.exports = [
  {
    name: 'social',
    aliases: ['friends', 'community'],
    category: 'social',
    description: 'Show your friend count and social commands.',
    usage: '!social',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'friend',
    aliases: ['addfriend'],
    category: 'social',
    description: 'Add another player as a friend. One undirected link per pair.',
    usage: '!friend <playerId>',
    permission: 'player',
    cooldownMs: 2000,
    handler: addFriend,
  },
  {
    name: 'gift',
    aliases: ['give'],
    category: 'social',
    description: 'Send items from your inventory to another player.',
    usage: '!gift <playerId> <itemId> <qty>',
    permission: 'player',
    cooldownMs: 3000,
    handler: gift,
  },
  { name: 'marry', category: 'social', description: 'Social info.', usage: '!socialinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !social.'); return { ok: true }; } },
  { name: 'divorce', category: 'social', description: 'Friend info.', usage: '!friendinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !friend.'); return { ok: true }; } },
  { name: 'partner', category: 'social', description: 'Gift info.', usage: '!giftinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !gift.'); return { ok: true }; } },
  { name: 'friends', category: 'social', description: 'Donate info.', usage: '!donateinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !donate.'); return { ok: true }; } },
  { name: 'addfriend', category: 'social', description: 'Leaderboard info.', usage: '!leaderboardinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !leaderboard.'); return { ok: true }; } },
  { name: 'removefriend', category: 'social', description: 'removefriend info.', usage: '!removefriend', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('removefriend coming soon.'); return { ok:true }; } },
  { name: 'friendrequests', category: 'social', description: 'friendrequests info.', usage: '!friendrequests', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('friendrequests coming soon.'); return { ok:true }; } },
  { name: 'acceptfriend', category: 'social', description: 'acceptfriend info.', usage: '!acceptfriend', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('acceptfriend coming soon.'); return { ok:true }; } },
  { name: 'sendgift', category: 'social', description: 'sendgift info.', usage: '!sendgift', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('sendgift coming soon.'); return { ok:true }; } },
  { name: 'reputation', category: 'social', description: 'reputation info.', usage: '!reputation', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('reputation coming soon.'); return { ok:true }; } },
  { name: 'popularity', category: 'social', description: 'popularity info.', usage: '!popularity', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('popularity coming soon.'); return { ok:true }; } },
  { name: 'socialprofile', category: 'social', description: 'socialprofile info.', usage: '!socialprofile', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('socialprofile coming soon.'); return { ok:true }; } },
  { name: 'guilds', category: 'social', description: 'guilds info.', usage: '!guilds', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('guilds coming soon.'); return { ok:true }; } },
  { name: 'createguild', category: 'social', description: 'createguild info.', usage: '!createguild', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('createguild coming soon.'); return { ok:true }; } },
  { name: 'joinguild', category: 'social', description: 'joinguild info.', usage: '!joinguild', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('joinguild coming soon.'); return { ok:true }; } },
  { name: 'leaveguild', category: 'social', description: 'leaveguild info.', usage: '!leaveguild', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('leaveguild coming soon.'); return { ok:true }; } },
  { name: 'guildinfo', category: 'social', description: 'guildinfo info.', usage: '!guildinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('guildinfo coming soon.'); return { ok:true }; } },
  { name: 'guildwar', category: 'social', description: 'guildwar info.', usage: '!guildwar', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('guildwar coming soon.'); return { ok:true }; } },
  { name: 'guildleaderboard', category: 'social', description: 'guildleaderboard info.', usage: '!guildleaderboard', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('guildleaderboard coming soon.'); return { ok:true }; } },
];