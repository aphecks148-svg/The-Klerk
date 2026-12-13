'use strict';
const social = require('../src/services/social');
const { formatMoney, parseAmount } = require('../src/core/helpers');

function needTarget(ctx, verb) {
  const targetID = ctx.targetID();
  if (!targetID) throw new Error(`Tag someone (or reply to their message) to ${verb}: ${ctx.prefix}${verb} @tag`);
  return targetID;
}

module.exports = [
  {
    name: 'gift', aliases: ['give'], category: 'Social', cooldown: 3,
    description: 'Gift cash to a tagged/replied user', usage: 'gift @tag <amount>',
    async execute(ctx) {
      const targetID = needTarget(ctx, 'gift');
      const amt = ctx.args.map(parseAmount).find((v) => v != null);
      if (amt == null) throw new Error(`Usage: ${ctx.prefix}gift @tag <amount>`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.svc.social.gift(ctx.user, target, amt);
      await ctx.reply(`🎁 You gifted $${formatMoney(amt)} to ${target.name}!`);
    },
  },
  ...Object.keys(social.INTERACTIONS).map((kind) => ({
    name: kind, category: 'Social', cooldown: 3,
    description: `${kind[0].toUpperCase()}${kind.slice(1)} someone`, usage: `${kind} @tag`,
    async execute(ctx) {
      needTarget(ctx, kind);
      await ctx.reply(ctx.svc.social.interact(kind, ctx.user.name, ctx.targetName('them')));
    },
  })),
  {
    name: 'marry', aliases: ['propose'], category: 'Social', cooldown: 5,
    description: 'Marry a tagged/replied user', usage: 'marry @tag',
    async execute(ctx) {
      const targetID = needTarget(ctx, 'marry');
      const p = ctx.svc.social.marry(ctx.user, { id: targetID, name: ctx.targetName('them') });
      await ctx.reply(`💍 ${ctx.user.name} and ${p.name} are now married! Congratulations! 🎉`);
    },
  },
  {
    name: 'divorce', category: 'Social', cooldown: 5,
    description: 'Divorce your partner', usage: 'divorce',
    async execute(ctx) {
      const ex = ctx.svc.social.divorce(ctx.user);
      await ctx.reply(`💔 ${ctx.user.name} divorced ${ex.name}.`);
    },
  },
  {
    name: 'bestie', aliases: ['bff'], category: 'Social', cooldown: 5,
    description: 'Set your bestie', usage: 'bestie @tag',
    async execute(ctx) {
      const targetID = needTarget(ctx, 'bestie');
      const b = ctx.svc.social.setBestie(ctx.user, { id: targetID, name: ctx.targetName('them') });
      await ctx.reply(`👯 ${b.name} is now ${ctx.user.name}'s bestie!`);
    },
  },
  {
    name: 'couple', aliases: ['partner', 'relationship'], category: 'Social', cooldown: 3,
    description: 'Show your partner/bestie', usage: 'couple',
    async execute(ctx) {
      const u = ctx.user;
      const lines = [
        u.partner ? `💍 Partner: ${u.partner.name} (since ${new Date(u.partner.since).toLocaleDateString('en-US')})` : '💔 Single — !marry @tag to change that.',
        u.bestie ? `👯 Bestie: ${u.bestie.name}` : '👯 No bestie yet — !bestie @tag.',
      ];
      await ctx.reply(lines.join('\n'));
    },
  },
];
