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

async function renderProfile(user) {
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 48, 184, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 48, 184, 120, 120);
    ctx.restore();
  } else {
    ctx.fillStyle = '#8ecae6';
    ctx.beginPath(); ctx.arc(108, 244, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 108, 248);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  const cur = (user.xp || 0) - economy.xpThreshold(user.level || 1);
  const next = Math.max(1, economy.xpThreshold((user.level || 1) + 1) - economy.xpThreshold(user.level || 1));
  bar(ctx, 190, 220, 420, 24, cur / next, '#8ecae6');
  text(ctx, `${cur.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} XP`, 190, 260, 22, '#cfd8ff', '400');

  const rows = [
    ['💵 Cash', `$${(user.money || 0).toLocaleString('en-US')}`],
    ['🏦 Bank', `$${(user.bank || 0).toLocaleString('en-US')}`],
    ['💎 Gems', `${user.gems || 0}`],
    ['❤️ HP', `${Math.floor(user.hp || 0)} / ${economy.maxHp(user)}`],
    ['⚡ Energy', `${Math.floor(user.energy || 0)} / 100`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 290 + i * 40;
    text(ctx, label, 190, y, 26, '#cfd8ff', '400');
    text(ctx, value, 560, y, 26, '#ffffff');
  });

  const skills = ['hunt', 'fish', 'mine', 'farm', 'gta', 'rpg'];
  text(ctx, 'SKILLS', 650, 92, 26, '#8ecae6');
  skills.forEach((s, i) => {
    const y = 132 + i * 40;
    text(ctx, `${s.toUpperCase()} Lv.${skillLevel((user.skills || {})[s] || 0)}`, 650, y, 24, '#f5f5f5', '400');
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

async function renderBalance(user) {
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', t.color);
  text(ctx, `${t.emoji}  WALLET STATUS  ${t.emoji}`, 190, 86, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

  const gx = 150; const gw = W - 300;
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

async function renderNetworth(user) {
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', t.color);
  text(ctx, `${t.emoji}  NET WORTH REPORT  ${t.emoji}`, 190, 86, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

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

async function renderBank(user) {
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 200, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 205);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 110, 24, 'rgba(255,255,255,0.08)', '#8ecae6');
  text(ctx, '🏦  BANK STATEMENT  🏦', 190, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 126, 28, '#e8f4fd');

  const gx = 150; const gw = W - 300;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', '#8ecae6');
  text(ctx, '🎁  DAILY CLAIMED  🎁', 190, 86, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

  const gx = 150; const gw = W - 300;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 200, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 205);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 110, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, '📅  WEEKLY PAYDAY  📅', 190, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 126, 28, '#e8f4fd');

  const gx = 150; const gw = W - 300;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 200, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 205);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🗓️  MONTHLY PAYDAY  🗓️', 190, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 126, 28, '#ffffff');

  const gx = 150; const gw = W - 300;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', '#f78c6b');
  text(ctx, '💼  WORK COMPLETE  💼', 190, 86, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

  const gx = 150; const gw = W - 300;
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

async function renderEnergy(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H, '#f78c6b');

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 200, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 205);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  const maxHp = economy.maxHp(user);
  const hpBar = Math.max(0, Math.min(1, (user.hp || 0) / maxHp));
  const enBar = Math.max(0, Math.min(1, (user.energy || 0) / 100));

  panel(ctx, 150, 32, W - 182, 110, 24, 'rgba(255,255,255,0.08)', '#f78c6b');
  text(ctx, '⚡  ENERGY & HP  ⚡', 190, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 126, 28, '#ffffff');

  const gx = 150; const gw = W - 300;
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

async function renderSkills(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 200, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 205);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 110, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, '🎯  SKILL TREE  🎯', 190, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 126, 28, '#e8f4fd');

  const gx = 150; const gw = W - 300;

  const skillInfo = {
    hunt: { emoji: '🏹', label: 'Hunting' },
    fish: { emoji: '🎣', label: 'Fishing' },
    mine: { emoji: '⛏️', label: 'Mining' },
    farm: { emoji: '🌾', label: 'Farming' },
    gta: { emoji: '🚗', label: 'GTA' },
    rpg: { emoji: '⚔️', label: 'RPG' },
  };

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

async function renderGarage(user) {
  const c = lib();
  if (!c) return null;
  const gta = require('./services/gta');
  const s = { car: user.car, weapon: user.weapon, wanted: user.wanted || 0 };
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a1a');
  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 200, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 205);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 110, 24, 'rgba(255,255,255,0.08)', '#ef476f');
  text(ctx, '🚗  GARAGE  🚗', 190, 88, 44, '#ef476f');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 126, 28, '#ffffff');

  const gx = 150; const gw = W - 300;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 190, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

  const gx = 150; const gw = W - 300;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 190, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

  const gx = 150; const gw = W - 300;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, title, 190, 86, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

  const gx = 150; const gw = W - 300;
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

async function renderStats(user) {
  const c = lib();
  if (!c) return null;
  const ps = economy.rpg ? economy.rpg.playerStats(user) : null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8b4513');

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 120, 120);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(92, 210, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 92, 215);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 202, 110, 24, 'rgba(255,255,255,0.08)', '#8b4513');
  text(ctx, '⚔️  RPG STATS  ⚔️', 210, 88, 44, '#ffd166');
  text(ctx, `${user.name} — Lv.${user.level}`, 210, 126, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 170, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 170, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 220, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 225);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 128, 24, 'rgba(255,255,255,0.08)', accent);
  text(ctx, `${result.monster.emoji} ${result.monster.name} (Lv.${result.monster.level})${boss}`, 190, 86, 40, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 130, 30, '#ffffff');

  const gx = 150; const gw = W - 300;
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

  // Avatars
  const pics = { [user.id]: await fetchProfilePic(user.id, 64), [target.id]: await fetchProfilePic(target.id, 64) };

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#c77dff');
  text(ctx, '⚔️  DUEL  ⚔️', 72, 88, 44, '#c77dff');
  text(ctx, `${user.name}  VS  ${target.name}`, (W - measureText(ctx, `${user.name}  VS  ${target.name}`, 36)) / 2, 128, 36, '#ffffff');

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 162, gw / 2 - 10, 160, 16);
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 240, 56, user.name[0], '#c77dff');
  text(ctx, `❤️ Your HP`, gx + 20, 330, 22, '#cfd8ff', '400');
  text(ctx, `${Math.floor(result.hpLeft)}/${result.maxHp}`, gx + 20, 364, 28, '#ffffff');
  bar(ctx, gx + 20, 398, gw / 2 - 40, 16, Math.max(0, Math.min(1, result.hpLeft / result.maxHp)), '#06d6a0');

  panel(ctx, gx + gw / 2 + 10, 162, gw / 2 - 10, 160, 16);
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 240, 56, target.name[0], '#c77dff');
  text(ctx, `❤️ ${target.name} HP`, gx + gw / 2 + 30, 330, 22, '#cfd8ff', '400');
  text(ctx, `${Math.floor(result.targetHpLeft)}/${result.maxHp}`, gx + gw / 2 + 30, 364, 28, '#ffffff');
  bar(ctx, gx + gw / 2 + 30, 398, gw / 2 - 40, 16, Math.max(0, Math.min(1, result.targetHpLeft / result.maxHp)), '#ef476f');

  text(ctx, `${result.win ? `🏆 You won! +$${result.reward}` : '💀 You lost…'}`, gx, 440, 26, accent);
  text(ctx, `🏆 Arena rating: ${user.arenaRating || 1000}`, gx, 472, 22, '#ffd166');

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

  // Avatar
  const pic = await fetchProfilePic(user.id, 80);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 32, 150, 100, 100, 50);
    ctx.clip();
    ctx.drawImage(img, 32, 150, 100, 100);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(82, 200, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 82, 205);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 150, 32, W - 182, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '🎁  QUEST COMPLETE  🎁', 190, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24), 190, 126, 28, '#ffffff');

  const gx = 150; const gw = W - 300;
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
/*  USER-TO-USER CARDS — real names + Facebook profile pictures        */
/* ------------------------------------------------------------------ */

const petsSvc = require('./services/pets');

function petLabel(pet) {
  const sp = petsSvc.SPECIES[pet.species] || petsSvc.SPECIES.cat;
  return `${sp.emoji} ${pet.name} • ${sp.label}${pet.level ? ` • Lv.${pet.level}` : ''}${pet.trait ? ` • ${pet.trait}` : ''}`;
}

/* ---------- PAY — green/gold money transfer ---------- */

async function renderPay(from, to, amount) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 620;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#06d6a0');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '💸  CASH TRANSFER  💸', 72, 88, 44, '#ffd166');
  text(ctx, `${from.name}  →  ${to.name}`, 72, 126, 30, '#ffffff');

  const pics = { [from.id]: await fetchProfilePic(from.id), [to.id]: await fetchProfilePic(to.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 172, gw / 2 - 12, 300, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[from.id], gx + gw / 4, 280, 72, from.name[0], '#06d6a0');
  text(ctx, from.name, gx + gw / 4 - measureText(ctx, from.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '💵 SENDER', gx + gw / 4 - measureText(ctx, '💵 SENDER', 22) / 2, 434, 22, '#8ecae6', '400');
  text(ctx, `$${(from.money || 0).toLocaleString('en-US')}`, gx + gw / 4 - measureText(ctx, `$${(from.money || 0).toLocaleString('en-US')}`, 30) / 2, 482, 30, '#ffd166');

  panel(ctx, gx + gw / 2 + 12, 172, gw / 2 - 12, 300, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[to.id], gx + gw * 3 / 4, 280, 72, to.name[0], '#06d6a0');
  text(ctx, to.name, gx + gw * 3 / 4 - measureText(ctx, to.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '💵 RECEIVER', gx + gw * 3 / 4 - measureText(ctx, '💵 RECEIVER', 22) / 2, 434, 22, '#8ecae6', '400');
  text(ctx, `$${(to.money || 0).toLocaleString('en-US')}`, gx + gw * 3 / 4 - measureText(ctx, `$${(to.money || 0).toLocaleString('en-US')}`, 30) / 2, 482, 30, '#ffd166');

  text(ctx, '➡️', 460, 286, 86, '#ffd166');
  text(ctx, `$${amount.toLocaleString('en-US')}`, 460 - measureText(ctx, `$${amount.toLocaleString('en-US')}`, 56) / 2, 360, 56, '#ffffff', '800');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${from.name} paid ${to.name} $${amount.toLocaleString('en-US')}.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET GIFT — pink/purple ---------- */

async function renderPetGift(from, to, pet) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ff6b9d');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '🎁  PET GIFT  🎁', 72, 88, 44, '#ffd166');
  text(ctx, `${from.name}  →  ${to.name}`, 72, 126, 30, '#ffffff');

  const pics = { [from.id]: await fetchProfilePic(from.id), [to.id]: await fetchProfilePic(to.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 162, gw / 2 - 12, 220, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[from.id], gx + gw / 4, 250, 64, from.name[0], '#ff6b9d');
  text(ctx, from.name, gx + gw / 4 - measureText(ctx, from.name, 28) / 2, 340, 28, '#ffffff', '700');
  text(ctx, '🎁 GIVER', gx + gw / 4 - measureText(ctx, '🎁 GIVER', 20) / 2, 372, 20, '#ffd166', '400');

  panel(ctx, gx + gw / 2 + 12, 162, gw / 2 - 12, 220, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[to.id], gx + gw * 3 / 4, 250, 64, to.name[0], '#ff6b9d');
  text(ctx, to.name, gx + gw * 3 / 4 - measureText(ctx, to.name, 28) / 2, 340, 28, '#ffffff', '700');
  text(ctx, '🎁 RECIPIENT', gx + gw * 3 / 4 - measureText(ctx, '🎁 RECIPIENT', 20) / 2, 372, 20, '#ffd166', '400');

  text(ctx, petLabel(pet), 500 - measureText(ctx, petLabel(pet), 30) / 2, 470, 30, '#ffffff', '700');
  text(ctx, 'now belongs to', 500 - measureText(ctx, 'now belongs to', 24) / 2, 508, 24, '#ffd166', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${from.name} gifted ${pet.name} to ${to.name}. Pets are family.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET BREED — baby blue/pink ---------- */

async function renderPetBreed(user, target, mine, theirs, baby) {
  const c = lib();
  if (!c) return null;
  const W = 1000; const H = 780;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#4cc9f0');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#c77dff');
  text(ctx, '🐣  PET BREEDING  🐣', 72, 88, 44, '#c77dff');
  text(ctx, `${user.name}  ×  ${target.name}`, 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 162, gw / 2 - 14, 230, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 240, 56, user.name[0], '#4cc9f0');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 24) / 2, 320, 24, '#ffffff', '700');
  text(ctx, petLabel(mine), gx + gw / 4 - measureText(ctx, petLabel(mine), 20) / 2, 354, 20, '#ffd166', '400');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 230, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 240, 56, target.name[0], '#4cc9f0');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 24) / 2, 320, 24, '#ffffff', '700');
  text(ctx, petLabel(theirs), gx + gw * 3 / 4 - measureText(ctx, petLabel(theirs), 20) / 2, 354, 20, '#ffd166', '400');

  text(ctx, '❤️', 500, 330, 90, '#ef476f');
  text(ctx, '🐣', 500, 430, 120, '#ffffff');
  text(ctx, baby.name, 500 - measureText(ctx, baby.name, 40) / 2, 560, 40, '#ffffff', '800');
  text(ctx, petLabel(baby), 500 - measureText(ctx, petLabel(baby), 24) / 2, 600, 24, '#ffd166', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${mine.name} + ${theirs.name} had a baby: ${baby.name}. Fee paid, love multiplied.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET TRADE — orange/gold swap ---------- */

async function renderPetTrade(user, target, mine, theirs) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#f78c6b');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '🤝  PET TRADE  🤝', 72, 88, 44, '#ffd166');
  text(ctx, `${user.name}  ⇄  ${target.name}`, 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 162, gw / 2 - 12, 330, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#f78c6b');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, 'NOW HAS', gx + gw / 4 - measureText(ctx, 'NOW HAS', 20) / 2, 384, 20, '#ffd166', '400');
  text(ctx, petLabel(mine), gx + gw / 4 - measureText(ctx, petLabel(mine), 24) / 2, 424, 24, '#ffffff');

  panel(ctx, gx + gw / 2 + 12, 162, gw / 2 - 12, 330, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 260, 64, target.name[0], '#f78c6b');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, 'NOW HAS', gx + gw * 3 / 4 - measureText(ctx, 'NOW HAS', 20) / 2, 384, 20, '#ffd166', '400');
  text(ctx, petLabel(theirs), gx + gw * 3 / 4 - measureText(ctx, petLabel(theirs), 24) / 2, 424, 24, '#ffffff');

  text(ctx, '⇄', 460, 360, 110, '#ffd166');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Trade complete! ${user.name} now has ${mine.name}; ${target.name} now has ${theirs.name}.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET ARENA — red/purple PvP ---------- */

async function renderPetArena(user, target, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ef476f');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#c77dff');
  text(ctx, '⚔️  PET ARENA  ⚔️', 72, 88, 44, '#c77dff');
  text(ctx, `${user.name}  vs  ${target.name}`, 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 162, gw / 2 - 12, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#ef476f');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, petLabel(result.mine), gx + gw / 4 - measureText(ctx, petLabel(result.mine), 22) / 2, 390, 22, '#ffd166', '400');
  text(ctx, `Wins ${result.mine.wins || 0} • Battles ${result.mine.battles || 0}`, gx + gw / 4 - measureText(ctx, `Wins ${result.mine.wins || 0} • Battles ${result.mine.battles || 0}`, 20) / 2, 424, 20, '#cfd8ff', '400');

  panel(ctx, gx + gw / 2 + 12, 162, gw / 2 - 12, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 260, 64, target.name[0], '#ef476f');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, petLabel(result.theirs), gx + gw * 3 / 4 - measureText(ctx, petLabel(result.theirs), 22) / 2, 390, 22, '#ffd166', '400');
  text(ctx, `Wins ${result.theirs.wins || 0} • Battles ${result.theirs.battles || 0}`, gx + gw * 3 / 4 - measureText(ctx, `Wins ${result.theirs.wins || 0} • Battles ${result.theirs.battles || 0}`, 20) / 2, 424, 20, '#cfd8ff', '400');

  text(ctx, 'VS', 460, 300, 80, '#ffd166');
  text(ctx, result.win ? '🏆 VICTORY' : '💀 DEFEAT', 460 - measureText(ctx, result.win ? '🏆 VICTORY' : '💀 DEFEAT', 40) / 2, 450, 40, result.win ? '#06d6a0' : '#ffffff', '800');
  text(ctx, `${result.rounds} rounds • +${result.xpGain} pet XP`, 460 - measureText(ctx, `${result.rounds} rounds • +${result.xpGain} pet XP`, 24) / 2, 500, 24, '#ffffff', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, result.win
    ? `💬 ${result.mine.name} bested ${result.theirs.name}! +${result.xpGain} pet XP.`
    : `💬 ${result.theirs.name} won. ${result.mine.name} earned ${result.xpGain} pet XP for the effort.`,
    72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GUILD CARD — purple/gold ---------- */

async function renderGuildCard(guild, members, requester) {
  const c = lib();
  if (!c) return null;
  const W = 920;
  const maxRows = Math.min(10, members.length);
  const H = 300 + maxRows * 62 + 110;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '🏰  GUILD  🏰', 72, 88, 44, '#ffd166');
  text(ctx, String(guild.name || 'Unknown guild').slice(0, 34), 72, 126, 28, '#ffffff');

  const leader = members.find((m) => m.role === 'leader') || members[0];
  const leaderPic = leader ? await fetchProfilePic(leader.id) : null;
  const pics = await Promise.all(members.slice(0, 10).map((m) => fetchProfilePic(m.id)));
  if (leader) {
    panel(ctx, 72, 162, W - 144, 120, 16, 'rgba(255,255,255,0.08)', '#ffd166');
    await drawAvatar(ctx, leaderPic, 150, 222, 44, leader.name[0], '#c77dff');
    text(ctx, leader.name, 220, 218, 28, '#ffffff', '700');
    text(ctx, '👑 LEADER', 220, 248, 20, '#ffd166', '400');
  }

  const startY = 310;
  members.slice(0, 10).forEach((m, i) => {
    const y = startY + i * 58;
    panel(ctx, 72, y, W - 144, 50, 12, 'rgba(255,255,255,0.05)');
    drawAvatar(ctx, pics[i], 110, y + 25, 22, m.name[0], i === 0 ? '#ffd166' : '#c77dff');
    text(ctx, `${i + 1}. ${m.name}`, 150, y + 32, 24, '#ffffff', '600');
    const role = m.role === 'leader' ? '👑 LEADER' : '👤 Member';
    text(ctx, role, W - 210, y + 32, 20, '#8ecae6', '400');
  });
  if (members.length > 10) {
    text(ctx, `…and ${members.length - 10} more member${members.length - 10 === 1 ? '' : 's'}`, 72, 310 + maxRows * 58 + 10, 20, '#cfd8ff', '400');
  }

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${guild.name} • ${members.length}/20 members • requested by ${requester.name}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- USER PROFILE — blue/cyan ---------- */

async function renderUserinfo(user, viewer) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 760;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#118ab2');

  panel(ctx, 32, 32, W - 64, 120, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '👤  USER PROFILE  👤', 72, 88, 44, '#ffd166');
  text(ctx, `${user.name} (${user.id})`, 72, 126, 28, '#ffffff');

  const pic = await fetchProfilePic(user.id);
  panel(ctx, 72, 176, 280, 340, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pic, 212, 310, 110, user.name[0], '#118ab2');
  text(ctx, user.name, 72, 540, 30, '#ffffff', '700');
  text(ctx, `ID ${user.id}`, 72, 576, 22, '#8ecae6', '400');

  const rows = [
    ['💵 Cash', `$${(user.money || 0).toLocaleString('en-US')}`],
    ['🏦 Bank', `$${(user.bank || 0).toLocaleString('en-US')}`],
    ['💎 Gems', `${user.gems || 0}`],
    ['⭐ Level', `Lv.${user.level || 1} • ${(user.xp || 0).toLocaleString('en-US')} XP`],
    ['❤️ HP / ⚡ Energy', `${Math.floor(user.hp || 0)} / ${Math.floor(user.energy || 0)}/100`],
    ['🐾 Pets', `${(user.pets || []).length}`],
    ['🌾 Farm plots', `${(user.farm && user.farm.plots || []).length}`],
    ['🏰 Guild', user.guild ? user.guild.name : 'none'],
    ['⚔️ Arena rating', `${user.arenaRating || 1000}`],
    ['⚔️ Duels', `${(user.duelsWon || 0)}W / ${(user.duelsLost || 0)}L`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 196 + i * 48;
    panel(ctx, 384, y - 26, 480, 42, 10, 'rgba(255,255,255,0.06)');
    text(ctx, label, 404, y + 8, 22, '#cfd8ff', '400');
    text(ctx, value, 700, y + 10, 22, '#ffffff', '700');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Requested by ${viewer ? viewer.name : 'admin'}. Owner-only lookup.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- ADMIN ACTION — per-action accent ---------- */

async function renderAdminAction(user, action, detail, viewer) {
  const c = lib();
  if (!c) return null;
  const actions = {
    ban: { icon: '⛔', label: 'USER BANNED', color: '#ef476f' },
    unban: { icon: '✅', label: 'BAN LIFTED', color: '#06d6a0' },
    kick: { icon: '👢', label: 'MEMBER REMOVED', color: '#f78c6b' },
    givemoney: { icon: '💵', label: 'CASH GRANTED', color: '#ffd166' },
    giveitem: { icon: '📦', label: 'ITEM GRANTED', color: '#8ecae6' },
    setlevel: { icon: '⭐', label: 'LEVEL SET', color: '#c77dff' },
    setuserxp: { icon: '⭐', label: 'XP SET', color: '#ffd166' },
    setuserbank: { icon: '🏦', label: 'BANK SET', color: '#118ab2' },
    clearuser: { icon: '🧹', label: 'USER RESET', color: '#636e72' },
    resetcooldowns: { icon: '⏳', label: 'COOLDOWNS RESET', color: '#8ecae6' },
  };
  const a = actions[action] || actions.clearuser;
  const W = 920; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#2b2d42');

  panel(ctx, 32, 32, W - 64, 120, 24, 'rgba(255,255,255,0.08)', a.color);
  text(ctx, `${a.icon}  ${a.label}  ${a.icon}`, 72, 88, 42, a.color);
  text(ctx, `Target: ${user.name} (${user.id})`, 72, 130, 28, '#ffffff');

  const pic = await fetchProfilePic(user.id);
  panel(ctx, 72, 180, 300, 320, 16, 'rgba(255,255,255,0.06)');
  await drawAvatar(ctx, pic, 222, 300, 96, user.name[0], a.color);
  text(ctx, user.name, 72, 440, 30, '#ffffff', '700');
  text(ctx, `ID ${user.id}`, 72, 476, 22, '#cfd8ff', '400');

  panel(ctx, 400, 180, 464, 320, 16, 'rgba(255,255,255,0.06)');
  text(ctx, detail, 432, 260, 28, '#ffffff', '700');
  text(ctx, `Performed by ${viewer ? viewer.name : 'admin'}`, 432, 420, 24, '#ffd166', '400');
  text(ctx, `Action: ${action} • chat admin`, 432, 460, 22, '#cfd8ff', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${a.label}: ${user.name}.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BANNED LIST — gold/red ---------- */

async function renderBannedList(entries) {
  const c = lib();
  if (!c) return null;
  const list = entries.slice(0, 10);
  const W = 920;
  const H = 200 + list.length * 62 + (entries.length > 10 ? 40 : 0) + 110;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ef476f');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '🚫  CHAT BAN LIST  🚫', 72, 88, 44, '#ffd166');
  text(ctx, `${entries.length} banned user${entries.length === 1 ? '' : 's'} in this chat`, 72, 126, 26, '#ffffff');

  const pics = await Promise.all(list.map((e) => fetchProfilePic(e.id)));
  list.forEach((e, i) => {
    const y = 170 + i * 62;
    panel(ctx, 72, y, W - 144, 54, 12, 'rgba(255,255,255,0.08)');
    drawAvatar(ctx, pics[i], 116, y + 27, 26, (e.name || e.id)[0], '#ffd166');
    text(ctx, e.name || e.id, 160, y + 34, 26, '#ffffff', '700');
    text(ctx, `ID ${e.id} • since ${e.since ? new Date(e.since).toLocaleDateString('en-US') : 'unknown'}`, 160, y + 54, 18, '#ffd166', '400');
  });
  if (entries.length > 10) {
    text(ctx, `…and ${entries.length - 10} more banned user${entries.length - 10 === 1 ? '' : 's'}`, 72, 170 + list.length * 62 + 6, 22, '#ffffff', '400');
  }

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Bans apply to this chat only — unban with !unban @tag.', 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- USER ID — cyan ---------- */

async function renderUserId(user, threadID) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8ecae6');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.12)', '#c77dff');
  text(ctx, '🪪  USER ID  🪪', 72, 88, 44, '#c77dff');
  text(ctx, `${user.name} • ${user.id}`, 72, 126, 30, '#ffffff');

  const pic = await fetchProfilePic(user.id);
  panel(ctx, 72, 170, 360, 300, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pic, 252, 300, 100, user.name[0], '#8ecae6');
  text(ctx, user.name, 72, 470, 32, '#ffffff', '700');
  text(ctx, `User ID: ${user.id}`, 72, 510, 24, '#c77dff', '700');

  panel(ctx, 460, 170, 404, 300, 16, 'rgba(255,255,255,0.08)');
  text(ctx, '🧵 THREAD ID', 496, 226, 26, '#ffd166');
  text(ctx, String(threadID || 'n/a'), 496, 272, 30, '#ffffff', '700');
  text(ctx, '👤 YOU', 496, 350, 24, '#8ecae6');
  text(ctx, `${user.name} (${user.id})`, 496, 386, 24, '#ffffff', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 IDs are Facebook user/thread IDs — never share them publicly.', 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- HOT OR NOT — red/pink ---------- */

async function renderHotOrNot(user, target, score) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 580;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ef476f');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '🔥  HOT OR NOT  🔥', 72, 88, 44, '#ffd166');
  text(ctx, `${user.name} rates ${target.name}`, 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 190, 280, 84, user.name[0], '#ef476f');
  await drawAvatar(ctx, pics[target.id], 730, 280, 84, target.name[0], '#ef476f');
  text(ctx, user.name, 190 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 730 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');

  const stars = '❤️'.repeat(score) + '🤍'.repeat(10 - score);
  text(ctx, stars, 460 - measureText(ctx, stars, 64) / 2, 330, 64, '#ffd166');
  text(ctx, `${score}/10`, 460 - measureText(ctx, `${score}/10`, 44) / 2, 410, 44, '#ffffff', '800');
  text(ctx, score >= 8 ? 'Absolutely fire 🔥' : score >= 5 ? 'Pretty solid 👍' : 'Not today 😅', 460 - measureText(ctx, score >= 8 ? 'Absolutely fire 🔥' : score >= 5 ? 'Pretty solid 👍' : 'Not today 😅', 26) / 2, 452, 26, '#ffd166', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} rated ${target.name} ${score}/10.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GUESS THE AGE — blue/orange ---------- */

async function renderGuessAge(user, target, guess) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 580;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#4cc9f0');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.12)', '#ffd166');
  text(ctx, '🎂  GUESS THE AGE  🎂', 72, 88, 44, '#ffd166');
  text(ctx, `${user.name} guesses ${target.name}'s age`, 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 210, 280, 84, user.name[0], '#4cc9f0');
  await drawAvatar(ctx, pics[target.id], 710, 280, 84, target.name[0], '#4cc9f0');
  text(ctx, user.name, 210 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 710 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');

  text(ctx, `🎈 ${guess}`, 460 - measureText(ctx, `🎈 ${guess}`, 92) / 2, 350, 92, '#ffd166');
  text(ctx, 'years old?!', 460 - measureText(ctx, 'years old?!', 36) / 2, 420, 36, '#ffffff', '700');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} guessed ${guess} for ${target.name}. Only one of you is right.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  Module exports                                                    */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  SOCIAL CARDS                                                      */
/* ------------------------------------------------------------------ */

/* ---------- COUPLE — pink/red ---------- */

async function renderCouple(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ff6b9d');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '💍  COUPLE  💍', 72, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const gx = 72; const gw = W - 144;

  if (user.partner) {
    const pics = {};
    pics[user.id] = await fetchProfilePic(user.id);
    pics[user.partner.id] = await fetchProfilePic(user.partner.id);
    panel(ctx, gx, 172, gw / 2 - 10, 220, 16, 'rgba(255,255,255,0.08)');
    await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 60, user.name[0], '#ff6b9d');
    text(ctx, user.name, gx + gw / 4, 350, 28, '#ffffff', '700', 'sans-serif');
    text(ctx, `💍 Partner (Lv.${user.level})`, gx + gw / 4, 380, 20, '#ffd166', '400');
    panel(ctx, gx + gw / 2 + 10, 172, gw / 2 - 10, 220, 16, 'rgba(255,255,255,0.08)');
    await drawAvatar(ctx, pics[user.partner.id], gx + gw * 3 / 4, 260, 60, user.partner.name[0], '#ff6b9d');
    text(ctx, user.partner.name, gx + gw * 3 / 4, 350, 28, '#ffffff', '700', 'sans-serif');
    text(ctx, `💍 Partner (Lv.${user.level})`, gx + gw * 3 / 4, 380, 20, '#ffd166', '400');
    text(ctx, `💍 Married since ${new Date(user.partner.since).toLocaleDateString('en-US')}`, gx, 440, 22, '#ffffff');
  } else {
    panel(ctx, gx, 172, gw, 220, 16, 'rgba(255,255,255,0.08)');
    text(ctx, '💔 Single', gx + gw / 2 - measureText(ctx, '💔 Single', 40) / 2, 280, 40, '#ef476f');
    text(ctx, 'Marry someone with !marry @tag', gx + gw / 2 - measureText(ctx, 'Marry someone with !marry @tag', 24) / 2, 330, 24, '#cfd8ff', '400');
  }

  if (user.bestie) {
    text(ctx, `👯 Bestie: ${user.bestie.name} (Lv.${user.level})`, gx, 480, 22, '#8ecae6', '400');
  }

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Love is love — and friendship is always there.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SHIP — purple/pink compatibility ---------- */

async function renderShip(user, target, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#6a0dad');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ff6b9d');
  text(ctx, '💘  SHIP CHECK  💘', 72, 88, 44, '#ff6b9d');
  text(ctx, String(user.name || 'Player').slice(0, 24) + '  ❤️  ' + String(target.name || 'Player').slice(0, 24), 72, 126, 30, '#ffffff');

  const pics = {};
  pics[user.id] = await fetchProfilePic(user.id);
  pics[target.id] = await fetchProfilePic(target.id);
  const midX = W / 2;

  await drawAvatar(ctx, pics[user.id], 160, 240, 80, user.name[0], '#6a0dad');
  await drawAvatar(ctx, pics[target.id], 760, 240, 80, target.name[0], '#6a0dad');

  text(ctx, user.name, 100, 350, 28, '#ffffff', '700');
  text(ctx, target.name, 760 - measureText(ctx, target.name, 28) - 40, 350, 28, '#ffffff', '700');

  text(ctx, '❤️', midX - 40, 340, 80, '#ff6b9d');

  const score = result.score;
  const barW = W - 240;
  const barX = 120;
  const barY = 430;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, barX, barY, barW, 40, 20); ctx.fill();
  const fill = Math.max(40, Math.min(barW, barW * score / 100));
  ctx.fillStyle = score >= 90 ? '#06d6a0' : score >= 75 ? '#ffd166' : '#ff6b9d';
  roundRect(ctx, barX, barY, fill, 40, 20); ctx.fill();
  text(ctx, `${score}% — ${result.label}`, midX - measureText(ctx, `${score}% — ${result.label}`, 30) / 2, 490, 30, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${score >= 90 ? 'Soulmate energy detected.' : score >= 75 ? 'Pretty good chemistry.' : 'Just friends is fine too.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PAIR — beautiful matchmaking with love meter ---------- */

async function renderPair(user, target, result) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 720;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Romantic pink-purple gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1a0a2e');
  bg.addColorStop(0.35, '#2e1a47');
  bg.addColorStop(0.7, '#4a1a6b');
  bg.addColorStop(1, '#1a0a2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Sparkle accents
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  for (let i = 0; i < 25; i++) {
    const sx = (i * 137) % W;
    const sy = (i * 73) % H;
    ctx.beginPath(); ctx.arc(sx, sy, 1.5, 0, Math.PI * 2); ctx.fill();
  }

  // Header panel
  panel(ctx, 32, 32, W - 64, 120, 24, 'rgba(255,255,255,0.07)', '#ff6b9d', 2);
  text(ctx, '✨  PAIR MATCH  ✨', 72, 90, 46, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 22) + '  💕  ' + String(target.name || 'Player').slice(0, 22), 72, 130, 30, '#ffffff');

  // Two avatars side by side
  const pics = {};
  pics[user.id] = await fetchProfilePic(user.id);
  pics[target.id] = await fetchProfilePic(target.id);
  const midX = W / 2;

  await drawAvatar(ctx, pics[user.id], 170, 300, 85, user.name[0], '#ff6b9d');
  await drawAvatar(ctx, pics[target.id], 750, 300, 85, target.name[0], '#8ecae6');

  text(ctx, user.name, 100, 415, 30, '#ffffff', '700');
  text(ctx, target.name, 750 - measureText(ctx, target.name, 30) - 40, 415, 30, '#ffffff', '700');

  // Big heart in the middle
  text(ctx, '💖', midX - 45, 385, 100, '#ff6b9d');

  // Love meter bar
  const score = result.score;
  const barW = W - 240;
  const barX = 120;
  const barY = 520;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, barX, barY, barW, 44, 22); ctx.fill();
  const fill = Math.max(40, Math.min(barW, barW * score / 100));
  ctx.fillStyle = score >= 90 ? '#06d6a0' : score >= 75 ? '#ffd166' : score >= 60 ? '#8ecae6' : '#ff6b9d';
  const g = ctx.createLinearGradient(barX, barY, barX + fill, barY);
  g.addColorStop(0, ctx.fillStyle);
  g.addColorStop(1, '#ffffff');
  ctx.fillStyle = g;
  roundRect(ctx, barX, barY, fill, 44, 22); ctx.fill();

  text(ctx, `LOVE METER: ${score}%`, barX, barY - 18, 24, '#ffd166', '700');
  text(ctx, result.label, midX - measureText(ctx, result.label, 26) / 2, barY + 78, 26, '#ffffff', '700');

  // Decorative divider with symbols
  text(ctx, '🌸  ♡  ♢  ♤  ♧  🌸', midX - measureText(ctx, '🌸  ♡  ♢  ♤  ♧  🌸', 20) / 2, barY + 125, 20, 'rgba(255,255,255,0.5)', '400');

  // Footer
  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  const msg = score >= 90 ? 'Destined to be together. 💍'
    : score >= 75 ? 'A beautiful match. 💞'
    : score >= 60 ? 'Great potential. ✨'
    : score >= 40 ? 'Getting along well. 🙂'
    : 'Opposites attract — give it a chance. ⚡';
  text(ctx, `💬 ${msg}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PROPOSE — romantic proposal card ---------- */

async function renderPropose(from, to) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 720;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Romantic rose-gold gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2d1a3e');
  bg.addColorStop(0.3, '#4a1a5a');
  bg.addColorStop(0.7, '#8a2b5a');
  bg.addColorStop(1, '#2d1a3e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Sparkle accents
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 30; i++) {
    const sx = (i * 149) % W;
    const sy = (i * 89) % H;
    const r = 1 + (i % 3);
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
  }

  // Header panel
  panel(ctx, 32, 32, W - 64, 120, 24, 'rgba(255,255,255,0.07)', '#ff6b9d', 2);
  text(ctx, '💍  WILL YOU MARRY ME?  💍', 72, 90, 46, '#ffd166');
  text(ctx, String(from.name || 'Someone').slice(0, 22) + '  ❤️  ' + String(to.name || 'Someone').slice(0, 22), 72, 130, 30, '#ffffff');

  // Two avatars side by side
  const pics = {};
  pics[from.id] = await fetchProfilePic(from.id);
  pics[to.id] = await fetchProfilePic(to.id);
  const midX = W / 2;

  await drawAvatar(ctx, pics[from.id], 170, 300, 85, from.name[0], '#ff6b9d');
  await drawAvatar(ctx, pics[to.id], 750, 300, 85, to.name[0], '#8ecae6');

  text(ctx, from.name, 100, 415, 30, '#ffffff', '700');
  text(ctx, to.name, 750 - measureText(ctx, to.name, 30) - 40, 415, 30, '#ffffff', '700');

  // Ring in the middle
  text(ctx, '💍', midX - 40, 380, 90, '#ffd166');

  // Proposal arrow
  text(ctx, '➜', midX - 15, 510, 60, '#ff6b9d', '700');

  // Decorative divider
  text(ctx, '🌸  ♡  ♢  ♤  ♧  ♡  🌸', midX - measureText(ctx, '🌸  ♡  ♢  ♤  ♧  ♡  🌸', 20) / 2, 555, 20, 'rgba(255,255,255,0.5)', '400');

  // Footer
  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  const msg = `${from.name} is asking ${to.name} to be their forever. Say yes with \`!acceptpropose\` or decline with \`!declinepropose\`.`; 
  text(ctx, `💬 ${msg}`, 72, H - 26, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- FRIENDS — cyan/purple social circle ---------- */

async function renderFriends(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#8ecae6');
  text(ctx, '👯  SOCIAL CIRCLE  👯', 72, 88, 44, '#8ecae6');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const gx = 72; const gw = W - 144;

  if (user.partner) {
    const pics = { [user.id]: await fetchProfilePic(user.id), [user.partner.id]: await fetchProfilePic(user.partner.id) };
    panel(ctx, gx, 162, gw / 2 - 10, 180, 16, 'rgba(255,255,255,0.08)');
    await drawAvatar(ctx, pics[user.partner.id], gx + gw / 4, 240, 48, user.partner.name[0], '#ff6b9d');
    text(ctx, user.partner.name, gx + gw / 4 - measureText(ctx, user.partner.name, 24) / 2, 310, 24, '#ffffff', '700');
    text(ctx, '💍 Partner', gx + gw / 4, 336, 18, '#ffd166', '400');
  } else {
    panel(ctx, gx, 162, gw / 2 - 10, 180, 16, 'rgba(255,255,255,0.05)');
    text(ctx, '💔 No partner', gx + gw / 4 - measureText(ctx, '💔 No partner', 24) / 2, 250, 24, '#8ecae6', '400');
  }

  if (user.bestie) {
    const pics = { [user.id]: await fetchProfilePic(user.id), [user.bestie.id]: await fetchProfilePic(user.bestie.id) };
    panel(ctx, gx + gw / 2 + 10, 162, gw / 2 - 10, 180, 16, 'rgba(255,255,255,0.08)');
    await drawAvatar(ctx, pics[user.bestie.id], gx + gw * 3 / 4, 240, 48, user.bestie.name[0], '#06d6a0');
    text(ctx, user.bestie.name, gx + gw * 3 / 4 - measureText(ctx, user.bestie.name, 24) / 2, 310, 24, '#ffffff', '700');
    text(ctx, '👯 Bestie', gx + gw * 3 / 4, 336, 18, '#06d6a0', '400');
  } else {
    panel(ctx, gx + gw / 2 + 10, 162, gw / 2 - 10, 180, 16, 'rgba(255,255,255,0.05)');
    text(ctx, '👯 No bestie', gx + gw * 3 / 4 - measureText(ctx, '👯 No bestie', 24) / 2, 250, 24, '#8ecae6', '400');
  }

  if (user.crush) {
    const pics = { [user.crush.id]: await fetchProfilePic(user.crush.id) };
    panel(ctx, gx, 372, gw, 120, 16, 'rgba(255,255,255,0.08)');
    await drawAvatar(ctx, pics[user.crush.id], gx + 100, 430, 44, user.crush.name[0], '#c77dff');
    text(ctx, user.crush.name, gx + 180, 418, 26, '#ffffff', '700');
    text(ctx, '💘 Crush (secret)', gx + 180, 444, 20, '#c77dff', '400');
  } else {
    panel(ctx, gx, 372, gw, 120, 16, 'rgba(255,255,255,0.05)');
    text(ctx, '💘 No crush', gx + 100, 430, 24, '#8ecae6', '400');
  }

  if (user.nickname) {
    text(ctx, `🏷️ Nickname: ${user.nickname}`, gx, 512, 22, '#ffd166', '400');
  }

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Your people. Cherish them.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RELATIONSHIP STATUS — red ---------- */

async function renderRelationshipStatus(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ff6b9d');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '💍  RELATIONSHIP STATUS  💍', 72, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const gx = 72; const gw = W - 144;

  if (user.partner) {
    const pics = { [user.id]: await fetchProfilePic(user.id), [user.partner.id]: await fetchProfilePic(user.partner.id) };
    panel(ctx, gx, 172, gw / 2 - 10, 200, 16, 'rgba(255,255,255,0.08)');
    await drawAvatar(ctx, pics[user.id], gx + gw / 4, 250, 60, user.name[0], '#ff6b9d');
    text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 26) / 2, 340, 26, '#ffffff', '700');
    text(ctx, `💍 Since ${new Date(user.partner.since).toLocaleDateString('en-US')}`, gx + gw / 4, 370, 20, '#ffd166', '400');
    panel(ctx, gx + gw / 2 + 10, 172, gw / 2 - 10, 200, 16, 'rgba(255,255,255,0.08)');
    await drawAvatar(ctx, pics[user.partner.id], gx + gw * 3 / 4, 250, 60, user.partner.name[0], '#ff6b9d');
    text(ctx, user.partner.name, gx + gw * 3 / 4 - measureText(ctx, user.partner.name, 26) / 2, 340, 26, '#ffffff', '700');
    text(ctx, `💍 Partner`, gx + gw * 3 / 4, 370, 20, '#ffd166', '400');
    const days = Math.floor((Date.now() - new Date(user.partner.since)) / 86400000);
    text(ctx, `💍 Together for ${days} day${days === 1 ? '' : 's'}`, gx, 420, 24, '#ffffff');
  } else {
    panel(ctx, gx, 172, gw, 200, 16, 'rgba(255,255,255,0.08)');
    text(ctx, '💔 Single', gx + gw / 2 - measureText(ctx, '💔 Single', 40) / 2, 270, 40, '#ef476f');
    text(ctx, 'Marry someone with !marry @tag', gx + gw / 2 - measureText(ctx, 'Marry someone with !marry @tag', 24) / 2, 320, 24, '#cfd8ff', '400');
  }

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Love is patient — and time flies with your person.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- ANNIVERSARY — gold/rose ---------- */

async function renderAnniversary(user, partner, days) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#1a1a2e');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '💍  ANNIVERSARY  💍', 72, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [partner.id]: await fetchProfilePic(partner.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 172, gw / 2 - 10, 240, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 70, user.name[0], '#ffd166');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 30) / 2, 370, 30, '#ffffff', '700');
  text(ctx, '💍 You', gx + gw / 4, 400, 22, '#ffd166', '400');

  panel(ctx, gx + gw / 2 + 10, 172, gw / 2 - 10, 240, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[partner.id], gx + gw * 3 / 4, 260, 70, partner.name[0], '#ff6b9d');
  text(ctx, partner.name, gx + gw * 3 / 4 - measureText(ctx, partner.name, 30) / 2, 370, 30, '#ffffff', '700');
  text(ctx, '💍 Your partner', gx + gw * 3 / 4, 400, 22, '#ff6b9d', '400');

  const since = new Date(user.partner.since);
  text(ctx, `💍 ${days} day${days === 1 ? '' : 's'} together since ${since.toLocaleDateString('en-US')}`, gx, 460, 26, '#ffd166');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${days >= 365 ? 'One full year! 🎉' : 'Still growing together.'}`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- LOVE LETTER — pink/purple ---------- */

async function renderLoveLetter(user, target) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ff6b9d');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#c77dff');
  text(ctx, '💌  LOVE LETTER  💌', 72, 88, 44, '#c77dff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 172, gw / 2 - 10, 180, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 240, 60, user.name[0], '#ff6b9d');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 26) / 2, 330, 26, '#ffffff', '700');
  text(ctx, '💌 From', gx + gw / 4, 356, 20, '#c77dff', '400');

  panel(ctx, gx + gw / 2 + 10, 172, gw / 2 - 10, 180, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 240, 60, target.name[0], '#ff6b9d');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 26) / 2, 330, 26, '#ffffff', '700');
  text(ctx, '💌 To', gx + gw * 3 / 4, 356, 20, '#c77dff', '400');

  panel(ctx, gx, 382, gw, 140, 16, 'rgba(255,255,255,0.08)');
  text(ctx, 'My dearest,', gx + 20, 410, 26, '#ffd166');
  text(ctx, 'Every moment with you feels like a jackpot.', gx + 20, 440, 24, '#ffffff', '400');
  text(ctx, 'Forever yours,', gx + 20, 476, 24, '#ffffff', '400');
  text(ctx, String(user.name || 'Player').slice(0, 24), gx + gw - 20 - measureText(ctx, String(user.name || 'Player').slice(0, 24), 24), 476, 24, '#ffd166');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Love letters are forever.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- FRIENDSHIP TEST — cyan/blue ---------- */

async function renderFriendshipTest(user, target, score, comment) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#06d6a0');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#8ecae6');
  text(ctx, '👯  FRIENDSHIP TEST  👯', 72, 88, 44, '#8ecae6');
  text(ctx, String(user.name || 'Player').slice(0, 24) + '  ↔  ' + String(target.name || 'Player').slice(0, 24), 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };

  await drawAvatar(ctx, pics[user.id], 160, 240, 80, user.name[0], '#06d6a0');
  await drawAvatar(ctx, pics[target.id], 760, 240, 80, target.name[0], '#06d6a0');

  text(ctx, user.name, 100, 350, 28, '#ffffff', '700');
  text(ctx, target.name, 760 - measureText(ctx, target.name, 28) - 40, 350, 28, '#ffffff', '700');
  text(ctx, '↔', 440, 340, 60, '#ffd166');

  const barW = W - 240;
  const barX = 120;
  const barY = 430;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, barX, barY, barW, 40, 20); ctx.fill();
  const fill = Math.max(40, Math.min(barW, barW * score / 100));
  ctx.fillStyle = score >= 80 ? '#06d6a0' : score >= 50 ? '#ffd166' : '#ef476f';
  roundRect(ctx, barX, barY, fill, 40, 20); ctx.fill();
  text(ctx, `${score}/100 — ${comment}`, 460 - measureText(ctx, `${score}/100 — ${comment}`, 28) / 2, 490, 28, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Friendship is a two-way street.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SOCIAL RANK — gold/red leaderboard with FB pics ---------- */

async function renderSocialRank(users, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 960;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ffd166');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ef476f');
  text(ctx, '🏆  SOCIAL LEADERBOARD  🏆', 72, 88, 44, '#ef476f');
  text(ctx, 'Most married, most besties, most crushes', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 72;
  users.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const bg = 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 12, 14, bg);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 28, r.name[0], '#ef476f');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 34, 26, '#ffffff');
    text(ctx, `${r.label}`, 160, y + 62, 20, '#cfd8ff', '400');

    const v = `${r.count}`;
    const vw = measureText(ctx, v, 24);
    text(ctx, v, W - 104 - vw, y + 40, 24, '#06d6a0');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Social stats show the real winners.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RATE — yellow/orange ---------- */

async function renderRate(user, target, score) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ffd166');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ef476f');
  text(ctx, '⭐  RATING  ⭐', 72, 88, 44, '#ef476f');
  text(ctx, String(user.name || 'Player').slice(0, 24) + ' rates ' + String(target.name || 'Player').slice(0, 24), 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };

  await drawAvatar(ctx, pics[user.id], 160, 250, 80, user.name[0], '#ffd166');
  await drawAvatar(ctx, pics[target.id], 760, 250, 80, target.name[0], '#ffd166');

  text(ctx, user.name, 100, 370, 28, '#ffffff', '700');
  text(ctx, target.name, 760 - measureText(ctx, target.name, 28) - 40, 370, 28, '#ffffff', '700');

  const stars = '★'.repeat(score) + '☆'.repeat(10 - score);
  text(ctx, stars, 460 - measureText(ctx, stars, 72) / 2, 320, 72, '#ff9f1c');

  text(ctx, `${score}/10`, 460 - measureText(ctx, `${score}/10`, 40) / 2, 380, 40, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Everyone gets a rating.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- MARRY / WEDDING — pink/red ---------- */

async function renderMarry(user, partner) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ff6b9d');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '💍  WEDDING  💍', 72, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 24) + '  ❤️  ' + String(partner.name || 'Player').slice(0, 24), 72, 126, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [partner.id]: await fetchProfilePic(partner.id) };

  await drawAvatar(ctx, pics[user.id], 200, 260, 100, user.name[0], '#ff6b9d');
  await drawAvatar(ctx, pics[partner.id], 720, 260, 100, partner.name[0], '#ff6b9d');

  text(ctx, '❤️', 460, 300, 120, '#ffd166');

  text(ctx, user.name, 200 - measureText(ctx, user.name, 30) / 2, 400, 30, '#ffffff', '700');
  text(ctx, partner.name, 720 - measureText(ctx, partner.name, 30) / 2, 400, 30, '#ffffff', '700');
  text(ctx, `💍 Married! Congratulations!`, 460 - measureText(ctx, '💍 Married! Congratulations!', 34) / 2, 320, 34, '#ffd166');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Love you forever.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BESTIE — purple/cyan ---------- */

async function renderBestie(user, target) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#c77dff');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#8ecae6');
  text(ctx, '👯  BESTIE SET  👯', 72, 88, 44, '#8ecae6');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };

  await drawAvatar(ctx, pics[user.id], 200, 260, 80, user.name[0], '#c77dff');
  await drawAvatar(ctx, pics[target.id], 720, 260, 80, target.name[0], '#06d6a0');

  text(ctx, '💞', 460, 300, 100, '#ffd166');
  text(ctx, user.name, 200 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 720 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, `👯 ${target.name} is now ${user.name}'s bestie!`, 460 - measureText(ctx, `👯 ${target.name} is now ${user.name}'s bestie!`, 24) / 2, 320, 24, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Besties are forever.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- CRUSH — pink ---------- */

async function renderCrush(user, target) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ff6b9d');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#c77dff');
  text(ctx, '💘  CRUSH SET  💘', 72, 88, 44, '#c77dff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };

  await drawAvatar(ctx, pics[user.id], 200, 260, 80, user.name[0], '#ff6b9d');
  await drawAvatar(ctx, pics[target.id], 720, 260, 80, target.name[0], '#ff6b9d');

  text(ctx, '💓', 460, 300, 100, '#ef476f');
  text(ctx, user.name, 200 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 720 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, `💘 You now have a crush on ${target.name} (it's a secret)`, 460 - measureText(ctx, `💘 You now have a crush on ${target.name} (it's a secret)`, 22) / 2, 320, 22, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Shhh — it's your secret crush.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DIVORCE / BREAKUP — gray/red ---------- */

async function renderDivorce(user, ex, kind) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#636e72');

  const accent = '#ef476f';
  const title = kind === 'divorce' ? '💔  DIVORCE  💔' : '💔  BREAKUP  💔';

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', accent);
  text(ctx, title, 72, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24) + '  vs  ' + String(ex.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [ex.id]: await fetchProfilePic(ex.id) };

  await drawAvatar(ctx, pics[user.id], 200, 260, 80, user.name[0], '#636e72');
  await drawAvatar(ctx, pics[ex.id], 720, 260, 80, ex.name[0], '#636e72');

  text(ctx, '💔', 460, 300, 100, '#ef476f');
  text(ctx, user.name, 200 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, ex.name, 720 - measureText(ctx, ex.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, kind === 'divorce' ? `${user.name} divorced ${ex.name}.` : `${user.name} and ${ex.name} are no longer together.`, 460 - measureText(ctx, kind === 'divorce' ? `${user.name} divorced ${ex.name}.` : `${user.name} and ${ex.name} are no longer together.`, 22) / 2, 320, 22, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Some stories just don't have a happy ending.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GIFT — green/gold ---------- */

async function renderGift(from, to, amount) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#06d6a0');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166');
  text(ctx, '🎁  CASH GIFT  🎁', 72, 88, 44, '#ffd166');
  text(ctx, String(from.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [from.id]: await fetchProfilePic(from.id), [to.id]: await fetchProfilePic(to.id) };

  await drawAvatar(ctx, pics[from.id], 200, 260, 80, from.name[0], '#06d6a0');
  await drawAvatar(ctx, pics[to.id], 720, 260, 80, to.name[0], '#06d6a0');

  text(ctx, '🎁', 460, 300, 100, '#ffd166');
  text(ctx, from.name, 200 - measureText(ctx, from.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, to.name, 720 - measureText(ctx, to.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, `🎁 Gifted $${amount.toLocaleString('en-US')}`, 460 - measureText(ctx, `🎁 Gifted $${amount.toLocaleString('en-US')}`, 32) / 2, 320, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Kindness is its own reward.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- NICKNAME — cyan ---------- */

async function renderNickname(user) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#8ecae6');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', '#c77dff');
  text(ctx, '🏷️  NICKNAME  🏷️', 72, 88, 44, '#c77dff');
  text(ctx, String(user.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id) };
  const gx = 72; const gw = W - 144;

  panel(ctx, gx, 172, gw / 2 - 10, 200, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 250, 60, user.name[0], '#8ecae6');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 26) / 2, 340, 26, '#ffffff', '700');
  text(ctx, '🪪 Display name', gx + gw / 4, 370, 20, '#cfd8ff', '400');

  panel(ctx, gx + gw / 2 + 10, 172, gw / 2 - 10, 200, 16, 'rgba(255,255,255,0.08)');
  text(ctx, '🏷️', gx + gw * 3 / 4 - 30, 250, 60, '#ffd166');
  text(ctx, String(user.nickname || 'none'), gx + gw / 2 + 40, 280, 32, '#ffffff', '700');
  text(ctx, '✏️ Nickname', gx + gw / 2 + 40, 310, 20, '#cfd8ff', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Pick a nickname you love.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- UNFRIEND — gray/red ---------- */

async function renderUnfriend(user, ex) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 520;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#636e72');

  const accent = '#ef476f';
  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.10)', accent);
  text(ctx, '💔  UNFRIEND  💔', 72, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 24) + '  vs  ' + String(ex.name || 'Player').slice(0, 24), 72, 126, 28, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [ex.id]: await fetchProfilePic(ex.id) };

  await drawAvatar(ctx, pics[user.id], 200, 260, 80, user.name[0], '#636e72');
  await drawAvatar(ctx, pics[ex.id], 720, 260, 80, ex.name[0], '#636e72');

  text(ctx, '💔', 460, 300, 100, '#ef476f');
  text(ctx, user.name, 200 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, ex.name, 720 - measureText(ctx, ex.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, `💔 You and ${ex.name} are no longer besties.`, 460 - measureText(ctx, `💔 You and ${ex.name} are no longer besties.`, 22) / 2, 320, 22, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Friends come and go.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}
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
  renderCouple,
  renderShip,
  renderPair,
  renderPropose,
  renderFriends,
  renderRelationshipStatus,
  renderAnniversary,
  renderLoveLetter,
  renderFriendshipTest,
  renderSocialRank,
  renderRate,
  renderMarry,
  renderBestie,
  renderCrush,
  renderDivorce,
  renderGift,
  renderNickname,
  renderUnfriend,
  renderPay,
  renderPetGift,
  renderPetBreed,
  renderPetTrade,
  renderPetArena,
  renderGuildCard,
  renderUserinfo,
  renderAdminAction,
  renderBannedList,
  renderUserId,
  renderHotOrNot,
  renderGuessAge,
};

/* ---------- WELCOME CARD — green/gold ---------- */

async function renderWelcome(userName, userID, customText) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#06d6a0');

  const pic = await fetchProfilePic(userID, 160);

  panel(ctx, 32, 32, W - 64, 200, 24, 'rgba(255,255,255,0.08)', '#ffd166');
  text(ctx, '👋  WELCOME TO THE GROUP  👋', 72, 86, 44, '#ffffff');
  text(ctx, String(userName || 'New Member').slice(0, 26), 72, 130, 32, '#ffffff');

  if (pic) {
    await drawAvatar(ctx, pic, W - 150, 120, 60, userName ? userName[0] : '?', '#ffd166');
  } else {
    drawAvatar(ctx, null, W - 150, 120, 60, userName ? userName[0] : '?', '#ffd166');
  }

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 260, gw, 140, 20);
  text(ctx, customText || `Welcome to the group, ${userName}! We are glad to have you here.`, gx + 20, 300, 24, '#ffffff');
  text(ctx, 'Make yourself at home and enjoy your stay!', gx + 20, 340, 20, '#cfd8ff', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Say hello to your new group member!`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GOODBYE CARD — red/gray ---------- */

async function renderGoodbye(userName, userID, customText) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ef476f');

  const pic = await fetchProfilePic(userID, 160);

  panel(ctx, 32, 32, W - 64, 200, 24, 'rgba(255,255,255,0.08)', '#f78c6b');
  text(ctx, '👋  GOODBYE  👋', 72, 86, 44, '#ffffff');
  text(ctx, String(userName || 'Member').slice(0, 26), 72, 130, 32, '#ffffff');

  if (pic) {
    await drawAvatar(ctx, pic, W - 150, 120, 60, userName ? userName[0] : '?', '#f78c6b');
  } else {
    drawAvatar(ctx, null, W - 150, 120, 60, userName ? userName[0] : '?', '#f78c6b');
  }

  const gx = 72; const gw = W - 144;
  panel(ctx, gx, 260, gw, 140, 20);
  text(ctx, customText || `Sad to see you go, ${userName}.`, gx + 20, 300, 24, '#ffffff');
  text(ctx, 'You will be missed in this group.', gx + 20, 340, 20, '#cfd8ff', '400');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Until we meet again!`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

module.exports.renderWelcome = renderWelcome;
module.exports.renderGoodbye = renderGoodbye;