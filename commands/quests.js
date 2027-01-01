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
  { name: 'quest', category: 'quests', description: 'quest info.', usage: '!quest', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('quest coming soon.'); return { ok:true }; } },
  { name: 'questboard', category: 'quests', description: 'questboard info.', usage: '!questboard', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('questboard coming soon.'); return { ok:true }; } },
  { name: 'acceptquest', category: 'quests', description: 'acceptquest info.', usage: '!acceptquest', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('acceptquest coming soon.'); return { ok:true }; } },
  { name: 'abandonquest', category: 'quests', description: 'abandonquest info.', usage: '!abandonquest', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('abandonquest coming soon.'); return { ok:true }; } },
  { name: 'activequests', category: 'quests', description: 'activequests info.', usage: '!activequests', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('activequests coming soon.'); return { ok:true }; } },
  { name: 'dailyquests', category: 'quests', description: 'dailyquests info.', usage: '!dailyquests', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('dailyquests coming soon.'); return { ok:true }; } },
  { name: 'weeklyquests', category: 'quests', description: 'weeklyquests info.', usage: '!weeklyquests', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('weeklyquests coming soon.'); return { ok:true }; } },
  { name: 'story', category: 'quests', description: 'story info.', usage: '!story', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('story coming soon.'); return { ok:true }; } },
  { name: 'sidequest', category: 'quests', description: 'sidequest info.', usage: '!sidequest', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('sidequest coming soon.'); return { ok:true }; } },
  { name: 'explore', category: 'quests', description: 'explore info.', usage: '!explore', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('explore coming soon.'); return { ok:true }; } },
  { name: 'expedition', category: 'quests', description: 'expedition info.', usage: '!expedition', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('expedition coming soon.'); return { ok:true }; } },
  { name: 'bounty', category: 'quests', description: 'bounty info.', usage: '!bounty', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('bounty coming soon.'); return { ok:true }; } },
  { name: 'huntquest', category: 'quests', description: 'huntquest info.', usage: '!huntquest', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('huntquest coming soon.'); return { ok:true }; } },
];