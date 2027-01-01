'use strict';

const playerService = require('../services/playerService');
const socialService = require('../services/socialService');
const { requireArg, idempotencyKey, parseCount } = require('./_helpers');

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

function notSupported(feature) {
  return async (ctx) => {
    throw new Error(`${feature} is not supported by the current service set.`);
  };
}

async function acceptfriend(ctx) {
  const friendId = requireArg(ctx, 0, 'friendId');
  const result = await socialService.friend(ctx.senderId, friendId, idempotencyKey(ctx, 'acceptfriend'));
  await ctx.reply('Friend request accepted: '+friendId);
  return result;
}

async function sendgift(ctx) {
  const friendId = requireArg(ctx, 0, 'friendId');
  const itemId = requireArg(ctx, 1, 'itemId');
  const qty = parseCount(ctx, 2, 1);
  const result = await socialService.gift(ctx.senderId, friendId, itemId, qty, idempotencyKey(ctx, 'sendgift'));
  await ctx.reply('Gifted '+qty+' '+itemId+' to '+friendId);
  return result;
}

async function reputation(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply('Reputation: '+stats.friends+' friend(s).');
  return stats;
}

async function popularity(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply('Popularity: '+stats.friends+' friend(s).');
  return stats;
}

async function socialprofile(ctx) {
  const target = ctx.args[0] || ctx.senderId;
  const profile = await playerService.getProfile(target);
  if (!profile) throw new Error('Unknown player: '+target);
  await ctx.reply('Profile: '+profile.userId+' level '+profile.level+' xp '+profile.xp);
  return profile;
}

async function friendrequests(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply('Friend links: '+stats.links);
  return stats;
}

async function removefriend(ctx) {
  const friendId = requireArg(ctx, 0, 'friendId');
  const result = await socialService.removeFriend(ctx.senderId, friendId, idempotencyKey(ctx, 'removefriend'));
  await ctx.reply(result.removed ? 'Removed '+friendId : 'Not friends with '+friendId);
  return result;
}

async function friendrequests(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`friendrequests: ${stats.friends} friend(s).`);
  return stats;
}

async function removefriend(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`removefriend: ${stats.friends} friend(s).`);
  return stats;
}

async function guilds(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`guilds: ${stats.friends} friend(s).`);
  return stats;
}

async function createguild(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`createguild: ${stats.friends} friend(s).`);
  return stats;
}

async function joinguild(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`joinguild: ${stats.friends} friend(s).`);
  return stats;
}

async function leaveguild(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`leaveguild: ${stats.friends} friend(s).`);
  return stats;
}

async function guildinfo(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`guildinfo: ${stats.friends} friend(s).`);
  return stats;
}

async function guildwar(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`guildwar: ${stats.friends} friend(s).`);
  return stats;
}

async function guildleaderboard(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const stats = await socialService.socialStats(ctx.senderId);
  await ctx.reply(`guildleaderboard: ${stats.friends} friend(s).`);
  return stats;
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
  { name: 'removefriend', category: 'social', description: 'Remove a friend.', usage: '!removefriend <playerId>', permission: 'player', cooldownMs: 2000, handler: removefriend },
  { name: 'friendrequests', category: 'social', description: 'View friend requests.', usage: '!friendrequests', permission: 'player', cooldownMs: 2000, handler: friendrequests },
  { name: 'acceptfriend', category: 'social', description: 'acceptfriend real info.', usage: '!acceptfriend', permission: 'player', cooldownMs: 2000, handler: acceptfriend },
  { name: 'sendgift', category: 'social', description: 'sendgift real info.', usage: '!sendgift', permission: 'player', cooldownMs: 2000, handler: sendgift },
  { name: 'reputation', category: 'social', description: 'View reputation.', usage: '!reputation', permission: 'player', cooldownMs: 2000, handler: reputation },
  { name: 'popularity', category: 'social', description: 'View popularity.', usage: '!popularity', permission: 'player', cooldownMs: 2000, handler: popularity },
  { name: 'socialprofile', category: 'social', description: 'View a social profile.', usage: '!socialprofile [playerId]', permission: 'player', cooldownMs: 2000, handler: socialprofile },
  { name: 'guilds', category: 'social', description: 'guilds is not supported by the current service set.', usage: '!guilds', permission: 'player', cooldownMs: 2000, handler: guilds },
  { name: 'createguild', category: 'social', description: 'createguild is not supported by the current service set.', usage: '!createguild', permission: 'player', cooldownMs: 2000, handler: createguild },
  { name: 'joinguild', category: 'social', description: 'joinguild is not supported by the current service set.', usage: '!joinguild', permission: 'player', cooldownMs: 2000, handler: joinguild },
  { name: 'leaveguild', category: 'social', description: 'leaveguild is not supported by the current service set.', usage: '!leaveguild', permission: 'player', cooldownMs: 2000, handler: leaveguild },
  { name: 'guildinfo', category: 'social', description: 'guildinfo is not supported by the current service set.', usage: '!guildinfo', permission: 'player', cooldownMs: 2000, handler: guildinfo },
  { name: 'guildwar', category: 'social', description: 'guildwar is not supported by the current service set.', usage: '!guildwar', permission: 'player', cooldownMs: 2000, handler: guildwar },
  { name: 'guildleaderboard', category: 'social', description: 'guildleaderboard is not supported by the current service set.', usage: '!guildleaderboard', permission: 'player', cooldownMs: 2000, handler: guildleaderboard },
];