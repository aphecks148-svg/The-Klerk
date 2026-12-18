'use strict';
const economy = require('./services/economy');
const pets = require('./services/pets');
const { skillLevel } = economy;

/**
 * Canvas cards (profile / pet / economy). @napi-rs/canvas ships prebuilt
 * binaries, so no native build step. The require is lazy and optional: if
 * canvas is not installed, available() is false and commands fall back to
 * text cards — the bot never dies over a picture.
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

/** Glow + rounded panel behind a block of text. */
function panel(ctx, x, y, w, h, r = 16, fill = 'rgba(255,255,255,0.06)', stroke = 'rgba(255,255,255,0.12)') {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 6;
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

function bar(ctx, x, y, w, h, frac, fill) {
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, fill); g.addColorStop(1, '#ffffff');
  const fw = Math.max(h, Math.min(w, w * Math.max(0, Math.min(1, frac))));
  roundRect(ctx, x, y, fw, h, h / 2);
  ctx.fillStyle = g; ctx.fill();
}

/** Wealth tier color + savage header based on net worth. */
function tierOf(total) {
  if (total <= 0) return { label: 'BROKE AS A JOKE', color: '#ef476f', emoji: '💸' };
  if (total < 5000) return { label: 'PAYCHECK TO PAYCHECK', color: '#f78c6b', emoji: '🫠' };
  if (total < 50000) return { label: 'GETTING THERE', color: '#ffd166', emoji: '🤑' };
  if (total < 250000) return { label: 'BALLIN\' OUT OF CONTROL', color: '#06d6a0', emoji: '💰' };
  if (total < 1000000) return { label: 'WALKING ATM', color: '#8ecae6', emoji: '🏦' };
  return { label: 'LEGENDARY BILLIONAIRE', color: '#c77dff', emoji: '👑' };
}

function savageFooter(total) {
  const f = [
    'Your bank account is calling… and it just hung up on itself.',
    'Touch grass. Then touch some money.',
    'If your wallet could talk, it would file a missing-persons report.',
    'Money talks. Yours just whispers.',
    'Rich in vibes. Poor in everything else.',
    'Your net worth has more zeros than your last math test.',
    'Broke but make it aesthetic.',
    'Would not survive a single impulse buy.',
    'Financially speaking, you are a ghost town.',
    'That moment when your bank balance has more digits than your IQ.',
  ];
  return f[Math.floor(Math.abs(total) * 0.000001) % f.length] || f[0];
}

function headerTint(total) {
  const g = lib().createLinearGradient ? null : null;
  return null;
}

function background(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0f1120');
  g.addColorStop(0.45, '#1b2038');
  g.addColorStop(1, '#2d1f4d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,209,102,0.12)';
  ctx.fillRect(0, 0, w, 5);
  ctx.fillStyle = 'rgba(142,206,230,0.10)';
  ctx.fillRect(0, h - 5, w, 5);
}

function text(ctx, str, x, y, size, color = '#f5f5f5', weight = '700', font = 'sans-serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function measureText(ctx, str, size, weight = '700') {
  ctx.font = `${weight} ${size}px sans-serif`;
  return ctx.measureText(str).width;
}

/* ====================== PROFILE CARD ====================== */

function renderProfile(user) {
  const c = lib();
  if (!c) return null;
  const W = 900; const H = 460;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H);

  const total = (user.money || 0) + (user.bank || 0);
  const t = tierOf(total);
  text(ctx, `${t.emoji}  ${t.label}  ${t.emoji}`, 48, 72, 42, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 26), 48, 122, 52, '#ffd166');
  text(ctx, `LEVEL ${user.level || 1}`, 48, 162, 28, '#8ecae6');

  const cur = (user.xp || 0) - economy.xpThreshold(user.level || 1);
  const next = Math.max(1, economy.xpThreshold((user.level || 1) + 1) - economy.xpThreshold(user.level || 1));
  bar(ctx, 48, 184, 420, 24, cur / next, '#8ecae6');
  text(ctx, `${cur.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} XP`, 48, 230, 22, '#cfd8ff', '400');

  const rows = [
    ['💵 Cash', `$${(user.money || 0).toLocaleString('en-US')}`],
    ['🏦 Bank', `$${(user.bank || 0).toLocaleString('en-US')}`],
    ['💎 Gems', `${user.gems || 0}`],
    ['❤️ HP', `${Math.floor(user.hp || 0)} / ${economy.maxHp(user)}`],
    ['⚡ Energy', `${Math.floor(user.energy || 0)} / 100`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 270 + i * 40;
    text(ctx, label, 48, y, 26, '#cfd8ff', '400');
    text(ctx, value, 430, y, 26, '#ffffff');
  });

  const skills = ['hunt', 'fish', 'mine', 'farm', 'gta', 'rpg'];
  text(ctx, 'SKILLS', 520, 92, 26, '#8ecae6');
  skills.forEach((s, i) => {
    const y = 132 + i * 40;
    text(ctx, `${s.toUpperCase()} Lv.${skillLevel((user.skills || {})[s] || 0)}`, 520, y, 24, '#f5f5f5', '400');
  });

  return canvas.toBuffer('image/png');
}

/* ====================== PET CARD ====================== */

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

  ctx.font = '190px sans-serif';
  ctx.fillText(sp.emoji, 40, 310);
  text(ctx, pet.name, 320, 108, 56, '#ffd166');
  const costumeBit = pet.costume && pets.PET_ITEMS[pet.costume] ? ` • ${pets.PET_ITEMS[pet.costume].emoji} ${pet.costume}` : '';
  const sickBit = pet.sick ? ' • 🤒 SICK' : '';
  text(ctx, `${sp.label} • ${sp.tier} • Lv.${pet.level} • ${pet.trait || ''}${costumeBit}${sickBit}`, 320, 166, 28, '#8ecae6');

  const stats = [
    ['HP', `${st.maxHp}`, st.maxHp / 150, '#ef476f'],
    ['ATK', `${st.atk}`, st.atk / 40, '#ffd166'],
    ['DEF', `${st.def}`, st.def / 25, '#06d6a0'],
    ['Hunger', `${pet.hunger || 0}/100`, (pet.hunger || 0) / 100, '#f78c6b'],
    ['Bond', `${pet.bond || 0}`, Math.min(1, (pet.bond || 0) / 50), '#c77dff'],
  ];
  stats.forEach(([label, value, frac, color], i) => {
    const y = 206 + i * 44;
    text(ctx, label, 320, y + 20, 24, '#cfd8ff', '400');
    bar(ctx, 460, y, 240, 22, frac, color);
    text(ctx, value, 720, y + 20, 24, '#ffffff');
  });
  text(ctx, `Battles ${pet.battles || 0} • Wins ${pet.wins || 0}`, 320, 430, 24, '#cfd8ff', '400');
  return canvas.toBuffer('image/png');
}

/* ====================== BALANCE CARD (ECONOMY) ====================== */

function renderBalance(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H);

  const money = user.money || 0;
  const bank = user.bank || 0;
  const gems = user.gems || 0;
  const total = money + bank;
  const t = tierOf(total);

  /* Savage header banner */
  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', t.color);
  text(ctx, `${t.emoji}  ${t.label}  ${t.emoji}`, 72, 86, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  /* Money grid */
  const gx = 72; const gw = W - 144; const gh = 150;
  panel(ctx, gx, 182, gw, gh, 20);
  const colW = gw / 3;
  const moneyItems = [
    [`💵 WALLET`, `$${money.toLocaleString('en-US')}`, '#ffd166'],
    [`🏦 BANK`, `$${bank.toLocaleString('en-US')}`, '#8ecae6'],
    [`💎 GEMS`, `${gems}`, '#c77dff'],
  ];
  moneyItems.forEach(([label, value, color], i) => {
    const x = gx + i * colW + 16;
    text(ctx, label, x, 228, 22, '#cfd8ff', '400');
    text(ctx, value, x, 266, 32, color);
  });
  /* Divider lines */
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(gx + i * colW, 198); ctx.lineTo(gx + i * colW, 318); ctx.stroke();
  }

  /* Net worth bar */
  text(ctx, 'TOTAL CASH ON HAND', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, t.color);
  text(ctx, `$${total.toLocaleString('en-US')}`, gx, 412, 30, '#ffffff');

  /* XP / Level */
  const cur = (user.xp || 0) - economy.xpThreshold(user.level || 1);
  const next = Math.max(1, economy.xpThreshold((user.level || 1) + 1) - economy.xpThreshold(user.level || 1));
  text(ctx, `LEVEL ${user.level || 1}`, gx, 452, 22, '#8ecae6', '400');
  bar(ctx, gx, 472, gw, 24, cur / next, '#8ecae6');
  text(ctx, `${cur.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} XP`, gx, 518, 20, '#cfd8ff', '400');

  /* HP / Energy */
  const hpBar = Math.max(0, Math.min(1, (user.hp || 0) / economy.maxHp(user)));
  const enBar = Math.max(0, Math.min(1, (user.energy || 0) / 100));
  text(ctx, `❤️ HP  ${Math.floor(user.hp || 0)} / ${economy.maxHp(user)}`, gx, 552, 20, '#cfd8ff', '400');
  bar(ctx, gx, 572, gw / 2 - 10, 20, hpBar, '#ef476f');
  text(ctx, `⚡ ENERGY  ${Math.floor(user.energy || 0)} / 100`, gx + gw / 2 + 10, 552, 20, '#cfd8ff', '400');
  bar(ctx, gx + gw / 2 + 10, 572, gw / 2 - 10, 20, enBar, '#06d6a0');

  /* Savage footer */
  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(total)}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ====================== NETWORTH CARD (ECONOMY) ====================== */

function renderNetworth(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H);

  const money = user.money || 0;
  const bank = user.bank || 0;
  const PRICES = require('./services/items').PRICES || {};
  let inventoryValue = 0;
  for (const [itemKey, qty] of Object.entries(user.inventory || {})) {
    if (PRICES[itemKey]) inventoryValue += PRICES[itemKey] * qty;
  }
  const petValue = (user.pets || []).reduce((sum, p) => sum + 50 * (p.level || 1), 0);
  const carValue = user.car ? 5000 : 0;
  const weaponValue = user.weapon ? 2000 : 0;
  const total = money + bank + inventoryValue + petValue + carValue + weaponValue;
  const t = tierOf(total);

  /* Savage header */
  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', t.color);
  text(ctx, `${t.emoji}  NET WORTH REPORT  ${t.emoji}`, 72, 86, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  /* Big total */
  const totalW = measureText(ctx, `$${total.toLocaleString('en-US')}`, 64);
  text(ctx, `$${total.toLocaleString('en-US')}`, (W - totalW) / 2, 220, 64, '#ffffff');

  /* Breakdown grid */
  const gx = 72; const gw = W - 144; const gh = 230;
  panel(ctx, gx, 262, gw, gh, 20);
  const rows = [
    [`💵 Cash`, money, '#ffd166'],
    [`🏦 Bank`, bank, '#8ecae6'],
    [`🎒 Inventory`, inventoryValue, '#06d6a0'],
    [`🐾 Pets`, petValue, '#c77dff'],
    [`🚗 Car`, carValue, '#f78c6b'],
    [`🔫 Weapon`, weaponValue, '#ef476f'],
  ];
  const rowH = gh / rows.length;
  rows.forEach(([label, value, color], i) => {
    const y = 286 + i * rowH + rowH / 2 + 6;
    text(ctx, label, gx + 20, y, 22, '#cfd8ff', '400');
    const v = value.toLocaleString('en-US');
    const vw = measureText(ctx, `$${v}`, 24);
    text(ctx, `$${v}`, gx + gw - 20 - vw, y, 24, color);
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1;
  for (let i = 1; i < rows.length; i++) {
    ctx.beginPath(); ctx.moveTo(gx + 12, 262 + i * rowH); ctx.lineTo(gx + gw - 12, 262 + i * rowH); ctx.stroke();
  }

  /* Net worth bar visual */
  text(ctx, 'ASSET BREAKDOWN', gx, 520, 20, '#8ecae6', '400');
  let cx = gx;
  rows.forEach(([label, value, color]) => {
    const frac = total > 0 ? value / total : 0;
    bar(ctx, cx, 540, gw * frac, 24, 1, color);
    cx += gw * frac;
  });

  /* Savage footer */
  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(total)}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ====================== RICH LIST / TOP CARD (ECONOMY) ====================== */

function renderTop(ranked, viewerName) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 760;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H);

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🏆  RICHEST PLAYERS  🏆', 72, 88, 44, '#ffd166');
  text(ctx, 'Net worth = cash + bank', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 52;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bg = isViewer ? 'rgba(255,209,102,0.18)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 8, 12, bg);
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 100, y + 34, 28, isViewer ? '#ffd166' : '#ffffff');
    const v = `$${r.total.toLocaleString('en-US')}`;
    const vw = measureText(ctx, v, 26);
    text(ctx, v, W - 104 - vw, y + 36, 26, '#8ecae6');
  });

  /* Savage footer */
  const topTotal = ranked[0] ? ranked[0].total : 0;
  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(topTotal)}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

module.exports = { available, renderProfile, renderPet, renderBalance, renderNetworth, renderTop, tierOf, savageFooter };
