'use strict';

const { formatMinor } = require('../core/money');
const {
  MAX_LEVEL,
  upgradeCost,
  incomePerHour,
  validateAssetCatalog,
} = require('../core/assetMath');

/**
 * Business Empire catalog. Costs and incomes are integer minor units
 * (100 minor = 1 K-Cash). Every asset caps at level 50. These are service-owned
 * assets: they are not inventory items and not Central Marketplace products.
 */
const BUSINESSES = Object.freeze({
  mine: Object.freeze({
    id: 'mine',
    name: 'Mining Franchise',
    description: 'A quarry concession that pays steady income and scales with equipment.',
    baseCostMinor: 5_000_000,
    costGrowth: 1.30,
    baseIncomePerHourMinor: 60_000,
    incomeGrowth: 1.25,
    maxLevel: MAX_LEVEL,
  }),
  farm: Object.freeze({
    id: 'farm',
    name: 'Agricultural Collective',
    description: 'A shared farm with irrigation, storage, and seasonal scaling.',
    baseCostMinor: 8_000_000,
    costGrowth: 1.32,
    baseIncomePerHourMinor: 90_000,
    incomeGrowth: 1.26,
    maxLevel: MAX_LEVEL,
  }),
  restaurant: Object.freeze({
    id: 'restaurant',
    name: 'Restaurant Group',
    description: 'A hospitality chain earning from food service and branding.',
    baseCostMinor: 12_000_000,
    costGrowth: 1.31,
    baseIncomePerHourMinor: 150_000,
    incomeGrowth: 1.27,
    maxLevel: MAX_LEVEL,
  }),
  factory: Object.freeze({
    id: 'factory',
    name: 'Manufacturing Plant',
    description: 'A production plant with throughput and automation upgrades.',
    baseCostMinor: 20_000_000,
    costGrowth: 1.35,
    baseIncomePerHourMinor: 250_000,
    incomeGrowth: 1.28,
    maxLevel: MAX_LEVEL,
  }),
  logistics: Object.freeze({
    id: 'logistics',
    name: 'Logistics Network',
    description: 'A freight and distribution network with the highest base income.',
    baseCostMinor: 35_000_000,
    costGrowth: 1.38,
    baseIncomePerHourMinor: 500_000,
    incomeGrowth: 1.30,
    maxLevel: MAX_LEVEL,
  }),
});

validateAssetCatalog(BUSINESSES, 'business');

function getBusiness(businessId) {
  if (typeof businessId !== 'string') return null;
  return BUSINESSES[businessId.trim().toLowerCase()] || null;
}

function purchaseCost(businessId) {
  const entry = getBusiness(businessId);
  return entry ? entry.baseCostMinor : null;
}

function upgradeCostFor(businessId, level) {
  const entry = getBusiness(businessId);
  if (!entry) return null;
  return upgradeCost(entry.baseCostMinor, entry.costGrowth, level);
}

function incomePerHourFor(businessId, level) {
  const entry = getBusiness(businessId);
  if (!entry) return null;
  return incomePerHour(entry.baseIncomePerHourMinor, entry.incomeGrowth, level);
}

function listBusinesses() {
  return Object.values(BUSINESSES).map((entry) => ({
    id: entry.id,
    name: entry.name,
    description: entry.description,
    maxLevel: entry.maxLevel,
    baseCostMinor: entry.baseCostMinor,
    baseCost: formatMinor(entry.baseCostMinor),
    purchaseCostMinor: entry.baseCostMinor,
    purchaseCost: formatMinor(entry.baseCostMinor),
    incomePerHourMinorLevel1: entry.baseIncomePerHourMinor,
    incomePerHourLevel1: formatMinor(entry.baseIncomePerHourMinor),
    costGrowth: entry.costGrowth,
    incomeGrowth: entry.incomeGrowth,
  }));
}

module.exports = {
  MAX_LEVEL,
  BUSINESSES,
  BUSINESS_IDS: Object.keys(BUSINESSES),
  getBusiness,
  purchaseCost,
  upgradeCostFor,
  incomePerHourFor,
  listBusinesses,
};