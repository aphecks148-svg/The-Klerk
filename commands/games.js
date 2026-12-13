'use strict';
const { formatMoney, parseAmount } = require('../src/core/helpers');

function betFrom(ctx, usage) {
  const bet = parseAmount(ctx.args[0]);
  if (bet == null) throw new Error(`Usage: ${ctx.prefix}${usage}`);
  return bet;
}

module.exports = [
  {
    name: 'slots', aliases: ['slot', 'spin'], category: 'Games', cooldown: 3,
    description: 'Slot machine — pairs pay 2x, triples up to 25x', usage: 'slots <bet>',
    async execute(ctx) {
      const r = ctx.svc.games.slots(ctx.user, betFrom(ctx, 'slots <bet>'));
      const verdict = r.kind === 'jackpot' ? '🎉 JACKPOT!' : r.kind === 'pair' ? '✨ Pair!' : 'No luck — spin again!';
      await ctx.reply(`🎰 ${r.reels.join(' ')}\n${verdict} ${r.payout ? `+$${formatMoney(r.payout)}` : `-$${formatMoney(r.bet)}`} • 💵 $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'dice', aliases: ['rolldice'], category: 'Games', cooldown: 3,
    description: 'Guess the d6 roll — correct pays 5x', usage: 'dice <bet> <1-6>',
    async execute(ctx) {
      const r = ctx.svc.games.dice(ctx.user, betFrom(ctx, 'dice <bet> <1-6>'), ctx.args[1]);
      await ctx.reply(`🎲 You guessed ${r.guess}, rolled ${r.roll}.${r.win ? ` You win $${formatMoney(r.payout)}! 🎉` : ` You lose $${formatMoney(r.bet)}.`}\n💵 $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'coinflip', aliases: ['cf', 'coin'], category: 'Games', cooldown: 3,
    description: 'Heads or tails — correct pays 2x', usage: 'coinflip <bet> <heads|tails>',
    async execute(ctx) {
      const r = ctx.svc.games.coinflip(ctx.user, betFrom(ctx, 'coinflip <bet> <heads|tails>'), ctx.args[1]);
      await ctx.reply(`🪙 It landed on ${r.result}. ${r.win ? `You win $${formatMoney(r.payout)}! 🎉` : `You lose $${formatMoney(r.bet)}.`}\n💵 $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'rps', aliases: ['rockpaperscissors'], category: 'Games', cooldown: 3,
    description: 'Rock/paper/scissors — win pays 2x, draw refunds', usage: 'rps <bet> <rock|paper|scissors>',
    async execute(ctx) {
      const emoji = { rock: '🪨', paper: '📄', scissors: '✂️' };
      const r = ctx.svc.games.rps(ctx.user, betFrom(ctx, 'rps <bet> <rock|paper|scissors>'), ctx.args[1]);
      const verdict = r.result === 'win' ? `You win $${formatMoney(r.payout)}! 🎉` : r.result === 'draw' ? 'Draw — bet refunded.' : `You lose $${formatMoney(r.bet)}.`;
      await ctx.reply(`${emoji[r.you]} vs ${emoji[r.computer]} — ${verdict}\n💵 $${formatMoney(r.money)}`);
    },
  },
];
