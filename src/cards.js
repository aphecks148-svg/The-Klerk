'use strict';
const economy = require('./services/economy');
const { skillLevel } = economy;

/**
 * Canvas cards for The Klerk bot.
 *
 * Every economy status/result command that deserves a picture gets its own
 * unique canvas design with its own color theme. Falls back to plain text
 * when @napi-rs/canvas is not installed — the bot never dies over a picture.
 *
 * Facebook profile pictures are fetched from the Graph API and drawn on
 * leaderboard cards so players see real names and real faces.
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
/*  PROFILE CARD                                                      */
/* ------------------------------------------------------------------ */

function renderProfile(user) {
  const c = lib();
  if (!c) return null;
  const W = 900; const H = 460;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  economy.ensureHp(user);
  economy.regen(user, {});
  background(ctx, W, H, '#ffd166');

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
/*  PET CARD                                                          */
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

/* ---------- TOP / LEADERBOARD — red/gold, with FB pictures ---------- */

async function renderTop(ranked, viewerName, pics = {}) {
  const c = lib();
  if (!c) return null;
  const W = 920; const H = 920;
  const canvas = c.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  background(ctx, W, H, '#ffd166');

  panel(ctx, 32, 32, W - 64, 110, 24, 'rgba(255,255,255,0.08)', '#ef476f');
  text(ctx, '🏆  RICHEST PLAYERS  🏆', 72, 88, 44, '#ef476f');
  text(ctx, 'Net worth = cash + bank', 72, 122, 20, '#cfd8ff', '400');

  const medals = ['🥇', '🥈', '🥉'];
  const startY = 174;
  const rowH = 68;
  ranked.slice(0, 10).forEach((r, i) => {
    const y = startY + i * rowH;
    const isViewer = r.name === viewerName;
    const bg = isViewer ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.05)';
    panel(ctx, 72, y, W - 144, rowH - 10, 14, bg);

    /* Avatar + name */
    drawAvatar(ctx, pics[r.id], 104, y + rowH / 2, 24, r.name[0], '#ffd166');
    text(ctx, `${medals[i] || `${i + 1}.`}  ${r.name}`, 150, y + 36, 26, isViewer ? '#ffd166' : '#ffffff');

    /* Value */
    const v = `$${r.total.toLocaleString('en-US')}`;
    const vw = measureText(ctx, v, 26);
    text(ctx, v, W - 104 - vw, y + 38, 26, '#8ecae6');
  });

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  const topTotal = ranked[0] ? ranked[0].total : 0;
  text(ctx, `💬 ${savageFooter(topTotal)}`, 72, H - 26, 20, '#ffd166', '400');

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
    text(ctx, `Nobody gave you anything.`, gx + 20, 226, 26, '#cfd8ff');
  }

  text(ctx, 'NEW WALLET BALANCE', gx, 352, 20, '#8ecae6', '400');
  bar(ctx, gx, 372, gw, 26, 1, accent);
  text(ctx, `$${result.money.toLocaleString('en-US')}`, gx, 412, 32, '#ffffff');

  panel(ctx, 32, H - 64, W - 64, 44, 12, 'rgba(0,0,0,0.3)');
  text(ctx, `💬 Begging is a full-time job with no benefits.`, 72, H - 26, 20, '#ffd166', '400');

  return canvas.toBuffer('image/png');
}

module.exports = {
  available,
  renderProfile,
  renderPet,
  renderBalance,
  renderNetworth,
  renderTop,
  renderDaily,
  renderWork,
  renderJackpot,
  renderLottery,
  renderScratch,
  renderTreasure,
  renderInventory,
  renderBeg,
  fetchProfilePic,
  drawAvatar,
  wealthTier,
  savageFooter,
};
