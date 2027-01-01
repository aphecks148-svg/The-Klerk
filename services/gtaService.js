'use strict';

const { getVehicleRate, MAX_MILES, fuelNeededFor } = require('../data/gtacatalog');
const { runActivity, rollWeighted } = require('../core/gameplayEngine');
const { spendFuelWithinSession } = require('./inventoryService');
const { creditWithinSession } = require('./economyService');
const InventoryItem = require('../models/InventoryItem');
const { getItem } = require('../data/itemCatalog');

class GtaError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GtaError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new GtaError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new GtaError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

function assertMiles(miles) {
  if (!Number.isSafeInteger(miles) || miles < 1 || miles > MAX_MILES) {
    throw new GtaError('INVALID_MILES', `Miles must be a whole number from 1 to ${MAX_MILES}.`);
  }
}

async function garage(userId) {
  assertUserId(userId);
  const docs = await InventoryItem.find({ userId }).sort({ itemId: 1 }).lean();
  return docs
    .filter((doc) => getItem(doc.itemId) && getItem(doc.itemId).storage === 'vehicle')
    .map((doc) => {
      const rate = getVehicleRate(doc.itemId);
      const item = getItem(doc.itemId);
      return {
        itemId: doc.itemId,
        name: rate ? rate.name : item.name,
        fuel: doc.fuel,
        maxFuel: item.maxFuel,
        durability: doc.durability,
        maxDurability: item.maxDurability,
        fuelPerMile: rate ? rate.fuelPerMile : null,
        cashPerMileMinor: rate ? rate.cashPerMileMinor : null,
      };
    });
}

async function driveVehicle(userId, vehicleId, miles, idempotencyKey, now = new Date()) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  assertMiles(miles);
  const rate = getVehicleRate(vehicleId);
  if (!rate) throw new GtaError('INVALID_VEHICLE', `Unknown vehicle "${vehicleId}".`);
  const fuelNeeded = fuelNeededFor(vehicleId, miles);
  if (fuelNeeded == null || fuelNeeded < 1) throw new GtaError('INVALID_MILES', 'That drive needs no fuel.');

  return runActivity({
    userId,
    activity: `drive.${rate.itemId}`,
    idempotencyKey,
    roll: () => ({
      vehicleId: rate.itemId,
      miles,
      fuelNeeded,
      earnedMinor: miles * rate.cashPerMileMinor,
    }),
    apply: async (session, doc) => {
      const roll = doc.result;
      const fuel = await spendFuelWithinSession(userId, rate.itemId, roll.fuelNeeded, session);
      const credit = await creditWithinSession(userId, roll.earnedMinor, session, {
        action: 'gta.drive',
        idempotencyKey: `${idempotencyKey}:wallet`,
        metadata: { vehicleId: rate.itemId, miles, fuelNeeded: roll.fuelNeeded },
      });
      return {
        fuelAfter: fuel.fuel,
        earnedMinor: roll.earnedMinor,
        balanceAfterMinor: credit.balanceAfter,
      };
    },
  });
}

async function race(userId, vehicleId, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const rate = getVehicleRate(vehicleId);
  if (!rate) throw new GtaError('INVALID_VEHICLE', `Unknown vehicle "${vehicleId}".`);

  return runActivity({
    userId,
    activity: `race.${rate.itemId}`,
    idempotencyKey,
    roll: () => ({
      vehicleId: rate.itemId,
      prizeMinor: rollWeighted(
        Math.random,
        rate.prizes.map((prize) => ({ weight: prize.weight, value: prize.prizeMinor })),
      ),
    }),
    apply: async (session, doc) => {
      const roll = doc.result;
      const fuel = await spendFuelWithinSession(userId, rate.itemId, rate.raceFuelCost, session);
      const credit = await creditWithinSession(userId, roll.prizeMinor, session, {
        action: 'gta.race',
        idempotencyKey: `${idempotencyKey}:wallet`,
        metadata: { vehicleId: rate.itemId },
      });
      return {
        prizeMinor: roll.prizeMinor,
        fuelAfter: fuel.fuel,
        balanceAfterMinor: credit.balanceAfter,
      };
    },
  });
}

module.exports = { GtaError, garage, driveVehicle, race };