import OpenAI from 'openai';
import path from 'path';
import { config as dotenvConfig } from 'dotenv';

dotenvConfig({ path: path.resolve(process.cwd(), '.env') });

const MCP_DEEPWIKI_URL = process.env.MCP_DEEPWIKI_URL || 'https://mcp.deepwiki.com/mcp';

function getOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  if (!key || !key.trim()) {
    throw new Error('Falta OPENAI_API_KEY en tu .env');
  }
  return new OpenAI({ apiKey: key });
}

/**
 * Consulta a DeepWiki sobre un repositorio específico.
 * Retorna un AsyncIterable para procesar los eventos de la Responses API.
 *
 * @param {string} repoName - El nombre del repositorio en formato "owner/repo".
 * @param {string} question - La pregunta del usuario sobre el repositorio.
 * @param {{model?: string, temperature?: number, max_output_tokens?: number}} opts - Opciones adicionales.
 * @returns {AsyncIterable<any>} - Un stream de eventos de la API de OpenAI.
 */
export function askDeepWiki(repoName, question, opts = {}) {
  const openai = getOpenAI();
  const toolInput = JSON.stringify({
    repoName: repoName,
    question: question,
  });

  return openai.responses.create({
    model: opts.model ?? 'gpt-4o', // Usamos gpt-4o por ser más reciente y eficiente
    input: toolInput, // ¡Importante! El input es el objeto JSON en formato string
    stream: true, // Habilitamos el streaming para recibir eventos
    temperature: opts.temperature ?? 0.3,
    max_output_tokens: opts.max_output_tokens ?? 1024, // Aumentamos un poco por si la respuesta es larga
    tools: [
      {
        type: 'mcp',
        server_label: 'aiko',
        server_url: MCP_DEEPWIKI_URL,
        require_approval: 'never',
        allowed_tools: ['ask_question'],
      },
    ],
  });
}