'use strict';

const { createRegistry } = require('../core/commandRegistry');
const system = require('./system');
const economy = require('./economy');
const inventory = require('./inventory');
const marketplace = require('./marketplace');
const rpg = require('./rpg');

const definitions = [...system, ...economy, ...inventory, ...marketplace, ...rpg];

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