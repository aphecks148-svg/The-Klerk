'use strict';

const { formatMinor } = require('../core/money');

/**
 * Combat & Equipment. Iron Sword is the only weapon in the item catalog and
 * Steel Armor is the only armor; both are durable inventory items whose
 * durability is consumed by fights. Prize scales with rolled damage.
 */
const WEAPONS = Object.freeze({
  iron_sword: Object.freeze({
    itemId: 'iron_sword',
    name: 'Iron Sword',
    power: 12,
    cashPerDamageMinor: 100_000, // 1,000 K-Cash per damage point
  }),
});

const ARMOR = Object.freeze({
  steel_armor: Object.freeze({
    itemId: 'steel_armor',
    name: 'Steel Armor',
    defense: 8,
  }),
});

function getWeapon(weaponId) {
  if (typeof weaponId !== 'string') return null;
  return WEAPONS[weaponId.trim().toLowerCase()] || null;
}

function getArmor(armorId) {
  if (typeof armorId !== 'string') return null;
  return ARMOR[armorId.trim().toLowerCase()] || null;
}

function listCombatCatalog() {
  return {
    weapons: Object.values(WEAPONS).map((entry) => ({
      itemId: entry.itemId,
      name: entry.name,
      power: entry.power,
      cashPerDamageMinor: entry.cashPerDamageMinor,
      cashPerDamage: formatMinor(entry.cashPerDamageMinor),
    })),
    armor: Object.values(ARMOR).map((entry) => ({
      itemId: entry.itemId,
      name: entry.name,
      defense: entry.defense,
    })),
  };
}

module.exports = { WEAPONS, ARMOR, WEAPON_IDS: Object.keys(WEAPONS), ARMOR_IDS: Object.keys(ARMOR), getWeapon, getArmor, listCombatCatalog };