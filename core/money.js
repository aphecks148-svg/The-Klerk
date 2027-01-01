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

module.exports = { MINOR_PER_UNIT, formatMinor };