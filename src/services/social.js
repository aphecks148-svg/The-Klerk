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
  cuddle: ['cuddles up with {to} 🥰', 'pulls {to} into a cozy cuddle 💞'],
  highfive: ['high-fives {to} ✋', 'slaps palms with {to} 🙌'],
  dance: ['dances with {to} 💃', 'starts a dance-off with {to} 🕺'],
  flirt: ['flirts with {to} 😏', 'sends {to} a cheeky wink 😉'],
  compliment: ['tells {to} they look amazing today ✨', 'compliments {to}\'s style 👌'],
  roast: ['roasts {to} mercilessly 🔥', 'drops a savage one-liner on {to} 💀'],
  duet: ['sings a duet with {to} 🎤', 'harmonizes with {to} 🎵'],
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
  if (target.partner) throw new Error(`${target.name} is already married to ${target.partner.name}!`);
  user.partner = { id: String(target.id), name: target.name || 'them', since: now };
  target.partner = { id: String(user.id), name: user.name, since: now };
  user.stats = user.stats || {};
  target.stats = target.stats || {};
  user.stats.marriages = (user.stats.marriages || 0) + 1;
  target.stats.marriages = (target.stats.marriages || 0) + 1;
  return user.partner;
}

function divorce(user) {
  if (!user.partner) throw new Error("You're not married to anyone.");
  const exId = String(user.partner.id);
  const exName = user.partner.name;
  const ex = user.partner;
  user.partner = null;
  // Also clear the ex's partner reference if they still point back to this user
  if (ex && ex.partner && String(ex.partner.id) === String(user.id)) {
    ex.partner = null;
  }
  return { id: exId, name: exName };
}

function setBestie(user, target, now = Date.now()) {
  if (!target || !target.id) throw new Error('Tag your bestie (or reply to their message).');
  if (String(target.id) === String(user.id)) throw new Error("You're already your own bestie.");
  user.bestie = { id: String(target.id), name: target.name || 'them', since: now };
  target.bestie = { id: String(user.id), name: user.name, since: now };
  return user.bestie;
}

function setCrush(user, target, now = Date.now()) {
  if (!target || !target.id) throw new Error('Tag who you have a crush on (or reply to their message).');
  if (String(target.id) === String(user.id)) throw new Error("You can't crush on yourself.");
  user.crush = { id: String(target.id), name: target.name || 'them', since: now };
  return user.crush;
}

function removeBestie(user) {
  if (!user.bestie) throw new Error("You don't have a bestie set.");
  const ex = user.bestie;
  user.bestie = null;
  return ex;
}

function compatibility(user, target) {
  if (!target || !target.id) throw new Error('Tag someone to check compatibility with.');
  if (String(target.id) === String(user.id)) return { score: 100, label: 'You are 100% compatible with yourself.' };
  let score = 50;
  if (user.partner && user.partner.id === target.id) score += 30;
  if (user.bestie && user.bestie.id === target.id) score += 20;
  if (user.crush && user.crush.id === target.id) score += 15;
  score = Math.min(100, score);
  let label;
  if (score >= 90) label = 'Soulmates 💍';
  else if (score >= 75) label = 'Perfect match 💞';
  else if (score >= 60) label = 'Great chemistry ✨';
  else if (score >= 40) label = 'Getting along 🙂';
  else if (score >= 25) label = 'Just friends 👫';
  else label = 'Opposites attract ⚡';
  return { score, label };
}

/* ---------- PAIR — matchmaking with love meter ---------- */

function pair(user, target, now = Date.now()) {
  if (!target || !target.id) throw new Error('Tag someone to pair with.');
  if (String(target.id) === String(user.id)) throw new Error("You can't pair with yourself.");
  if (user.pair) throw new Error(`You're already paired with ${user.pair.name}! Use !unpair first.`);
  if (target.pair) throw new Error(`${target.name} is already paired with ${target.pair.name}.`);

  // Love score: base + compatibility bonuses + a dash of fate
  let score = 40;
  if (user.partner && user.partner.id === target.id) score += 30;
  if (user.bestie && user.bestie.id === target.id) score += 20;
  if (user.crush && user.crush.id === target.id) score += 15;
  score += Math.floor(Math.random() * 21) - 10; // -10 to +10 fate
  score = Math.max(5, Math.min(98, score));

  let label;
  if (score >= 90) label = 'Soulmates 💍';
  else if (score >= 75) label = 'Perfect match 💞';
  else if (score >= 60) label = 'Great chemistry ✨';
  else if (score >= 40) label = 'Getting along 🙂';
  else if (score >= 25) label = 'Just friends 👫';
  else label = 'Opposites attract ⚡';

  const userBond = {
    id: String(target.id),
    name: target.name || 'Someone',
    since: now,
    score,
    label,
  };
  const targetBond = {
    id: String(user.id),
    name: user.name || 'Someone',
    since: now,
    score,
    label,
  };

  user.pair = userBond;
  target.pair = targetBond;

  user.stats.pairs = (user.stats.pairs || 0) + 1;
  target.stats.pairs = (target.stats.pairs || 0) + 1;

  return userBond;
}

function unpair(user) {
  if (!user.pair) throw new Error("You're not paired with anyone.");
  const ex = user.pair;
  user.pair = null;
  return ex;
}

/* ---------- PROPOSE — engagement flow ---------- */

function propose(user, target, now = Date.now()) {
  if (!target || !target.id) throw new Error('Tag someone to propose to.');
  if (String(target.id) === String(user.id)) throw new Error("You can't propose to yourself.");
  if (user.partner) throw new Error(`You're already married to ${user.partner.name}!`);
  if (target.partner) throw new Error(`${target.name} is already married!`);
  if (target.pendingProposal && String(target.pendingProposal.from) === String(user.id)) {
    throw new Error(`You already have a pending proposal to ${target.name}.`);
  }
  target.pendingProposal = { from: String(user.id), fromName: user.name, since: now };
  user.stats.proposalsSent = (user.stats.proposalsSent || 0) + 1;
  return { from: user.id, fromName: user.name, to: target.id, toName: target.name };
}

function acceptPropose(targetUser, proposerUser, now = Date.now()) {
  if (!targetUser.pendingProposal) throw new Error("You have no pending proposal to accept.");
  if (String(targetUser.pendingProposal.from) !== String(proposerUser.id)) {
    throw new Error("This proposal isn't from that person.");
  }
  if (targetUser.partner) throw new Error(`You're already married to ${targetUser.partner.name}!`);
  if (proposerUser.partner) throw new Error(`${proposerUser.name} is already married!`);

  const since = now;
  targetUser.partner = { id: String(proposerUser.id), name: proposerUser.name, since };
  proposerUser.partner = { id: String(targetUser.id), name: targetUser.name, since };
  targetUser.pendingProposal = null;
  targetUser.stats.marriages = (targetUser.stats.marriages || 0) + 1;
  proposerUser.stats.marriages = (proposerUser.stats.marriages || 0) + 1;

  return { user: targetUser, partner: proposerUser };
}

function declinePropose(targetUser, proposerId) {
  if (!targetUser.pendingProposal) throw new Error("You have no pending proposal to decline.");
  if (String(targetUser.pendingProposal.from) !== String(proposerId)) {
    throw new Error("There's no proposal from that person.");
  }
  const fromName = targetUser.pendingProposal.fromName;
  targetUser.pendingProposal = null;
  return fromName;
}

module.exports = { INTERACTIONS, interact, gift, marry, divorce, setBestie, setCrush, removeBestie, compatibility, pair, unpair, propose, acceptPropose, declinePropose };
