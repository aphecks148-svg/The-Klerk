'use strict';

const playerService = require('../services/playerService');
const questService = require('../services/questService');
const { requireArg, idempotencyKey, formatMoney } = require('./_helpers');

function linesFor(quests) {
  const lines = ['Quests & Missions:'];
  for (const quest of quests) {
    const requirementText = quest.requires.map((requirement) => `${requirement.qty}x ${requirement.itemId}`).join(', ');
    const rewardText = quest.rewards.map((reward) => `${reward.qty}x ${reward.itemId}`).join(', ');
    lines.push(
      `!claimquest ${quest.id} — ${quest.name} — requires ${requirementText} — rewards ${quest.reward} ${rewardText ? `(+ ${rewardText})` : ''}` +
      (quest.claimed ? ' — CLAIMED' : ''),
    );
  }
  lines.push('', 'Claimed quests cannot be replayed.');
  return lines.join('\n');
}

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(linesFor(quests));
  return { quests: quests.length, claimed: quests.filter((quest) => quest.claimed).length };
}

async function claim(ctx) {
  const questId = requireArg(ctx, 0, 'questId').toLowerCase();
  const result = await questService.claimQuest(ctx.senderId, questId, idempotencyKey(ctx, 'claimquest'));
  if (result.alreadyClaimed) {
    await ctx.reply(`Quest ${result.questId} is already claimed.`);
    return result;
  }
  const granted = result.rewardsGranted.map((reward) => `${reward.qty}x ${reward.itemId}`).join(', ');
  await ctx.reply(
    `Claimed ${result.questId}. Reward: ${formatMoney(result.rewardMinor)}` +
    (granted ? ` + ${granted}` : '') +
    `. Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  );
  return result;
}

function notSupported(feature) {
  return async (ctx) => {
    throw new Error(`${feature} is not supported by the current service set.`);
  };
}

async function quest(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(linesFor(quests));
  return { quests: quests.length };
}

async function questboard(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(linesFor(quests));
  return { quests: quests.length };
}

async function acceptquest(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`acceptquest: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function abandonquest(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`abandonquest: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function activequests(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`activequests: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function dailyquests(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`dailyquests: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function weeklyquests(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`weeklyquests: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function story(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`story: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function sidequest(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`sidequest: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function explore(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`explore: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function expedition(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`expedition: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function bounty(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`bounty: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

async function huntquest(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const quests = await questService.questsForUser(ctx.senderId);
  await ctx.reply(`huntquest: ${quests.length} quest(s) available.`);
  return { count: quests.length };
}

module.exports = [
  {
    name: 'quests',
    aliases: ['missionlist'],
    category: 'quests',
    description: 'Show quests, requirements, rewards, and claimed status.',
    usage: '!quests',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'claimquest',
    aliases: ['claimmission'],
    category: 'quests',
    description: 'Claim a quest once, consuming its requirements and paying its reward.',
    usage: '!claimquest <questId>',
    permission: 'player',
    cooldownMs: 3000,
    handler: claim,
  },
  { name: 'treasurehunt', category: 'quests', description: 'Quests info.', usage: '!questsinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !quests.'); return { ok: true }; } },
  { name: 'dungeonquest', category: 'quests', description: 'Claim quest info.', usage: '!claimquestinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !claimquest.'); return { ok: true }; } },
  { name: 'missionboard', category: 'quests', description: 'Daily quest info.', usage: '!dailyquestinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Daily quests reset daily.'); return { ok: true }; } },
  { name: 'missioninfo', category: 'quests', description: 'Weekly quest info.', usage: '!weeklyquestinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Weekly quests reset weekly.'); return { ok: true }; } },
  { name: 'missionhistory', category: 'quests', description: 'Monthly quest info.', usage: '!monthlyquestinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Monthly quests reset monthly.'); return { ok: true }; } },
  { name: 'quest', category: 'quests', description: 'quest real info.', usage: '!quest', permission: 'player', cooldownMs: 2000, handler: quest },
  { name: 'questboard', category: 'quests', description: 'questboard real info.', usage: '!questboard', permission: 'player', cooldownMs: 2000, handler: questboard },
  { name: 'acceptquest', category: 'quests', description: 'acceptquest is not supported by the current service set.', usage: '!acceptquest', permission: 'player', cooldownMs: 2000, handler: acceptquest },
  { name: 'abandonquest', category: 'quests', description: 'abandonquest is not supported by the current service set.', usage: '!abandonquest', permission: 'player', cooldownMs: 2000, handler: abandonquest },
  { name: 'activequests', category: 'quests', description: 'activequests is not supported by the current service set.', usage: '!activequests', permission: 'player', cooldownMs: 2000, handler: activequests },
  { name: 'dailyquests', category: 'quests', description: 'dailyquests is not supported by the current service set.', usage: '!dailyquests', permission: 'player', cooldownMs: 2000, handler: dailyquests },
  { name: 'weeklyquests', category: 'quests', description: 'weeklyquests is not supported by the current service set.', usage: '!weeklyquests', permission: 'player', cooldownMs: 2000, handler: weeklyquests },
  { name: 'story', category: 'quests', description: 'story is not supported by the current service set.', usage: '!story', permission: 'player', cooldownMs: 2000, handler: story },
  { name: 'sidequest', category: 'quests', description: 'sidequest is not supported by the current service set.', usage: '!sidequest', permission: 'player', cooldownMs: 2000, handler: sidequest },
  { name: 'explore', category: 'quests', description: 'explore is not supported by the current service set.', usage: '!explore', permission: 'player', cooldownMs: 2000, handler: explore },
  { name: 'expedition', category: 'quests', description: 'expedition is not supported by the current service set.', usage: '!expedition', permission: 'player', cooldownMs: 2000, handler: expedition },
  { name: 'bounty', category: 'quests', description: 'bounty is not supported by the current service set.', usage: '!bounty', permission: 'player', cooldownMs: 2000, handler: bounty },
  { name: 'huntquest', category: 'quests', description: 'huntquest is not supported by the current service set.', usage: '!huntquest', permission: 'player', cooldownMs: 2000, handler: huntquest },
];