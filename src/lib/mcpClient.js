// src/lib/mcpClient.js
// Cliente MCP que llama al servidor DeepWiki por HTTP. Compatible con 2024-11-05 y sesión opcional.
// Optimizado para múltiples peticiones consecutivas sin bloqueos.

import logger from './logger.js';

const MCP_URL = process.env.MCP_DEEPWIKI_URL || 'https://mcp.deepwiki.com/mcp';
const TIMEOUT_MS = parseInt(process.env.MCP_TIMEOUT_MS || '120000', 10); // 120s por defecto

let requestId = 1;
let cachedSessionId = null;
let sessionAttempts = 0;
const MAX_SESSION_ATTEMPTS = 5; // Aumentado para mayor tolerancia

function tryGetSessionIdFromJson(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    const data = JSON.parse(text);
    return data?.sessionId ?? data?.['Mcp-Session-Id'] ?? data?.result?.sessionId ?? null;
  } catch {
    return null;
  }
}

/**
 * Handshake MCP: initialize (2024-11-05) + initialized. Session ID opcional (header o body/SSE).
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>} Session ID o '' si el servidor no lo envía (stateless).
 */
async function handshake(signal) {
  // Si ya tenemos sesión cacheada, intentar usarla primero (evita handshake repetido)
  if (cachedSessionId) {
    logger.debug?.('[mcpClient] Usando sesión cacheada');
    return cachedSessionId;
  }

  const id = requestId++;
  
  const initPayload = {
    jsonrpc: '2.0',
    id,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'aiko-discord-bot', version: '1.0.0' },
    },
  };

  logger.info('[mcpClient] Iniciando handshake MCP...');
  const res = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify(initPayload),
    signal,
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    logger.error('[mcpClient] initialize failed', { status: res.status, body: errBody?.slice(0, 300) });
    throw new Error(`MCP handshake failed: ${res.status} ${res.statusText}`);
  }

  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  let sessionId = res.headers.get('mcp-session-id') || res.headers.get('Mcp-Session-Id');

  if (!sessionId) {
    const body = await res.text();
    sessionId = tryGetSessionIdFromJson(body);
    if (!sessionId && (ctype.includes('text/event-stream') || body.includes('data:'))) {
      const fromSse = parseFirstJsonRpcFromSSE(body);
      if (fromSse?.result) sessionId = fromSse.result.sessionId ?? fromSse.result['Mcp-Session-Id'];
    }
  }

  logger.info(`[mcpClient] Handshake completado. Session ID: ${sessionId ? 'presente' : 'ausente (stateless)'}`);

  // Notificación initialized
  const initNotifPayload = { jsonrpc: '2.0', method: 'initialized', params: {} };
  const headers2 = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) headers2['Mcp-Session-Id'] = sessionId;

  const res2 = await fetch(MCP_URL, {
    method: 'POST',
    headers: headers2,
    body: JSON.stringify(initNotifPayload),
    signal,
  });

  if (!res2.ok) {
    const errBody = await res2.text().catch(() => '');
    logger.debug?.('[mcpClient] initialized notification failed', { status: res2.status, body: errBody?.slice(0, 200) });
    // No lanzar error aquí, algunos servidores stateless no responden a initialized
    logger.debug?.('[mcpClient] Continuando sin confirmed initialized (servidor puede ser stateless)');
  }

  // Cachear sesión si existe
  if (sessionId) {
    cachedSessionId = sessionId;
    sessionAttempts = 0;
  } else {
    sessionAttempts++;
    if (sessionAttempts > MAX_SESSION_ATTEMPTS) {
      logger.warn('[mcpClient] Múltiples intentos sin sesión, el servidor podría estar sobrecargado');
      // Resetear después de muchos intentos fallidos
      cachedSessionId = null;
      sessionAttempts = 0;
    }
  }

  return sessionId || '';
}

/**
 * Reinicia la caché de sesión (útil para reconexión tras errores)
 */
export function resetSessionCache() {
  cachedSessionId = null;
  logger.info('[mcpClient] Sesión cacheada reiniciada');
}

function parseFirstJsonRpcFromSSE(raw) {
  const sep = raw.includes('\r\n\r\n') ? '\r\n\r\n' : '\n\n';
  const idx = raw.indexOf(sep);
  const block = idx >= 0 ? raw.slice(0, idx) : raw;
  for (const line of block.split(/\r?\n/)) {
    const t = line.trim();
    if (t.toLowerCase().startsWith('data:') && t.length > 5) {
      try {
        return JSON.parse(t.slice(5).trim());
      } catch {
        // ignore
      }
    }
  }
  return null;
}

/**
 * Llama a la herramienta ask_question del MCP DeepWiki.
 * @param {string} repoName - "owner/repo"
 * @param {string} question - Pregunta del usuario
 * @returns {Promise<string>} - Texto de la respuesta (result.content[0].text)
 */
export async function callAskQuestion(repoName, question) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const sessionId = await handshake(controller.signal);

    const toolCallId = requestId++;
    const payload = {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'ask_question',
        arguments: { repoName, question },
      },
      id: toolCallId,
    };

    const reqHeaders = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (sessionId) reqHeaders['Mcp-Session-Id'] = sessionId;

    const res = await fetch(MCP_URL, {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`MCP tools/call failed: ${res.status} ${res.statusText}`);
    }

    const ctype = res.headers.get('content-type') || '';

    if (ctype.includes('application/json')) {
      const data = await res.json();
      if (data && data.id === toolCallId && data.result) {
        return extractTextFromResult(data.result);
      }
    }

    const text = await res.text();
    const parsed = parseSSEForResult(text, toolCallId);
    if (parsed) return extractTextFromResult(parsed.result);
    throw new Error('MCP stream ended without valid result');
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractTextFromResult(result) {
  const content = result?.content;
  if (!Array.isArray(content) || content.length === 0) return '';
  const first = content[0];
  if (first && typeof first.text === 'string') return first.text;
  return '';
}

function parseSSEForResult(raw, expectedId) {
  let buffer = raw;
  while (buffer.includes('\n\n') || buffer.includes('\r\n\r\n')) {
    const sep = buffer.includes('\r\n\r\n') ? '\r\n\r\n' : '\n\n';
    const idx = buffer.indexOf(sep);
    const eventStr = buffer.slice(0, idx);
    buffer = buffer.slice(idx + sep.length);

    for (const line of eventStr.split(/\r?\n/)) {
      const t = line.trim();
      if (t.toLowerCase().startsWith('data:')) {
        const jsonStr = t.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr);
          if (parsed && parsed.id === expectedId && parsed.result) return parsed;
        } catch {
          // ignore
        }
      }
    }
  }
  return null;
}
