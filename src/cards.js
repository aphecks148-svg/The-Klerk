'use strict';
const economy = require('./services/economy');
const { skillLevel } = economy;

/**
 * Canvas cards for The Klerk bot.
 *
 * Every status/result command that deserves a picture gets its own unique
 * canvas design with its own color theme, fonts, symbols and emojis.
 * Falls back to plain text when @napi-rs/canvas is not installed — the bot
 * never dies over a picture.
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
/*  PROFILE CARD — deep indigo + gold, regal player card              */
/* ------------------------------------------------------------------ */

async function renderProfile(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Deep indigo gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1e1b4b');
  bg.addColorStop(0.5, '#312e81');
  bg.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Gold border frame
  ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 4;
  roundRect(ctx, 20, 20, W - 40, H - 40, 20); ctx.stroke();

  const total = (user.money || 0) + (user.bank || 0);
  const t = wealthTier(total);

  // Header badge
  panel(ctx, 40, 32, W - 80, 92, 24, 'rgba(212,175,55,0.12)', '#d4af37', 2);
  text(ctx, `${t.emoji}  ${t.label}  ${t.emoji}`, 70, 86, 40, '#d4af37');
  text(ctx, String(user.name || 'Player').slice(0, 28), 70, 128, 56, '#ffffff');

  // Avatar — large circular portrait
  const pic = await fetchProfilePic(user.id, 140);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 150, 160, 160, 80);
    ctx.clip();
    ctx.drawImage(img, 40, 150, 160, 160);
    ctx.restore();
    // Gold ring around avatar
    ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 6;
    roundRect(ctx, 36, 146, 168, 168, 84); ctx.stroke();
  } else {
    ctx.fillStyle = '#d4af37';
    ctx.beginPath(); ctx.arc(120, 230, 80, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1e1b4b';
    ctx.font = 'bold 56px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 120, 234);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // Stats panel
  panel(ctx, 220, 150, W - 260, 160, 20, 'rgba(255,255,255,0.06)', '#d4af37', 1);
  const cur = (user.xp || 0) - economy.xpThreshold(user.level || 1);
  const next = Math.max(1, economy.xpThreshold((user.level || 1) + 1) - economy.xpThreshold(user.level || 1));
  text(ctx, `⚜️  LEGEND ${user.level || 1}`, 250, 182, 32, '#d4af37');
  bar(ctx, 250, 210, W - 320, 26, cur / next, '#d4af37');
  text(ctx, `${cur.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} XP`, 250, 250, 20, '#cfd8ff', '400');

  const rows = [
    ['💰 Cash', `$${(user.money || 0).toLocaleString('en-US')}`, '#ffd166'],
    ['🏦 Bank', `$${(user.bank || 0).toLocaleString('en-US')}`, '#8ecae6'],
    ['💎 Gems', `${user.gems || 0}`, '#c77dff'],
    ['❤️ HP', `${Math.floor(user.hp || 0)} / ${economy.maxHp(user)}`, '#ef476f'],
    ['⚡ Energy', `${Math.floor(user.energy || 0)} / 100`, '#06d6a0'],
  ];
  rows.forEach(([label, value, color], i) => {
    const y = 280 + i * 44;
    text(ctx, label, 250, y, 24, '#cfd8ff', '400');
    text(ctx, value, W - 200 - measureText(ctx, value, 24), y, 24, color);
  });

  const skills = ['hunt', 'fish', 'mine', 'farm', 'gta', 'rpg'];
  text(ctx, '⚔️ SKILL MASTERY', W - 260, 182, 24, '#d4af37');
  skills.forEach((s, i) => {
    const y = 218 + i * 40;
    text(ctx, `${s.toUpperCase()} Lv.${skillLevel((user.skills || {})[s] || 0)}`, W - 260, y, 20, '#f5f5f5', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(total)}`, 70, H - 28, 18, '#d4af37', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  PET CARD — neon pink + teal, playful pet showcase                 */
/* ------------------------------------------------------------------ */

function renderPet(user) {
  const c = lib();
  if (!c) return null;
  const pets = require('./services/pets');
  const pet = pets.activePet(user);
  if (!pet) return null;
  const sp = pets.SPECIES[pet.species] || pets.SPECIES.cat;
  const st = pets.petStats(pet);
  const W = 940; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Neon pink-to-teal gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#ff0080');
  bg.addColorStop(0.5, '#ff8c00');
  bg.addColorStop(1, '#00d2ff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Paw print accents
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  for (let i = 0; i < 15; i++) {
    const sx = (i * 97) % W;
    const sy = (i * 53) % H;
    ctx.beginPath(); ctx.arc(sx, sy, 2, 0, Math.PI * 2); ctx.fill();
  }

  panel(ctx, 32, 32, W - 64, 100, 24, 'rgba(255,255,255,0.08)', '#ff0080', 2);
  text(ctx, `${sp.emoji}  PET COMPANION  ${sp.emoji}`, 72, 86, 44, '#ff0080');
  text(ctx, pet.name, 72, 130, 56, '#ffffff');

  const costumeBit = pet.costume && pets.PET_ITEMS[pet.costume] ? ` • ${pets.PET_ITEMS[pet.costume].emoji} ${pet.costume}` : '';
  const sickBit = pet.sick ? ' • 🤒 SICK' : '';
  text(ctx, `♾ ${sp.label}  ♦ ${sp.tier}  ♦ Lv.${pet.level}  ♦ ${pet.trait || ''}${costumeBit}${sickBit}`, 72, 166, 26, '#e8f4fd');

  const stats = [
    ['❤️ HP', `${st.maxHp}`, st.maxHp / 150, '#ff0080'],
    ['⚔️ ATK', `${st.atk}`, st.atk / 40, '#ffd166'],
    ['🛡️ DEF', `${st.def}`, st.def / 25, '#00d2ff'],
    ['🍗 Hunger', `${pet.hunger || 0}/100`, (pet.hunger || 0) / 100, '#ff8c00'],
    ['💞 Bond', `${pet.bond || 0}`, Math.min(1, (pet.bond || 0) / 50), '#c77dff'],
  ];
  stats.forEach(([label, value, frac, color], i) => {
    const y = 210 + i * 56;
    text(ctx, label, 72, y + 20, 24, '#cfd8ff', '400');
    bar(ctx, 180, y, 400, 24, frac, color);
    text(ctx, value, 600, y + 20, 24, '#ffffff');
  });

  // Big pet emoji on the right
  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.textAlign = 'center';
  ctx.fillText(sp.emoji, W - 120, H - 100);
  ctx.textAlign = 'left';

  text(ctx, `🐾 Battles ${pet.battles || 0}  ♦ Wins ${pet.wins || 0}`, 72, H - 50, 24, '#cfd8ff', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  ECONOMY CARDS — each with its own unique color theme              */
/* ------------------------------------------------------------------ */

/* ---------- BALANCE — emerald green + gold, money vault ---------- */

async function renderBalance(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Deep emerald gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#064e3b');
  bg.addColorStop(0.5, '#06d6a0');
  bg.addColorStop(1, '#064e3b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Money sparkles
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 20; i++) {
    const sx = (i * 151) % W;
    const sy = (i * 89) % H;
    ctx.beginPath(); ctx.arc(sx, sy, 1.5, 0, Math.PI * 2); ctx.fill();
  }

  const money = user.money || 0;
  const bank = user.bank || 0;
  const gems = user.gems || 0;
  const total = money + bank;
  const t = wealthTier(total);

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', t.color, 2);
  text(ctx, `${t.emoji}  VAULT STATUS  ${t.emoji}`, 200, 88, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 160, 20);
  const colW = gw / 3;
  const items = [
    [`💵 WALLET`, `$${money.toLocaleString('en-US')}`, '#ffd166'],
    [`🏦 BANK`, `$${bank.toLocaleString('en-US')}`, '#8ecae6'],
    [`💎 GEMS`, `${gems}`, '#c77dff'],
  ];
  items.forEach(([label, value, color], i) => {
    const x = gx + i * colW + 20;
    text(ctx, label, x, 212, 22, '#cfd8ff', '400');
    text(ctx, value, x, 250, 36, color);
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(gx + i * colW, 186); ctx.lineTo(gx + i * colW, 316); ctx.stroke();
  }

  text(ctx, 'TOTAL NET WORTH', gx, 350, 22, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 30, 1, t.color);
  text(ctx, `$${total.toLocaleString('en-US')}`, gx, 420, 40, '#ffffff');

  const cur = (user.xp || 0) - economy.xpThreshold(user.level || 1);
  const next = Math.max(1, economy.xpThreshold((user.level || 1) + 1) - economy.xpThreshold(user.level || 1));
  text(ctx, `📈 LEVEL ${user.level || 1}`, gx, 470, 22, '#8ecae6', '400');
  bar(ctx, gx, 492, gw, 24, cur / next, '#8ecae6');
  text(ctx, `${cur.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} XP`, gx, 536, 20, '#cfd8ff', '400');

  const hpBar = Math.max(0, Math.min(1, (user.hp || 0) / economy.maxHp(user)));
  const enBar = Math.max(0, Math.min(1, (user.energy || 0) / 100));
  text(ctx, `❤️ HP  ${Math.floor(user.hp || 0)} / ${economy.maxHp(user)}`, gx, 572, 20, '#cfd8ff', '400');
  bar(ctx, gx, 594, gw / 2 - 10, 22, hpBar, '#ef476f');
  text(ctx, `⚡ ENERGY  ${Math.floor(user.energy || 0)} / 100`, gx + gw / 2 + 10, 572, 20, '#cfd8ff', '400');
  bar(ctx, gx + gw / 2 + 10, 594, gw / 2 - 10, 22, enBar, '#06d6a0');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(total)}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- NETWORTH — royal purple + gold, wealth report ---------- */

async function renderNetworth(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Royal purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2d1a5a');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#2d1a5a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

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
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', t.color, 2);
  text(ctx, `${t.emoji}  NET WORTH DOSSIER  ${t.emoji}`, 200, 88, 44, t.color);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const totalW = measureText(ctx, `$${total.toLocaleString('en-US')}`, 72);
  text(ctx, `$${total.toLocaleString('en-US')}`, (W - totalW) / 2, 210, 72, '#ffffff');

  const gx = 72; const gw = W - 144; const gh = 250;
  panel(ctx, gx, 260, gw, gh, 22);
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
    const y = 284 + i * rowH + rowH / 2 + 6;
    text(ctx, label, gx + 20, y, 22, '#cfd8ff', '400');
    const v = value.toLocaleString('en-US');
    const vw = measureText(ctx, `$${v}`, 24);
    text(ctx, `$${v}`, gx + gw - 20 - vw, y, 24, color);
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1;
  for (let i = 1; i < rows.length; i++) {
    ctx.beginPath(); ctx.moveTo(gx + 12, 260 + i * rowH); ctx.lineTo(gx + gw - 12, 260 + i * rowH); ctx.stroke();
  }

  text(ctx, 'ASSET ALLOCATION', gx, 540, 20, '#8ecae6', '400');
  let cx = gx;
  rows.forEach(([, value, color]) => {
    const frac = total > 0 ? value / total : 0;
    bar(ctx, cx, 560, gw * frac, 26, 1, color);
    cx += gw * frac;
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${savageFooter(total)}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BANK — midnight blue + silver, bank statement ---------- */

async function renderBank(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Midnight blue gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f2027');
  bg.addColorStop(0.5, '#203a43');
  bg.addColorStop(1, '#0f2027');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const money = user.money || 0;
  const bank = user.bank || 0;
  const interest = Math.floor(bank * (require('../config').tuning.bankInterestRate || 0.02));

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 150, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 150, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#8ecae6'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 146, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 210, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 214);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 100, 24, 'rgba(255,255,255,0.08)', '#8ecae6', 2);
  text(ctx, '🏦  CENTRAL BANK STATEMENT  🏦', 200, 88, 42, '#8ecae6');
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 126, 30, '#e8f4fd');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 160, gw, 160, 20);
  text(ctx, `💵 WALLET BALANCE`, gx + 20, 196, 24, '#cfd8ff', '400');
  text(ctx, `$${money.toLocaleString('en-US')}`, gx + 20, 232, 36, '#ffd166');
  text(ctx, `🏦 BANK DEPOSIT`, gx + gw / 2, 196, 24, '#cfd8ff', '400');
  text(ctx, `$${bank.toLocaleString('en-US')}`, gx + gw / 2, 232, 36, '#8ecae6');
  text(ctx, `📈 DAILY INTEREST`, gx + gw - 240, 196, 22, '#cfd8ff', '400');
  text(ctx, `+$${interest.toLocaleString('en-US')}`, gx + gw - 240, 232, 30, '#06d6a0');

  text(ctx, 'COMBINED LIQUIDITY', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, '#8ecae6');
  text(ctx, `$${(money + bank).toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Let your money sleep in the bank and wake up richer.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DAILY — sky blue + white, daily gift ---------- */

async function renderDaily(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Sky blue gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#8ecae6');
  bg.addColorStop(0.5, '#e0f7fa');
  bg.addColorStop(1, '#8ecae6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Confetti dots
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 30; i++) {
    const sx = (i * 163) % W;
    const sy = (i * 71) % H;
    ctx.beginPath(); ctx.arc(sx, sy, 2, 0, Math.PI * 2); ctx.fill();
  }

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', '#8ecae6', 2);
  text(ctx, '🎁  DAILY BOUNTY CLAIMED  🎁', 200, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  text(ctx, `💰 CLAIMED: +$${result.reward.toLocaleString('en-US')}`, gx + 20, 214, 38, '#06d6a0');
  text(ctx, `📅 Streak Day ${result.streak}`, gx + 20, 258, 22, '#cfd8ff', '400');
  if (result.interest) {
    text(ctx, `🏦 Bank interest: +$${result.interest.toLocaleString('en-US')}`, gx + 220, 214, 24, '#ffd166');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, '#8ecae6');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  // Big gift box emoji
  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.textAlign = 'center';
  ctx.fillText('🎁', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Come back tomorrow — the vault refills at dawn.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- WEEKLY — royal purple + gold, payday ---------- */

async function renderWeekly(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Royal purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#4a1a5a');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#4a1a5a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 150, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 150, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 146, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 210, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 214);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 100, 24, 'rgba(255,255,255,0.08)', '#c77dff', 2);
  text(ctx, '📅  WEEKLY PAYDAY  📅', 200, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 126, 30, '#e8f4fd');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 160, gw, 150, 20);
  text(ctx, `💰 WEEKLY PAYOUT: +$${result.reward.toLocaleString('en-US')}`, gx + 20, 196, 36, '#ffd166');
  text(ctx, 'Your bigger weekly reward — claim again next week.', gx + 20, 240, 20, '#cfd8ff', '400');

  text(ctx, 'NEW WALLET BALANCE', gx, 340, 20, '#8ecae6', '400');
  bar(ctx, gx, 362, gw, 28, 1, '#c77dff');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 402, 32, '#ffffff');

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.textAlign = 'center';
  ctx.fillText('💵', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 A week of grinding — your wallet says thank you.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- MONTHLY — black + gold, luxury payday ---------- */

async function renderMonthly(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Black + gold gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a0a0a');
  bg.addColorStop(0.5, '#1a1a1a');
  bg.addColorStop(1, '#0a0a0a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 150, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 150, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 146, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 210, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 214);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '🗓️  MONTHLY FORTUNE  🗓️', 200, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 126, 30, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 160, gw, 150, 20);
  text(ctx, `👑 MONTHLY REWARD: +$${result.reward.toLocaleString('en-US')}`, gx + 20, 196, 36, '#ffffff');
  text(ctx, 'Your largest monthly reward — claim again next month.', gx + 20, 240, 20, '#cfd8ff', '400');

  text(ctx, 'NEW WALLET BALANCE', gx, 340, 20, '#8ecae6', '400');
  bar(ctx, gx, 362, gw, 28, 1, '#ffd166');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 402, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,213,79,0.12)';
  ctx.textAlign = 'center';
  ctx.fillText('👑', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Month complete. Your bank account is now smiling.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- WORK — orange + amber, job complete ---------- */

async function renderWork(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Orange-to-amber gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#f78c6b');
  bg.addColorStop(0.5, '#ffd166');
  bg.addColorStop(1, '#f78c6b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', '#f78c6b', 2);
  text(ctx, '💼  SHIFT COMPLETE  💼', 200, 88, 44, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  text(ctx, `🧑‍💼 Job: ${result.job}`, gx + 20, 212, 26, '#ffffff');
  text(ctx, `💵 Earned: +$${result.pay.toLocaleString('en-US')}`, gx + 20, 254, 34, '#ffd166');

  text(ctx, 'NEW WALLET BALANCE', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, '#f78c6b');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.textAlign = 'center';
  ctx.fillText('💼', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Another day, another dollar — keep grinding, legend.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BEG — brown + gray, humble beggar ---------- */

async function renderBeg(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Brown gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#5d4037');
  bg.addColorStop(0.5, '#7f8c8d');
  bg.addColorStop(1, '#5d4037');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const accent = result.success ? '#06d6a0' : '#ef476f';
  const title = result.success ? '🙏 SPARE CHANGE! 🙏' : '🙏 NOTHING TODAY 🙏';

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 200, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  if (result.success) {
    text(ctx, `💰 Received: +$${result.amount.toLocaleString('en-US')}`, gx + 20, 212, 34, '#06d6a0');
  } else {
    text(ctx, `😔 Nobody gave you anything today.`, gx + 20, 212, 26, '#cfd8ff');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🙏', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Begging is a full-time job with zero benefits.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- JACKPOT — red + black, casino jackpot ---------- */

async function renderJackpot(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Dark red + black casino
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a1a1a');
  bg.addColorStop(0.5, '#5d1a1a');
  bg.addColorStop(1, '#1a1a1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const won = result.win;
  const accent = won ? '#06d6a0' : '#ef476f';
  const title = won ? '🎰 JACKPOT WON! 🎰' : '🎰 NO LUCK 🎰';

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 200, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  if (won) {
    text(ctx, `🎉 Won: +$${result.payout.toLocaleString('en-US')}`, gx + 20, 212, 34, '#06d6a0');
  } else {
    text(ctx, `😞 Lost: -$${result.cost.toLocaleString('en-US')}`, gx + 20, 212, 34, '#ef476f');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🎰', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${won ? 'The house just lost to you.' : 'The house always wins. Spin again.'}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- LOTTERY — magenta + pink, lottery ticket ---------- */

async function renderLottery(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Magenta gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c77dff');
  bg.addColorStop(0.5, '#ff6b9d');
  bg.addColorStop(1, '#c77dff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const won = result.payout > 0;
  const accent = won ? '#06d6a0' : '#ef476f';
  const title = won ? '🎟️ LOTTERY WIN! 🎟️' : '🎟️ TICKET LOST 🎟️';

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 200, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  if (won) {
    text(ctx, `🎉 Won: +$${result.payout.toLocaleString('en-US')}`, gx + 20, 212, 34, '#06d6a0');
  } else {
    text(ctx, `😞 Lost: -$${result.cost.toLocaleString('en-US')}`, gx + 20, 212, 34, '#ef476f');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🎫', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Luck is just probability having fun at your expense.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SCRATCH — teal + cyan, scratch card ---------- */

async function renderScratch(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Teal gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#06d6a0');
  bg.addColorStop(0.5, '#8ecae6');
  bg.addColorStop(1, '#06d6a0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const won = result.payout > 0;
  const accent = won ? '#ffd166' : '#ef476f';
  const title = won ? '💎 SCRATCH WIN! 💎' : '💎 SCRATCH LOST 💎';

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 200, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  if (won) {
    text(ctx, `💎 Won: +$${result.payout.toLocaleString('en-US')}`, gx + 20, 212, 34, '#ffd166');
  } else {
    text(ctx, `😞 Lost: -$${result.cost.toLocaleString('en-US')}`, gx + 20, 212, 34, '#ef476f');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('💎', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Scratch your itch, not your savings account.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- TREASURE — emerald dark green, treasure hunt ---------- */

async function renderTreasure(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Dark green gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b4332');
  bg.addColorStop(0.5, '#06d6a0');
  bg.addColorStop(1, '#1b4332');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const found = result.found || result.amount > 0;
  const accent = found ? '#ffd166' : '#ef476f';
  const title = found ? '🗺️ TREASURE FOUND! 🗺️' : '🗺️ EMPTY HOLE 🗺️';

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 200, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 32, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  if (found) {
    text(ctx, `💎 Found: +$${result.amount.toLocaleString('en-US')}`, gx + 20, 212, 34, '#ffd166');
  } else {
    text(ctx, result.message || 'Nothing valuable here.', gx + 20, 212, 26, '#cfd8ff');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 350, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🗺️', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Dig deep, but do not dig your own grave.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- INVENTORY — tan + brown, backpack ---------- */

async function renderInventory(user, lines, totalValue, itemCount) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 760;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Tan gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#8b4513');
  bg.addColorStop(0.5, '#d2b48c');
  bg.addColorStop(1, '#8b4513');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#d2b48c', 2);
  text(ctx, '🎒  ADVENTURER\'S BACKPACK  🎒', 70, 86, 44, '#ffd166');
  text(ctx, `${itemCount} items  ♦  Total value: $${totalValue.toLocaleString('en-US')}`, 70, 126, 24, '#e8f4fd');

  const startY = 174;
  const rowH = 46;
  const gx = 70; const gw = W - 140;
  lines.slice(0, 12).forEach((line, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(255,255,255,0.05)');
    text(ctx, line, gx + 20, y + 28, 20, '#ffffff');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Sell with !sell <item> or !sellall. Empty bag = empty wallet.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- TOP / LEADERBOARD — red + gold, rich list ---------- */

async function renderTop(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 980;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Red + gold gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ef476f');
  bg.addColorStop(0.5, '#ffd166');
  bg.addColorStop(1, '#ef476f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#ef476f', 2);
  text(ctx, '🏆  THE RICHEST LEGENDS  🏆', 70, 88, 42, '#ef476f');
  text(ctx, 'Net worth = cash + bank + assets', 70, 124, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 176;
  const rowH = 72;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bgc = isViewer ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 70, y, W - 140, rowH - 12, 14, bgc);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 30, r.name[0], '#ffd166');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 40, 28, isViewer ? '#ffd166' : '#ffffff');

    const v = `$${r.total.toLocaleString('en-US')}`;
    const vw = measureText(ctx, v, 26);
    text(ctx, v, W - 104 - vw, y + 42, 26, '#8ecae6');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  const topTotal = ranked[0] ? ranked[0].total : 0;
  text(ctx, `💬 ${savageFooter(topTotal)}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}
/* ------------------------------------------------------------------ */
/*  RPG CARDS                                                         */
/* ------------------------------------------------------------------ */

/* ---------- STATS — warrior red + brown, player RPG stats ---------- */

async function renderStats(user) {
  const c = lib();
  if (!c) return null;
  const ps = economy.rpg ? economy.rpg.playerStats(user) : null;
  const W = 940; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Warrior red + brown gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#5d1a1a');
  bg.addColorStop(0.5, '#8b4513');
  bg.addColorStop(1, '#5d1a1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Avatar
  const pic = await fetchProfilePic(user.id, 120);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 150, 140, 140, 70);
    ctx.clip();
    ctx.drawImage(img, 40, 150, 140, 140);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 6;
    roundRect(ctx, 36, 146, 148, 148, 74); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(110, 220, 70, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 110, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 190, 32, W - 230, 100, 24, 'rgba(255,255,255,0.08)', '#8b4513', 2);
  text(ctx, '⚔️  HERO STATUS  ⚔️', 220, 88, 44, '#ffd166');
  text(ctx, `${user.name} — Lv.${user.level}`, 220, 128, 36, '#ffffff');

  const gx = 220; const gw = W - 440;
  panel(ctx, gx, 160, gw / 2 - 10, 170, 16);
  text(ctx, '❤️ HEART', gx + 20, 190, 24, '#cfd8ff', '400');
  text(ctx, `${Math.floor(ps ? ps.hp : user.hp || 100)} / ${ps ? ps.maxHp : economy.maxHp(user)}`, gx + 20, 226, 34, '#ef476f');
  text(ctx, '🗡️ ATTACK', gx + 20, 272, 24, '#cfd8ff', '400');
  text(ctx, `${ps ? ps.atk : 10}`, gx + 20, 306, 28, '#ffd166');
  text(ctx, '🛡️ DEFENSE', gx + 20, 340, 24, '#cfd8ff', '400');
  text(ctx, `${ps ? ps.def : 5}`, gx + 20, 372, 28, '#8ecae6');

  panel(ctx, gx + gw / 2 + 10, 160, gw / 2 - 10, 170, 16);
  text(ctx, '⚡ ENERGY', gx + gw / 2 + 30, 190, 24, '#cfd8ff', '400');
  text(ctx, `${Math.floor(user.energy || 0)} / 100`, gx + gw / 2 + 30, 226, 32, '#06d6a0');
  text(ctx, '🔫 WEAPON', gx + gw / 2 + 30, 270, 24, '#cfd8ff', '400');
  text(ctx, user.weapon || 'none', gx + gw / 2 + 30, 302, 24, '#f5f5f5', '400');
  text(ctx, '🚗 CAR', gx + gw / 2 + 30, 330, 24, '#cfd8ff', '400');
  text(ctx, user.car || 'none', gx + gw / 2 + 30, 360, 24, '#f5f5f5', '400');

  text(ctx, `🏅 VICTORIES: ${user.stats.battlesWon || 0}   ♦   BOSSES: ${user.stats.bossesBeat || 0}`, gx, 392, 24, '#ffd166');

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('⚔️', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Battle monsters, duel players and climb the arena.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BATTLE / BOSS — combat dark red + gold, fight result ---------- */

async function renderBattle(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Combat dark red gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3d0c02');
  bg.addColorStop(0.5, '#7f1d1d');
  bg.addColorStop(1, '#3d0c02');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const accent = result.win ? '#ffd166' : '#ef476f';
  const title = result.win ? '🏆 VICTORY! 🏆' : '💀 DEFEATED 💀';
  const boss = result.boss ? ' — DAILY BOSS' : '';

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 170, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 170, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 166, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 230, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 234);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, `${result.monster.emoji} ${result.monster.name} (Lv.${result.monster.level})${boss}`, 200, 88, 38, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 130, 30, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 150, 20);
  text(ctx, `Result: ${result.win ? 'VICTORY!' : 'Defeated…'}`, gx + 20, 212, 26, result.win ? '#06d6a0' : '#ef476f');
  text(ctx, `+$${result.money.toLocaleString('en-US')}   +${result.xp} XP${result.gems ? `   +${result.gems}💎` : ''}${result.loot ? `   • ${result.loot.name}` : ''}`, gx + 20, 250, 22, '#cfd8ff');
  text(ctx, `Rounds: ${result.rounds}`, gx + 20, 280, 22, '#cfd8ff', '400');

  text(ctx, `❤️ HP REMAINING`, gx, 350, 20, '#ef476f', '400');
  bar(ctx, gx, 374, gw, 24, Math.max(0, Math.min(1, result.hpLeft / result.maxHp)), '#ef476f');
  text(ctx, `${Math.floor(result.hpLeft)} / ${result.maxHp}`, gx, 410, 24, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText(result.win ? '🏆' : '💀', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${result.win ? 'Monster slain. Loot claimed.' : 'Train harder, then return for revenge.'}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DUEL — purple + gold VS, arena duel ---------- */

async function renderDuel(user, target, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple + gold gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#6a0dad');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#6a0dad');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const accent = result.win ? '#06d6a0' : '#ef476f';
  const title = result.win ? '🏆 DUEL WON! 🏆' : '💀 DUEL LOST 💀';

  // Avatars
  const pics = { [user.id]: await fetchProfilePic(user.id, 64), [target.id]: await fetchProfilePic(target.id, 64) };

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#c77dff', 2);
  text(ctx, '⚔�DUEL ⚔️', 70, 88, 44, '#c77dff');
  text(ctx, `${user.name}  VS  ${target.name}`, (W - measureText(ctx, `${user.name}  VS  ${target.name}`, 36)) / 2, 130, 36, '#ffffff');

  const gx = 70; const gw = W - 140;
  panel(ctx, gx, 160, gw / 2 - 12, 170, 16);
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 250, 56, user.name[0], '#c77dff');
  text(ctx, `${user.name}`, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 330, 28, '#ffffff', '700');
  text(ctx, `HP: ${Math.floor(result.hpLeft)} / ${result.maxHp}`, gx + gw / 4 - measureText(ctx, `HP: ${Math.floor(result.hpLeft)} / ${result.maxHp}`, 20) / 2, 364, 20, '#cfd8ff', '400');
  bar(ctx, gx + gw / 4 - 80, 390, 160, 16, Math.max(0, Math.min(1, result.hpLeft / result.maxHp)), '#06d6a0');

  panel(ctx, gx + gw / 2 + 12, 160, gw / 2 - 12, 170, 16);
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 250, 56, target.name[0], '#c77dff');
  text(ctx, `${target.name}`, gx + gw * 3 / 4 - measureText(ctx, target.name, 28) / 2, 330, 28, '#ffffff', '700');
  text(ctx, `HP: ${Math.floor(result.targetHpLeft)} / ${result.maxHp}`, gx + gw * 3 / 4 - measureText(ctx, `HP: ${Math.floor(result.targetHpLeft)} / ${result.maxHp}`, 20) / 2, 364, 20, '#cfd8ff', '400');
  bar(ctx, gx + gw * 3 / 4 - 80, 390, 160, 16, Math.max(0, Math.min(1, result.targetHpLeft / result.maxHp)), '#ef476f');

  text(ctx, `${result.win ? `🏆 VICTORY! +$${result.reward}` : '💀 DEFEAT…'}`, gx, 440, 26, accent);
  text(ctx, `🏆 Arena Rating: ${user.arenaRating || 1000}`, gx, 472, 22, '#ffd166');

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('VS', W / 2, 300);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 The arena remembers both victors and vanquished.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- ARENA — purple + silver, duelist leaderboard ---------- */

async function renderArena(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 1000;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#6a0dad');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#6a0dad');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#c77dff', 2);
  text(ctx, '🏆  ARENA CHAMPIONS  🏆', 70, 88, 42, '#c77dff');
  text(ctx, 'Top duelists by rating', 70, 124, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 176;
  const rowH = 76;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bgc = isViewer ? 'rgba(199,125,255,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 70, y, W - 140, rowH - 12, 14, bgc);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 30, r.name[0], '#c77dff');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 40, 28, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `${r.rating} rating  •  ${r.wins}W/${r.losses}L`, 160, y + 66, 20, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 42, 20, '#8ecae6', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Climb the ranks or get ranked.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  FARMING CARDS                                                     */
/* ------------------------------------------------------------------ */

/* ---------- FARM / FARMSTATS — olive green + brown, farm ---------- */

function renderFarm(user) {
  const c = lib();
  if (!c) return null;
  const farming = require('./services/farming');
  const s = farming.status(user);
  const stats = farming.farmStats(user);
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Olive green gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b4332');
  bg.addColorStop(0.5, '#2d6a4f');
  bg.addColorStop(1, '#1b4332');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#06d6a0', 2);
  text(ctx, '🚜  THE FARMSTEAD  🚜', 70, 88, 44, '#06d6a0');
  text(ctx, `${s.plots.length}/${s.maxPlots} plots   ♦   Farm Lv.${stats.level}`, 70, 128, 26, '#e8f4fd');

  const gx = 70; const gw = W - 140;
  const startY = 174;
  const rowH = 58;
  s.plots.slice(0, 8).forEach((p, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(255,255,255,0.05)');
    text(ctx, `${p.emoji} ${p.label}`, gx + 20, y + 28, 24, '#ffffff');
    text(ctx, p.ready ? 'READY — !harvest' : `ready in ${p.remainingMs ? Math.ceil(p.remainingMs / 60000) + 'm' : 'now'}`, gx + gw - 220, y + 28, 20, p.ready ? '#06d6a0' : '#cfd8ff', '400');
  });

  text(ctx, `🐾 Animals: ${stats.animals}   ♦   Harvests: ${stats.harvests}`, gx, H - 100, 22, '#ffd166');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Plant, water, harvest, sell. The farm never sleeps.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- FARM RANK — green + gold, farming leaderboard ---------- */

async function renderFarmRank(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 1000;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Green gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b4332');
  bg.addColorStop(0.5, '#06d6a0');
  bg.addColorStop(1, '#1b4332');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#06d6a0', 2);
  text(ctx, '🏆  FARMING LEGENDS  🏆', 70, 88, 42, '#06d6a0');
  text(ctx, 'Most harvests and animals', 70, 124, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 176;
  const rowH = 76;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bgc = isViewer ? 'rgba(6,214,160,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 70, y, W - 140, rowH - 12, 14, bgc);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 30, r.name[0], '#06d6a0');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 40, 28, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `${r.harvests} harvests   •   ${r.animals} animals`, 160, y + 66, 20, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 42, 20, '#8ecae6', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Top farmer wears the straw crown.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  GAMES CARDS                                                       */
/* ------------------------------------------------------------------ */

/* ---------- SLOTS — neon purple + pink, casino slots ---------- */

async function renderSlots(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Neon casino gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a1a1a');
  bg.addColorStop(0.5, '#6a0dad');
  bg.addColorStop(1, '#1a1a1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const accent = result.kind === 'jackpot' ? '#ffd166' : result.kind === 'pair' ? '#06d6a0' : '#ef476f';
  const title = result.kind === 'jackpot' ? '🎰 JACKPOT! 🎰' : result.kind === 'pair' ? '✨ PAIR! ✨' : '🎰 NO LUCK 🎰';

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 70, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 70, 130, 30, '#ffffff');

  const gx = 70; const gw = W - 140;
  panel(ctx, gx, 170, gw, 120, 20);
  text(ctx, `${result.reels.join('  ')}`, gx + 20, 242, 52, '#ffffff');

  text(ctx, `${result.payout ? `Won: +$${result.payout.toLocaleString('en-US')}` : `Lost: -$${result.bet.toLocaleString('en-US')}`}`, gx, 320, 28, result.payout ? '#06d6a0' : '#ef476f');

  text(ctx, 'NEW WALLET BALANCE', gx, 380, 20, '#8ecae6', '400');
  bar(ctx, gx, 402, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 442, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🎰', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${result.kind === 'jackpot' ? 'The machine just paid rent.' : 'Spin again — luck could strike.'}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DICE — purple + gold, dice game ---------- */

async function renderDice(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c77dff');
  bg.addColorStop(0.5, '#6a0dad');
  bg.addColorStop(1, '#c77dff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const accent = result.win ? '#06d6a0' : '#ef476f';
  const title = result.win ? '🎲 ROLL WIN! 🎲' : '🎲 WRONG GUESS 🎲';

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, `You guessed ${result.guess}, rolled ${result.roll}`, (W - measureText(ctx, `You guessed ${result.guess}, rolled ${result.roll}`, 36)) / 2, 100, 36, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 26), 70, 134, 30, '#ffffff');

  const gx = 70; const gw = W - 140;
  panel(ctx, gx, 180, gw, 150, 20);
  text(ctx, `${result.win ? `Won: +$${result.payout.toLocaleString('en-US')}` : `Lost: -$${result.bet.toLocaleString('en-US')}`}`, gx + 20, 232, 34, result.win ? '#06d6a0' : '#ef476f');

  text(ctx, 'NEW WALLET BALANCE', gx, 360, 20, '#8ecae6', '400');
  bar(ctx, gx, 382, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 422, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🎲', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 The dice do not lie — but they do not care either.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- COINFLIP — silver + black, coin flip ---------- */

async function renderCoinflip(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Silver gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#e0e0e0');
  bg.addColorStop(0.5, '#b0b0b0');
  bg.addColorStop(1, '#e0e0e0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const accent = result.win ? '#06d6a0' : '#ef476f';
  const title = result.win ? '🪙 HEADS! YOU WIN 🪙' : '🪙 TAILS! YOU LOSE 🪙';

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.1)', accent, 2);
  text(ctx, `It landed on ${result.result}`, (W - measureText(ctx, `It landed on ${result.result}`, 36)) / 2, 100, 36, '#1a1a1a');
  text(ctx, String(user.name || 'Player').slice(0, 26), 70, 134, 30, '#1a1a1a');

  const gx = 70; const gw = W - 140;
  panel(ctx, gx, 180, gw, 150, 20);
  text(ctx, `${result.win ? `Won: +$${result.payout.toLocaleString('en-US')}` : `Lost: -$${result.bet.toLocaleString('en-US')}`}`, gx + 20, 232, 34, result.win ? '#06d6a0' : '#ef476f');

  text(ctx, 'NEW WALLET BALANCE', gx, 360, 20, '#333333', '400');
  bar(ctx, gx, 382, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 422, 32, '#1a1a1a');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🪙', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Flip a coin — your wallet decides.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RPS — purple + black, rock paper scissors ---------- */

async function renderRPS(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple + black gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#6a0dad');
  bg.addColorStop(0.5, '#1a1a1a');
  bg.addColorStop(1, '#6a0dad');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const emoji = { rock: '🪨', paper: '📄', scissors: '✂️' };
  const verdict = result.result === 'win' ? 'YOU WIN!' : result.result === 'draw' ? 'DRAW!' : 'YOU LOSE!';
  const accent = result.result === 'win' ? '#06d6a0' : result.result === 'draw' ? '#ffd166' : '#ef476f';

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#c77dff', 2);
  text(ctx, `${emoji[result.you]}  VS  ${emoji[result.computer]}`, (W - measureText(ctx, `${emoji[result.you]}  VS  ${emoji[result.computer]}`, 64)) / 2, 104, 64, '#ffffff');
  text(ctx, String(user.name || 'Player').slice(0, 26), 70, 144, 30, '#ffffff');

  const gx = 70; const gw = W - 140;
  panel(ctx, gx, 200, gw, 100, 20);
  text(ctx, verdict, gx + gw / 2 - measureText(ctx, verdict, 32) / 2, 250, 32, accent);

  text(ctx, `Result: ${result.result === 'win' ? `+$${result.payout}` : result.result === 'draw' ? 'Bet refunded' : `-$${result.bet}`}`, gx, 320, 24, '#cfd8ff');

  text(ctx, 'NEW WALLET BALANCE', gx, 370, 20, '#8ecae6', '400');
  bar(ctx, gx, 392, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 432, 32, '#ffffff');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Rock, paper, scissors — shoot your shot.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  POKEMON CARDS                                                     */
/* ------------------------------------------------------------------ */

/* ---------- POKEMON / POKEDEX — red + white, pokemon collection ---------- */

function renderPokemon(user) {
  const c = lib();
  if (!c) return null;
  const RARITY_NAME = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary' };
  const rarityEmoji = (r) => ({ common: '⚪', uncommon: '🟢', rare: '🟡', legendary: '🔴' }[r] || '⚪');
  const list = user.pokemon || [];
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Red + white gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ef476f');
  bg.addColorStop(0.5, '#ffffff');
  bg.addColorStop(1, '#ef476f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.1)', '#ffd166', 2);
  text(ctx, '🐾  POKEMON DECK  🐾', 70, 88, 44, '#ffd166');
  text(ctx, `${list.length} total pokemon`, 70, 128, 24, '#1a1a1a');

  const gx = 70; const gw = W - 140;
  const startY = 174;
  const rowH = 56;
  list.slice(0, 10).forEach((p, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(0,0,0,0.05)');
    text(ctx, `${rarityEmoji(p.rarity)} ${p.emoji} ${p.name}`, gx + 20, y + 28, 22, '#1a1a1a');
    text(ctx, `CP ${p.cp}   •   ${p.type}   •   ${RARITY_NAME[p.rarity]}`, gx + gw - 280, y + 28, 20, '#666666', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Catch them when they spawn in chat!', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- POKE TOP — red + gold, pokemon leaderboard ---------- */

async function renderPokeTop(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 1000;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Red gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ef476f');
  bg.addColorStop(0.5, '#ffd166');
  bg.addColorStop(1, '#ef476f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '🏆  POKEMON MASTERS  🏆', 70, 88, 42, '#ffd166');
  text(ctx, 'Top collectors by pokemon caught', 70, 124, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 176;
  const rowH = 76;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bgc = isViewer ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 70, y, W - 140, rowH - 12, 14, bgc);

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 30, r.name[0], '#ffd166');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 40, 28, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `${r.caught} caught   •   ${r.total} in box`, 160, y + 66, 20, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 42, 20, '#8ecae6', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Gotta catch \'em all — and flex them.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  QUESTS CARDS                                                      */
/* ------------------------------------------------------------------ */

/* ---------- QUESTS — parchment + brown, medieval quest board ---------- */

function renderQuests(user, board) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Parchment gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#8b4513');
  bg.addColorStop(0.5, '#d2b48c');
  bg.addColorStop(1, '#8b4513');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.1)', '#8b4513', 2);
  text(ctx, '📜  DAILY QUESTS  📜', 70, 88, 44, '#ffd166');
  text(ctx, board.date, 70, 128, 24, '#5c4033', '400');

  const gx = 70; const gw = W - 140;
  const startY = 174;
  const rowH = 110;
  board.quests.slice(0, 3).forEach((q, i) => {
    const y = startY + i * rowH;
    const done = q.claimed ? '✅ CLAIMED' : q.done ? '🎁 READY' : '⏳ PROGRESS';
    panel(ctx, gx, y, gw, rowH - 10, 12, q.claimed ? 'rgba(6,214,160,0.15)' : q.done ? 'rgba(255,209,102,0.15)' : 'rgba(255,255,255,0.04)');
    text(ctx, `${q.index}. ${q.label}`, gx + 20, y + 24, 22, '#5c4033');
    text(ctx, `${q.progress}/${q.target}`, gx + 20, y + 52, 20, '#5c4033', '400');
    text(ctx, done, gx + gw - 140, y + 24, 20, q.claimed ? '#06d6a0' : q.done ? '#ffd166' : '#8ecae6');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Finish all 3 for a bonus chest. New board tomorrow.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- CLAIM / CLAIMBONUS — gold chest, quest complete ---------- */

async function renderClaim(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Gold chest gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#8b4513');
  bg.addColorStop(0.5, '#d4af37');
  bg.addColorStop(1, '#8b4513');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Avatar
  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 150, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 150, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 146, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 210, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 214);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '🎁  QUEST COMPLETE  🎁', 200, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 126, 30, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 160, gw, 140, 20);
  text(ctx, `Quest: "${result.quest.label}"`, gx + 20, 192, 22, '#cfd8ff', '400');
  text(ctx, `+$${result.rewardMoney.toLocaleString('en-US')}`, gx + 20, 228, 28, '#ffd166');
  if (result.rewardXp) text(ctx, `+${result.rewardXp} XP`, gx + 220, 228, 24, '#8ecae6');
  if (result.rewardGems) text(ctx, `+${result.rewardGems}💎`, gx + 340, 228, 24, '#c77dff');

  text(ctx, 'NEW WALLET BALANCE', gx, 320, 20, '#8ecae6', '400');
  bar(ctx, gx, 342, gw, 26, 1, '#ffd166');
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 382, 32, '#ffffff');

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.textAlign = 'center';
  ctx.fillText('🎁', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Quest done. On to the next one.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  USER-TO-USER CARDS — real names + Facebook profile pictures       */
/* ------------------------------------------------------------------ */

const petsSvc = require('./services/pets');

function petLabel(pet) {
  const sp = petsSvc.SPECIES[pet.species] || petsSvc.SPECIES.cat;
  return `${sp.emoji} ${pet.name} • ${sp.label}${pet.level ? ` • Lv.${pet.level}` : ''}${pet.trait ? ` • ${pet.trait}` : ''}`;
}

/* ---------- PAY — emerald + gold, money transfer between users ---------- */

async function renderPay(from, to, amount) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Emerald gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#064e3b');
  bg.addColorStop(0.5, '#06d6a0');
  bg.addColorStop(1, '#064e3b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '💸  CASH TRANSFER  💸', 70, 88, 44, '#ffd166');
  text(ctx, `${from.name}  →  ${to.name}`, (W - measureText(ctx, `${from.name}  →  ${to.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [from.id]: await fetchProfilePic(from.id), [to.id]: await fetchProfilePic(to.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 172, gw / 2 - 14, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[from.id], gx + gw / 4, 280, 72, from.name[0], '#06d6a0');
  text(ctx, from.name, gx + gw / 4 - measureText(ctx, from.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '💵 SENDER', gx + gw / 4 - measureText(ctx, '💵 SENDER', 22) / 2, 436, 22, '#8ecae6', '400');
  text(ctx, `$${(from.money || 0).toLocaleString('en-US')}`, gx + gw / 4 - measureText(ctx, `$${(from.money || 0).toLocaleString('en-US')}`, 30) / 2, 482, 30, '#ffd166');

  panel(ctx, gx + gw / 2 + 14, 172, gw / 2 - 14, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[to.id], gx + gw * 3 / 4, 280, 72, to.name[0], '#06d6a0');
  text(ctx, to.name, gx + gw * 3 / 4 - measureText(ctx, to.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '💵 RECEIVER', gx + gw * 3 / 4 - measureText(ctx, '💵 RECEIVER', 22) / 2, 436, 22, '#8ecae6', '400');
  text(ctx, `$${(to.money || 0).toLocaleString('en-US')}`, gx + gw * 3 / 4 - measureText(ctx, `$${(to.money || 0).toLocaleString('en-US')}`, 30) / 2, 482, 30, '#ffd166');

  text(ctx, '➡️', 460, 286, 90, '#ffd166');
  text(ctx, `$${amount.toLocaleString('en-US')}`, 460 - measureText(ctx, `$${amount.toLocaleString('en-US')}`, 56) / 2, 360, 56, '#ffffff', '800');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${from.name} paid ${to.name} $${amount.toLocaleString('en-US')}.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET GIFT — pink + purple, pet gifting ---------- */

async function renderPetGift(from, to, pet) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 720;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Pink-to-purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ff6b9d');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#ff6b9d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '🎁  PET GIFT  🎁', 70, 88, 44, '#ffd166');
  text(ctx, `${from.name}  →  ${to.name}`, (W - measureText(ctx, `${from.name}  →  ${to.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [from.id]: await fetchProfilePic(from.id), [to.id]: await fetchProfilePic(to.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 240, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[from.id], gx + gw / 4, 260, 64, from.name[0], '#ff6b9d');
  text(ctx, from.name, gx + gw / 4 - measureText(ctx, from.name, 28) / 2, 340, 28, '#ffffff', '700');
  text(ctx, '🎁 GIVER', gx + gw / 4 - measureText(ctx, '🎁 GIVER', 20) / 2, 376, 20, '#ffd166', '400');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 240, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[to.id], gx + gw * 3 / 4, 260, 64, to.name[0], '#c77dff');
  text(ctx, to.name, gx + gw * 3 / 4 - measureText(ctx, to.name, 28) / 2, 340, 28, '#ffffff', '700');
  text(ctx, '🎁 RECIPIENT', gx + gw * 3 / 4 - measureText(ctx, '🎁 RECIPIENT', 20) / 2, 376, 20, '#ffd166', '400');

  text(ctx, petLabel(pet), 500 - measureText(ctx, petLabel(pet), 32) / 2, 460, 32, '#ffffff', '700');
  text(ctx, 'now belongs to', 500 - measureText(ctx, 'now belongs to', 24) / 2, 500, 24, '#ffd166', '400');

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.textAlign = 'center';
  ctx.fillText('🐾', W / 2, 560);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${from.name} gifted ${pet.name} to ${to.name}. Pets are family.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET BREED — baby blue + pink, pet breeding ---------- */

async function renderPetBreed(user, target, mine, theirs, baby) {
  const c = lib();
  if (!c) return null;
  const W = 1000; const H = 800;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Baby blue-to-pink gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#4cc9f0');
  bg.addColorStop(0.5, '#ff6b9d');
  bg.addColorStop(1, '#4cc9f0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#c77dff', 2);
  text(ctx, '🐣  PET BREEDING  🐣', 70, 88, 44, '#c77dff');
  text(ctx, `${user.name}  ×  ${target.name}`, (W - measureText(ctx, `${user.name}  ×  ${target.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 16, 250, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 250, 56, user.name[0], '#4cc9f0');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 26) / 2, 330, 26, '#ffffff', '700');
  text(ctx, petLabel(mine), gx + gw / 4 - measureText(ctx, petLabel(mine), 22) / 2, 366, 22, '#ffd166', '400');

  panel(ctx, gx + gw / 2 + 16, 162, gw / 2 - 16, 250, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 250, 56, target.name[0], '#ff6b9d');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 26) / 2, 330, 26, '#ffffff', '700');
  text(ctx, petLabel(theirs), gx + gw * 3 / 4 - measureText(ctx, petLabel(theirs), 22) / 2, 366, 22, '#ffd166', '400');

  text(ctx, '❤️', 500, 330, 90, '#ef476f');
  text(ctx, '🐣', 500, 430, 130, '#ffffff');
  text(ctx, baby.name, 500 - measureText(ctx, baby.name, 42) / 2, 560, 42, '#ffffff', '800');
  text(ctx, petLabel(baby), 500 - measureText(ctx, petLabel(baby), 26) / 2, 610, 26, '#ffd166', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${mine.name} + ${theirs.name} had a baby: ${baby.name}. Fee paid, love multiplied.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET TRADE — orange + gold, pet swap ---------- */

async function renderPetTrade(user, target, mine, theirs) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Orange-to-gold gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#f78c6b');
  bg.addColorStop(0.5, '#ffd166');
  bg.addColorStop(1, '#f78c6b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '🤝  PET TRADE  🤝', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name}  ⇄  ${target.name}`, (W - measureText(ctx, `${user.name}  ⇄  ${target.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#f78c6b');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, 'NOW HAS', gx + gw / 4 - measureText(ctx, 'NOW HAS', 20) / 2, 386, 20, '#ffd166', '400');
  text(ctx, petLabel(mine), gx + gw / 4 - measureText(ctx, petLabel(mine), 24) / 2, 426, 24, '#ffffff');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 260, 64, target.name[0], '#f78c6b');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, 'NOW HAS', gx + gw * 3 / 4 - measureText(ctx, 'NOW HAS', 20) / 2, 386, 20, '#ffd166', '400');
  text(ctx, petLabel(theirs), gx + gw * 3 / 4 - measureText(ctx, petLabel(theirs), 24) / 2, 426, 24, '#ffffff');

  text(ctx, '⇄', 460, 360, 110, '#ffd166');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Trade complete! ${user.name} now has ${mine.name}; ${target.name} now has ${theirs.name}.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET ARENA — red + purple, pet PvP ---------- */

async function renderPetArena(user, target, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Red-to-purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ef476f');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#ef476f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#c77dff', 2);
  text(ctx, '⚔️  PET ARENA  ⚔️', 70, 88, 44, '#c77dff');
  text(ctx, `${user.name}  vs  ${target.name}`, (W - measureText(ctx, `${user.name}  vs  ${target.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 330, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#ef476f');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, petLabel(result.mine), gx + gw / 4 - measureText(ctx, petLabel(result.mine), 22) / 2, 390, 22, '#ffd166', '400');
  text(ctx, `Wins ${result.mine.wins || 0} • Battles ${result.mine.battles || 0}`, gx + gw / 4 - measureText(ctx, `Wins ${result.mine.wins || 0} • Battles ${result.mine.battles || 0}`, 20) / 2, 424, 20, '#cfd8ff', '400');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 330, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 260, 64, target.name[0], '#c77dff');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 28) / 2, 350, 28, '#ffffff', '700');
  text(ctx, petLabel(result.theirs), gx + gw * 3 / 4 - measureText(ctx, petLabel(result.theirs), 22) / 2, 390, 22, '#ffd166', '400');
  text(ctx, `Wins ${result.theirs.wins || 0} • Battles ${result.theirs.battles || 0}`, gx + gw * 3 / 4 - measureText(ctx, `Wins ${result.theirs.wins || 0} • Battles ${result.theirs.battles || 0}`, 20) / 2, 424, 20, '#cfd8ff', '400');

  text(ctx, 'VS', 460, 300, 80, '#ffd166');
  text(ctx, result.win ? '🏆 VICTORY' : '💀 DEFEAT', 460 - measureText(ctx, result.win ? '🏆 VICTORY' : '💀 DEFEAT', 40) / 2, 450, 40, result.win ? '#06d6a0' : '#ffffff', '800');
  text(ctx, `${result.rounds} rounds   •   +${result.xpGain} pet XP`, 460 - measureText(ctx, `${result.rounds} rounds   •   +${result.xpGain} pet XP`, 24) / 2, 500, 24, '#ffffff', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, result.win
    ? `💬 ${result.mine.name} bested ${result.theirs.name}! +${result.xpGain} pet XP.`
    : `💬 ${result.theirs.name} won. ${result.mine.name} earned ${result.xpGain} pet XP for the effort.`,
    70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GUILD CARD — purple + gold ---------- */

async function renderGuildCard(guild, members, requester) {
  const c = lib();
  if (!c) return null;
  const W = 940;
  const maxRows = Math.min(10, members.length);
  const H = 320 + maxRows * 62 + 110;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c77dff');
  bg.addColorStop(0.5, '#6a0dad');
  bg.addColorStop(1, '#c77dff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '🏰  GUILD HALL  🏰', 70, 88, 44, '#ffd166');
  text(ctx, String(guild.name || 'Unknown guild').slice(0, 34), 70, 128, 28, '#ffffff');

  const leader = members.find((m) => m.role === 'leader') || members[0];
  const leaderPic = leader ? await fetchProfilePic(leader.id) : null;
  const pics = await Promise.all(members.slice(0, 10).map((m) => fetchProfilePic(m.id)));
  if (leader) {
    panel(ctx, 70, 162, W - 140, 120, 16, 'rgba(255,255,255,0.08)', '#ffd166');
    await drawAvatar(ctx, leaderPic, 150, 222, 44, leader.name[0], '#c77dff');
    text(ctx, leader.name, 220, 218, 28, '#ffffff', '700');
    text(ctx, '👑 LEADER', 220, 248, 20, '#ffd166', '400');
  }

  const startY = 310;
  members.slice(0, 10).forEach((m, i) => {
    const y = startY + i * 58;
    panel(ctx, 70, y, W - 140, 50, 12, 'rgba(255,255,255,0.05)');
    drawAvatar(ctx, pics[i], 110, y + 25, 22, m.name[0], i === 0 ? '#ffd166' : '#c77dff');
    text(ctx, `${i + 1}. ${m.name}`, 150, y + 32, 24, '#ffffff', '600');
    const role = m.role === 'leader' ? '👑 LEADER' : '👤 Member';
    text(ctx, role, W - 210, y + 32, 20, '#8ecae6', '400');
  });
  if (members.length > 10) {
    text(ctx, `…and ${members.length - 10} more member${members.length - 10 === 1 ? '' : 's'}`, 70, 310 + maxRows * 58 + 10, 20, '#cfd8ff', '400');
  }

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${guild.name}   •   ${members.length}/20 members   •   requested by ${requester.name}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- USER PROFILE — blue + cyan, detailed user lookup ---------- */

async function renderUserinfo(user, viewer) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 800;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Blue-to-cyan gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#118ab2');
  bg.addColorStop(0.5, '#06d6a0');
  bg.addColorStop(1, '#118ab2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 110, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '👤  USER DOSSIER  👤', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name} (${user.id})`, 70, 126, 28, '#ffffff');

  const pic = await fetchProfilePic(user.id);
  panel(ctx, 70, 170, 300, 360, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pic, 220, 320, 110, user.name[0], '#118ab2');
  text(ctx, user.name, 70, 540, 30, '#ffffff', '700');
  text(ctx, `ID ${user.id}`, 70, 576, 22, '#8ecae6', '400');

  const rows = [
    ['💵 Cash', `$${(user.money || 0).toLocaleString('en-US')}`],
    ['🏦 Bank', `$${(user.bank || 0).toLocaleString('en-US')}`],
    ['💎 Gems', `${user.gems || 0}`],
    ['⭐ Level', `Lv.${user.level || 1}   •   ${(user.xp || 0).toLocaleString('en-US')} XP`],
    ['❤️ HP / ⚡ Energy', `${Math.floor(user.hp || 0)} / ${Math.floor(user.energy || 0)}/100`],
    ['🐾 Pets', `${(user.pets || []).length}`],
    ['🌾 Farm plots', `${(user.farm && user.farm.plots || []).length}`],
    ['🏰 Guild', user.guild ? user.guild.name : 'none'],
    ['⚔️ Arena rating', `${user.arenaRating || 1000}`],
    ['⚔️ Duels', `${(user.duelsWon || 0)}W / ${(user.duelsLost || 0)}L`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 196 + i * 48;
    panel(ctx, 394, y - 26, 490, 42, 10, 'rgba(255,255,255,0.06)');
    text(ctx, label, 414, y + 8, 22, '#cfd8ff', '400');
    text(ctx, value, 730, y + 10, 22, '#ffffff', '700');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Requested by ${viewer ? viewer.name : 'admin'}. Owner-only lookup.`, 70, H - 28, 18, '#ffd166', '400');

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
  const W = 940; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Dark slate background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b2d42');
  bg.addColorStop(0.5, '#3a3d52');
  bg.addColorStop(1, '#2b2d42');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', a.color, 2);
  text(ctx, `${a.icon}  ${a.label}  ${a.icon}`, 70, 88, 42, a.color);
  text(ctx, `Target: ${user.name} (${user.id})`, 70, 130, 28, '#ffffff');

  const pic = await fetchProfilePic(user.id);
  panel(ctx, 70, 180, 320, 340, 16, 'rgba(255,255,255,0.06)');
  await drawAvatar(ctx, pic, 230, 310, 96, user.name[0], a.color);
  text(ctx, user.name, 70, 460, 30, '#ffffff', '700');
  text(ctx, `ID ${user.id}`, 70, 496, 22, '#cfd8ff', '400');

  panel(ctx, 420, 180, 480, 340, 16, 'rgba(255,255,255,0.06)');
  text(ctx, detail, 452, 260, 28, '#ffffff', '700');
  text(ctx, `Performed by ${viewer ? viewer.name : 'admin'}`, 452, 420, 24, '#ffd166', '400');
  text(ctx, `Action: ${action}   •   chat admin`, 452, 460, 22, '#cfd8ff', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${a.label}: ${user.name}.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BANNED LIST — red + gold ---------- */

async function renderBannedList(entries) {
  const c = lib();
  if (!c) return null;
  const list = entries.slice(0, 10);
  const W = 940;
  const H = 220 + list.length * 62 + (entries.length > 10 ? 40 : 0) + 110;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Red gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ef476f');
  bg.addColorStop(0.5, '#8e2424');
  bg.addColorStop(1, '#ef476f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '🚫  CHAT BAN LIST  🚫', 70, 88, 44, '#ffd166');
  text(ctx, `${entries.length} banned user${entries.length === 1 ? '' : 's'} in this chat`, 70, 126, 26, '#ffffff');

  const pics = await Promise.all(list.map((e) => fetchProfilePic(e.id)));
  list.forEach((e, i) => {
    const y = 180 + i * 62;
    panel(ctx, 70, y, W - 140, 54, 12, 'rgba(255,255,255,0.08)');
    drawAvatar(ctx, pics[i], 116, y + 27, 26, (e.name || e.id)[0], '#ffd166');
    text(ctx, e.name || e.id, 160, y + 34, 26, '#ffffff', '700');
    text(ctx, `ID ${e.id}   •   since ${e.since ? new Date(e.since).toLocaleDateString('en-US') : 'unknown'}`, 160, y + 54, 18, '#ffd166', '400');
  });
  if (entries.length > 10) {
    text(ctx, `…and ${entries.length - 10} more banned user${entries.length - 10 === 1 ? '' : 's'}`, 70, 180 + list.length * 62 + 6, 22, '#ffffff', '400');
  }

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Bans apply to this chat only — unban with !unban @tag.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- USER ID — cyan + purple ---------- */

async function renderUserId(user, threadID) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Cyan gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#8ecae6');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#8ecae6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.12)', '#c77dff', 2);
  text(ctx, '🪪  USER ID  🪪', 70, 88, 44, '#c77dff');
  text(ctx, `${user.name} • ${user.id}`, 70, 128, 30, '#ffffff');

  const pic = await fetchProfilePic(user.id);
  panel(ctx, 70, 170, 380, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pic, 260, 300, 100, user.name[0], '#8ecae6');
  text(ctx, user.name, 70, 480, 32, '#ffffff', '700');
  text(ctx, `User ID: ${user.id}`, 70, 520, 24, '#c77dff', '700');

  panel(ctx, 480, 170, 400, 320, 16, 'rgba(255,255,255,0.08)');
  text(ctx, '🧵 THREAD ID', 516, 226, 26, '#ffd166');
  text(ctx, String(threadID || 'n/a'), 516, 272, 30, '#ffffff', '700');
  text(ctx, '👤 YOU', 516, 350, 24, '#8ecae6');
  text(ctx, `${user.name} (${user.id})`, 516, 386, 24, '#ffffff', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 IDs are Facebook user/thread IDs — never share them publicly.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- HOT OR NOT — red + pink, rating ---------- */

async function renderHotOrNot(user, target, score) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 620;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Red-to-pink gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ef476f');
  bg.addColorStop(0.5, '#ff6b9d');
  bg.addColorStop(1, '#ef476f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '🔥  HOT OR NOT  🔥', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name} rates ${target.name}`, (W - measureText(ctx, `${user.name} rates ${target.name}`, 30)) / 2, 130, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 190, 280, 84, user.name[0], '#ef476f');
  await drawAvatar(ctx, pics[target.id], 750, 280, 84, target.name[0], '#ff6b9d');
  text(ctx, user.name, 190 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 750 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');

  const stars = '❤️'.repeat(score) + '🤍'.repeat(10 - score);
  text(ctx, stars, 470 - measureText(ctx, stars, 64) / 2, 330, 64, '#ffd166');
  text(ctx, `${score}/10`, 470 - measureText(ctx, `${score}/10`, 44) / 2, 410, 44, '#ffffff', '800');
  text(ctx, score >= 8 ? 'Absolutely fire 🔥' : score >= 5 ? 'Pretty solid 👍' : 'Not today 😅', 470 - measureText(ctx, score >= 8 ? 'Absolutely fire 🔥' : score >= 5 ? 'Pretty solid 👍' : 'Not today 😅', 26) / 2, 452, 26, '#ffd166', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} rated ${target.name} ${score}/10.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GUESS THE AGE — blue + orange ---------- */

async function renderGuessAge(user, target, guess) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 620;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Blue-to-orange gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#4cc9f0');
  bg.addColorStop(0.5, '#f78c6b');
  bg.addColorStop(1, '#4cc9f0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.12)', '#ffd166', 2);
  text(ctx, '🎂  GUESS THE AGE  🎂', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name} guesses ${target.name}'s age`, (W - measureText(ctx, `${user.name} guesses ${target.name}'s age`, 30)) / 2, 130, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 210, 280, 84, user.name[0], '#4cc9f0');
  await drawAvatar(ctx, pics[target.id], 730, 280, 84, target.name[0], '#f78c6b');
  text(ctx, user.name, 210 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 730 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');

  text(ctx, `🎈 ${guess}`, 470 - measureText(ctx, `🎈 ${guess}`, 92) / 2, 350, 92, '#ffd166');
  text(ctx, 'years old?!', 470 - measureText(ctx, 'years old?!', 36) / 2, 420, 36, '#ffffff', '700');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} guessed ${guess} for ${target.name}. Only one of you is right.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  RPG / GAME REMAINING                                              */
/* ------------------------------------------------------------------ */

/* ---------- ENERGY — neon cyan + dark, battery theme ---------- */

async function renderEnergy(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 560;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Deep cyan gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.5, '#06d6a0');
  bg.addColorStop(1, '#0f172a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const energy = Math.floor(user.energy || 0);
  const maxHp = economy.maxHp(user);
  const hp = Math.floor(user.hp || 0);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#06d6a0', 2);
  text(ctx, '⚡  ENERGY CORE  ⚡', 70, 88, 44, '#06d6a0');
  text(ctx, String(user.name || 'Player').slice(0, 26), 70, 126, 28, '#ffffff');

  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#06d6a0'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 160, gw, 130, 20);
  text(ctx, '⚡ ENERGY', gx + 20, 196, 24, '#cfd8ff', '400');
  bar(ctx, gx + 20, 216, gw - 40, 30, energy / 100, '#06d6a0');
  text(ctx, `${energy} / 100`, gx + 20, 264, 28, '#ffffff', '700');

  panel(ctx, gx, 310, gw, 130, 20);
  text(ctx, '❤️ HP', gx + 20, 346, 24, '#cfd8ff', '400');
  bar(ctx, gx + 20, 366, gw - 40, 30, Math.max(0, Math.min(1, hp / maxHp)), '#ef476f');
  text(ctx, `${hp} / ${maxHp}`, gx + 20, 414, 28, '#ffffff', '700');

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('⚡', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Spend on hunt/fish/mine/battle. Rest to recharge.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SKILLS — parchment + gold, skill tree ---------- */

async function renderSkills(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Parchment gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#8b4513');
  bg.addColorStop(0.5, '#d2b48c');
  bg.addColorStop(1, '#8b4513');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.1)', '#8b4513', 2);
  text(ctx, '🎯  SKILL MASTERY  🎯', 70, 88, 44, '#ffd166');
  text(ctx, `Skill levels for ${String(user.name || 'Player').slice(0, 24)}`, 70, 126, 22, '#5c4033', '400');

  const skills = ['hunt', 'fish', 'mine', 'farm', 'gta', 'rpg'];
  const gx = 70; const gw = W - 140;
  const startY = 174;
  const rowH = 66;

  skills.forEach((s, i) => {
    const y = startY + i * rowH;
    const xp = (user.skills && user.skills[s]) || 0;
    const lvl = economy.skillLevel(xp);
    const frac = Math.min(1, xp / Math.max(1, lvl * 500));
    panel(ctx, gx, y, gw, rowH - 10, 10, 'rgba(0,0,0,0.15)');
    text(ctx, `${s.toUpperCase()} — Lv.${lvl}`, gx + 20, y + 26, 22, '#5c4033', '700');
    text(ctx, `${(xp || 0).toLocaleString('en-US')} XP`, gx + gw - 160, y + 26, 20, '#5c4033', '400');
    bar(ctx, gx + 20, y + 42, gw - 40, 18, frac, '#d4af37');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Hunt, fish, mine, farm, GTA and battle to level up.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET RANK — pink + gold, pet leaderboard ---------- */

async function renderPetRank(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 1000;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Pink gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ff6b9d');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#ff6b9d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '🏆  TOP PETS  🏆', 70, 88, 42, '#ffd166');
  text(ctx, 'Strongest pets by bond and battles', 70, 124, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 176;
  const rowH = 76;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.ownerName === viewerName;
    const bgc = isViewer ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 70, y, W - 140, rowH - 12, 14, bgc);

    // Pet emoji as avatar
    ctx.font = 'bold 40px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.textAlign = 'center';
    ctx.fillText(r.emoji || '🐾', 104, y + rowH / 2 + 12);
    ctx.textAlign = 'left';

    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.petName}`, 160, y + 40, 28, isViewer ? '#ffd166' : '#ffffff');
    text(ctx, `by ${r.ownerName}`, 160, y + 66, 20, '#cfd8ff', '400');
    text(ctx, `Lv.${r.level}   •   ${r.wins} wins   •   score ${Math.floor(r.score || 0)}`, 420, y + 40, 18, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 42, 20, '#8ecae6', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Bond stronger, battle more — climb the pet ladder.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PET DEX — red + white, pokemon-style dex ---------- */

function renderPetDex(user) {
  const c = lib();
  if (!c) return null;
  const list = user.pets || [];
  const W = 940; const H = 680;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Red + white gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ef476f');
  bg.addColorStop(0.5, '#ffffff');
  bg.addColorStop(1, '#ef476f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.1)', '#ffd166', 2);
  text(ctx, '🐾  PET DEX  🐾', 70, 88, 44, '#ffd166');
  text(ctx, `${list.length} pet${list.length === 1 ? '' : 's'} collected`, 70, 128, 24, '#1a1a1a');

  const gx = 70; const gw = W - 140;
  const startY = 174;
  const rowH = 46;
  list.slice(0, 12).forEach((p, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(0,0,0,0.05)');
    text(ctx, `${i + 1}. ${p.emoji || '🐾'} ${p.name} — ${p.species || 'pet'} Lv.${p.level || 1}`, gx + 20, y + 28, 22, '#1a1a1a');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Feed, battle and breed to grow your collection.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- CRIME — dark red + black, heist gone wrong ---------- */

async function renderCrime(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Dark red gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3d0c02');
  bg.addColorStop(0.5, '#7f1d1d');
  bg.addColorStop(1, '#3d0c02');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const success = result.success;
  const accent = success ? '#06d6a0' : '#ef476f';
  const title = success ? '💰 CRIME PAID OFF 💰' : '🚔 CAUGHT! 🚔';

  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 200, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 30, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 140, 20);
  if (success) {
    text(ctx, `+$${result.amount.toLocaleString('en-US')}`, gx + 20, 208, 36, '#06d6a0');
  } else {
    text(ctx, `-$${result.fine || result.amount || 0} fine`, gx + 20, 208, 36, '#ef476f');
  }
  text(ctx, result.message || (success ? 'Clean getaway.' : 'Locked up for a while.'), gx + 20, 250, 22, '#cfd8ff', '400');

  text(ctx, 'NEW WALLET BALANCE', gx, 340, 20, '#8ecae6', '400');
  bar(ctx, gx, 362, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 402, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText(success ? '💰' : '🚔', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, success ? '💬 Crime pays — until it does not.' : '💬 Even the best get caught eventually.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- HEIST — dark blue + silver, big heist ---------- */

async function renderHeist(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Dark blue gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a1a2e');
  bg.addColorStop(0.5, '#16213e');
  bg.addColorStop(1, '#1a1a2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const success = result.success;
  const accent = success ? '#06d6a0' : '#ef476f';
  const title = success ? '💎 HEIST SUCCESS 💎' : '🚨 HEIST FAILED 🚨';

  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, title, 200, 88, 44, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 30, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 140, 20);
  if (success) {
    text(ctx, `Loot: +$${result.amount.toLocaleString('en-US')}`, gx + 20, 208, 36, '#06d6a0');
  } else {
    text(ctx, `Fine: -$${result.fine || result.amount || 0}`, gx + 20, 208, 36, '#ef476f');
  }
  text(ctx, result.message || (success ? 'Vault emptied. Clean escape.' : 'Alarm tripped. Caught red-handed.'), gx + 20, 250, 22, '#cfd8ff', '400');

  text(ctx, 'NEW WALLET BALANCE', gx, 340, 20, '#8ecae6', '400');
  bar(ctx, gx, 362, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 402, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('💎', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, success ? '💬 Silent as a shadow, rich as a king.' : '💬 The vault had better security.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RACE — racing green + checkered, race result ---------- */

async function renderRace(user, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Racing green gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b4332');
  bg.addColorStop(0.5, '#2d6a4f');
  bg.addColorStop(1, '#1b4332');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const won = result.position === 1;
  const accent = won ? '#06d6a0' : '#ffd166';
  const title = won ? '🏆 FIRST PLACE! 🏆' : `🏁 P${result.position} FINISH 🏁`;

  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  panel(ctx, 170, 32, W - 210, 110, 24, 'rgba(255,255,255,0.08)', accent, 2);
  text(ctx, `${result.car.emoji || '🏎️'} ${result.car.name || 'Racer'}`, 200, 88, 40, accent);
  text(ctx, String(user.name || 'Player').slice(0, 26), 200, 128, 30, '#ffffff');

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 140, 20);
  if (won) {
    text(ctx, `Prize: +$${result.prize.toLocaleString('en-US')}`, gx + 20, 208, 36, '#06d6a0');
  } else {
    text(ctx, `Entry: -$${result.cost.toLocaleString('en-US')}`, gx + 20, 208, 36, '#ef476f');
  }
  text(ctx, `${result.laps || 3} laps   •   ${result.time || '--'}s   •   ${result.position === 1 ? 'Winner!' : `P${result.position}`}`, gx + 20, 250, 20, '#cfd8ff', '400');

  text(ctx, 'NEW WALLET BALANCE', gx, 340, 20, '#8ecae6', '400');
  bar(ctx, gx, 362, gw, 28, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 402, 32, '#ffffff');

  ctx.font = 'bold 140px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🏁', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, won ? '💬 Checkered flag — you owned the track.' : '💬 Tune the car and come back for P1.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GARAGE — metallic gray + orange, car garage ---------- */

function renderGarage(user) {
  const c = lib();
  if (!c) return null;
  const cars = user.cars || (user.car ? [user.car] : []);
  const W = 940; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Metallic gray gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b2d42');
  bg.addColorStop(0.5, '#edf2f4');
  bg.addColorStop(1, '#2b2d42');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.15)', '#ffd166', 2);
  text(ctx, '🚗  GARAGE  🚗', 70, 88, 44, '#ffd166');
  text(ctx, `${cars.length} car${cars.length === 1 ? '' : 's'} in the garage`, 70, 126, 24, '#cfd8ff');

  const gx = 70; const gw = W - 140;
  const startY = 174;
  const rowH = 56;
  cars.slice(0, 10).forEach((car, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(0,0,0,0.2)');
    text(ctx, `${car.emoji || '🚗'} ${car.name || 'Car'}`, gx + 20, y + 28, 22, '#ffffff', '700');
    text(ctx, `Top speed ${car.topSpeed || '--'}   •   ${car.tuned ? 'Tuned' : 'Stock'}`, gx + gw - 260, y + 28, 18, '#8ecae6', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Buy, tune and race. Fast cars cost faster money.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  USER-TO-USER / SOCIAL CARDS — real names + Facebook profile pics  */
/* ------------------------------------------------------------------ */

/* ---------- GIFT — gold + brown, cash gift between users ---------- */

async function renderGift(from, to, amount) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Gold + brown gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#8b4513');
  bg.addColorStop(0.5, '#d4af37');
  bg.addColorStop(1, '#8b4513');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '🎁  CASH GIFT  🎁', 70, 88, 44, '#ffd166');
  text(ctx, `${from.name}  →  ${to.name}`, (W - measureText(ctx, `${from.name}  →  ${to.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [from.id]: await fetchProfilePic(from.id), [to.id]: await fetchProfilePic(to.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 172, gw / 2 - 14, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[from.id], gx + gw / 4, 280, 72, from.name[0], '#d4af37');
  text(ctx, from.name, gx + gw / 4 - measureText(ctx, from.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '🎁 GIVER', gx + gw / 4 - measureText(ctx, '🎁 GIVER', 22) / 2, 436, 22, '#cfd8ff', '400');
  text(ctx, `$${(from.money || 0).toLocaleString('en-US')}`, gx + gw / 4 - measureText(ctx, `$${(from.money || 0).toLocaleString('en-US')}`, 30) / 2, 482, 30, '#ffd166');

  panel(ctx, gx + gw / 2 + 14, 172, gw / 2 - 14, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[to.id], gx + gw * 3 / 4, 280, 72, to.name[0], '#d4af37');
  text(ctx, to.name, gx + gw * 3 / 4 - measureText(ctx, to.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '🎁 RECEIVER', gx + gw * 3 / 4 - measureText(ctx, '🎁 RECEIVER', 22) / 2, 436, 22, '#cfd8ff', '400');
  text(ctx, `$${(to.money || 0).toLocaleString('en-US')}`, gx + gw * 3 / 4 - measureText(ctx, `$${(to.money || 0).toLocaleString('en-US')}`, 30) / 2, 482, 30, '#ffd166');

  text(ctx, '➡️', 460, 286, 90, '#ffd166');
  text(ctx, `$${amount.toLocaleString('en-US')}`, 460 - measureText(ctx, `$${amount.toLocaleString('en-US')}`, 56) / 2, 360, 56, '#ffffff', '800');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${from.name} gifted $${amount.toLocaleString('en-US')} to ${to.name}. Generosity suits them.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- MARRY — white + gold, wedding theme ---------- */

async function renderMarry(user, partner) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // White + gold gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.5, '#f8f9fa');
  bg.addColorStop(1, '#ffffff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.06)', '#d4af37', 2);
  text(ctx, '💍  TWO HEARTS, ONE NAME  💍', 70, 88, 44, '#d4af37');
  text(ctx, `${user.name}  ♡  ${partner.name}`, (W - measureText(ctx, `${user.name}  ♡  ${partner.name}`, 36)) / 2, 132, 36, '#1a1a1a');

  const pics = { [user.id]: await fetchProfilePic(user.id), [partner.id]: await fetchProfilePic(partner.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 330, 16, 'rgba(0,0,0,0.06)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#d4af37');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 340, 28, '#1a1a1a', '700');
  text(ctx, '🤵 PARTNER ONE', gx + gw / 4 - measureText(ctx, '🤵 PARTNER ONE', 20) / 2, 376, 20, '#d4af37', '400');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 330, 16, 'rgba(0,0,0,0.06)');
  await drawAvatar(ctx, pics[partner.id], gx + gw * 3 / 4, 260, 64, partner.name[0], '#d4af37');
  text(ctx, partner.name, gx + gw * 3 / 4 - measureText(ctx, partner.name, 28) / 2, 340, 28, '#1a1a1a', '700');
  text(ctx, '👰 PARTNER TWO', gx + gw * 3 / 4 - measureText(ctx, '👰 PARTNER TWO', 20) / 2, 376, 20, '#d4af37', '400');

  text(ctx, '💍', 460, 300, 90, '#d4af37');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.12)');
  text(ctx, `💬 ${user.name} and ${partner.name} are now married. Forever starts today.`, 70, H - 28, 18, '#d4af37', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PROPOSE — rose-gold + dark, proposal ---------- */

async function renderPropose(from, to) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 720;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Romantic rose-gold gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2d1a3e');
  bg.addColorStop(0.3, '#4a1a5a');
  bg.addColorStop(0.7, '#8a2b5a');
  bg.addColorStop(1, '#2d1a3e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Sparkles
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 40; i++) {
    const sx = (i * 137) % W;
    const sy = (i * 73) % H;
    ctx.beginPath(); ctx.arc(sx, sy, 1.5, 0, Math.PI * 2); ctx.fill();
  }

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.06)', '#c77dff', 2);
  text(ctx, '💍  WILL YOU MARRY ME?  💍', (W - measureText(ctx, '💍  WILL YOU MARRY ME?  💍', 40)) / 2, 90, 40, '#c77dff');
  text(ctx, `${from.name}  →  ${to.name}`, (W - measureText(ctx, `${from.name}  →  ${to.name}`, 36)) / 2, 134, 36, '#ffffff');

  const pics = { [from.id]: await fetchProfilePic(from.id), [to.id]: await fetchProfilePic(to.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 172, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.06)');
  await drawAvatar(ctx, pics[from.id], gx + gw / 4, 290, 72, from.name[0], '#c77dff');
  text(ctx, from.name, gx + gw / 4 - measureText(ctx, from.name, 32) / 2, 410, 32, '#ffffff', '700');
  text(ctx, '💘 ASKING', gx + gw / 4 - measureText(ctx, '💘 ASKING', 22) / 2, 450, 22, '#ffd166', '400');

  panel(ctx, gx + gw / 2 + 14, 172, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.06)');
  await drawAvatar(ctx, pics[to.id], gx + gw * 3 / 4, 290, 72, to.name[0], '#c77dff');
  text(ctx, to.name, gx + gw * 3 / 4 - measureText(ctx, to.name, 32) / 2, 410, 32, '#ffffff', '700');
  text(ctx, '💘 ANSWER', gx + gw * 3 / 4 - measureText(ctx, '💘 ANSWER', 22) / 2, 450, 22, '#ffd166', '400');

  text(ctx, '💍', 460, 310, 100, '#ffd166');
  text(ctx, 'Type !acceptpropose or !declinepropose', 460 - measureText(ctx, 'Type !acceptpropose or !declinepropose', 24) / 2, 520, 24, '#cfd8ff', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${from.name} is asking ${to.name} to spend forever together. Say yes.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- DIVORCE — gray + red, breakup ---------- */

async function renderDivorce(user, ex, type) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Gray + red gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b2d42');
  bg.addColorStop(0.5, '#ef476f');
  bg.addColorStop(1, '#2b2d42');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const isBreakup = type === 'breakup';
  const title = isBreakup ? '💔 BREAKUP 💔' : '📄 DIVORCE FINAL 📄';

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.15)', '#ef476f', 2);
  text(ctx, title, (W - measureText(ctx, title, 44)) / 2, 90, 44, '#ef476f');
  text(ctx, `${user.name}  ✗  ${ex.name}`, (W - measureText(ctx, `${user.name}  ✗  ${ex.name}`, 36)) / 2, 134, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [ex.id]: await fetchProfilePic(ex.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 172, gw / 2 - 14, 320, 16, 'rgba(0,0,0,0.12)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 280, 72, user.name[0], '#ef476f');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '👤 YOU', gx + gw / 4 - measureText(ctx, '👤 YOU', 22) / 2, 436, 22, '#cfd8ff', '400');

  panel(ctx, gx + gw / 2 + 14, 172, gw / 2 - 14, 320, 16, 'rgba(0,0,0,0.12)');
  await drawAvatar(ctx, pics[ex.id], gx + gw * 3 / 4, 280, 72, ex.name[0], '#ef476f');
  text(ctx, ex.name, gx + gw * 3 / 4 - measureText(ctx, ex.name, 32) / 2, 400, 32, '#ffffff', '700');
  text(ctx, '👤 EX', gx + gw * 3 / 4 - measureText(ctx, '👤 EX', 22) / 2, 436, 22, '#cfd8ff', '400');

  text(ctx, '✗', 460, 320, 80, '#ef476f');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} and ${ex.name} are no longer together. Single again.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- BESTIE — purple + pink, best friend ---------- */

async function renderBestie(user, bestie) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple + pink gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c77dff');
  bg.addColorStop(0.5, '#ff6b9d');
  bg.addColorStop(1, '#c77dff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '👯  BESTIES FOREVER  👯', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name}  ♡  ${bestie.name}`, (W - measureText(ctx, `${user.name}  ♡  ${bestie.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [bestie.id]: await fetchProfilePic(bestie.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 330, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#c77dff');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 340, 28, '#ffffff', '700');
  text(ctx, '👯 BESTIE ONE', gx + gw / 4 - measureText(ctx, '👯 BESTIE ONE', 20) / 2, 376, 20, '#ffd166', '400');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 330, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[bestie.id], gx + gw * 3 / 4, 260, 64, bestie.name[0], '#ff6b9d');
  text(ctx, bestie.name, gx + gw * 3 / 4 - measureText(ctx, bestie.name, 28) / 2, 340, 28, '#ffffff', '700');
  text(ctx, '👯 BESTIE TWO', gx + gw * 3 / 4 - measureText(ctx, '👯 BESTIE TWO', 20) / 2, 376, 20, '#ffd166', '400');

  text(ctx, '👯', 460, 300, 100, '#ffd166');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} and ${bestie.name} are now besties. Ride or die.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- COUPLE — teal + gold, relationship summary ---------- */

async function renderCouple(user) {
  const c = lib();
  if (!c) return null;
  const partner = user.partner;
  if (!partner) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Teal + gold gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#118ab2');
  bg.addColorStop(0.5, '#d4af37');
  bg.addColorStop(1, '#118ab2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const loveScore = user.loveScore || 75;
  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#d4af37', 2);
  text(ctx, '💞  COUPLE PROFILE  💞', 70, 88, 44, '#d4af37');
  text(ctx, `${user.name}  ♡  ${partner.name}`, (W - measureText(ctx, `${user.name}  ♡  ${partner.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [partner.id]: await fetchProfilePic(partner.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 280, 72, user.name[0], '#118ab2');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 360, 28, '#ffffff', '700');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[partner.id], gx + gw * 3 / 4, 280, 72, partner.name[0], '#d4af37');
  text(ctx, partner.name, gx + gw * 3 / 4 - measureText(ctx, partner.name, 28) / 2, 360, 28, '#ffffff', '700');

  text(ctx, '💞', 460, 300, 110, '#d4af37');
  text(ctx, `Love Score: ${loveScore}/100`, 460 - measureText(ctx, `Love Score: ${loveScore}/100`, 32) / 2, 420, 32, '#ffd166', '700');
  bar(ctx, 460 - 150, 455, 300, 20, loveScore / 100, '#d4af37');

  const days = user.anniversaryDays || 0;
  text(ctx, `📅 ${days} day${days === 1 ? '' : 's'} together`, 460 - measureText(ctx, `📅 ${days} day${days === 1 ? '' : 's'} together`, 24) / 2, 495, 24, '#cfd8ff', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, loveScore >= 90 ? '💬 Soulmates. Truly meant to be.' : loveScore >= 70 ? '💬 A beautiful match. Keep growing.' : '💬 Work on it — love takes effort.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SHIP — navy + light blue, compatibility ---------- */

async function renderShip(user, target, couple) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Navy + light blue gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a1a2e');
  bg.addColorStop(0.5, '#4cc9f0');
  bg.addColorStop(1, '#1a1a2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const score = (couple && couple.loveScore) || 50;
  const emoji = score >= 80 ? '🔥' : score >= 50 ? '✨' : '💨';
  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#4cc9f0', 2);
  text(ctx, '🚢  SHIP COMPATIBILITY  🚢', 70, 88, 44, '#4cc9f0');
  text(ctx, `${user.name}  ❤️‍🔥  ${target.name}`, (W - measureText(ctx, `${user.name}  ❤️‍🔥  ${target.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#4cc9f0');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 330, 28, '#ffffff', '700');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 320, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 260, 64, target.name[0], '#118ab2');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 28) / 2, 330, 28, '#ffffff', '700');

  text(ctx, `${emoji} ${score}%`, 460 - measureText(ctx, `${emoji} ${score}%`, 64) / 2, 300, 64, '#ffd166', '800');
  text(ctx, score >= 80 ? 'Absolute power couple.' : score >= 50 ? 'Could work with effort.' : 'Opposites that clash.', 460 - measureText(ctx, score >= 80 ? 'Absolute power couple.' : score >= 50 ? 'Could work with effort.' : 'Opposites that clash.', 26) / 2, 370, 26, '#cfd8ff', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} + ${target.name} = ${score}% compatibility. ${score >= 80 ? 'Ship it!' : 'Eh.'}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- CRUSH — hot pink + red, crush confession ---------- */

async function renderCrush(user, target) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 620;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Hot pink gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ff0080');
  bg.addColorStop(0.5, '#ef476f');
  bg.addColorStop(1, '#ff0080');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '💘  CRUSH ALERT  💘', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name} has a crush on ${target.name}`, (W - measureText(ctx, `${user.name} has a crush on ${target.name}`, 30)) / 2, 132, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 210, 280, 84, user.name[0], '#ff0080');
  await drawAvatar(ctx, pics[target.id], 730, 280, 84, target.name[0], '#ef476f');
  text(ctx, user.name, 210 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 730 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');

  text(ctx, '💘', 470, 340, 110, '#ffd166');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} is crushing hard on ${target.name}. Shoot your shot!`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- UNFRIEND — muted red + gray, unfriend ---------- */

async function renderUnfriend(user, ex) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 620;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Muted red + gray gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#636e72');
  bg.addColorStop(0.5, '#b2bec3');
  bg.addColorStop(1, '#636e72');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.15)', '#ef476f', 2);
  text(ctx, '👋  UNFRIENDED  👋', (W - measureText(ctx, '👋  UNFRIENDED  👋', 44)) / 2, 90, 44, '#ef476f');
  text(ctx, `${user.name}  ✗  ${ex.name}`, (W - measureText(ctx, `${user.name}  ✗  ${ex.name}`, 36)) / 2, 134, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [ex.id]: await fetchProfilePic(ex.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 172, gw / 2 - 14, 300, 16, 'rgba(0,0,0,0.12)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 260, 64, user.name[0], '#ef476f');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 330, 28, '#ffffff', '700');

  panel(ctx, gx + gw / 2 + 14, 172, gw / 2 - 14, 300, 16, 'rgba(0,0,0,0.12)');
  await drawAvatar(ctx, pics[ex.id], gx + gw * 3 / 4, 260, 64, ex.name[0], '#ef476f');
  text(ctx, ex.name, gx + gw * 3 / 4 - measureText(ctx, ex.name, 28) / 2, 330, 28, '#ffffff', '700');

  text(ctx, '✗', 460, 290, 80, '#ef476f');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} removed ${ex.name} as a friend. Circle stays small.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- FRIENDS — green + brown, friends list ---------- */

async function renderFriends(user) {
  const c = lib();
  if (!c) return null;
  const friends = user.friends || [];
  const W = 940; const H = 640;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Green + brown gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b4332');
  bg.addColorStop(0.5, '#2d6a4f');
  bg.addColorStop(1, '#1b4332');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#06d6a0', 2);
  text(ctx, '👥  FRIENDS LIST  👥', 70, 88, 44, '#06d6a0');
  text(ctx, `${friends.length} friend${friends.length === 1 ? '' : 's'}`, 70, 126, 24, '#e8f4fd');

  const pics = await Promise.all(friends.slice(0, 10).map((f) => fetchProfilePic(f.id)));
  const gx = 70; const gw = W - 140;
  const startY = 174;
  const rowH = 56;
  friends.slice(0, 10).forEach((f, i) => {
    const y = startY + i * rowH;
    panel(ctx, gx, y, gw, rowH - 8, 10, 'rgba(255,255,255,0.05)');
    drawAvatar(ctx, pics[i], gx + 30, y + rowH / 2, 24, f.name[0], '#06d6a0');
    text(ctx, f.name, gx + 70, y + 34, 24, '#ffffff', '700');
  });
  if (friends.length > 10) {
    text(ctx, `…and ${friends.length - 10} more`, gx, 174 + 10 * rowH, 20, '#cfd8ff', '400');
  }

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Good friends are harder to find than rare loot.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RATE — purple + orange, rating ---------- */

async function renderRate(user, target, score) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 620;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple + orange gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c77dff');
  bg.addColorStop(0.5, '#f78c6b');
  bg.addColorStop(1, '#c77dff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#ffd166', 2);
  text(ctx, '⭐  RATE THEM  ⭐', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name} rates ${target.name}`, (W - measureText(ctx, `${user.name} rates ${target.name}`, 30)) / 2, 130, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 190, 280, 84, user.name[0], '#c77dff');
  await drawAvatar(ctx, pics[target.id], 750, 280, 84, target.name[0], '#f78c6b');
  text(ctx, user.name, 190 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 750 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');

  const stars = '⭐'.repeat(score) + '☆'.repeat(10 - score);
  text(ctx, stars, 470 - measureText(ctx, stars, 64) / 2, 330, 64, '#ffd166');
  text(ctx, `${score}/10`, 470 - measureText(ctx, `${score}/10`, 44) / 2, 410, 44, '#ffffff', '800');
  text(ctx, score >= 8 ? 'Elite status 🔥' : score >= 5 ? 'Decent ✨' : 'Needs work 💨', 470 - measureText(ctx, score >= 8 ? 'Elite status 🔥' : score >= 5 ? 'Decent ✨' : 'Needs work 💨', 26) / 2, 452, 26, '#ffd166', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} rated ${target.name} ${score}/10.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- PAIR — magenta + cyan, pair bond ---------- */

async function renderPair(user, target, result) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Magenta + cyan gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c77dff');
  bg.addColorStop(0.5, '#4cc9f0');
  bg.addColorStop(1, '#c77dff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const score = (result && result.loveScore) || 75;
  const paired = result && result.paired;
  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '💞  PAIR BOND  💞', 70, 88, 44, '#ffd166');
  text(ctx, `${user.name}  ♦  ${target.name}`, (W - measureText(ctx, `${user.name}  ♦  ${target.name}`, 36)) / 2, 132, 36, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 280, 72, user.name[0], '#c77dff');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 360, 28, '#ffffff', '700');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 340, 16, 'rgba(255,255,255,0.08)');
  await drawAvatar(ctx, pics[target.id], gx + gw * 3 / 4, 280, 72, target.name[0], '#4cc9f0');
  text(ctx, target.name, gx + gw * 3 / 4 - measureText(ctx, target.name, 28) / 2, 360, 28, '#ffffff', '700');

  text(ctx, '♦', 460, 320, 110, '#ffd166');
  text(ctx, `Love Score: ${score}/100`, 460 - measureText(ctx, `Love Score: ${score}/100`, 32) / 2, 430, 32, '#ffd166', '700');
  bar(ctx, 460 - 150, 465, 300, 20, score / 100, '#4cc9f0');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, paired ? `💬 ${user.name} and ${target.name} are now a bonded pair.` : `💬 Pair bond between ${user.name} and ${target.name}: ${score}/100.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- RELATIONSHIP STATUS — indigo + yellow, status ---------- */

async function renderRelationshipStatus(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Indigo + yellow gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3f2c6d');
  bg.addColorStop(0.5, '#ffd166');
  bg.addColorStop(1, '#3f2c6d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const partner = user.partner;
  const hasPartner = !!partner;
  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '📋  RELATIONSHIP STATUS  📋', 70, 88, 44, '#ffd166');
  text(ctx, String(user.name || 'Player').slice(0, 26), 70, 128, 28, '#ffffff');

  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 150, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 150, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 146, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 210, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 214);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 160, gw, 130, 20);
  text(ctx, 'STATUS', gx + 20, 190, 24, '#3f2c6d', '700');
  text(ctx, hasPartner ? '💘 Taken' : '💔 Single', gx + 20, 226, 32, hasPartner ? '#06d6a0' : '#ef476f', '700');
  if (hasPartner) {
    text(ctx, `Partner: ${partner.name}`, gx + 20, 262, 24, '#cfd8ff', '400');
  }

  panel(ctx, gx, 310, gw, 130, 20);
  text(ctx, 'LOVE SCORE', gx + 20, 340, 24, '#3f2c6d', '700');
  text(ctx, `${user.loveScore || '--'}/100`, gx + 20, 376, 32, '#ffd166', '700');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, hasPartner ? '💬 Taken and loving it.' : '💬 Single and ready to mingle. !pair someone.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- ANNIVERSARY — gold + white, anniversary ---------- */

async function renderAnniversary(user, partner, days) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Gold + white gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.5, '#f0e68c');
  bg.addColorStop(1, '#ffffff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.06)', '#d4af37', 2);
  text(ctx, '🎉  ANNIVERSARY  🎉', 70, 88, 44, '#d4af37');
  text(ctx, `${user.name}  ♡  ${partner.name}`, (W - measureText(ctx, `${user.name}  ♡  ${partner.name}`, 36)) / 2, 132, 36, '#1a1a1a');

  const pics = { [user.id]: await fetchProfilePic(user.id), [partner.id]: await fetchProfilePic(partner.id) };
  const gx = 70; const gw = W - 140;

  panel(ctx, gx, 162, gw / 2 - 14, 340, 16, 'rgba(0,0,0,0.06)');
  await drawAvatar(ctx, pics[user.id], gx + gw / 4, 280, 72, user.name[0], '#d4af37');
  text(ctx, user.name, gx + gw / 4 - measureText(ctx, user.name, 28) / 2, 360, 28, '#1a1a1a', '700');

  panel(ctx, gx + gw / 2 + 14, 162, gw / 2 - 14, 340, 16, 'rgba(0,0,0,0.06)');
  await drawAvatar(ctx, pics[partner.id], gx + gw * 3 / 4, 280, 72, partner.name[0], '#d4af37');
  text(ctx, partner.name, gx + gw * 3 / 4 - measureText(ctx, partner.name, 28) / 2, 360, 28, '#1a1a1a', '700');

  text(ctx, '🎊', 460, 320, 100, '#d4af37');
  text(ctx, `${days} day${days === 1 ? '' : 's'} together!`, 460 - measureText(ctx, `${days} day${days === 1 ? '' : 's'} together!`, 36) / 2, 430, 36, '#1a1a1a', '800');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.12)');
  text(ctx, days >= 365 ? '💬 One full year together. Amazing.' : '💬 Celebrating another day as a couple.', 70, H - 28, 18, '#d4af37', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- LOVE LETTER — pink + purple, love letter ---------- */

async function renderLoveLetter(user, target) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 660;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Pink + purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ff6b9d');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#ff6b9d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#c77dff', 2);
  text(ctx, '💌  LOVE LETTER  💌', 70, 88, 44, '#c77dff');
  text(ctx, `From ${user.name} → To ${target.name}`, (W - measureText(ctx, `From ${user.name} → To ${target.name}`, 30)) / 2, 130, 30, '#ffffff');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 210, 280, 84, user.name[0], '#ff6b9d');
  await drawAvatar(ctx, pics[target.id], 730, 280, 84, target.name[0], '#c77dff');
  text(ctx, user.name, 210 - measureText(ctx, user.name, 28) / 2, 400, 28, '#ffffff', '700');
  text(ctx, target.name, 730 - measureText(ctx, target.name, 28) / 2, 400, 28, '#ffffff', '700');

  text(ctx, '💌', 470, 330, 100, '#ffd166');
  text(ctx, 'Sealed with a kiss.', 470 - measureText(ctx, 'Sealed with a kiss.', 26) / 2, 440, 26, '#ffd166', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 ${user.name} sent a love letter to ${target.name}. 💋`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- FRIENDSHIP TEST — yellow + blue, friendship test ---------- */

async function renderFriendshipTest(user, target, score, comment) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 620;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Yellow + blue gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ffd166');
  bg.addColorStop(0.5, '#4cc9f0');
  bg.addColorStop(1, '#ffd166');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.1)', '#4cc9f0', 2);
  text(ctx, '👯  FRIENDSHIP TEST  👯', 70, 88, 44, '#4cc9f0');
  text(ctx, `${user.name}  &  ${target.name}`, (W - measureText(ctx, `${user.name}  &  ${target.name}`, 36)) / 2, 132, 36, '#1a1a1a');

  const pics = { [user.id]: await fetchProfilePic(user.id), [target.id]: await fetchProfilePic(target.id) };
  await drawAvatar(ctx, pics[user.id], 210, 280, 84, user.name[0], '#ffd166');
  await drawAvatar(ctx, pics[target.id], 730, 280, 84, target.name[0], '#4cc9f0');
  text(ctx, user.name, 210 - measureText(ctx, user.name, 28) / 2, 400, 28, '#1a1a1a', '700');
  text(ctx, target.name, 730 - measureText(ctx, target.name, 28) / 2, 400, 28, '#1a1a1a', '700');

  text(ctx, `${score}%`, 470 - measureText(ctx, `${score}%`, 64) / 2, 340, 64, '#1a1a1a', '800');
  text(ctx, comment || 'Great friends!', 470 - measureText(ctx, comment || 'Great friends!', 26) / 2, 420, 26, '#1a1a1a', '700');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Friendship test: ${user.name} and ${target.name} scored ${score}%.`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- NICKNAME — teal + coral, nickname ---------- */

async function renderNickname(user) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Teal + coral gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#4cc9f0');
  bg.addColorStop(0.5, '#f78c6b');
  bg.addColorStop(1, '#4cc9f0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.10)', '#f78c6b', 2);
  text(ctx, '📛  NICKNAME  📛', 70, 88, 44, '#f78c6b');
  text(ctx, String(user.name || 'Player').slice(0, 26), 70, 128, 30, '#ffffff');

  const pic = await fetchProfilePic(user.id, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 160, 120, 120, 60);
    ctx.clip();
    ctx.drawImage(img, 40, 160, 120, 120);
    ctx.restore();
    ctx.strokeStyle = '#f78c6b'; ctx.lineWidth = 5;
    roundRect(ctx, 36, 156, 128, 128, 64); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(100, 220, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(user.name || 'U')[0], 100, 224);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  const gx = 170; const gw = W - 340;
  panel(ctx, gx, 170, gw, 130, 20);
  text(ctx, 'CURRENT NAME', gx + 20, 200, 22, '#cfd8ff', '400');
  text(ctx, user.name, gx + 20, 232, 32, '#ffffff', '700');
  text(ctx, 'Use !nickname <new name> to change it.', gx + 20, 268, 20, '#f78c6b', '400');

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Your name, your brand. Make it savage.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- SOCIAL RANK — purple + silver, social leaderboard ---------- */

async function renderSocialRank(ranked, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 1000;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Purple + silver gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c77dff');
  bg.addColorStop(0.5, '#edf2f4');
  bg.addColorStop(1, '#c77dff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(255,255,255,0.08)', '#ffd166', 2);
  text(ctx, '🏆  SOCIAL LEGENDS  🏆', 70, 88, 42, '#ffd166');
  text(ctx, 'Most socially active users', 70, 124, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 176;
  const rowH = 76;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    panel(ctx, 70, y, W - 140, rowH - 12, 14, 'rgba(255,255,255,0.05)');

    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 30, r.name[0], '#c77dff');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 160, y + 40, 28, '#ffffff');
    text(ctx, `${r.score || r.interactions || 0} interactions`, 160, y + 66, 20, '#cfd8ff', '400');

    const v = `#${i + 1}`;
    const vw = measureText(ctx, v, 20);
    text(ctx, v, W - 104 - vw, y + 42, 20, '#8ecae6', '400');
  });

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Be social. Be seen. Be legendary.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  SYSTEM CARDS                                                      */
/* ------------------------------------------------------------------ */

/* ---------- WELCOME — green + white, new member ---------- */

async function renderWelcome(name, uid, welcomeText) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Green + white gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.5, '#e8f5e9');
  bg.addColorStop(1, '#ffffff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.06)', '#06d6a0', 2);
  text(ctx, '👋  WELCOME TO THE GROUP  👋', 70, 88, 44, '#06d6a0');
  text(ctx, String(name || 'New Member').slice(0, 30), 70, 128, 30, '#1a1a1a');

  const pic = await fetchProfilePic(uid, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, 40, 170, 140, 140, 70);
    ctx.clip();
    ctx.drawImage(img, 40, 170, 140, 140);
    ctx.restore();
    ctx.strokeStyle = '#06d6a0'; ctx.lineWidth = 6;
    roundRect(ctx, 36, 166, 148, 148, 74); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(6,214,160,0.2)';
    ctx.beginPath(); ctx.arc(110, 240, 70, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#06d6a0';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(name || 'N')[0], 110, 244);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  const gx = 200; const gw = W - 240;
  panel(ctx, gx, 170, gw, 130, 20);
  text(ctx, 'NEW MEMBER', gx + 20, 196, 22, '#06d6a0', '700');
  text(ctx, String(name || 'New Member'), gx + 20, 228, 30, '#1a1a1a', '700');
  text(ctx, `ID: ${uid}`, gx + 20, 264, 20, '#8ecae6', '400');

  if (welcomeText) {
    panel(ctx, gx, 320, gw, 120, 16);
    text(ctx, '📝 WELCOME MESSAGE', gx + 20, 346, 20, '#06d6a0', '700');
    text(ctx, String(welcomeText).slice(0, 120), gx + 20, 378, 20, '#1a1a1a', '400');
  }

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(6,214,160,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('🎉', W - 150, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Glad to have you! Read the rules and have fun.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ---------- GOODBYE — gray + purple, member left ---------- */

async function renderGoodbye(name, left, goodbyeText) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 600;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Gray + purple gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b2d42');
  bg.addColorStop(0.5, '#c77dff');
  bg.addColorStop(1, '#2b2d42');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  panel(ctx, 40, 32, W - 80, 100, 24, 'rgba(0,0,0,0.15)', '#c77dff', 2);
  text(ctx, '👋  GOODBYE  👋', (W - measureText(ctx, '👋  GOODBYE  👋', 44)) / 2, 90, 44, '#c77dff');
  text(ctx, String(name || 'Member').slice(0, 30), (W - measureText(ctx, String(name || 'Member').slice(0, 30), 30)) / 2, 134, 30, '#ffffff');

  const pic = await fetchProfilePic(left, 100);
  if (pic) {
    const img = await c.loadImage(pic);
    ctx.save();
    roundRect(ctx, W - 180, 170, 140, 140, 70);
    ctx.clip();
    ctx.drawImage(img, W - 180, 170, 140, 140);
    ctx.restore();
    ctx.strokeStyle = '#c77dff'; ctx.lineWidth = 6;
    roundRect(ctx, W - 184, 166, 148, 148, 74); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(199,125,255,0.2)';
    ctx.beginPath(); ctx.arc(W - 110, 240, 70, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c77dff';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(name || 'M')[0], W - 110, 244);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  const gx = 70; const gw = W - 320;
  panel(ctx, gx, 170, gw, 130, 20);
  text(ctx, 'MEMBER LEFT', gx + 20, 196, 22, '#c77dff', '700');
  text(ctx, String(name || 'Member'), gx + 20, 228, 30, '#ffffff', '700');
  text(ctx, `ID: ${left}`, gx + 20, 264, 20, '#8ecae6', '400');

  if (goodbyeText) {
    panel(ctx, gx, 320, gw, 120, 16);
    text(ctx, '📝 GOODBYE MESSAGE', gx + 20, 346, 20, '#c77dff', '700');
    text(ctx, String(goodbyeText).slice(0, 120), gx + 20, 378, 20, '#cfd8ff', '400');
  }

  ctx.font = 'bold 120px sans-serif';
  ctx.fillStyle = 'rgba(199,125,255,0.08)';
  ctx.textAlign = 'center';
  ctx.fillText('😢', W / 2, H - 140);
  ctx.textAlign = 'left';

  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)');
  text(ctx, '💬 Sad to see you go. Come back anytime.', 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  BOT PICTURE CARD — small live image shown below the help menu     */
/* ------------------------------------------------------------------ */

async function renderBotCard(botName, ownerName, prefix, categories) {
  const c = lib();
  if (!c) return null;
  const W = 940; const H = 700;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Royal blue-to-gold gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1a2a6c');
  bg.addColorStop(0.3, '#b21f1f');
  bg.addColorStop(0.6, '#fdbb2d');
  bg.addColorStop(1, '#1a2a6c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Gold border frame
  ctx.strokeStyle = '#fdbb2d'; ctx.lineWidth = 5;
  roundRect(ctx, 20, 20, W - 40, H - 40, 24); ctx.stroke();

  // Header
  panel(ctx, 40, 32, W - 80, 100, 20, 'rgba(253,187,45,0.12)', '#fdbb2d', 3);
  text(ctx, '🤖  THE KLERK BOT  🤖', 70, 88, 46, '#fdbb2d');
  text(ctx, `Official Facebook Messenger Bot • Prefix: ${prefix}`, 70, 128, 24, '#ffffff', '400');

  // Bot avatar — large circular portrait
  const avatarX = 100; const avatarY = 190;
  panel(ctx, 40, 148, 260, 340, 20, 'rgba(255,255,255,0.08)', '#fdbb2d', 2);
  await drawAvatar(ctx, null, avatarX, avatarY + 40, 90, botName[0] || 'B', '#fdbb2d');
  text(ctx, botName, 40, 540, 34, '#ffffff', '700');
  text(ctx, `${prefix}help to get started`, 40, 582, 20, '#fdbb2d', '400');

  // Owner info panel — right side
  panel(ctx, 320, 148, W - 360, 340, 20, 'rgba(255,255,255,0.08)', '#fdbb2d', 2);
  text(ctx, '👑 OWNER', 356, 190, 24, '#fdbb2d');
  text(ctx, ownerName || 'Aphecks iKon Klerk', 356, 226, 28, '#ffffff', '700');
  text(ctx, `Owner commands:`, 356, 266, 18, '#c77dff', '400');
  text(ctx, `${prefix}maintenance · ${prefix}eval · ${prefix}exec`, 356, 290, 16, '#cfd8ff', '400');
  text(ctx, `${prefix}broadcast · ${prefix}addmymoney`, 356, 310, 16, '#cfd8ff', '400');
  text(ctx, `${prefix}block · ${prefix}unblock · ${prefix}addadmin`, 356, 330, 16, '#cfd8ff', '400');

  // Summary bar — bottom
  const totalCmds = [...categories.values()].reduce((s, cmds) => s + cmds.length, 0);
  const totalCats = categories.size;
  panel(ctx, 40, 510, W - 80, 120, 20, 'rgba(255,255,255,0.08)', '#fdbb2d', 2);
  text(ctx, '📊 BOT SUMMARY', 70, 552, 22, '#fdbb2d', '700');
  text(ctx, `${totalCmds} commands across ${totalCats} categories`, 70, 584, 22, '#ffffff', '400');
  text(ctx, `Use ${prefix}help <category> [page] — 30 commands per page`, 70, 608, 18, '#cfd8ff', '400');

  // Savage footer
  const savages = [
    'Built for fun, chaos, and savage replies — not for the weak.',
    'Rich in vibes. Poor in everything else.',
    'If your wallet could talk, it would file a missing-persons report.',
    'Money talks. Yours just whispers.',
    'Broke but make it aesthetic.',
  ];
  const savage = savages[Math.floor(Math.random() * savages.length)];
  panel(ctx, 40, H - 60, W - 80, 40, 12, 'rgba(0,0,0,0.3)', '#fdbb2d', 1);
  text(ctx, `💬 ${savage}`, 70, H - 28, 18, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

/* ------------------------------------------------------------------ */
/*  Exports                                                           */
/* ------------------------------------------------------------------ */

module.exports = {
  available,
  renderProfile,
  renderPet,
  renderPetRank,
  renderPetDex,
  renderBalance,
  renderNetworth,
  renderBank,
  renderTop,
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
  renderGift,
  renderMarry,
  renderPropose,
  renderDivorce,
  renderBestie,
  renderCouple,
  renderShip,
  renderCrush,
  renderUnfriend,
  renderFriends,
  renderRate,
  renderPair,
  renderRelationshipStatus,
  renderAnniversary,
  renderLoveLetter,
  renderFriendshipTest,
  renderNickname,
  renderSocialRank,
  renderWelcome,
  renderGoodbye,
  renderBotCard,
  fetchProfilePic,
  drawAvatar,
  wealthTier,
  savageFooter,
};
