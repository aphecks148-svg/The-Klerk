'use strict';

const { createRegistry } = require('../core/commandRegistry');
const system = require('./system');
const economy = require('./economy');
const inventory = require('./inventory');
const marketplace = require('./marketplace');
const rpg = require('./rpg');
const pets = require('./pets');
const business = require('./business');
const property = require('./property');
const nature = require('./nature');
const gta = require('./gta');
const combat = require('./combat');
const quests = require('./quests');
const casino = require('./casino');
const social = require('./social');
const media = require('./media');

const definitions = [
  ...system,
  ...economy,
  ...inventory,
  ...marketplace,
  ...rpg,
  ...pets,
  ...business,
  ...property,
  ...nature,
  ...gta,
  ...combat,
  ...quests,
  ...casino,
  ...social,
  ...media,
];

/**
 * Build the single command registry used by the WhatsApp gateway and by tests.
 * Registration is fail-fast: a duplicate name, alias, category, or malformed
 * definition throws instead of silently shadowing another command.
 */
function buildCommandRegistry() {
  return createRegistry(definitions);
}

module.exports = {
  definitions,
  buildCommandRegistry,
};