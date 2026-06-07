// src/events/messageCreate.js
// Responde a @Aiko en hilos como nueva pregunta (sin memoria de chat).
// Usa el emu que se definió al crear el hilo (extraído del nombre).
import { askAikoViaDeepWiki } from '../services/deepwikiService.js';
import { splitMessageProfessional } from '../utils/splitMessage.js';
import { orchestrator } from '../services/queueService.js';
import { QueueFullError } from '../lib/errors.js';

const logger = {
  info: (...a) => console.log('[INFO]', ...a),
  error: (...a) => console.error('[ERROR]', ...a),
  warn: (...a) => console.warn('[WARN]', ...a),
};

const MAX_LEN = 1900;
const DEFAULT_REPO = 'maestroyaco/emu-s';

// Mapeo de nombre corto en el hilo → repo completo
const EMU_MAP = {
  'starlocofun': 'maestroyaco/emu-s',
  'bustemu7': 'maestroyaco/emu-b',
  'loader1437': 'maestroyaco/loader1.43.7',
};

function stripMention(content, userId) {
  return content
    .replace(new RegExp(`<@!?${userId}>`, 'g'), '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extrae el repo del nombre del hilo. Formato esperado: "aiko [EmuName] pregunta..."
 * @param {string} threadName
 * @returns {string} repo o DEFAULT_REPO
 */
function extractRepoFromThreadName(threadName) {
  const match = (threadName || '').match(/^aiko\s*\[([^\]]+)\]/i);
  if (!match) return DEFAULT_REPO;
  const emuKey = match[1].toLowerCase().replace(/[^a-z0-9]/g, '');
  return EMU_MAP[emuKey] || DEFAULT_REPO;
}

export default {
  name: 'messageCreate',
  once: false,
  async execute(message) {
    try {
      if (message.author?.bot) return;

      const channel = message.channel;
      if (!channel?.isThread?.()) return;
      if (!message.mentions.users.has(message.client.user.id)) return;

      const question = stripMention(message.content || '', message.client.user.id);
      if (!question || question.length < 2) {
        await channel.send('Escribe tu pregunta después de mencionar a Aiko. Ejemplo: @Aiko ¿cómo se hace X?').catch(() => {});
        return;
      }

      const userId = message.author.id;
      
      const repo = extractRepoFromThreadName(channel.name);
      const loadingMsg = await channel.send('Consultando a Aiko…').catch(() => null);
      if (!loadingMsg) return;

      const userIdLog = userId.slice(-6);
      logger.info(`[@Aiko] Encolando usuario …${userIdLog} hilo="${channel.name}" repo=${repo}`);

      try {
        orchestrator.enqueue(async () => {
          logger.info(`[@Aiko] Procesando usuario …${userIdLog}`);
          
          try {
            const responseText = await askAikoViaDeepWiki(repo, question);

            if (!responseText || !responseText.trim()) {
              await loadingMsg.edit('No recibí contenido. Prueba reformulando la pregunta.').catch(() => {});
              return;
            }

            const pages = splitMessageProfessional(responseText, { maxLength: MAX_LEN });
            if (!pages || pages.length === 0) {
              await loadingMsg.edit('No se pudo formatear la respuesta.').catch(() => {});
              return;
            }

            let firstContent = pages[0];
            if (firstContent.length <= 1980) firstContent = `**Aiko:**\n${firstContent}`;
            await loadingMsg.edit({ content: firstContent.slice(0, 1990), allowedMentions: { parse: [] } }).catch(() => {});

            for (let i = 1; i < pages.length; i++) {
              await channel.send({ content: pages[i], allowedMentions: { parse: [] } }).catch(() => {});
            }
            logger.info(`[@Aiko] Consulta usuario …${userIdLog} completada`);
          } catch (err) {
            logger.error('[@Aiko] error en job', err);
            const isTimeout = err?.message === 'Job timeout';
            const userMsg = isTimeout
              ? '⏱ La consulta tardó demasiado. Puedes intentar de nuevo.'
              : `❌ Error: ${(String(err?.message || err) || '').slice(0, 500)}`;
            try {
              await loadingMsg.edit(userMsg);
            } catch (editErr) {
              logger.error('[@Aiko] no se pudo enviar error al usuario', editErr?.message || editErr);
            }
          }
        });
      } catch (err) {
        if (err instanceof QueueFullError) {
          await loadingMsg.edit('⏳ Aiko está procesando muchas consultas (cola llena). Intenta de nuevo en unos segundos.').catch(() => {});
        } else {
          logger.error('[@Aiko] error al encolar', err);
          await loadingMsg.edit('❌ Error interno al procesar tu consulta.').catch(() => {});
        }
      }
    } catch (err) {
      console.error('messageCreate error:', err);
    }
  },
};
