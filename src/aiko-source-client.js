// src/aiko-source-client.js
// Cliente del Aiko Core API (FastAPI). ESM + timeout.

const DEFAULT_API_URL = process.env.AIKO_API_URL || 'http://127.0.0.1:8000/ask';
const DEFAULT_REPO = process.env.AIKO_REPO || 'maestroyaco/emu-s';
const REQ_TIMEOUT_MS = parseInt(process.env.AIKO_REQ_TIMEOUT_MS || '120000', 10); // 120s

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`Aiko Core timeout after ${ms}ms`)), ms);
    promise.then(
      (res) => { clearTimeout(id); resolve(res); },
      (err) => { clearTimeout(id); reject(err); }
    );
  });
}

/**
 * Envía la pregunta al Core y devuelve la respuesta lista para Discord.
 * @param {string} question
 * @param {string} [repo]
 * @returns {Promise<string>}
 */
export async function askAikoCore(question, repo = DEFAULT_REPO) {
  if (!question || !question.trim()) return 'Pregunta vacía.';
  const body = JSON.stringify({ question, repo });

  const res = await withTimeout(
    fetch(DEFAULT_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    }),
    REQ_TIMEOUT_MS
  );

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Aiko Core API ${res.status}: ${text}`);
  }
  const json = await res.json().catch(() => ({}));
  return json?.answer || '';
}

export default { askAikoCore };
