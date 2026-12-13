'use strict';
/** Per-user, per-command cooldowns. Time is injectable for tests. */
class Cooldowns {
  constructor(nowFn = Date.now) {
    this.nowFn = nowFn;
    this.until = new Map(); // key -> epoch ms when it expires
  }

  /** Remaining ms (0 = allowed). */
  remainingMs(key, now = this.nowFn()) {
    const exp = this.until.get(key);
    if (!exp) return 0;
    if (now >= exp) { this.until.delete(key); return 0; }
    return exp - now;
  }

  /** Start (or restart) a cooldown of `seconds`. Returns expiry. */
  set(key, seconds, now = this.nowFn()) {
    if (!seconds || seconds <= 0) return 0;
    const exp = now + seconds * 1000;
    this.until.set(key, exp);
    return exp;
  }

  clear(key) { this.until.delete(key); }
  clearAll() { this.until.clear(); }
}

module.exports = { Cooldowns };
