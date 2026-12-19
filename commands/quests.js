'use strict';
const { formatMoney, bar } = require('../src/core/helpers');
const cards = require('../src/cards');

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
      const img = cards.renderQuests(ctx.user, b);
      if (img) {
        await ctx.replyAttachment(img, `📜 Daily Quests — ${b.date}\n${b.bonusClaimed ? '🎁 Bonus chest: claimed today ✅' : b.allClaimed ? `🎁 Bonus chest READY: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎 — ${ctx.prefix}claimbonus` : `🎁 Finish all 3 for a bonus chest: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎`}`);
      } else {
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
      }
    },
  },
  {
    name: 'claim', aliases: ['claimquest'], category: 'Quests', cooldown: 2,
    description: 'Claim a completed quest reward', usage: 'claim <1-3>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}claim <number from !quests>`);
      const r = ctx.svc.quests.claim(ctx.user, ctx.rawArgs);
      const img = await cards.renderClaim(ctx.user, r);
      const gains = [`+$${formatMoney(r.rewardMoney)}`];
      if (r.rewardXp) gains.push(`+${r.rewardXp} XP`);
      if (r.rewardGems) gains.push(`+${r.rewardGems}💎`);
      if (r.rewardItemName) gains.push(`+1 ${r.rewardItemName}`);
      if (img) {
        await ctx.replyAttachment(img, `🎁 Quest complete: "${r.quest.label}"\nYou earned ${gains.join(', ')}${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}`);
      } else {
        await ctx.reply(`🎁 Quest complete: "${r.quest.label}"\nYou earned ${gains.join(', ')}${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'claimbonus', aliases: ['bonusclaim', 'claimchest'], category: 'Quests', cooldown: 2,
    description: 'Claim the all-3-quests bonus chest', usage: 'claimbonus',
    async execute(ctx) {
      const r = ctx.svc.quests.claimBonus(ctx.user);
      const img = await cards.renderClaim(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `🎁 BONUS CHEST claimed! +$${formatMoney(r.rewardMoney)} +${r.rewardGems}💎 +${r.rewardXp} XP${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}`);
      } else {
        await ctx.reply(`🎁 BONUS CHEST claimed! +$${formatMoney(r.rewardMoney)} +${r.rewardGems}💎 +${r.rewardXp} XP${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}\nNew board tomorrow — !quests to see today's progress.`);
      }
    },
  },
  {
    name: 'wquests', aliases: ['weeklyquests', 'wq'], category: 'Quests', cooldown: 3,
    description: "This week's quests, progress and rewards", usage: 'wquests',
    async execute(ctx) {
      const b = ctx.svc.quests.boardStatusWeekly(ctx.user);
      const img = cards.renderQuests(ctx.user, b);
      if (img) {
        await ctx.replyAttachment(img, `📅 Weekly Quests — ${b.date}\n${b.bonusClaimed ? '🎁 Bonus chest: claimed this week ✅' : b.allClaimed ? `🎁 Bonus chest READY: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎 — ${ctx.prefix}wquestbonus` : `🎁 Finish all 3 for a bonus chest: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎`}`);
      } else {
        const lines = [`📅 Weekly Quests — ${b.date}`];
        for (const q of b.quests) {
          const state = q.claimed ? '✅ CLAIMED' : q.done ? `🎁 DONE — ${ctx.prefix}wquestclaim ${q.index}` : '';
          lines.push(`${q.index}. ${q.label}`);
          lines.push(`   ${bar(q.progress, q.target, 12)} ${q.progress}/${q.target} • reward ${rewardText(q)}${state ? ` • ${state}` : ''}`);
        }
        if (b.bonusClaimed) lines.push(`🎁 Bonus chest: claimed this week ✅`);
        else if (b.allClaimed) lines.push(`🎁 Bonus chest READY: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎 — ${ctx.prefix}wquestbonus`);
        else lines.push(`🎁 Finish all 3 for a bonus chest: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎`);
        lines.push('Progress counts automatically as you play — new board every week.');
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'wquestclaim', aliases: ['claimwquest', 'wqclaim'], category: 'Quests', cooldown: 2,
    description: 'Claim a completed weekly quest reward', usage: 'wquestclaim <1-3>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}wquestclaim <number from !wquests>`);
      const r = ctx.svc.quests.claimWeekly(ctx.user, ctx.rawArgs);
      const img = await cards.renderClaim(ctx.user, r);
      const gains = [`+$${formatMoney(r.rewardMoney)}`];
      if (r.rewardXp) gains.push(`+${r.rewardXp} XP`);
      if (r.rewardGems) gains.push(`+${r.rewardGems}💎`);
      if (r.rewardItemName) gains.push(`+1 ${r.rewardItemName}`);
      if (img) {
        await ctx.replyAttachment(img, `🎁 Weekly quest complete: "${r.quest.label}"\nYou earned ${gains.join(', ')}${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}`);
      } else {
        await ctx.reply(`🎁 Weekly quest complete: "${r.quest.label}"\nYou earned ${gains.join(', ')}${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'wquestbonus', aliases: ['claimwquestbonus', 'wqbonus'], category: 'Quests', cooldown: 2,
    description: "Claim this week's all-3-quests bonus chest", usage: 'wquestbonus',
    async execute(ctx) {
      const r = ctx.svc.quests.claimBonusWeekly(ctx.user);
      const img = await cards.renderClaim(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `🎁 WEEKLY BONUS CHEST claimed! +$${formatMoney(r.rewardMoney)} +${r.rewardGems}💎 +${r.rewardXp} XP${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}`);
      } else {
        await ctx.reply(`🎁 WEEKLY BONUS CHEST claimed! +$${formatMoney(r.rewardMoney)} +${r.rewardGems}💎 +${r.rewardXp} XP${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}\nNew board next week — !wquests to see this week's progress.`);
      }
    },
  },
  {
    name: 'mquests', aliases: ['monthlyquests', 'mq'], category: 'Quests', cooldown: 3,
    description: "This month's quests, progress and rewards", usage: 'mquests',
    async execute(ctx) {
      const b = ctx.svc.quests.boardStatusMonthly(ctx.user);
      const img = cards.renderQuests(ctx.user, b);
      if (img) {
        await ctx.replyAttachment(img, `🗓 Monthly Quests — ${b.date}\n${b.bonusClaimed ? '🎁 Bonus chest: claimed this month ✅' : b.allClaimed ? `🎁 Bonus chest READY: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎 — ${ctx.prefix}mquestbonus` : `🎁 Finish all 3 for a bonus chest: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎`}`);
      } else {
        const lines = [`🗓 Monthly Quests — ${b.date}`];
        for (const q of b.quests) {
          const state = q.claimed ? '✅ CLAIMED' : q.done ? `🎁 DONE — ${ctx.prefix}mquestclaim ${q.index}` : '';
          lines.push(`${q.index}. ${q.label}`);
          lines.push(`   ${bar(q.progress, q.target, 12)} ${q.progress}/${q.target} • reward ${rewardText(q)}${state ? ` • ${state}` : ''}`);
        }
        if (b.bonusClaimed) lines.push(`🎁 Bonus chest: claimed this month ✅`);
        else if (b.allClaimed) lines.push(`🎁 Bonus chest READY: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎 — ${ctx.prefix}mquestbonus`);
        else lines.push(`🎁 Finish all 3 for a bonus chest: $${formatMoney(b.bonusMoney)} + ${b.bonusGems}💎`);
        lines.push('Progress counts automatically as you play — new board every month.');
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'mquestclaim', aliases: ['claimmquest', 'mqclaim'], category: 'Quests', cooldown: 2,
    description: 'Claim a completed monthly quest reward', usage: 'mquestclaim <1-3>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}mquestclaim <number from !mquests>`);
      const r = ctx.svc.quests.claimMonthly(ctx.user, ctx.rawArgs);
      const img = await cards.renderClaim(ctx.user, r);
      const gains = [`+$${formatMoney(r.rewardMoney)}`];
      if (r.rewardXp) gains.push(`+${r.rewardXp} XP`);
      if (r.rewardGems) gains.push(`+${r.rewardGems}💎`);
      if (r.rewardItemName) gains.push(`+1 ${r.rewardItemName}`);
      if (img) {
        await ctx.replyAttachment(img, `🎁 Monthly quest complete: "${r.quest.label}"\nYou earned ${gains.join(', ')}${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}`);
      } else {
        await ctx.reply(`🎁 Monthly quest complete: "${r.quest.label}"\nYou earned ${gains.join(', ')}${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'mquestbonus', aliases: ['claimmquestbonus', 'mqbonus'], category: 'Quests', cooldown: 2,
    description: "Claim this month's all-3-quests bonus chest", usage: 'mquestbonus',
    async execute(ctx) {
      const r = ctx.svc.quests.claimBonusMonthly(ctx.user);
      const img = await cards.renderClaim(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `🎁 MONTHLY BONUS CHEST claimed! +$${formatMoney(r.rewardMoney)} +${r.rewardGems}💎 +${r.rewardXp} XP${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}`);
      } else {
        await ctx.reply(`🎁 MONTHLY BONUS CHEST claimed! +$${formatMoney(r.rewardMoney)} +${r.rewardGems}💎 +${r.rewardXp} XP${r.levelsGained ? ' — ⭐ LEVEL UP!' : ''}\n💵 Wallet: $${formatMoney(r.money)}\nNew board next month — !mquests to see this month's progress.`);
      }
    },
  },
];
