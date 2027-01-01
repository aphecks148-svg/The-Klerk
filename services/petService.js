'use strict';

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Pet = require('../models/Pet');
const { withTransaction } = require('../core/transactions');
const { formatMinor } = require('../core/money');
const { PETS, getPet, xpToNext, MAX_LEVEL, listPets } = require('../data/petCatalog');
const { ensurePlayer } = require('./playerService');

class PetError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PetError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new PetError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new PetError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

function entryFor(petId) {
  const entry = getPet(petId);
  if (!entry) throw new PetError('INVALID_PET', `Unknown pet "${petId}".`);
  return entry;
}

function petReceipt(pet, {
  ownerType = 'pet', idempotent, costMinor, balanceAfterMinor, transactionId,
  xpGained = 0, levelsGained = 0,
}) {
  const entry = getPet(pet.petId);
  return {
    ok: true,
    idempotent,
    ownerType,
    petId: pet.petId,
    name: entry.name,
    level: pet.level,
    maxLevel: MAX_LEVEL,
    xp: pet.xp,
    xpToNext: xpToNext(pet.level),
    xpGained,
    levelsGained,
    investedMinor: pet.investedMinor,
    invested: formatMinor(pet.investedMinor),
    feedCostMinor: entry.feedCostMinor,
    feedCost: formatMinor(entry.feedCostMinor),
    costMinor,
    costMinorValue: formatMinor(costMinor),
    balanceAfterMinor,
    balanceAfter: formatMinor(balanceAfterMinor),
    ...(transactionId ? { transactionId } : {}),
  };
}

async function adoptPet(userId, petId, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const entry = entryFor(petId);
  const cost = entry.baseCostMinor;

  await ensurePlayer(userId, '');

  try {
    return await withTransaction(async (session) => {
      const existing = await Pet.findOne({ userId, petId }).session(session);
      if (existing) {
        const player = await User.findOne({ userId }).select('wallet').session(session);
        return petReceipt(existing, {
          idempotent: true,
          costMinor: 0,
          balanceAfterMinor: player ? player.wallet : 0,
        });
      }

      const ledger = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:ledger` }).session(session);
      if (ledger) {
        const owned = ledger.metadata && ledger.metadata.petId
          ? await Pet.findOne({ userId, petId: ledger.metadata.petId }).session(session)
          : null;
        if (!owned) throw new PetError('DUPLICATE_IN_PROGRESS', 'The adoption is still being processed; retry shortly.');
        return petReceipt(owned, {
          idempotent: true,
          costMinor: Math.abs(ledger.amount),
          balanceAfterMinor: ledger.balanceAfter,
          transactionId: String(ledger._id),
        });
      }

      const player = await User.findOneAndUpdate(
        { userId, wallet: { $gte: cost } },
        { $inc: { wallet: -cost } },
        { new: true, session },
      );
      if (!player) {
        const exists = await User.exists({ userId }).session(session);
        if (!exists) throw new PetError('USER_NOT_FOUND', `Unknown player: ${userId}`);
        throw new PetError('INSUFFICIENT_FUNDS', `Not enough wallet balance (need ${formatMinor(cost)}).`);
      }

      const [ledgerEntry] = await Transaction.create([{
        userId,
        kind: 'debit',
        action: 'pet.adopt',
        amount: -cost,
        balanceAfter: player.wallet,
        balanceField: 'wallet',
        counterparty: null,
        idempotencyKey: `${idempotencyKey}:ledger`,
        metadata: { petId, petName: entry.name, level: 1, costMinor: cost },
      }], { session });

      const [pet] = await Pet.create([{
        userId,
        petId,
        level: 1,
        xp: 0,
        investedMinor: cost,
        lastFedAt: new Date(),
      }], { session });

      return petReceipt(pet, {
        idempotent: false,
        costMinor: cost,
        balanceAfterMinor: player.wallet,
        transactionId: String(ledgerEntry._id),
      });
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const existing = await Pet.findOne({ userId, petId }).lean();
      if (existing) {
        const player = await User.findOne({ userId }).select('wallet').lean();
        return petReceipt(existing, {
          idempotent: true,
          costMinor: 0,
          balanceAfterMinor: player ? player.wallet : 0,
        });
      }
      const ledger = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:ledger` }).lean();
      if (ledger && ledger.metadata && ledger.metadata.petId) {
        const owned = await Pet.findOne({ userId, petId: ledger.metadata.petId }).lean();
        if (owned) {
          return petReceipt(owned, {
            idempotent: true,
            costMinor: Math.abs(ledger.amount),
            balanceAfterMinor: ledger.balanceAfter,
            transactionId: String(ledger._id),
          });
        }
      }
    }
    throw err;
  }
}

async function feedPet(userId, petId, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const entry = entryFor(petId);
  const cost = entry.feedCostMinor;

  await ensurePlayer(userId, '');

  return withTransaction(async (session) => {
    const ledger = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:ledger` }).session(session);
    if (ledger) {
      const petId = ledger.metadata && ledger.metadata.petId;
      const pet = petId ? await Pet.findOne({ userId, petId }).session(session) : null;
      if (!pet) throw new PetError('DUPLICATE_IN_PROGRESS', 'The feed is still being processed; retry shortly.');
      return petReceipt(pet, {
        idempotent: true,
        costMinor: Math.abs(ledger.amount),
        balanceAfterMinor: ledger.balanceAfter,
        transactionId: String(ledger._id),
      });
    }

    const pet = await Pet.findOne({ userId, petId }).session(session);
    if (!pet) throw new PetError('NOT_OWNED', `You do not own ${entry.name}.`);
    if (pet.level >= MAX_LEVEL) {
      throw new PetError('MAX_LEVEL', `${entry.name} is already at level ${MAX_LEVEL}.`);
    }

    const player = await User.findOneAndUpdate(
      { userId, wallet: { $gte: cost } },
      { $inc: { wallet: -cost } },
      { new: true, session },
    );
    if (!player) {
      const exists = await User.exists({ userId }).session(session);
      if (!exists) throw new PetError('USER_NOT_FOUND', `Unknown player: ${userId}`);
      throw new PetError('INSUFFICIENT_FUNDS', `Not enough wallet balance (need ${formatMinor(cost)}).`);
    }

    let xp = pet.xp + entry.feedXp;
    let level = pet.level;
    let levelsGained = 0;
    while (level < MAX_LEVEL && xp >= xpToNext(level)) {
      xp -= xpToNext(level);
      level += 1;
      levelsGained += 1;
    }

    const updated = await Pet.findOneAndUpdate(
      { _id: pet._id, level: pet.level },
      { $set: { level, xp, lastFedAt: new Date() } },
      { new: true, session },
    );
    if (!updated) throw new PetError('CONFLICT', 'The pet changed while being fed; retry.');

    const [ledgerEntry] = await Transaction.create([{
      userId,
      kind: 'debit',
      action: 'pet.feed',
      amount: -cost,
      balanceAfter: player.wallet,
      balanceField: 'wallet',
      counterparty: null,
      idempotencyKey: `${idempotencyKey}:ledger`,
      metadata: { petId, petName: entry.name, fromLevel: pet.level, toLevel: updated.level, costMinor: cost },
    }], { session });

    return petReceipt(updated, {
      idempotent: false,
      costMinor: cost,
      balanceAfterMinor: player.wallet,
      transactionId: String(ledgerEntry._id),
      xpGained: entry.feedXp,
      levelsGained,
    });
  });
}

async function ownedPets(userId) {
  assertUserId(userId);
  const docs = await Pet.find({ userId }).sort({ petId: 1 }).lean();
  return docs.map((pet) => {
    const entry = getPet(pet.petId);
    if (!entry) return null;
    return {
      petId: pet.petId,
      name: entry.name,
      level: pet.level,
      maxLevel: MAX_LEVEL,
      xp: pet.xp,
      xpToNext: xpToNext(pet.level),
      investedMinor: pet.investedMinor,
      invested: formatMinor(pet.investedMinor),
      feedCostMinor: entry.feedCostMinor,
      feedCost: formatMinor(entry.feedCostMinor),
      lastFedAt: pet.lastFedAt,
    };
  }).filter(Boolean);
}

module.exports = {
  PetError,
  MAX_LEVEL,
  listPetCatalog: listPets,
  ownedPets,
  adoptPet,
  feedPet,
};