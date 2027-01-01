'use strict';

const { formatMinor } = require('../core/money');
const {
  MAX_LEVEL,
  upgradeCost,
  incomePerHour,
  validateAssetCatalog,
} = require('../core/assetMath');

/**
 * Properties & Real Estate catalog. Costs and incomes are integer minor units
 * (100 minor = 1 K-Cash). Every property caps at level 50. These are
 * service-owned assets: they are not inventory items and not Marketplace products.
 */
const PROPERTIES = Object.freeze({
  land: Object.freeze({
    id: 'land',
    name: 'Land Parcel',
    description: 'Raw developable land with a low entry cost and steady acreage income.',
    baseCostMinor: 6_000_000,
    costGrowth: 1.30,
    baseIncomePerHourMinor: 40_000,
    incomeGrowth: 1.22,
    maxLevel: MAX_LEVEL,
  }),
  apartment: Object.freeze({
    id: 'apartment',
    name: 'Apartment Building',
    description: 'A residential building with units, maintenance, and rent scaling.',
    baseCostMinor: 15_000_000,
    costGrowth: 1.33,
    baseIncomePerHourMinor: 120_000,
    incomeGrowth: 1.26,
    maxLevel: MAX_LEVEL,
  }),
  house: Object.freeze({
    id: 'house',
    name: 'House Portfolio',
    description: 'A portfolio of houses earning rent and appreciating through upgrades.',
    baseCostMinor: 25_000_000,
    costGrowth: 1.36,
    baseIncomePerHourMinor: 220_000,
    incomeGrowth: 1.28,
    maxLevel: MAX_LEVEL,
  }),
  commercial: Object.freeze({
    id: 'commercial',
    name: 'Commercial Tower',
    description: 'A prime commercial tower with the highest property income.',
    baseCostMinor: 60_000_000,
    costGrowth: 1.45,
    baseIncomePerHourMinor: 700_000,
    incomeGrowth: 1.32,
    maxLevel: MAX_LEVEL,
  }),
});

validateAssetCatalog(PROPERTIES, 'property');

function getProperty(propertyId) {
  if (typeof propertyId !== 'string') return null;
  return PROPERTIES[propertyId.trim().toLowerCase()] || null;
}

function purchaseCost(propertyId) {
  const entry = getProperty(propertyId);
  return entry ? entry.baseCostMinor : null;
}

function upgradeCostFor(propertyId, level) {
  const entry = getProperty(propertyId);
  if (!entry) return null;
  return upgradeCost(entry.baseCostMinor, entry.costGrowth, level);
}

function incomePerHourFor(propertyId, level) {
  const entry = getProperty(propertyId);
  if (!entry) return null;
  return incomePerHour(entry.baseIncomePerHourMinor, entry.incomeGrowth, level);
}

function listProperties() {
  return Object.values(PROPERTIES).map((entry) => ({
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
  PROPERTIES,
  PROPERTY_IDS: Object.keys(PROPERTIES),
  getProperty,
  purchaseCost,
  upgradeCostFor,
  incomePerHourFor,
  listProperties,
};