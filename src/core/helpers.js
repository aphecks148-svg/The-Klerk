'use strict';
const { Readable } = require('stream');

/** 1234567 -> "1,234,567" (plain number, no currency symbol). */
function formatMoney(n) {
  return Math.floor(Number(n) || 0).toLocaleString('en-US');
}

/** Format money using a user's settings (currency + position), e.g. "$1,234" or "1,234 €". */
function moneyOf(user, n) {
  const s = (user && user.settings) || {};
  const num = Math.floor(Number(n) || 0).toLocaleString('en-US');
  const cur = s.currency || '$';
  const pos = s.currencyPosition || 'before';
  return pos === 'before' ? `${cur}${num}` : `${num}${cur}`;
}

/** Format a timestamp honoring the user's dateFormat/timezone settings. */
function formatDate(ts, user) {
  const s = (user && user.settings) || {};
  const d = new Date(Number(ts) || Date.now());
  try {
    return d.toLocaleString(s.language || 'en-US', {
      timeZone: s.timezone || 'UTC',
      dateFormat: s.dateFormat || undefined,
    });
  } catch {
    return d.toLocaleDateString(s.language || 'en-US');
  }
}

/** "1k" -> 1000, "2.5m" -> 2500000, "500" -> 500, junk -> null */
function parseAmount(str) {
  if (str == null) return null;
  const m = String(str).trim().toLowerCase().match(/^([\d.]+)\s*([km])?$/);
  if (!m) return null;
  let v = parseFloat(m[1]);
  if (m[2] === 'k') v *= 1000;
  else if (m[2] === 'm') v *= 1000000;
  return Number.isFinite(v) ? Math.floor(v) : null;
}

/** Progress bar: bar(3, 10) -> "███░░░░░░░" */
function bar(current, max, width = 10) {
  if (!max || max <= 0) return '░'.repeat(width);
  const filled = Math.max(0, Math.min(width, Math.round((current / max) * width)));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

/** ms -> "1h 5m", "30s", ... */
function duration(ms) {
  let s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60); s %= 60;
  if (m < 60) return s ? `${m}m ${s}s` : `${m}m`;
  const h = Math.floor(m / 60); const mm = m % 60;
  const d = Math.floor(h / 24); const hh = h % 24;
  if (d) return `${d}d ${hh}h`;
  return mm ? `${h}h ${mm}m` : `${h}h`;
}

/**
 * Work out who a command is aimed at.
 * Priority: a tagged user (event.mentions is {uid: name}), then the author of
 * the message being replied to, then a bare numeric id typed as an argument.
 * Returns a uid string, or null.
 */
function targetID(event, args = []) {
  const mentions = (event && event.mentions) || {};
  const keys = Object.keys(mentions).filter((k) => String(k) !== String(event && event.senderID));
  if (keys.length) return String(keys[0]);
  if (keys.length === 0 && Object.keys(mentions).length && event.senderID != null) {
    // Only the sender tagged themselves — still a mention, use it.
    return String(Object.keys(mentions)[0]);
  }
  if (event && event.messageReply && event.messageReply.senderID != null) {
    return String(event.messageReply.senderID);
  }
  for (const a of args) {
    if (/^\d{5,}$/.test(String(a))) return String(a);
  }
  return null;
}

/** Display name for the target, best effort. */
function targetName(event, fallback = 'them') {
  const mentions = (event && event.mentions) || {};
  const keys = Object.keys(mentions);
  if (keys.length) return mentions[keys[0]] || fallback;
  if (event && event.messageReply && event.messageReply.senderName) return event.messageReply.senderName;
  return fallback;
}

/**
 * The io surface commands use: reply / react / replyAttachment.
 * Built on the real ws3-fca signature learned from iKON:
 *   api.sendMessage(msg, threadID, replyToMessage, isSingleUser)
 *   - attachments must be readable streams (Buffers are converted here)
 *   - one-to-one threads (no isGroup) must pass isSingleUser=true
 * Never throws: a failed send is logged, commands keep running.
 */
function makeIo(api, event) {
  const threadID = event && event.threadID;
  const messageID = event && event.messageID != null ? String(event.messageID) : null;
  const isSingleUser = !(event && event.isGroup);

  async function send(payload) {
    if (!api || typeof api.sendMessage !== 'function' || threadID == null) return null;
    const body = typeof payload === 'string' ? { body: payload } : { ...(payload || {}) };
    if (body.attachment && Buffer.isBuffer(body.attachment)) {
      body.attachment = Readable.from(body.attachment);
    }
    try {
      const res = api.sendMessage(body, threadID, messageID, isSingleUser);
      const result = res && typeof res.then === 'function' ? await res : res;
      console.log(`[io] sendMessage OK thread=${threadID} msgID=${messageID} singleUser=${isSingleUser} bodyLen=${String(body.body || '').length}`);
      return result;
    } catch (err) {
      console.error(`[io] sendMessage FAILED thread=${threadID} msgID=${messageID} singleUser=${isSingleUser}: ${err && err.message}`);
      return null;
    }
  }

  return {
    reply: (text) => send(text),
    send,
    async replyAttachment(buffer, text = '') {
      const res = await send({ body: text || undefined, attachment: buffer });
      if (!res && text) return send(text);
      return res;
    },
    async react(emoji) {
      if (!api || !messageID) return false;
      try {
        if (typeof api.setMessageReaction === 'function') { await api.setMessageReaction(String(emoji), messageID); return true; }
        if (typeof api.react === 'function') { await api.react(String(emoji), messageID); return true; }
      } catch { /* reactions are cosmetic */ }
      return false;
    },
  };
}

module.exports = { formatMoney, moneyOf, formatDate, parseAmount, bar, duration, targetID, targetName, makeIo };
