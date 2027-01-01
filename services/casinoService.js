'use strict';

const User = require('../models/User');
const { runActivity, rollD100 } = require('../core/gameplayEngine');
const { getGame } = require('../data/casinoCatalog');
const { creditWithinSession, debitWithinSession } = require('./economyService');

class CasinoError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CasinoError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new CasinoError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new CasinoError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

async function playCasino(userId, gameId, betMinor, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const game = getGame(gameId);
  if (!game) throw new CasinoError('INVALID_GAME', `Unknown casino game "${gameId}".`);
  if (!Number.isSafeInteger(betMinor) || betMinor <= 0) {
    throw new CasinoError('INVALID_BET', 'Bet must be a positive integer number of minor units.');
  }

  const player = await User.findOne({ userId }, { projection: { wallet: 1 } }).lean();
  if (!player) throw new CasinoError('USER_NOT_FOUND', `Unknown player: ${userId}`);
  if (player.wallet < betMinor) {
    throw new CasinoError('INSUFFICIENT_FUNDS', `Not enough wallet balance (need ${betMinor} minor).`);
  }

  return runActivity({
    userId,
    activity: `casino.${game.id}`,
    idempotencyKey,
    roll: () => {
      const roll = rollD100(Math.random);
      const win = game.win(roll);
      const payoutMinor = win ? Math.floor(betMinor * game.multiplier) : 0;
      return { gameId: game.id, betMinor, roll, win, payoutMinor };
    },
    apply: async (session, doc) => {
      const roll = doc.result;
      const debit = await debitWithinSession(userId, roll.betMinor, session, {
        action: 'casino.bet',
        idempotencyKey: `${idempotencyKey}:debit`,
        metadata: { gameId: roll.gameId },
      });
      let balanceAfterMinor = debit.balanceAfter;
      if (roll.payoutMinor > 0) {
        const credit = await creditWithinSession(userId, roll.payoutMinor, session, {
          action: 'casino.payout',
          idempotencyKey: `${idempotencyKey}:credit`,
          metadata: { gameId: roll.gameId },
        });
        balanceAfterMinor = credit.balanceAfter;
      }
      return {
        win: roll.win,
        roll: roll.roll,
        payoutMinor: roll.payoutMinor,
        profitMinor: roll.payoutMinor - roll.betMinor,
        balanceAfterMinor,
      };
    },
  });
}

module.exports = { CasinoError, playCasino };