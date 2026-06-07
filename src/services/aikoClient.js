// src/services/aikoClient.js
import fetch from 'node-fetch';
import logger from '../lib/logger.js';

const API_BASE = (process.env.AIKO_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/,'');
const API_KEY  = process.env.AIKO_API_KEY || '';
const TIMEOUT  = parseInt(process.env.AIKO_REQ_TIMEOUT_MS || '120000', 10);

export async function askAiko({ question, repo }) {
  const url = `${API_BASE}/ask`;
  const payload = { question, repo };
  const headers = {
    'Content-Type': 'application/json',
    ...(API_KEY ? { 'Authorization': `Bearer ${API_KEY}` } : {})
  };

  // Log útil para depurar rutas
  logger.info(`[aikoClient] POST ${url} payload: ${JSON.stringify(payload, null, 2)}`);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    logger.error(`[aikoClient] Fetch error: ${e?.message || e}`);
    throw new Error(`Fetch error: ${e?.message || e}`);
  }
  clearTimeout(timer);

  const text = await res.text();
  if (!res.ok) {
    logger.error(`[aikoClient] Error en askAiko ${res.status} ${res.statusText} URL: ${url} body: ${text}`);
    throw new Error(`API ${res.status}: ${text}`);
  }

  try {
    const json = JSON.parse(text);
    return json; // El API JSON-only ya devuelve el objeto estructurado que renderizamos
  } catch (e) {
    logger.error(`[aikoClient] Respuesta no JSON: ${text.slice(0, 400)}`);
    throw new Error(`Respuesta no JSON del API: ${text.slice(0, 400)}`);
  }
}
