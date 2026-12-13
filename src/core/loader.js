'use strict';
const fs = require('fs');
const path = require('path');

/**
 * Auto-discovers commands from a folder (recursive). Every file exports one
 * command object or an array of them:
 *
 *   module.exports = [{ name:'ping', category:'System', description:'...', execute(ctx){} }]
 *
 *   { name, aliases?, category?, description?, usage?, permission?, cooldown?, execute }
 *
 * Duplicate names/aliases are a hard error at boot — failing loudly on a typo
 * beats two commands silently fighting over the same trigger.
 */
function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function normalize(mod, file) {
  const list = Array.isArray(mod) ? mod : [mod];
  return list.map((cmd) => {
    if (!cmd || typeof cmd.name !== 'string' || !cmd.name.trim()) {
      throw new Error(`[loader] ${file}: command missing a name`);
    }
    if (typeof cmd.execute !== 'function') {
      throw new Error(`[loader] ${file}: command "${cmd.name}" missing execute(ctx)`);
    }
    return {
      ...cmd,
      name: cmd.name.trim().toLowerCase(),
      aliases: (cmd.aliases || []).map((a) => String(a).trim().toLowerCase()).filter(Boolean),
      category: cmd.category || 'General',
      description: cmd.description || '',
      usage: cmd.usage || '',
      permission: cmd.permission || 'all',
      cooldown: Number(cmd.cooldown || 0),
    };
  });
}

function loadCommands(dir) {
  dir = path.resolve(dir); // require() needs an absolute (or ./-prefixed) path
  const byName = new Map(); // every trigger (name + aliases) -> command
  const list = [];          // canonical commands only (for help)
  for (const file of collectFiles(dir)) {
    // eslint-disable-next-line global-require, import/no-dynamic-require
    const commands = normalize(require(file), file);
    for (const cmd of commands) {
      for (const trigger of [cmd.name, ...cmd.aliases]) {
        if (byName.has(trigger)) {
          throw new Error(`[loader] duplicate command/alias "${trigger}" (in ${file}, already from "${byName.get(trigger).name}")`);
        }
        byName.set(trigger, cmd);
      }
      list.push(cmd);
    }
  }
  list.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  return { byName, list };
}

module.exports = { loadCommands };
