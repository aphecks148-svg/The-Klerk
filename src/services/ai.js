'use strict';
/**
 * AI via any OpenAI-compatible chat API (Groq by default). Uses the global
 * fetch (Node 22), so no extra dependency. The key comes from env only;
 * without one, commands get a friendly "not configured" error instead of a
 * crash. fetchFn/request shape are injectable for tests.
 */
const DEFAULT_MODEL = 'llama-3.3-70b-versatile';
const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const SYSTEM = 'You are The Klerk, a friendly Facebook Messenger bot assistant. Reply concisely in plain text. No markdown tables.';

async function ask(prompt, opts = {}) {
  const apiKey = opts.apiKey || process.env.GROQ_API_KEY || '';
  if (!apiKey) {
    throw new Error('AI is not configured yet — set GROQ_API_KEY in the env (see .env.example).');
  }
  const question = String(prompt || '').trim();
  if (!question) throw new Error('Ask me something — e.g. !ask explain gravity simply');
  const model = opts.model || DEFAULT_MODEL;
  const fetchFn = opts.fetchFn || globalThis.fetch;
  if (typeof fetchFn !== 'function') throw new Error('fetch is unavailable (Node 22+ required).');

  const userContent = opts.repliedText
    ? `Message from a chat:\n"""${opts.repliedText}"""\n\nQuestion: ${question}`
    : question;

  let res;
  try {
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: opts.system || SYSTEM },
          { role: 'user', content: userContent },
        ],
        max_tokens: opts.maxTokens || 700,
        temperature: 0.7,
      }),
    };
    try { init.signal = AbortSignal.timeout(30000); } catch { /* older Node: no timeout signal */ }
    res = await fetchFn(opts.endpoint || ENDPOINT, init);
  } catch (err) {
    throw new Error(`AI request failed (${err && err.message}). Try again in a moment.`);
  }

  let data = null;
  try { data = await res.json(); } catch { /* handled below */ }
  if (!res.ok) {
    const detail = (data && data.error && data.error.message) || res.statusText || res.status;
    throw new Error(`AI service error (${res.status}): ${detail}`);
  }
  const text = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  if (!text || !String(text).trim()) throw new Error('The AI returned an empty answer — ask again.');
  return String(text).trim();
}

function create(env = {}) {
  return {
    ask: (prompt, opts = {}) => ask(prompt, {
      apiKey: env.apiKey,
      model: env.model,
      fetchFn: env.fetchFn,
      endpoint: env.endpoint,
      ...opts,
    }),
  };
}

module.exports = { ask, create, DEFAULT_MODEL, SYSTEM };
