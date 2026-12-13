'use strict';
/**
 * Command parser: "!bank deposit 500" -> { name:'bank', args:['deposit','500'], rawArgs:'deposit 500' }
 * Pure function — no api, no state — so it is trivially testable.
 */
function parseCommand(body, prefix) {
  if (typeof body !== 'string' || !prefix) return null;
  if (!body.startsWith(prefix)) return null;
  const rest = body.slice(prefix.length).trim();
  if (!rest) return null;
  const sp = rest.search(/\s/);
  const name = (sp === -1 ? rest : rest.slice(0, sp)).toLowerCase();
  const rawArgs = sp === -1 ? '' : rest.slice(sp).trim();
  const args = rawArgs ? rawArgs.split(/\s+/).filter(Boolean) : [];
  return { name, args, rawArgs };
}

module.exports = { parseCommand };
