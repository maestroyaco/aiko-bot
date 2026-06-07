// src/services/deepwikiService.js
// Conecta con MCP DeepWiki por HTTP (sin OpenAI). Elimina referencias a DeepWiki para marca Aiko.
import { callAskQuestion } from '../lib/mcpClient.js';
import logger from '../lib/logger.js';

/**
 * Elimina referencias a DeepWiki del texto para mantener la marca Aiko.
 * @param {string} text
 * @returns {string}
 */
export function removeDeepWikiReferences(text) {
  if (!text || typeof text !== 'string') return '';
  let result = text;
  // URLs DeepWiki -> eliminar
  result = result.replace(/https?:\/\/([a-z0-9.-]*\.)?deepwiki\.com[^\s)\]]*/gi, '');
  // Palabras clave DeepWiki/MCP -> eliminar
  result = result.replace(/\b(MCP|DeepWiki|consultor externo|colega externo|servicio externo)\b/gi, '');
  // Enlaces markdown a deepwiki.com -> eliminar
  result = result.replace(/\[[^\]]*\]\(https?:\/\/[^\)]*deepwiki\.com[^\)]*\)/gi, '');
  // [texto](/wiki/...) -> dejar solo "texto"
  result = result.replace(/\[([^\]]+)\]\(\/wiki\/[^\)]+\)/gi, '$1');
  // Bloque "Wiki pages you might want to explore:" y resto
  result = result.replace(/Wiki pages you might want to explore:[\s\S]*/i, '');
  // "View this search on:" y resto (enlaces externos)
  result = result.replace(/View this search on:[\s\S]*/i, '');
  return result.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Consulta DeepWiki vía MCP directo (HTTP, sin OpenAI) y devuelve markdown limpio.
 * @param {string} repoName - Formato "owner/repo"
 * @param {string} question - Pregunta del usuario
 * @returns {Promise<string>}
 */
export async function askAikoViaDeepWiki(repoName, question) {
  let rawText;
  try {
    rawText = await callAskQuestion(repoName, question);
  } catch (err) {
    logger.error('[deepwikiService] Error al llamar MCP:', err?.message || err);
    throw err;
  }

  if (!rawText || rawText.trim().length === 0) {
    logger.warn('[deepwikiService] MCP devolvió respuesta vacía.');
    return '';
  }

  // Extraer texto de bloques ```json si la respuesta viene envuelta
  const jsonBlockMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/);
  if (jsonBlockMatch) {
    try {
      const parsed = JSON.parse(jsonBlockMatch[1]);
      if (typeof parsed === 'string') rawText = parsed;
      else if (parsed.answer) rawText = parsed.answer;
      else if (parsed.text) rawText = parsed.text;
      else if (parsed.content) rawText = Array.isArray(parsed.content) ? parsed.content.map(c => c?.text || '').join('\n') : String(parsed.content);
    } catch {
      // mantener rawText si falla el parse
    }
  }

  return removeDeepWikiReferences(rawText);
}
