'use strict';

const Property = require('../models/Property');
const {
  PROPERTIES,
  listProperties,
  MAX_LEVEL,
} = require('../data/propertyCatalog');
const {
  AssetError,
  purchaseAsset,
  upgradeAsset,
  ownedAssets,
  collectAsset,
} = require('./assetService');

function listPropertyCatalog() {
  return listProperties();
}

function ownedPropertyList(userId) {
  return ownedAssets({ model: Property, catalog: PROPERTIES, userId });
}

function buyProperty(userId, propertyId, options = {}) {
  return purchaseAsset({
    model: Property,
    catalog: PROPERTIES,
    ownerType: 'property',
    userId,
    assetId: propertyId,
    ...options,
  });
}

function upgradeProperty(userId, propertyId, options = {}) {
  return upgradeAsset({
    model: Property,
    catalog: PROPERTIES,
    ownerType: 'property',
    userId,
    assetId: propertyId,
    ...options,
  });
}

function collectProperty(userId, propertyId, options = {}) {
  return collectAsset({
    model: Property,
    catalog: PROPERTIES,
    ownerType: 'property',
    userId,
    assetId: propertyId,
    ...options,
  });
}

module.exports = {
  PropertyError: AssetError,
  Model: Property,
  MAX_LEVEL,
  listPropertyCatalog,
  ownedPropertyList,
  buyProperty,
  upgradeProperty,
  collectProperty,
};