'use strict';

const playerService = require('../services/playerService');
const socialService = require('../services/socialService');
const { requireArg, idempotencyKey, formatMoney } = require('./_helpers');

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
];