'use strict';

const { sendText } = require('./messages');

const MAX_OPTIONS = 25;

/**
 * Build a numbered text menu. WhatsApp interactive buttons/lists are not
 * assumed: numbered text works everywhere and is the documented fallback.
 */
function buildChoiceText({ title, options, footer, startNumber = 1 }) {
  if (!Array.isArray(options) || options.length === 0) {
    throw new Error('buildChoiceText requires at least one option');
  }
  const lines = [title, '· · · · · · ·'];
  const shown = options.slice(0, MAX_OPTIONS);
  shown.forEach((option, index) => {
    const label = typeof option === 'string' ? option : option.label;
    lines.push(`${startNumber + index}. ${label}`);
  });
  if (options.length > MAX_OPTIONS) {
    lines.push(`… and ${options.length - MAX_OPTIONS} more (narrow the search).`);
  }
  if (footer) lines.push('', footer);
  return lines.join('\n');
}

async function sendChoice(sock, chat, { title, options, footer, replyTo = null }) {
  const text = buildChoiceText({ title, options, footer });
  return sendText(sock, chat, text, { replyTo });
}

module.exports = { buildChoiceText, sendChoice, MAX_OPTIONS };
