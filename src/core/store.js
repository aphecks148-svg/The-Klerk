'use strict';
const fs = require('fs');
const path = require('path');

/**
 * The single game-state store every system shares.
 *
 * One document per user holding wallet, inventory, pets, farm plots, skills
 * and social state — so farming, hunting, GTA jobs and pet battles all move
 * the SAME money and items. That shared core is what makes the systems feel
 * like one game instead of ten mini-games.
 *
 * v1 persistence is a JSON file (atomic write via tmp+rename, debounced).
 * The shape deliberately mirrors the Mongoose schemas in src/db/models.js,
 * so phase 2 (Mongo adapter) is a swap behind getUser/getGroup, not a rewrite.
 */
const DEFAULTS = { starterMoney: 5000, energyMax: 100 };

function defaultUser(id, name = 'User', defaults = DEFAULTS, now = Date.now()) {
  return {
    id: String(id),
    name: name || 'User',
    money: defaults.starterMoney,
    bank: 0,
    gems: 0,
    xp: 0,
    level: 1,
    hp: null, // null = full; derived from level until first damage
    energy: defaults.energyMax,
    energyUpdatedAt: now,
    lastDailyDate: '',
    dailyStreak: 0,
    lastWeekly: '',
    lastMonthly: '',
    debt: 0,          // outstanding loan
    debtUntil: 0,     // when the loan is due
    inventory: {}, // itemKey -> qty
    pets: [],
    activePet: -1,
    farm: { plots: [] }, // {crop, plantedAt, readyAt}
    skills: { hunt: 0, fish: 0, mine: 0, farm: 0, gta: 0, rpg: 0 }, // skill xp
    stats: {},
    partner: null, // {id, name, since}
    bestie: null,  // {id, name, since}
    crush: null,   // {id, name, since} — a secret crush
    nickname: null, // a chosen display name
    guild: null,    // {id, name, role, since} — guild membership
    arenaRating: 1000, // ranked PvP rating
    duelsWon: 0,
    duelsLost: 0,
    pokemon: [],      // {name, emoji, type, cp, caughtAt}
    pokemonCaught: 0, // total caught
    settings: {   // per-user preferences
      language: 'en', timezone: 'UTC', currency: '$', currencyPosition: 'before',
      notifications: true, dateFormat: 'YYYY-MM-DD', timeFormat: '12',
      maxDisplay: 10, defaultCategory: '', showXP: true, energyNotify: true,
      dailyReminder: true, theme: 'default', footerText: '', levelUpNotify: true,
      spamProtection: true, antiBan: true, reactionEnabled: true,
    },
    tools: { rod: 'basic', pickaxe: 'basic', bow: 'basic', hoe: 'basic' },
    quests: null, // {date, active:[...], bonusClaimed} — built lazily by quests service
    jailUntil: 0,
    wanted: 0,
    car: null,
    weapon: null,
    armor: 0, // damage reduction for crime/heist/battle
    debt: 0,
    debtUntil: 0,
    lastWeekly: '',
    lastMonthly: '',
    stocks: {}, // ticker -> shares
    stockBasis: {}, // ticker -> total $ paid (for P/L)
    businesses: [], // owned business keys
    pickShieldUntil: 0, // pickpocket immunity timestamp
    createdAt: now,
  };
}

function defaultGroup(id, name = '') {
  return {
    id: String(id),
    name: name || '',
    settings: {
      prefix: null, maintenance: false, pokemonAutoSpawn: true,
      antilink: false, antispam: false, welcome: false, lockgroup: false, slowmode: 0,
      antibot: false, antidelete: false, autokick: false, grouplock: null,
      welcomeText: null, goodbyeText: null, autoreact: true, autoadd: false,
    },
    disabled: [], // command names turned off in this chat
    banned: {},   // uid -> {since, name}
    muted: {},    // uid -> {until, reason, by}
    warnings: {}, // uid -> [{reason, at, by}]
    nicknames: {},// uid -> custom display name in this group
    whitelist: {},// uid -> bypasses antilink/antispam/blacklist
    blacklist: [],// banned words in this group
    deletedMsgs: [],// {mid, by, at} for antidelete
    pending: {},  // uid -> {at, name} — users awaiting group approval
    botBlockList: {},// uid -> {since} for antibot
    pokemonSpawn: null, // {active, name, emoji, type, rarity, catchRate, cp, spawnAt, expiresAt}
    pokemonLastSpawnAt: 0,
    msgCount: 0,   // total messages tracked in this chat
    msgHistory: [],// last 20 messages {senderID, senderName, body, at}
  };
}

class Store {
  constructor(filePath = null, defaults = DEFAULTS) {
    this.path = filePath && filePath !== ':memory:' ? filePath : null;
    this.defaults = { ...DEFAULTS, ...defaults };
    this.data = { 
      users: {}, 
      groups: {}, 
      meta: { 
        createdAt: Date.now(), 
        blocked: {}, 
        botAdmins: [], 
        botName: null, 
        botBio: null,
        allowedGroups: [],   // group IDs approved by owner — bot only works in these
        pendingGroups: {},   // gid -> {at, addedBy, name} — groups awaiting owner approval
      } 
    };
    this._timer = null;
  }

  load() {
    if (!this.path) return this;
    try {
      const raw = fs.readFileSync(path.resolve(this.path), 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.users && parsed.groups) this.data = parsed;
    } catch (err) {
      if (err.code !== 'ENOENT') console.error(`[store] could not load ${this.path}: ${err.message} — starting fresh`);
    }
    return this;
  }

  save() {
    if (!this.path) return;
    try {
      const full = path.resolve(this.path);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      const tmp = `${full}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, full);
    } catch (err) {
      console.error(`[store] save failed: ${err.message}`);
    }
  }

  /** Debounced save — called after every command, writes at most ~1/s. */
  saveSoon() {
    if (!this.path || this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.save(); }, 1000);
    if (this._timer.unref) this._timer.unref();
  }

  getUser(id, name) {
    const key = String(id);
    if (!this.data.users[key]) this.data.users[key] = defaultUser(key, name, this.defaults);
    else if (name && name !== 'User') this.data.users[key].name = name;
    return this.data.users[key];
  }

  getGroup(id, name) {
    const key = String(id);
    if (!this.data.groups[key]) this.data.groups[key] = defaultGroup(key, name);
    return this.data.groups[key];
  }

  allUsers() { return Object.values(this.data.users); }
  allGroups() { return Object.values(this.data.groups); }

  /** Global block list — blocked users cannot run any command anywhere. */
  isBlocked(uid) { return !!this.data.meta.blocked[String(uid)]; }
  blockUser(uid, name) { this.data.meta.blocked[String(uid)] = { name, at: Date.now() }; }
  unblockUser(uid) { delete this.data.meta.blocked[String(uid)]; }

  /** Group approval system — bot only works in owner-approved groups. */
  isGroupAllowed(gid) {
    return (this.data.meta.allowedGroups || []).includes(String(gid));
  }
  addPendingGroup(gid, info) {
    const meta = this.data.meta;
    meta.pendingGroups = meta.pendingGroups || {};
    meta.pendingGroups[String(gid)] = { at: Date.now(), ...info };
  }
  approveGroup(gid) {
    const meta = this.data.meta;
    meta.allowedGroups = meta.allowedGroups || [];
    const key = String(gid);
    if (!meta.allowedGroups.includes(key)) meta.allowedGroups.push(key);
    if (meta.pendingGroups && meta.pendingGroups[key]) delete meta.pendingGroups[key];
    return true;
  }
  denyGroup(gid) {
    const meta = this.data.meta;
    meta.pendingGroups = meta.pendingGroups || {};
    delete meta.pendingGroups[String(gid)];
    return true;
  }
  pendingGroups() {
    return this.data.meta.pendingGroups || {};
  }

  /** Bot admins beyond config.ownerIds. */
  isBotAdmin(uid) {
    const meta = this.data.meta;
    return (meta.botAdmins || []).includes(String(uid));
  }
  addBotAdmin(uid) {
    const meta = this.data.meta;
    meta.botAdmins = meta.botAdmins || [];
    if (!meta.botAdmins.includes(String(uid))) meta.botAdmins.push(String(uid));
  }
  removeBotAdmin(uid) {
    const meta = this.data.meta;
    meta.botAdmins = (meta.botAdmins || []).filter((u) => String(u) !== String(uid));
  }
}

module.exports = { Store, DEFAULTS, defaultUser, defaultGroup };
