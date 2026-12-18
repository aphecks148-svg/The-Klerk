'use strict';
const { buildModels, connect } = require('../db/models');
const { DEFAULTS, defaultUser, defaultGroup } = require('./store');

/**
 * MongoDB-backed store implementing the same surface as src/core/store.js
 * (getUser / getGroup / allUsers / save / saveSoon / data.*).
 *
 * When MONGO_URI is set, index.js instantiates MongoStore instead of the
 * JSON Store. Documents are kept as plain JS objects in an LRU-ish cache and
 * bulk-upserted on save(), so every service and command keeps mutating plain
 * objects exactly as they do with the JSON store — no mongoose change-tracking
 * surprises with nested Mixed fields.
 */
class MongoStore {
  constructor(mongoUri, defaults = DEFAULTS) {
    this.mongoUri = mongoUri;
    this.defaults = { ...DEFAULTS, ...defaults };
    this.path = ':mongo:';
    this.User = null;
    this.Group = null;
    this._users = new Map(); // id -> plain user object (cache + source of truth)
    this._groups = new Map(); // threadId -> plain group object
    this._timer = null;
    this._connected = false;
  }

  async load() {
    if (this._connected) return this;
    const { User, Group } = buildModels();
    this.User = User;
    this.Group = Group;
    await connect(this.mongoUri);
    this._connected = true;
    return this;
  }

  /** Hydrate (or create) a plain user object and cache it. */
  async getUser(id, name) {
    const key = String(id);
    if (this._users.has(key)) {
      const u = this._users.get(key);
      if (name && name !== 'User' && u.name !== name) {
        u.name = name;
      }
      return u;
    }
    const doc = await this.User.findOne({ fbid: key }).lean();
    let obj;
    if (!doc) {
      obj = defaultUser(key, name, this.defaults);
      await this.User.create({ fbid: key, ...obj });
    } else {
      obj = stripMongo(doc);
      // Backfill any fields added to defaultUser after an old save.
      const d = defaultUser(key, name, this.defaults);
      for (const [k, v] of Object.entries(d)) {
        if (obj[k] === undefined) obj[k] = v;
      }
      if (name && name !== 'User') obj.name = name;
    }
    this._users.set(key, obj);
    return obj;
  }

  /** Hydrate (or create) a plain group object and cache it. */
  async getGroup(id, name) {
    const key = String(id);
    if (this._groups.has(key)) return this._groups.get(key);
    const doc = await this.Group.findOne({ threadId: key }).lean();
    let obj;
    if (!doc) {
      obj = defaultGroup(key, name);
      await this.Group.create({ threadId: key, ...obj });
    } else {
      obj = stripMongo(doc);
      if (name && obj.name !== name) obj.name = name;
    }
    this._groups.set(key, obj);
    return obj;
  }

  /** Set/replace a whole user document (used by admin clearuser via data.users[id] = X). */
  setUser(id, obj) {
    const key = String(id);
    this._users.set(key, obj);
  }

  /** Set/replace a whole group document. */
  setGroup(id, obj) {
    const key = String(id);
    this._groups.set(key, obj);
  }

  allUsers() {
    return Array.from(this._users.values());
  }

  /** Persist every cached user and group to Mongo (upsert). */
  async save() {
    const User = this.User;
    const Group = this.Group;
    if (!User || !Group) return;
    for (const obj of this._users.values()) {
      await User.findOneAndUpdate({ fbid: obj.id }, obj, {
        upsert: true, setDefaultsOnInsert: true,
      }).exec();
    }
    for (const obj of this._groups.values()) {
      await Group.findOneAndUpdate({ threadId: obj.id }, obj, { upsert: true }).exec();
    }
  }

  /** Debounced save — called after every command, writes at most ~1/s. */
  saveSoon() {
    if (this._timer) return;
    this._timer = setTimeout(async () => {
      this._timer = null;
      try { await this.save(); } catch (err) {
        console.error('[mongo store] save failed:', err && err.message);
      }
    }, 1000);
    if (this._timer.unref) this._timer.unref();
  }

  /** data.users[id] / data.groups behave like plain objects for command code
   *  that reads/writes store.data directly (e.g. Object.keys(data.groups)). */
  get data() {
    if (!this._data) {
      this._data = {
        users: objLike(this._users, (k, v) => this.setUser(k, v)),
        groups: objLike(this._groups, (k, v) => this.setGroup(k, v)),
      };
    }
    return this._data;
  }
}

/** Build a plain-object Proxy backed by a Map, so Object.keys(), obj[key],
 *  and obj[key] = val all work like a normal object. */
function objLike(map, onSet) {
  return new Proxy({}, {
    get(_, key) {
      return map.get(key);
    },
    set(_, key, val) {
      map.set(key, val);
      if (onSet) onSet(key, val);
      return true;
    },
    has(_, key) {
      return map.has(key);
    },
    ownKeys() {
      return [...map.keys()];
    },
    getOwnPropertyDescriptor(_, key) {
      return map.has(key)
        ? { enumerable: true, configurable: true, writable: true, value: map.get(key) }
        : undefined;
    },
    getPrototypeOf() {
      return null;
    },
    setPrototypeOf() {
      return false;
    },
  });
}

/** Strip mongoose internals (_id, __v) from a lean doc. */
function stripMongo(doc) {
  const obj = { ...doc };
  delete obj._id;
  delete obj.__v;
  return obj;
}

module.exports = { MongoStore };
