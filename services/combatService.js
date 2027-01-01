'use strict';

const InventoryItem = require('../models/InventoryItem');
const { runActivity, rollD100 } = require('../core/gameplayEngine');
const { useOnceWithinSession } = require('./inventoryService');
const { creditWithinSession } = require('./economyService');
const { getArmor, listCombatCatalog } = require('../data/combatCatalog');

class CombatError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CombatError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new CombatError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new CombatError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

async function combatStatus(userId) {
  assertUserId(userId);
  const docs = await InventoryItem.find({ userId, itemId: { $in: ['iron_sword', 'steel_armor'] } }).lean();
  const catalog = listCombatCatalog();
  const weapons = docs
    .filter((doc) => doc.itemId === 'iron_sword')
    .map((doc) => ({
      itemId: doc.itemId,
      name: 'Iron Sword',
      qty: doc.qty,
      durability: doc.durability,
      maxDurability: doc.maxDurability,
      broken: Boolean(doc.broken),
      power: 12,
      cashPerDamageMinor: 100_000,
    }));
  const armor = docs
    .filter((doc) => doc.itemId === 'steel_armor')
    .map((doc) => ({
      itemId: doc.itemId,
      name: 'Steel Armor',
      qty: doc.qty,
      durability: doc.durability,
      maxDurability: doc.maxDurability,
      broken: Boolean(doc.broken),
      defense: 8,
    }));
  return { weapons, armor, catalog };
}

async function fight(userId, opponent, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  if (typeof opponent !== 'string' || opponent.trim() === '') {
    throw new CombatError('INVALID_OPPONENT', 'An opponent name is required.');
  }

  const weapon = await InventoryItem.findOne({ userId, itemId: 'iron_sword' }).lean();
  if (!weapon || weapon.qty < 1) {
    throw new CombatError('NO_WEAPON', 'You do not have an Iron Sword. Buy one from the Central Marketplace.');
  }
  if (weapon.broken || weapon.durability <= 0) {
    throw new CombatError('BROKEN_WEAPON', 'Your Iron Sword is broken; repair it with !repair iron_sword.');
  }

  const armor = await InventoryItem.findOne({ userId, itemId: 'steel_armor' }).lean();
  const defense = armor && !armor.broken && armor.durability > 0 ? getArmor('steel_armor').defense : 0;

  return runActivity({
    userId,
    activity: 'fight',
    idempotencyKey,
    roll: () => {
      const roll = rollD100(Math.random);
      const damage = Math.max(1, 12 + Math.floor(roll / 2) - defense);
      return {
        opponent: opponent.trim(),
        roll,
        damage,
        prizeMinor: damage * 100_000,
      };
    },
    apply: async (session, doc) => {
      const roll = doc.result;
      const used = await useOnceWithinSession(userId, 'iron_sword', session);
      const credit = await creditWithinSession(userId, roll.prizeMinor, session, {
        action: 'combat.fight',
        idempotencyKey: `${idempotencyKey}:wallet`,
        metadata: { opponent: roll.opponent, damage: roll.damage },
      });
      return {
        opponent: roll.opponent,
        roll: roll.roll,
        damage: roll.damage,
        prizeMinor: roll.prizeMinor,
        durabilityAfter: used.remaining,
        balanceAfterMinor: credit.balanceAfter,
      };
    },
  });
}

module.exports = { CombatError, combatStatus, fight };