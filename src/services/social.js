'use strict';
const economy = require('./economy');

/**
 * Social: gifts use the same transfer as the wallet (no second money path),
 * relationships live on the user doc, and interactions are flavour text the
 * command layer sends with real mention tags.
 */
const INTERACTIONS = {
  hug: ['hugs {to} tight 🤗', 'gives {to} a warm hug 🫂'],
  kiss: ['kisses {to} 😘', 'blows a kiss to {to} 💋'],
  slap: ['slaps {to} across the face 👋', 'slaps {to} — ow! 😖'],
  pat: ['pats {to} on the head 🥺', 'gently pats {to} 🫡'],
  poke: ['pokes {to} 👉', 'pokes {to} repeatedly until noticed 😆'],
};

function interact(kind, fromName, toName, rng = Math.random) {
  const lines = INTERACTIONS[kind];
  if (!lines) throw new Error(`Unknown interaction "${kind}".`);
  const line = lines[Math.floor(rng() * lines.length) % lines.length];
  return `${fromName} ${line.replace('{to}', toName)}`;
}

function gift(from, to, amount) {
  return economy.transfer(from, to, amount);
}

function marry(user, target, now = Date.now()) {
  if (!target || !target.id) throw new Error('Tag who you want to marry (or reply to their message).');
  if (String(target.id) === String(user.id)) throw new Error("You can't marry yourself — bold, but no.");
  if (user.partner) throw new Error(`You're already married to ${user.partner.name}! !divorce first.`);
  user.partner = { id: String(target.id), name: target.name || 'them', since: now };
  user.stats.marriages = (user.stats.marriages || 0) + 1;
  return user.partner;
}

function divorce(user) {
  if (!user.partner) throw new Error("You're not married to anyone.");
  const ex = user.partner;
  user.partner = null;
  return ex;
}

function setBestie(user, target, now = Date.now()) {
  if (!target || !target.id) throw new Error('Tag your bestie (or reply to their message).');
  if (String(target.id) === String(user.id)) throw new Error("You're already your own bestie.");
  user.bestie = { id: String(target.id), name: target.name || 'them', since: now };
  return user.bestie;
}

module.exports = { INTERACTIONS, interact, gift, marry, divorce, setBestie };
