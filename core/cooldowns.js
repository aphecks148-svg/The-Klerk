'use strict';

/**
 * In-memory per-sender/per-command cooldowns. The clock is injectable so tests
 * can verify exact remaining times without sleeping. Entries expire lazily on
 * read and are removed by reset/clear.
 */
class CooldownStore {
  constructor({ now = () => Date.now() } = {}) {
    if (typeof now !== 'function') throw new TypeError('now must be a function');
    this.now = now;
    this.entries = new Map();
  }

  remaining(key) {
    if (typeof key !== 'string' || key === '') throw new Error('Cooldown key must be a non-empty string');
    const until = this.entries.get(key);
    if (until === undefined) return 0;
    const left = until - this.now();
    if (left <= 0) {
      this.entries.delete(key);
      return 0;
    }
    return left;
  }

  active(key) {
    return this.remaining(key) > 0;
  }

  start(key, ms) {
    if (typeof key !== 'string' || key === '') throw new Error('Cooldown key must be a non-empty string');
    if (!Number.isSafeInteger(ms) || ms < 0) throw new Error('Cooldown duration must be a non-negative integer');
    this.entries.set(key, this.now() + ms);
    return this.entries.get(key);
  }

  reset(key) {
    this.entries.delete(key);
  }

  clear() {
    this.entries.clear();
  }

  get size() {
    return this.entries.size;
  }
}

module.exports = { CooldownStore };