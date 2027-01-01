'use strict';

const Business = require('../models/Business');
const {
  BUSINESSES,
  listBusinesses,
  MAX_LEVEL,
} = require('../data/businessCatalog');
const {
  AssetError: BusinessError,
  purchaseAsset,
  upgradeAsset,
  ownedAssets,
  collectAsset,
} = require('./assetService');

function listBusinessCatalog() {
  return listBusinesses();
}

function ownedBusinessList(userId) {
  return ownedAssets({ model: Business, catalog: BUSINESSES, userId });
}

function buyBusiness(userId, businessId, options = {}) {
  return purchaseAsset({
    model: Business,
    catalog: BUSINESSES,
    ownerType: 'business',
    userId,
    assetId: businessId,
    ...options,
  });
}

function upgradeBusiness(userId, businessId, options = {}) {
  return upgradeAsset({
    model: Business,
    catalog: BUSINESSES,
    ownerType: 'business',
    userId,
    assetId: businessId,
    ...options,
  });
}

function collectBusiness(userId, businessId, options = {}) {
  return collectAsset({
    model: Business,
    catalog: BUSINESSES,
    ownerType: 'business',
    userId,
    assetId: businessId,
    ...options,
  });
}

module.exports = {
  BusinessError,
  Model: Business,
  MAX_LEVEL,
  listBusinessCatalog,
  ownedBusinessList,
  buyBusiness,
  upgradeBusiness,
  collectBusiness,
};