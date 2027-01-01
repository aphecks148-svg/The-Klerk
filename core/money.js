'use strict';

const MINOR_PER_UNIT = 100;

/**
 * Format integer minor units as compact K-Cash: 10k, 500k, 1m, 5b, 2t.
 * Negative values keep a leading minus. Rounding is to two decimals before
 * scaling, so 9999.99 units still displays as 10k at the k tier.
 */
function formatMinor(minor) {
  if (!Number.isFinite(Number(minor))) return '0';
  const units = Number(minor) / MINOR_PER_UNIT;
  const sign = units < 0 ? '-' : '';
  const abs = Math.abs(units);
  const tiers = [
    [1e12, 't'],
    [1e9, 'b'],
    [1e6, 'm'],
    [1e3, 'k'],
  ];
  for (const [base, suffix] of tiers) {
    if (abs >= base) {
      const scaled = abs / base;
      const rounded = Math.round(scaled * 100) / 100;
      return `${sign}${String(rounded)}${suffix}`;
    }
  }
  return `${sign}${String(Math.round(abs * 100) / 100)}`;
}

/**
 * Parse a command amount in K-Cash. A bare integer is K-Cash units (100
 * K-Cash = 10,000 minor units); a k/m/b/t suffix multiplies those units
 * (10k = 10,000 K-Cash, 1m = 1,000,000 K-Cash). Commas and spaces are ignored.
 */
function parseMoneyToMinor(input) {
  if (typeof input !== 'string') throw new Error('Amount must be text.');
  const cleaned = input.trim().replace(/,/g, '').replace(/\s+/g, '');
  if (cleaned === '') throw new Error('Amount is required.');
  const match = cleaned.match(/^(\d+(?:\.\d+)?)([kmbt]?)$/i);
  if (!match) {
    throw new Error('Invalid amount. Use K-Cash like 100, 10k, 500k, 1m, 5b, 2t.');
  }
  const value = Number(match[1]);
  const suffix = match[2].toLowerCase();
  const multipliers = { '': 1, k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  const units = value * multipliers[suffix];
  const minor = units * MINOR_PER_UNIT;
  if (!Number.isSafeInteger(minor) || minor <= 0) {
    throw new Error('Amount must be a positive amount within the safe money range.');
  }
  return minor;
}

module.exports = { MINOR_PER_UNIT, formatMinor, parseMoneyToMinor };