'use strict';

const MAX_LEVEL = 50;
const MAX_MONEY = Number.MAX_SAFE_INTEGER;

class AssetConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AssetConfigError';
    this.code = 'INVALID_ASSET_CONFIG';
  }
}

function assertSafePositiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AssetConfigError(`${label} must be a positive safe integer.`);
  }
  return value;
}

/**
 * Cost to upgrade from `level` to `level + 1`. `level` 0 is the purchase cost
 * (no upgrade yet). Growth is exponential, so late upgrades stay expensive and
 * the ceiling is enforced by callers at MAX_LEVEL.
 */
function upgradeCost(baseCostMinor, costGrowth, level) {
  assertSafePositiveInteger(baseCostMinor, 'baseCostMinor');
  if (typeof costGrowth !== 'number' || !Number.isFinite(costGrowth) || costGrowth <= 1) {
    throw new AssetConfigError('costGrowth must be a finite number greater than 1.');
  }
  if (!Number.isInteger(level) || level < 0 || level >= MAX_LEVEL) {
    throw new AssetConfigError(`Upgrade level must be an integer from 0 to ${MAX_LEVEL - 1}.`);
  }
  const cost = Math.round(baseCostMinor * Math.pow(costGrowth, level));
  if (!Number.isSafeInteger(cost) || cost <= 0 || cost > MAX_MONEY) {
    throw new AssetConfigError('Upgrade cost exceeds the safe money range.');
  }
  return cost;
}

function incomePerHour(baseIncomePerHourMinor, incomeGrowth, level) {
  assertSafePositiveInteger(baseIncomePerHourMinor, 'baseIncomePerHourMinor');
  if (typeof incomeGrowth !== 'number' || !Number.isFinite(incomeGrowth) || incomeGrowth <= 1) {
    throw new AssetConfigError('incomeGrowth must be a finite number greater than 1.');
  }
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
    throw new AssetConfigError(`Asset level must be an integer from 1 to ${MAX_LEVEL}.`);
  }
  const rate = Math.round(baseIncomePerHourMinor * Math.pow(incomeGrowth, level - 1));
  if (!Number.isSafeInteger(rate) || rate <= 0) {
    throw new AssetConfigError('Asset income exceeds the safe money range.');
  }
  return rate;
}

function validateAssetCatalog(catalog, label) {
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
    throw new AssetConfigError(`${label} catalog must be an object.`);
  }
  const ids = new Set();
  for (const [key, entry] of Object.entries(catalog)) {
    if (!entry || typeof entry !== 'object') throw new AssetConfigError(`${label}.${key} must be an object.`);
    if (entry.id !== key) throw new AssetConfigError(`${label} key ${key} does not match id ${entry.id}.`);
    if (!/^[a-z][a-z0-9_]*$/.test(key)) throw new AssetConfigError(`${label} id "${key}" has an invalid format.`);
    if (ids.has(key)) throw new AssetConfigError(`${label} duplicate id "${key}".`);
    ids.add(key);
    if (typeof entry.name !== 'string' || entry.name.trim() === '') throw new AssetConfigError(`${label}.${key}.name is required.`);
    if (typeof entry.description !== 'string' || entry.description.trim() === '') throw new AssetConfigError(`${label}.${key}.description is required.`);
    if (entry.maxLevel !== MAX_LEVEL) {
      throw new AssetConfigError(`${label}.${key}.maxLevel must be ${MAX_LEVEL}.`);
    }
    upgradeCost(entry.baseCostMinor, entry.costGrowth, MAX_LEVEL - 1);
    incomePerHour(entry.baseIncomePerHourMinor, entry.incomeGrowth, MAX_LEVEL);
  }
  return true;
}

module.exports = {
  MAX_LEVEL,
  MAX_MONEY,
  AssetConfigError,
  upgradeCost,
  incomePerHour,
  validateAssetCatalog,
};