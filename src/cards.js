'use strict';
const economy = require('./services/economy');
const pets = require('./services/pets');
const { skillLevel } = economy;

/**
 * Canvas cards (profile / pet). @napi-rs/canvas ships prebuilt binaries, so
 * no native build step. The require is lazy and optional: if canvas is not
 * installed, available() is false and commands fall back to text cards —
 * the bot never dies over a picture.
 */
let canvasLib = null;
let canvasTried = false;
function lib() {
  if (!canvasTried) {
    canvasTried = true;
    try { canvasLib = require('@napi-rs/canvas'); } catch { canvasLib = null; }
  }
  return canvasLib;
}
function available() { return !!lib(); }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, frac, fill) {
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fill;
  const fw = Math.max(h, Math.min(w, w * Math.max(0, Math.min(1, frac))));
  roundRect(ctx, x, y, fw, h, h / 2); ctx.fill();
}

function background(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#171a2e');
  g.addColorStop(0.55, '#232946');
  g.addColorStop(1, '#3d2c5f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,200,80,0.9)';
  ctx.fillRect(0, 0, w, 6);
}

function text(ctx, str, x, y, size, color = '#f5f5f5', weight = '700') {
  ctx.font = `${weight} ${size}px sans-serif`;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function renderProfile(user) {
  const c = lib();
  if (!c) return null;
  const W = 900; const H = 460;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H);

  text(ctx, String(user.name || 'Player').slice(0, 28), 48, 92, 46, '#ffd166');
  text(ctx, `LEVEL ${user.level || 1}`, 48, 140, 28, '#8ecae6');

  const cur = (user.xp || 0) - economy.xpThreshold(user.level || 1);
  const next = Math.max(1, economy.xpThreshold((user.level || 1) + 1) - economy.xpThreshold(user.level || 1));
  bar(ctx, 48, 162, 420, 22, cur / next, '#8ecae6');
  text(ctx, `${cur.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} XP`, 48, 212, 22, '#cfd8ff', '400');

  const rows = [
    ['💵 Cash', `$${(user.money || 0).toLocaleString('en-US')}`],
    ['🏦 Bank', `$${(user.bank || 0).toLocaleString('en-US')}`],
    ['💎 Gems', `${user.gems || 0}`],
    ['❤️ HP', `${Math.floor(user.hp || 0)} / ${economy.maxHp(user)}`],
    ['⚡ Energy', `${Math.floor(user.energy || 0)} / 100`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 262 + i * 38;
    text(ctx, label, 48, y, 26, '#cfd8ff', '400');
    text(ctx, value, 430, y, 26, '#ffffff');
  });

  const skills = ['hunt', 'fish', 'mine', 'farm', 'gta', 'rpg'];
  text(ctx, 'SKILLS', 540, 92, 26, '#8ecae6');
  skills.forEach((s, i) => {
    const y = 132 + i * 40;
    text(ctx, `${s.toUpperCase()} Lv.${skillLevel((user.skills || {})[s] || 0)}`, 540, y, 24, '#f5f5f5', '400');
  });

  return canvas.toBuffer('image/png');
}

function renderPet(user) {
  const c = lib();
  if (!c) return null;
  const pet = pets.activePet(user);
  if (!pet) return null;
  const sp = pets.SPECIES[pet.species] || pets.SPECIES.cat;
  const st = pets.petStats(pet);
  const W = 900; const H = 460;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H);

  ctx.font = '170px sans-serif';
  ctx.fillText(sp.emoji, 60, 300);
  text(ctx, pet.name, 340, 110, 52, '#ffd166');
  const costumeBit = pet.costume && pets.PET_ITEMS[pet.costume] ? ` • ${pets.PET_ITEMS[pet.costume].emoji} ${pet.costume}` : '';
  const sickBit = pet.sick ? ' • 🤒 SICK' : '';
  text(ctx, `${sp.label} • ${sp.tier} • Lv.${pet.level} • ${pet.trait || ''}${costumeBit}${sickBit}`, 340, 162, 28, '#8ecae6');

  const stats = [
    ['HP', `${st.maxHp}`, st.maxHp / 150, '#ef476f'],
    ['ATK', `${st.atk}`, st.atk / 40, '#ffd166'],
    ['DEF', `${st.def}`, st.def / 25, '#06d6a0'],
    ['Hunger', `${pet.hunger || 0}/100`, (pet.hunger || 0) / 100, '#f78c6b'],
    ['Bond', `${pet.bond || 0}`, Math.min(1, (pet.bond || 0) / 50), '#c77dff'],
  ];
  stats.forEach(([label, value, frac, color], i) => {
    const y = 210 + i * 44;
    text(ctx, label, 340, y + 20, 24, '#cfd8ff', '400');
    bar(ctx, 470, y, 220, 20, frac, color);
    text(ctx, value, 710, y + 20, 24, '#ffffff');
  });
  text(ctx, `Battles ${pet.battles || 0} • Wins ${pet.wins || 0}`, 340, 432, 24, '#cfd8ff', '400');
  return canvas.toBuffer('image/png');
}

module.exports = { available, renderProfile, renderPet };
