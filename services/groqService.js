'use strict';

const https = require('https');

function getApiKey() {
  return process.env.GROQ_API_KEY || process.env.GROQ_KEY || null;
}

async function chat(prompt, systemPrompt) {
  const apiKey = getApiKey();
  if (!apiKey) return 'AI not configured. Set GROQ_API_KEY to enable AI commands.';
  const body = JSON.stringify({
    model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    messages: [
      { role: 'system', content: systemPrompt || 'You are a helpful assistant.' },
      { role: 'user', content: prompt },
    ],
    temperature: 0.7,
    max_tokens: 512,
  });

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.groq.com',
        path: '/openai/v1/chat/completions',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            const text = json?.choices?.[0]?.message?.content;
            if (!text) reject(new Error('Groq returned no content.'));
            else resolve(text.trim());
          } catch (err) {
            reject(new Error('Failed to parse Groq response: ' + err.message));
          }
        });
      },
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

module.exports = { chat, getApiKey };