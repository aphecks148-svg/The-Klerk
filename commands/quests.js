'use strict';
const { formatMoney, bar } = require('../src/core/helpers');

function rewardText(q) {
  const parts = [];
  if (q.rewardMoney) parts.push(`$${formatMoney(q.rewardMoney)}`);
  if (q.rewardXp) parts.push(`${q.rewardXp} XP`);
  if (q.rewardGems) parts.push(`${q.rewardGems}💎`);
  if (q.rewardItem) parts.push(`1 x ${q.rewardItem.item.replace(/_/g, ' ')}`);
  return parts.join(' + ');
}

module.exports = [
  {
    name: 'quests', aliases: ['quest', 'board', 'dailies'], category: 'Quests', cooldown: 3,
    description: 'Today\'s daily quests, progress and rewards', usage: 'quests',
    async execute(ctx) {
      const b = ctx.svc.quests.boardStatus(ctx.user);
      const lines = [`📜 Daily Quests — ${b.date}`];
      for (const q of b.quests) {
        const state = q.claimed ? '✅ CLAIMED' : q.done ? `🎁 DONE — ${ctx.prefix}claim ${q.index}` : '';
        lines.push(`${q.index}. ${q.label}`);
        lines.push(`   ${bar(q.progress, q.target, 12)} ${q.progress}/${q.target} • reward ${rewardText(q)}${state ? ` • ${state}` : ''}`);
      }
      if (b.bonusClaimed) lines.push(`🎁 Bonus chest: claimed today ✅`);
      else if (b.allClaimed) lines.push(`🎁 Bonus chest READY: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎 — ${ctx.prefix}claimbonus`);
      else lines.push(`🎁 Finish all 3 for a bonus chest: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎`);
      lines.push('Progress counts automatically as you play (hunt, work, battle…) — new board every day.');
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'claim', aliases: ['claimquest'], category: 'Quests', cooldown: 2,
    description: 'Claim a completed quest reward', usage: 'claim <1-3>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}claim <number from !quests>`);
      const r = ctx.svc.quests.claim(ctx.user, ctx.rawArgs);
      const gains = [`+$${formatMoney(r.rewardMoney)}`];
      if (r.rewardXp) gains.push(`+${r.rewardXp} XP`);
      if (r.rewardGems) gains.push(`+${r.rewardGems}💎`);
      if (r.rewardItemName) gains.push(`+1 ${r.rewardItemName}`);
      await ctx.reply(`🎁 Quest complete: "${r.quest.label}"\nYou earned ${gains.join(', ')}${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'claimbonus', aliases: ['bonusclaim', 'claimchest'], category: 'Quests', cooldown: 2,
    description: 'Claim the all-3-quests bonus chest', usage: 'claimbonus',
    async execute(ctx) {
      const r = ctx.svc.quests.claimBonus(ctx.user);
      await ctx.reply(`🎁 BONUS CHEST claimed! +$${formatMoney(r.rewardMoney)} +${r.rewardGems}💎 +${r.rewardXp} XP${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}\nNew board tomorrow — !quests to see today's progress.`);
    },
  },
];
