'use strict';
const economy = require('./services/economy');
const { skillLevel } = economy;

/**
 * Canvas cards for The Klerk bot.
 *
 * Every status/result command that deserves a picture gets its own unique
 * canvas design with its own color theme. Falls back to plain text when
 * @napi-rs/canvas is not installed — the bot never dies over a picture.
 *
 * Leaderboard cards list 10 users with real names and Facebook profile
 * pictures fetched from the Graph API.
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

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Rounded panel with optional border glow. */
function panel(ctx, x, y, w, h, r = 16, fill = 'rgba(255,255,255,0.06)', stroke = null, strokeW = 2) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 6;
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowBlur = 0;
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = strokeW; ctx.stroke(); }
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

function text(ctx, str, x, y, size, color = '#f5f5f5', weight = '700', font = 'sans-serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function measureText(ctx, str, size, weight = '700') {
  ctx.font = `${weight} ${size}px sans-serif`;
  return ctx.measureText(str).width;
}

function wealthTier(total) {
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

function background(ctx, w, h, tint = null) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0f1120');
  g.addColorStop(0.45, '#1b2038');
  g.addColorStop(1, '#2d1f4d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (tint) {
    ctx.fillStyle = tint;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, h - 5, w, 5);
    ctx.globalAlpha = 1;
  }
}

/* ------------------------------------------------------------------ */
/*  Facebook profile pictures                                         */
/* ------------------------------------------------------------------ */

/** Fetch a Facebook profile picture as a Buffer, or null on failure. */
async function fetchProfilePic(userID, size = 64) {
  try {
    const res = await fetch(`https://graph.facebook.com/${String(userID)}/picture?width=${size}&height=${size}`);
    if (res.ok) {
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    }
  } catch { /* ignore */ }
  return null;
}

/** Draw a circular avatar from a buffer, or a fallback letter. */
async function drawAvatar(ctx, buf, x, y, r, fallbackLetter, fallbackColor = '#8ecae6') {
  ctx.save();
  roundRect(ctx, x - r, y - r, r * 2, r * 2, r);
  ctx.clip();
  if (buf) {
    const img = await lib().loadImage(buf);
    ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = fallbackColor;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${r * 0.8}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(fallbackLetter, x, y + r * 0.2);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  PROFILE CARD — dark purple/gold                                   */
/* ------------------------------------------------------------------ */

function renderProfile(user) {
  const c = lib();
  if (!c) return null;
  const W = 900; const H = 460;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H, '#c77dff');

  const total = (user.money || 0) + (user.bank || 0);
  const t = wealthTier(total);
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

/* ------------------------------------------------------------------ */
/*  PET CARD — purple/pink                                            */
/* ------------------------------------------------------------------ */

function renderPet(user) {
  const c = lib();
  if (!c) return null;
  const pets = require('./services/pets');
  const pet = pets.activePet(user);
  if (!pet) return null;
  const sp = pets.SPECIES[pet.species] || pets.SPECIES.cat;
  const st = pets.petStats(pet);
  const W = 900; const H = 460;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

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

/* ------------------------------------------------------------------ */
/*  ECONOMY CARDS — each with its own color theme                     */
/* ------------------------------------------------------------------ */

/* ---------- BALANCE — green/gold ---------- */

function renderBalance(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H, '#06d6a0');

  const money = user.money || 0;
  const bank = user.bank || 0;
  const gems = user.gems || 0;
  const total = money + bank;
  const t = wealthTier(total);

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', t.color);
  text(ctx, `${t.emoji}  WALLET STATUS  ${t.emoji}`, 72, 86, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 150, 20);
  const colW = gw / 3;
  const items = [
    [`💵 WALLET`, `$${money.toLocaleString('en-US')}`, '#ffd166'],
    [`🏦 BANK`, `$${bank.toLocaleString('en-US')}`, '#8ecae6'],
    [`💎 GEMS`, `${gems}`, '#c77dff'],
  ];
  items.forEach(([label, value, color], i) => {
    const x = gx + i * colW + 16;
    text(ctx, label, x, 228, 22, '#cfd8ff', '400');
    text(ctx, value, x, 266, 32, color);
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(gx + i * colW, 198); ctx.lineTo(gx + i * colW, 318); ctx.stroke();
  }

  text(ctx, 'TOTAL CASH ON HAND', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, t.color);
  text(ctx, `$${total.toLocaleString('en-US')}`, gx, 412, 30, '#ffffff');

  const cur = (user.xp || 0) - economy.xpThreshold(user.level || 1);
  const next = Math.max(1, economy.xpThreshold((user.level || 1) + 1) - economy.xpThreshold(user.level || 1));
  text(ctx, `LEVEL ${user.level || 1}`, gx, 452, 22, '#8ecae6', '400');
  bar(ctx, gx, 472, gw, 24, cur / next, '#8ecae6');
  text(ctx, `${cur.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} XP`, gx, 518, 20, '#cfd8ff', '400');

  const hpBar = Math.max(0, Math.min(1, (user.hp || 0) / economy.maxHp(user)));
  const enBar = Math.max(0, Math.min(1, (user.energy || 0) / 100));
  text(ctx, `❤️ HP  ${Math.floor(user.hp || 0)} / ${economy.maxHp(user)}`, gx, 552, 20, '#cfd8ff', '400');
  bar(ctx, gx, 572, gw / 2 - 10, 20, hpBar, '#ef476f');
  text(ctx, `⚡ ENERGY  ${Math.floor(user.energy || 0)} / 100`, gx + gw / 2 + 10, 552, 20, '#cfd8ff', '400');
  bar(ctx, gx + gw / 2 + 10, 572, gw / 2 - 10, 20, enBar, '#06d6a0');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(total)}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- NETWORTH — purple ---------- */

function renderNetworth(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H, '#c77dff');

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
  const t = wealthTier(total);

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', t.color);
  text(ctx, `${t.emoji}  NET WORTH REPORT  ${t.emoji}`, 72, 86, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const totalW = measureText(ctx, `$${total.toLocaleString('en-US')}`, 64);
  text(ctx, `$${total.toLocaleString('en-US')}`, (W - totalW) / 2, 220, 64, '#ffffff');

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

  text(ctx, 'ASSET BREAKDOWN', gx, 520, 20, '#8ecae6', '400');
  let cx = gx;
  rows.forEach(([, value, color]) => {
    const frac = total > 0 ? value / total : 0;
    bar(ctx, cx, 540, gw * frac, 24, 1, color);
    cx += gw * frac;
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(total)}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BANK — deep blue ---------- */

function renderBank(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H, '#8ecae6');

  const money = user.money || 0;
  const bank = user.bank || 0;
  const interest = Math.floor(bank * (require('../config').tuning.bankInterestRate || 0.02));

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#8ecae6');
  text(ctx, '🏦  BANK STATEMENT  🏦', 72, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#e8f4fd');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw, 150, 20);
  text(ctx, `💵 Wallet`, gx + 20, 200, 24, '#cfd8ff', '400');
  text(ctx, `$${money.toLocaleString('en-US')}`, gx + 20, 232, 34, '#ffd166');
  text(ctx, `🏦 Bank`, gx + gw / 2, 200, 24, '#cfd8ff', '400');
  text(ctx, `$${bank.toLocaleString('en-US')}`, gx + gw / 2, 232, 34, '#8ecae6');
  text(ctx, `📈 Daily interest`, gx + gw - 220, 200, 24, '#cfd8ff', '400');
  text(ctx, `+$${interest.toLocaleString('en-US')}`, gx + gw - 220, 232, 30, '#06d6a0');

  text(ctx, 'TOTAL NET CASH', gx, 342, 20, '#8ecae6', '400');
  bar(ctx, gx, 362, gw, 26, 1, '#8ecae6');
  text(ctx, `$${(money + bank).toLocaleString('en-US')}`, gx, 402, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Money in the bank earns interest every !daily claim.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DAILY — blue/sky ---------- */

async function renderDaily(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8ecae6');

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', '#8ecae6');
  text(ctx, '🎁  DAILY CLAIMED  🎁', 72, 86, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  text(ctx, `+$${result.reward.toLocaleString('en-US')}`, gx + 20, 226, 44, '#06d6a0');
  text(ctx, `Streak day ${result.streak}`, gx + 20, 272, 20, '#cfd8ff', '400');
  if (result.interest) {
    text(ctx, `+ $${result.interest.toLocaleString('en-US')} bank interest`, gx + 200, 226, 24, '#ffd166');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, '#8ecae6');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Come back tomorrow for more free cash.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- WEEKLY — royal purple ---------- */

async function renderWeekly(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, '📅  WEEKLY PAYDAY  📅', 72, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#e8f4fd');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw, 140, 20);
  text(ctx, `+$${result.reward.toLocaleString('en-US')}`, gx + 20, 200, 38, '#ffd166');
  text(ctx, 'Your bigger weekly reward — claim again next week.', gx + 20, 242, 20, '#cfd8ff', '400');

  text(ctx, 'NEW WALLET BALANCE', gx, 332, 20, '#8ecae6', '400');
  bar(ctx, gx, 352, gw, 26, 1, '#c77dff');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 392, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 A week’s grind paid off. Keep stacking.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- MONTHLY — gold/dark ---------- */

async function renderMonthly(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a2e');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🗓️  MONTHLY PAYDAY  🗓️', 72, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw, 140, 20);
  text(ctx, `+$${result.reward.toLocaleString('en-US')}`, gx + 20, 200, 38, '#ffffff');
  text(ctx, 'Your largest monthly reward — claim again next month.', gx + 20, 242, 20, '#cfd8ff', '400');

  text(ctx, 'NEW WALLET BALANCE', gx, 332, 20, '#8ecae6', '400');
  bar(ctx, gx, 352, gw, 26, 1, '#ffd166');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 392, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Month complete. Your bank account thanks you.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- WORK — orange/amber ---------- */

async function renderWork(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#f78c6b');

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', '#f78c6b');
  text(ctx, '💼  WORK COMPLETE  💼', 72, 86, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  text(ctx, `Job: ${result.job}`, gx + 20, 226, 26, '#ffffff');
  text(ctx, `Earned: +$${result.pay.toLocaleString('en-US')}`, gx + 20, 262, 32, '#ffd166');

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, '#f78c6b');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Another day, another dollar. Grind harder.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BEG — gray/brown ---------- */

async function renderBeg(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#7f8c8d');

  const accent = result.success ? '#06d6a0' : '#ef476f';
  const title = result.success ? '🙏 SPARE CHANGE! 🙏' : '🙏 NOTHING TODAY 🙏';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (result.success) {
    text(ctx, `Received: +$${result.amount.toLocaleString('en-US')}`, gx + 20, 226, 32, '#06d6a0');
  } else {
    text(ctx, `Nobody gave you anything today.`, gx + 20, 226, 26, '#cfd8ff');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Begging is a full-time job with no benefits.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- JACKPOT — red/black casino ---------- */

async function renderJackpot(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a1a');

  const won = result.win;
  const accent = won ? '#06d6a0' : '#ef476f';
  const title = won ? '🎰 JACKPOT WON! 🎰' : '🎰 NO LUCK 🎰';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (won) {
    text(ctx, `Won: +$${result.payout.toLocaleString('en-US')}`, gx + 20, 226, 32, '#06d6a0');
  } else {
    text(ctx, `Lost: -$${result.cost.toLocaleString('en-US')}`, gx + 20, 226, 32, '#ef476f');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${won ? 'The house always loses… to you.' : 'The house always wins. Try again.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- LOTTERY — pink/magenta ---------- */

async function renderLottery(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  const won = result.payout > 0;
  const accent = won ? '#06d6a0' : '#ef476f';
  const title = won ? '🎟️ LOTTERY WIN! 🎟️' : '🎟️ TICKET LOST 🎟️';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (won) {
    text(ctx, `Won: +$${result.payout.toLocaleString('en-US')}`, gx + 20, 226, 32, '#06d6a0');
  } else {
    text(ctx, `Lost: -$${result.cost.toLocaleString('en-US')}`, gx + 20, 226, 32, '#ef476f');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Luck is just probability having fun at your expense.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SCRATCH — teal/cyan ---------- */

async function renderScratch(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#06d6a0');

  const won = result.payout > 0;
  const accent = won ? '#ffd166' : '#ef476f';
  const title = won ? '💎 SCRATCH WIN! 💎' : '💎 SCRATCH LOST 💎';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (won) {
    text(ctx, `Won: +$${result.payout.toLocaleString('en-US')}`, gx + 20, 226, 32, '#ffd166');
  } else {
    text(ctx, `Lost: -$${result.cost.toLocaleString('en-US')}`, gx + 20, 226, 32, '#ef476f');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Scratch your itch, not your savings account.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- TREASURE — emerald/dark green ---------- */

async function renderTreasure(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1b4332');

  const found = result.found || result.amount > 0;
  const accent = found ? '#ffd166' : '#ef476f';
  const title = found ? '🗺️ TREASURE FOUND! 🗺️' : '🗺️ EMPTY HOLE 🗺️';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (found) {
    text(ctx, `Found: +$${result.amount.toLocaleString('en-US')}`, gx + 20, 226, 32, '#ffd166');
  } else {
    text(ctx, result.message || 'Nothing valuable here.', gx + 20, 226, 26, '#cfd8ff');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Dig deep, but don't dig your own grave.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- INVENTORY — brown/tan ---------- */

async function renderInventory(user, lines, totalValue, itemCount) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 720;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8b4513');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#8b4513');
  text(ctx, '🎒  INVENTORY  🎒', 72, 88, 44, '#ffd166');
  text(ctx, `${itemCount} items • Worth $${totalValue.toLocaleString('en-US')}`, 72, 124, 22, '#cfd8ff', '400');

  const startY = 174;
  const rowH = 42;
  const gx = 72; const gw = W - 144;
  lines.slice(0, 12).forEach((line, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 6, 8, 'rgba(255,255,255,0.05)');
    text(ctx, line, gx + 20, y + 28, 20, '#ffffff');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Sell with !sell <item> or !sellall. Empty bag = empty wallet.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- TOP / LEADERBOARD — red/gold, with FB pictures ---------- */

async function renderTop(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 960;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ffd166');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ef476f');
  text(ctx, '🏆  RICHEST PLAYERS  🏆', 72, 88, 44, '#ef476f');
  text(ctx, 'Net worth = cash + bank', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 72;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bg = isViewer ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 12, 14, bg);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 28, r.name[0], '#ffd166');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 40, 28, isViewer ? '#ffd166' : '#ffffff');

    const v = `$${r.total.toLocaleString('en-US')}`;
    const vw = measureText(ctx, v, 26);
    text(ctx, v, W - 104 - vw, y + 42, 26, '#8ecae6');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  const topTotal = ranked[0] ? ranked[0].total : 0;
  text(ctx, `💬 ${savageFooter(topTotal)}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  PET CARDS                                                         */
/* ------------------------------------------------------------------ */

/* ---------- PET RANK — red/gold leaderboard with FB pics ---------- */

async function renderPetRank(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 960;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ef476f');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🐾  TOP PETS  🐾', 72, 88, 44, '#ffd166');
  text(ctx, 'Ranked by level, wins and bond', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 72;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.ownerName === viewerName;
    const bg = isViewer ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 12, 14, bg);

    drawAvatar(ctx, pics[r.ownerID], 104, y + rowH / 2, 28, r.ownerName[0], '#ffd166');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.emoji} ${r.petName}`, 160, y + 34, 26, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `${r.label} • Lv.${r.level} • ${r.wins} wins`, 160, y + 62, 20, '#cfd8ff', '400');

    const v = `owned by ${r.ownerName}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 40, 20, '#8ecae6', '400');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Champion pet rules the kennel.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET DEX — teal/purple collection catalog ---------- */

function renderPetDex(user) {
  const c = lib();
  if (!c) return null;
  const pets = require('./services/pets');
  const d = pets.dexList(user);
  const W = 920; const H = 760;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#06d6a0');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#06d6a0');
  text(ctx, '📖  PET DEX  📖', 72, 88, 44, '#ffffff');
  text(ctx, `${d.discovered}/${d.total} species • ${d.caught} caught`, 72, 126, 24, '#e8f4fd');

  const startY = 174;
  const rowH = 44;
  const gx = 72; const gw = W - 144;
  d.species.slice(0, 14).forEach((s, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 6, 8, s.discovered ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.2)');
    text(ctx, `${s.emoji} ${s.label}`, gx + 20, y + 28, 22, s.discovered ? '#ffffff' : '#cfd8ff');
    text(ctx, s.discovered ? `(${s.tier}) — discovered!` : `❓ ${s.tier}`, gx + gw - 200, y + 28, 20, s.discovered ? '#06d6a0' : '#8ecae6', '400');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Adopt, rescue, breed and evolve to complete your dex.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  SYSTEM CARDS                                                      */
/* ------------------------------------------------------------------ */

/* ---------- ENERGY — orange/yellow power ---------- */

function renderEnergy(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H, '#f78c6b');

  const maxHp = economy.maxHp(user);
  const hpBar = Math.max(0, Math.min(1, (user.hp || 0) / maxHp));
  const enBar = Math.max(0, Math.min(1, (user.energy || 0) / 100));

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#f78c6b');
  text(ctx, '⚡  ENERGY & HP  ⚡', 72, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw / 2 - 10, 120, 16);
  text(ctx, `⚡ Energy`, gx + 20, 190, 24, '#ffffff', '400');
  text(ctx, `${Math.floor(user.energy || 0)} / 100`, gx + 20, 222, 36, '#ffd166');
  bar(ctx, gx + 20, 256, gw / 2 - 40, 20, enBar, '#06d6a0');

  panel(ctx, gx + gw / 2 + 10, 162, gw / 2 - 10, 120, 16);
  text(ctx, `❤️ HP`, gx + gw / 2 + 30, 190, 24, '#ffffff', '400');
  text(ctx, `${Math.floor(user.hp || 0)} / ${maxHp}`, gx + gw / 2 + 30, 222, 36, '#ef476f');
  bar(ctx, gx + gw / 2 + 30, 256, gw / 2 - 40, 20, hpBar, '#ef476f');

  text(ctx, `Energy regens ${(require('../config').tuning.energyRegenPerMin || 1)}/min. Spent on hunt, fish, mine, work and battles.`, gx, 410, 20, '#cfd8ff', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Rest up — you’ll need it for the next grind.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SKILLS — cyan/purple skill tree ---------- */

function renderSkills(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, '🎯  SKILL TREE  🎯', 72, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#e8f4fd');

  const skillInfo = {
    hunt: { emoji: '🏹', label: 'Hunting' },
    fish: { emoji: '🎣', label: 'Fishing' },
    mine: { emoji: '⛏️', label: 'Mining' },
    farm: { emoji: '🌾', label: 'Farming' },
    gta: { emoji: '🚗', label: 'GTA' },
    rpg: { emoji: '⚔️', label: 'RPG' },
  };

  const gx = 72; const gw = W - 144;
  const startY = 174;
  const rowH = 64;
  Object.entries(user.skills || {}).slice(0, 6).forEach(([skill, xp], i) => {
    const info = skillInfo[skill] || { emoji: '🎯', label: skill };
    const lvl = skillLevel(xp || 0);
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 12, 'rgba(255,255,255,0.05)');
    text(ctx, `${info.emoji} ${info.label} Lv.${lvl}`, gx + 20, y + 26, 24, '#ffd166');
    text(ctx, `${(xp || 0).toLocaleString('en-US')} XP`, gx + 20, y + 52, 20, '#cfd8ff', '400');
    const nextXP = economy.xpThreshold(lvl + 1) - economy.xpThreshold(lvl);
    const curXP = (xp || 0) - economy.xpThreshold(lvl);
    bar(ctx, gx + gw - 300, y + 20, 260, 16, nextXP > 0 ? Math.max(0, Math.min(1, curXP / nextXP)) : 1, '#06d6a0');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Hunt, fish, mine, farm, do GTA jobs and battle to level up.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GARAGE / DRIVE — black/red garage ---------- */

function renderGarage(user) {
  const c = lib();
  if (!c) return null;
  const gta = require('./services/gta');
  const s = { car: user.car, weapon: user.weapon, wanted: user.wanted || 0 };
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a1a');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ef476f');
  text(ctx, '🚗  GARAGE  🚗', 72, 88, 44, '#ef476f');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const gx = 72; const gw = W - 144;
  const car = s.car ? gta.CARS[s.car] : null;
  const weapon = s.weapon ? gta.WEAPONS[s.weapon] : null;
  const armor = user.armor ? gta.ARMOR[user.armor] : null;

  panel(ctx, gx, 162, gw / 3 - 10, 150, 16);
  text(ctx, '🚗 Car', gx + 20, 192, 22, '#cfd8ff', '400');
  text(ctx, car ? `${car.emoji} ${car.label}` : 'none', gx + 20, 224, 28, car ? '#06d6a0' : '#8ecae6');

  panel(ctx, gx + gw / 3, 162, gw / 3 - 10, 150, 16);
  text(ctx, '🔫 Weapon', gx + gw / 3 + 20, 192, 22, '#cfd8ff', '400');
  text(ctx, weapon ? `${weapon.emoji} ${weapon.label}` : 'none', gx + gw / 3 + 20, 224, 28, weapon ? '#ffd166' : '#8ecae6');

  panel(ctx, gx + gw * 2 / 3, 162, gw / 3 - 10, 150, 16);
  text(ctx, '⛓️ Wanted', gx + gw * 2 / 3 + 20, 192, 22, '#cfd8ff', '400');
  text(ctx, `${s.wanted}/5`, gx + gw * 2 / 3 + 20, 224, 28, s.wanted > 0 ? '#ef476f' : '#06d6a0');

  if (armor) {
    text(ctx, `🛡️ Armor: ${armor.emoji} ${armor.label}`, gx, 342, 22, '#cfd8ff', '400');
  }

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Buy rides with !buycar, weapons with !buyweapon. Stay clean.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  GTA RESULT CARDS                                                  */
/* ------------------------------------------------------------------ */

/* ---------- CRIME — red/dark ---------- */

async function renderCrime(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a1a');

  const accent = result.success ? '#06d6a0' : '#ef476f';
  const title = result.success ? '🚨 CRIME PAYS! 🚨' : '🚔 BUSTED 🚔';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (result.success) {
    text(ctx, `Grabbed: +$${result.pay.toLocaleString('en-US')}`, gx + 20, 226, 32, '#06d6a0');
    text(ctx, `Wanted level: ${result.wanted || 0}/5`, gx + 20, 262, 24, '#f78c6b');
  } else {
    text(ctx, `The job went wrong.`, gx + 20, 226, 26, '#cfd8ff');
    if (result.jailMs) {
      text(ctx, `Jail time: ${Math.ceil(result.jailMs / 60000)} min`, gx + 20, 262, 24, '#ef476f');
    }
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${result.success ? 'Low profile. High reward.' : 'The cops are watching.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- HEIST — dark green vault ---------- */

async function renderHeist(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1b4332');

  const accent = result.success ? '#ffd166' : '#ef476f';
  const title = result.success ? '💰 HEIST SUCCESS! 💰' : '🚔 HEIST FAILED 🚔';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (result.success) {
    text(ctx, `Payout: +$${result.pay.toLocaleString('en-US')}`, gx + 20, 226, 32, '#ffd166');
    if (result.gems) text(ctx, `+${result.gems}💎 gems`, gx + 20, 262, 24, '#c77dff');
    text(ctx, `Wanted level: ${result.wanted || 0}/5`, gx + 20, 286, 22, '#f78c6b');
  } else {
    text(ctx, `Fined: -$${result.fine.toLocaleString('en-US')}`, gx + 20, 226, 32, '#ef476f');
    if (result.jailMs) {
      text(ctx, `Jail time: ${Math.ceil(result.jailMs / 60000)} min`, gx + 20, 262, 24, '#ef476f');
    }
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${result.success ? 'Clean getaway.' : 'The vault had alarms.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RACE — speed red/black ---------- */

async function renderRace(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a1a');

  const accent = result.win ? '#06d6a0' : '#ef476f';
  const title = result.win ? '🏁 RACE WON! 🏁' : '🏁 RACE LOST 🏁';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  if (result.win) {
    text(ctx, `Payout: +$${result.payout.toLocaleString('en-US')}`, gx + 20, 226, 32, '#06d6a0');
  } else {
    text(ctx, `Entry fee: -$${result.entry || 100}`, gx + 20, 226, 32, '#ef476f');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${result.win ? 'Checkered flag — you owned the track.' : 'Upgrade your ride with !buycar.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  RPG CARDS                                                         */
/* ------------------------------------------------------------------ */

/* ---------- STATS — warrior red/brown ---------- */

function renderStats(user) {
  const c = lib();
  if (!c) return null;
  const ps = economy.rpg ? economy.rpg.playerStats(user) : null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8b4513');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#8b4513');
  text(ctx, '⚔️  RPG STATS  ⚔️', 72, 88, 44, '#ffd166');
  text(ctx, `${user.name} — Lv.${user.level}`, 72, 126, 32, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw / 2 - 10, 160, 16);
  text(ctx, `❤️ HP`, gx + 20, 192, 24, '#cfd8ff', '400');
  text(ctx, `${Math.floor(ps ? ps.hp : user.hp || 100)} / ${ps ? ps.maxHp : economy.maxHp(user)}`, gx + 20, 226, 32, '#ef476f');
  text(ctx, `🗡️ ATK ${ps ? ps.atk : 10}`, gx + 20, 272, 24, '#ffd166');
  text(ctx, `🛡️ DEF ${ps ? ps.def : 5}`, gx + 20, 300, 24, '#8ecae6');

  panel(ctx, gx + gw / 2 + 10, 162, gw / 2 - 10, 160, 16);
  text(ctx, `⚡ Energy`, gx + gw / 2 + 30, 192, 24, '#cfd8ff', '400');
  text(ctx, `${Math.floor(user.energy || 0)} / 100`, gx + gw / 2 + 30, 226, 32, '#06d6a0');
  text(ctx, `🔫 Weapon: ${user.weapon || 'none'}`, gx + gw / 2 + 30, 272, 22, '#cfd8ff', '400');
  text(ctx, `🚗 Car: ${user.car || 'none'}`, gx + gw / 2 + 30, 298, 22, '#cfd8ff', '400');

  text(ctx, `🏅 Battles won: ${user.stats.battlesWon || 0}  •  Bosses beaten: ${user.stats.bossesBeat || 0}`, gx, 362, 22, '#ffd166');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Battle monsters, duel players and climb the arena.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BATTLE / BOSS — combat dark red ---------- */

async function renderBattle(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#5d1a1a');

  const accent = result.win ? '#ffd166' : '#ef476f';
  const title = result.win ? '🏆 VICTORY! 🏆' : '💀 DEFEATED 💀';
  const boss = result.boss ? ` — DAILY BOSS` : '';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, `${result.monster.emoji} ${result.monster.name} (Lv.${result.monster.level})${boss}`, 72, 86, 40, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  text(ctx, `Result: ${result.win ? 'Victory!' : 'Defeated…'}`, gx + 20, 226, 26, result.win ? '#06d6a0' : '#ef476f');
  text(ctx, `+$${result.money.toLocaleString('en-US')}  +${result.xp} XP${result.gems ? `  +${result.gems}💎` : ''}${result.loot ? `  • ${result.loot.name}` : ''}`, gx + 20, 258, 22, '#cfd8ff');
  text(ctx, `Rounds: ${result.rounds}`, gx + 20, 286, 22, '#cfd8ff', '400');

  text(ctx, `❤️ HP ${Math.floor(result.hpLeft)}/${result.maxHp}`, gx, 352, 24, '#ef476f');
  bar(ctx, gx, 376, gw, 20, Math.max(0, Math.min(1, result.hpLeft / result.maxHp)), '#ef476f');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${result.win ? 'Monster slain. Loot claimed.' : 'Train harder, then return for revenge.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DUEL — purple/gold VS ---------- */

async function renderDuel(user, target, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#6a0dad');

  const accent = result.win ? '#06d6a0' : '#ef476f';
  const title = result.win ? '🏆 DUEL WON! 🏆' : '💀 DUEL LOST 💀';

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, '⚔️  DUEL  ⚔️', 72, 88, 44, '#c77dff');
  text(ctx, `${user.name}  VS  ${target.name}`, (W - measureText(ctx, `${user.name}  VS  ${target.name}`, 36)) / 2, 128, 36, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw / 2 - 10, 160, 16);
  text(ctx, `❤️ Your HP`, gx + 20, 192, 22, '#cfd8ff', '400');
  text(ctx, `${Math.floor(result.hpLeft)}/${result.maxHp}`, gx + 20, 226, 28, '#ffffff');
  bar(ctx, gx + 20, 260, gw / 2 - 40, 16, Math.max(0, Math.min(1, result.hpLeft / result.maxHp)), '#06d6a0');

  panel(ctx, gx + gw / 2 + 10, 162, gw / 2 - 10, 160, 16);
  text(ctx, `❤️ ${target.name} HP`, gx + gw / 2 + 30, 192, 22, '#cfd8ff', '400');
  text(ctx, `${Math.floor(result.targetHpLeft)}/${result.maxHp}`, gx + gw / 2 + 30, 226, 28, '#ffffff');
  bar(ctx, gx + gw / 2 + 30, 260, gw / 2 - 40, 16, Math.max(0, Math.min(1, result.targetHpLeft / result.maxHp)), '#ef476f');

  text(ctx, `${result.win ? `🏆 You won! +$${result.reward}` : '💀 You lost…'}`, gx, 352, 26, accent);
  text(ctx, `🏆 Arena rating: ${user.arenaRating || 1000}`, gx, 384, 22, '#ffd166');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 The arena remembers both victors and vanquished.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- ARENA — leaderboard with FB pics ---------- */

async function renderArena(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 960;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#6a0dad');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, '🏆  ARENA LEADERBOARD  🏆', 72, 88, 44, '#c77dff');
  text(ctx, 'Top duelists by rating', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 72;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bg = isViewer ? 'rgba(199,125,255,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 12, 14, bg);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 28, r.name[0], '#c77dff');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 34, 26, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `${r.rating} rating  •  ${r.wins}W/${r.losses}L`, 160, y + 62, 20, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 40, 20, '#8ecae6', '400');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Climb the ranks or get ranked.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  FARMING CARDS                                                     */
/* ------------------------------------------------------------------ */

/* ---------- FARM / FARMSTATS — green/brown ---------- */

function renderFarm(user) {
  const c = lib();
  if (!c) return null;
  const farming = require('./services/farming');
  const s = farming.status(user);
  const stats = farming.farmStats(user);
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1b4332');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#06d6a0');
  text(ctx, '🚜  FARM  🚜', 72, 88, 44, '#06d6a0');
  text(ctx, `${s.plots.length}/${s.maxPlots} plots  •  Farm Lv.${stats.level}`, 72, 126, 24, '#cfd8ff', '400');

  const gx = 72; const gw = W - 144;
  const startY = 174;
  const rowH = 56;
  s.plots.slice(0, 8).forEach((p, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(255,255,255,0.05)');
    text(ctx, `${p.emoji} ${p.label}`, gx + 20, y + 26, 22, '#ffffff');
    text(ctx, p.ready ? 'READY — !harvest' : `ready in ${p.remainingMs ? Math.ceil(p.remainingMs / 60000) + 'm' : 'now'}`, gx + gw - 200, y + 26, 20, p.ready ? '#06d6a0' : '#cfd8ff', '400');
  });

  text(ctx, `🐾 Animals: ${stats.animals}  •  🧺 Total harvests: ${stats.harvests}`, gx, 610, 20, '#ffd166');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Plant, water, harvest, sell. The farm never sleeps.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- FARM RANK — leaderboard with FB pics ---------- */

async function renderFarmRank(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 960;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1b4332');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#06d6a0');
  text(ctx, '🏆  FARMING LEADERBOARD  🏆', 72, 88, 44, '#06d6a0');
  text(ctx, 'Most harvests and animals', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 72;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bg = isViewer ? 'rgba(6,214,160,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 12, 14, bg);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 28, r.name[0], '#06d6a0');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 34, 26, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `${r.harvests} harvests  •  ${r.animals} animals`, 160, y + 62, 20, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 40, 20, '#8ecae6', '400');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Top farmer wears the straw crown.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  GAMES CARDS                                                       */
/* ------------------------------------------------------------------ */

/* ---------- SLOTS — neon casino ---------- */

async function renderSlots(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a1a');

  const accent = result.kind === 'jackpot' ? '#ffd166' : result.kind === 'pair' ? '#06d6a0' : '#ef476f';
  const title = result.kind === 'jackpot' ? '🎰 JACKPOT! 🎰' : result.kind === 'pair' ? '✨ PAIR! ✨' : '🎰 NO LUCK 🎰';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 72, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 100, 20);
  text(ctx, `${result.reels.join('  ')}`, gx + 20, 242, 48, '#ffffff');

  text(ctx, `${result.payout ? `Won: +$${result.payout.toLocaleString('en-US')}` : `Lost: -$${result.bet.toLocaleString('en-US')}`}`, gx, 322, 28, result.payout ? '#06d6a0' : '#ef476f');

  text(ctx, 'NEW WALLET BALANCE', gx, 382, 20, '#8ecae6', '400');
  bar(ctx, gx, 402, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 442, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${result.kind === 'jackpot' ? 'The machine just paid rent.' : 'Spin again — luck could strike.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DICE — gaming ---------- */

async function renderDice(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  const accent = result.win ? '#06d6a0' : '#ef476f';
  const title = result.win ? '🎲 YOU WIN! 🎲' : '🎲 WRONG GUESS 🎲';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, `You guessed ${result.guess}, rolled ${result.roll}`, (W - measureText(ctx, `You guessed ${result.guess}, rolled ${result.roll}`, 36)) / 2, 100, 36, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  text(ctx, `${result.win ? `Won: +$${result.payout.toLocaleString('en-US')}` : `Lost: -$${result.bet.toLocaleString('en-US')}`}`, gx + 20, 232, 32, result.win ? '#06d6a0' : '#ef476f');

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 The dice don’t lie — but they don’t care either.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- COINFLIP — silver/gold ---------- */

async function renderCoinflip(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#f78c6b');

  const accent = result.win ? '#06d6a0' : '#ef476f';
  const title = result.win ? '🪙 HEADS! YOU WIN 🪙' : '🪙 TAILS! YOU LOSE 🪙';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, `It landed on ${result.result}`, (W - measureText(ctx, `It landed on ${result.result}`, 36)) / 2, 100, 36, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 130, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 182, gw, 140, 20);
  text(ctx, `${result.win ? `Won: +$${result.payout.toLocaleString('en-US')}` : `Lost: -$${result.bet.toLocaleString('en-US')}`}`, gx + 20, 232, 32, result.win ? '#06d6a0' : '#ef476f');

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Flip a coin — your wallet decides.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RPS — VS purple ---------- */

async function renderRPS(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#6a0dad');

  const emoji = { rock: '🪨', paper: '📄', scissors: '✂️' };
  const verdict = result.result === 'win' ? 'YOU WIN!' : result.result === 'draw' ? 'DRAW!' : 'YOU LOSE!';
  const accent = result.result === 'win' ? '#06d6a0' : result.result === 'draw' ? '#ffd166' : '#ef476f';

  panel(ctx, 32, 32, W - 64, 128, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, `${emoji[result.you]}  VS  ${emoji[result.computer]}`, (W - measureText(ctx, `${emoji[result.you]}  VS  ${emoji[result.computer]}`, 64)) / 2, 104, 64, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 140, 30, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 192, gw, 100, 20);
  text(ctx, verdict, gx + gw / 2 - measureText(ctx, verdict, 32) / 2, 240, 32, accent);

  text(ctx, `Result: ${result.result === 'win' ? `+$${result.payout}` : result.result === 'draw' ? 'Bet refunded' : `-$${result.bet}`}`, gx, 322, 24, '#cfd8ff');

  text(ctx, 'NEW WALLET BALANCE', gx, 372, 20, '#8ecae6', '400');
  bar(ctx, gx, 392, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 432, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Rock, paper, scissors — shoot your shot.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  POKEMON CARDS                                                     */
/* ------------------------------------------------------------------ */

/* ---------- POKEMON / POKEDEX — red/white ---------- */

function renderPokemon(user) {
  const c = lib();
  if (!c) return null;
  const RARITY_NAME = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary' };
  const rarityEmoji = (r) => ({ common: '⚪', uncommon: '🟢', rare: '🟡', legendary: '🔴' }[r] || '⚪');
  const list = user.pokemon || [];
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ef476f');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🐾  POKEMON COLLECTION  🐾', 72, 88, 44, '#ffd166');
  text(ctx, `${list.length} total pokemon`, 72, 126, 24, '#ffffff');

  const gx = 72; const gw = W - 144;
  const startY = 174;
  const rowH = 56;
  list.slice(0, 10).forEach((p, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(255,255,255,0.05)');
    text(ctx, `${rarityEmoji(p.rarity)} ${p.emoji} ${p.name}`, gx + 20, y + 26, 22, '#ffffff');
    text(ctx, `CP ${p.cp} • ${p.type} • ${RARITY_NAME[p.rarity]}`, gx + gw - 260, y + 26, 20, '#cfd8ff', '400');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Catch them when they spawn in chat!`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- POKE TOP — leaderboard with FB pics ---------- */

async function renderPokeTop(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 960;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ef476f');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🏆  POKEMON LEADERBOARD  🏆', 72, 88, 44, '#ffd166');
  text(ctx, 'Top collectors by pokemon caught', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 72;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bg = isViewer ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 12, 14, bg);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 28, r.name[0], '#ffd166');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 34, 26, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `${r.caught} caught  •  ${r.total} in box`, 160, y + 62, 20, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 40, 20, '#8ecae6', '400');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Gotta catch 'em all — and flex them.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  QUESTS CARDS                                                      */
/* ------------------------------------------------------------------ */

/* ---------- QUESTS — parchment ---------- */

function renderQuests(user, board) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8b4513');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#8b4513');
  text(ctx, '📜  DAILY QUESTS  📜', 72, 88, 44, '#ffd166');
  text(ctx, board.date, 72, 126, 24, '#cfd8ff', '400');

  const gx = 72; const gw = W - 144;
  const startY = 174;
  const rowH = 108;
  board.quests.slice(0, 3).forEach((q, i) => {
    const y = startY + i * rowH;
    const done = q.claimed ? '✅ CLAIMED' : q.done ? '🎁 READY' : '⏳ PROGRESS';
    panel(ctx, gx, y, gw, rowH - 10, 12, q.claimed ? 'rgba(6,214,160,0.15)' : q.done ? 'rgba(255,209,102,0.15)' : 'rgba(255,255,255,0.04)');
    text(ctx, `${q.index}. ${q.label}`, gx + 20, y + 24, 22, '#ffffff');
    text(ctx, `${q.progress}/${q.target}`, gx + 20, y + 50, 20, '#cfd8ff', '400');
    text(ctx, done, gx + gw - 140, y + 24, 20, q.claimed ? '#06d6a0' : q.done ? '#ffd166' : '#8ecae6');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Finish all 3 for a bonus chest. New board tomorrow.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- CLAIM / CLAIMBONUS — gold chest ---------- */

async function renderClaim(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8b4513');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🎁  QUEST COMPLETE  🎁', 72, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw, 140, 20);
  text(ctx, `Quest: "${result.quest.label}"`, gx + 20, 192, 22, '#cfd8ff', '400');
  text(ctx, `+$${result.rewardMoney.toLocaleString('en-US')}`, gx + 20, 226, 28, '#ffd166');
  if (result.rewardXp) text(ctx, `+${result.rewardXp} XP`, gx + 200, 226, 24, '#8ecae6');
  if (result.rewardGems) text(ctx, `+${result.rewardGems}💎`, gx + 300, 226, 24, '#c77dff');

  text(ctx, 'NEW WALLET BALANCE', gx, 312, 20, '#8ecae6', '400');
  bar(ctx, gx, 332, gw, 26, 1, '#ffd166');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 372, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Quest done. On to the next one.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  Module exports                                                    */
/* ------------------------------------------------------------------ */

module.exports = {
  available,
  renderProfile,
  renderPet,
  renderBalance,
  renderNetworth,
  renderBank,
  renderTop,
  renderPetRank,
  renderPetDex,
  renderDaily,
  renderWeekly,
  renderMonthly,
  renderWork,
  renderBeg,
  renderJackpot,
  renderLottery,
  renderScratch,
  renderTreasure,
  renderInventory,
  renderEnergy,
  renderSkills,
  renderGarage,
  renderCrime,
  renderHeist,
  renderRace,
  renderStats,
  renderBattle,
  renderDuel,
  renderArena,
  renderFarm,
  renderFarmRank,
  renderSlots,
  renderDice,
  renderCoinflip,
  renderRPS,
  renderPokemon,
  renderPokeTop,
  renderQuests,
  renderClaim,
  fetchProfilePic,
  drawAvatar,
  wealthTier,
  savageFooter,
};