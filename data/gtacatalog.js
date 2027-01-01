'use strict';

/**
 * GTA & Vehicles rates. Vehicles are inventory items with fuel/durability from
 * the item catalog. Driving consumes fuel and pays cash per mile; a race costs
 * a little fuel and pays a weighted prize. One roll per race.
 */
const VEHICLES = Object.freeze({
  badged_car: Object.freeze({
    itemId: 'badged_car',
    name: 'Badged Car',
    fuelPerMile: 0.5,
    cashPerMileMinor: 20_000, // 200 K-Cash per mile
    raceFuelCost: 1,
    prizes: [
      { weight: 60, prizeMinor: 100_000 },
      { weight: 30, prizeMinor: 500_000 },
      { weight: 10, prizeMinor: 2_000_000 },
    ],
  }),
  hyperbike: Object.freeze({
    itemId: 'hyperbike',
    name: 'Hyperbike',
    fuelPerMile: 0.25,
    cashPerMileMinor: 10_000, // 100 K-Cash per mile
    raceFuelCost: 1,
    prizes: [
      { weight: 55, prizeMinor: 100_000 },
      { weight: 30, prizeMinor: 750_000 },
      { weight: 15, prizeMinor: 3_000_000 },
    ],
  }),
});

const MAX_MILES = 10_000;

function getVehicleRate(vehicleId) {
  if (typeof vehicleId !== 'string') return null;
  return VEHICLES[vehicleId.trim().toLowerCase()] || null;
}

function fuelNeededFor(vehicleId, miles) {
  const entry = getVehicleRate(vehicleId);
  if (!entry) return null;
  return Math.ceil(miles * entry.fuelPerMile);
}

function listVehicles() {
  return Object.values(VEHICLES).map((entry) => ({
    itemId: entry.itemId,
    name: entry.name,
    fuelPerMile: entry.fuelPerMile,
    cashPerMileMinor: entry.cashPerMileMinor,
    raceFuelCost: entry.raceFuelCost,
    prizes: entry.prizes.map((prize) => ({ weight: prize.weight, prizeMinor: prize.prizeMinor })),
  }));
}

module.exports = { VEHICLES, VEHICLE_IDS: Object.keys(VEHICLES), MAX_MILES, getVehicleRate, fuelNeededFor, listVehicles };