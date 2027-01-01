'use strict';

const { RANKS, canAccess } = require('./permissions');

const CATEGORIES = Object.freeze([
  { id: 'economy', name: 'Economy & Banking', description: 'Wallet, bank, transfers, and daily rewards.' },
  { id: 'rpg', name: 'RPG & Progression', description: 'Level, XP, prestige, and player progression.' },
  { id: 'pets', name: 'Pets & Companions', description: 'Companions, care, and pet progression.' },
  { id: 'nature', name: 'Nature & Resources', description: 'Mining, gathering, and nature resources.' },
  { id: 'gta', name: 'GTA & Vehicles', description: 'Vehicles, fuel, and GTA actions.' },
  { id: 'combat', name: 'Combat & Equipment', description: 'Combat, weapons, armor, and durability.' },
  { id: 'quests', name: 'Quests & Missions', description: 'Quests, missions, and rewards.' },
  { id: 'marketplace', name: 'Central Marketplace', description: 'The one central product registry and checkout.' },
  { id: 'inventory', name: 'Inventory & Crafting', description: 'Inventory, items, use, repair, and crafting.' },
  { id: 'business', name: 'Business Empire', description: 'Business ownership, income, and upgrades.' },
  { id: 'property', name: 'Properties & Real Estate', description: 'Property ownership, rent, and upgrades.' },
  { id: 'casino', name: 'Casino & Games', description: 'Casino games and controlled gambling.' },
  { id: 'social', name: 'Social & Community', description: 'Social actions, groups, and community features.' },
  { id: 'media', name: 'AI, Media & Utilities', description: 'AI, media, and utility actions.' },
  { id: 'system', name: 'Group, Admin & System', description: 'Utility, help, admin, and system commands.' },
]);

if (CATEGORIES.length !== 15) throw new Error('Exactly 15 command categories are required.');

const CATEGORY_BY_ID = new Map(CATEGORIES.map((category) => [category.id, category]));
const CATEGORY_IDS = new Set(CATEGORIES.map((category) => category.id));
const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

class CommandRegistry {
  constructor() {
    this.commands = new Map();
    this.aliases = new Map();
    this.counts = new Map(CATEGORIES.map((category) => [category.id, 0]));
  }

  register(definition) {
    if (!definition || typeof definition !== 'object') {
      throw new TypeError('Command definition must be an object.');
    }

    const name = typeof definition.name === 'string' ? definition.name.trim().toLowerCase() : '';
    if (!NAME_PATTERN.test(name)) throw new Error(`Invalid command name: ${definition.name}`);
    if (this.commands.has(name)) throw new Error(`Duplicate command: ${name}`);

    const rawAliases = definition.aliases || [];
    if (!Array.isArray(rawAliases)) throw new Error(`Command ${name} aliases must be an array`);
    const aliases = rawAliases.map((alias) => String(alias).trim().toLowerCase());
    if (aliases.some((alias) => !NAME_PATTERN.test(alias))) {
      throw new Error(`Command ${name} has an invalid alias`);
    }
    if (aliases.includes(name)) throw new Error(`Alias cannot duplicate command name: ${name}`);
    for (const alias of aliases) {
      if (this.commands.has(alias) || this.aliases.has(alias)) throw new Error(`Duplicate alias: ${alias}`);
    }

    if (!CATEGORY_IDS.has(definition.category)) {
      throw new Error(`Unknown category for ${name}: ${definition.category}`);
    }
    if (!Object.prototype.hasOwnProperty.call(RANKS, definition.permission)) {
      throw new Error(`Invalid permission for ${name}: ${definition.permission}`);
    }
    if (!Number.isSafeInteger(definition.cooldownMs) || definition.cooldownMs < 0) {
      throw new Error(`Invalid cooldown for ${name}`);
    }
    if (typeof definition.handler !== 'function') throw new Error(`Command ${name} must have a handler function`);
    if (typeof definition.description !== 'string' || definition.description.length === 0) {
      throw new Error(`Command ${name} must have a description`);
    }
    if (typeof definition.usage !== 'string' || definition.usage.length === 0) {
      throw new Error(`Command ${name} must have a usage string`);
    }

    const record = Object.freeze({
      ...definition,
      name,
      aliases: Object.freeze([...aliases]),
      category: definition.category,
      permission: definition.permission,
      cooldownMs: definition.cooldownMs,
    });

    this.commands.set(name, record);
    for (const alias of aliases) this.aliases.set(alias, record);
    this.counts.set(definition.category, this.counts.get(definition.category) + 1);
    return record;
  }

  resolve(input) {
    if (typeof input !== 'string') return null;
    const key = input.trim().toLowerCase();
    return this.commands.get(key) || this.aliases.get(key) || null;
  }

  get(name) {
    return this.resolve(name);
  }

  list() {
    return [...this.commands.values()];
  }

  byCategory(categoryId) {
    if (!CATEGORY_IDS.has(categoryId)) return [];
    return this.list().filter((command) => command.category === categoryId);
  }

  categories() {
    return CATEGORIES.map((category) => ({
      ...category,
      commandCount: this.counts.get(category.id) || 0,
      commands: this.byCategory(category.id).map((command) => command.name),
    }));
  }

  assertValid() {
    if (CATEGORIES.length !== 15) throw new Error('The registry must have exactly 15 categories');
    if (CATEGORY_BY_ID.size !== 15) throw new Error('Category IDs must be unique');
    for (const command of this.commands.values()) {
      if (!CATEGORY_IDS.has(command.category)) throw new Error(`Command ${command.name} has an invalid category`);
      if (!Object.prototype.hasOwnProperty.call(RANKS, command.permission)) {
        throw new Error(`Command ${command.name} has an invalid permission`);
      }
      if (!Number.isSafeInteger(command.cooldownMs) || command.cooldownMs < 0) {
        throw new Error(`Command ${command.name} has an invalid cooldown`);
      }
      if (typeof command.handler !== 'function') throw new Error(`Command ${command.name} has no handler`);
      if (!canAccess(command.permission, command.permission)) {
        throw new Error(`Command ${command.name} has an invalid permission`);
      }
    }
    return true;
  }
}

function createRegistry(definitions = []) {
  const registry = new CommandRegistry();
  for (const definition of definitions) registry.register(definition);
  registry.assertValid();
  return registry;
}

module.exports = { CATEGORIES, CommandRegistry, createRegistry, CATEGORY_BY_ID };