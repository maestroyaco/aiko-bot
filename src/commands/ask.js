// src/commands/ask.js
// Bot Aiko: consultas vía MCP DeepWiki, marca propia sin referencias a DeepWiki.
import { SlashCommandBuilder, ChannelType } from 'discord.js';
import _logger from '../lib/logger.js';
import { askAikoViaDeepWiki } from '../services/deepwikiService.js';
import { QueueFullError } from '../lib/errors.js';

const logger = typeof _logger?.info === 'function' ? _logger : {
  info: (...a) => console.log('[INFO]', ...a),
  error: (...a) => console.error('[ERROR]', ...a),
  warn: (...a) => console.warn('[WARN]', ...a),
};
import { splitMessageProfessional } from '../utils/splitMessage.js';
import { checkAndConsumeUserLimit, orchestrator } from '../services/queueService.js';

const AVAILABLE_EMUS = [
  { name: 'Starloco-Fun', value: 'maestroyaco/emu-s' },
  { name: 'Bustemu-7', value: 'maestroyaco/emu-b' },
  { name: 'Loader-1.43.7', value: 'maestroyaco/loader1.43.7' },
];

const MAX_LEN = 1900; // margen de seguridad a los 2000 de Discord
const THREAD_ARCHIVE_MIN = 1440; // 24h
const MAX_PER_USER = parseInt(process.env.AIKO_MAX_REQUESTS_PER_USER || '10', 10);

function emuDisplayName(value) {
  const found = AVAILABLE_EMUS.find((e) => e.value === value);
  return found ? found.name : value;
}

function truncate(str, max = 280) {
  if (!str) return '';
  const s = String(str).replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + '…';
}

function buildSummaryCard({ userMention, emuName, question }) {
  const qFrag = truncate(question, 240);

  return [
    'Ask:',
    `"${qFrag}"`,
    '',
    `Autor: ${userMention}`,
    `Emu: ${emuName}`,
    'Aiko: V 0.1',
    '',
    '👇 El análisis completo está en el hilo. 👇',
  ].join('\n');
}

export const data = new SlashCommandBuilder()
  .setName('aiko')
  .setDescription('Consulta a Aiko sobre el emulador (documentación y código)')
  .addStringOption((opt) =>
    opt
      .setName('emu')
      .setDescription('Repositorio del emulador')
      .setRequired(true)
      .addChoices(...AVAILABLE_EMUS.map((x) => ({ name: x.name, value: x.value })))
  )
  .addStringOption((opt) => opt.setName('ask').setDescription('Pregunta').setRequired(true));

const ALLOWED_CHANNEL_ID = process.env.AIKO_BOT_CHANNEL_ID || '';

export async function execute(interaction) {
  const channel = interaction.channel;

  // Si están en un hilo → respuesta instantánea, NO enviar consulta
  if (channel?.isThread?.()) {
    await interaction.reply({
      content: [
        '📌 **Estás dentro de un hilo.**',
        '',
        'Para consultar aquí, escribe: **@Aiko** tu pregunta',
        '',
        'Para un emulador distinto, ve al canal principal y usa `/aiko`.',
      ].join('\n'),
      ephemeral: true,
    }).catch(() => {});
    return;
  }

  if (ALLOWED_CHANNEL_ID && interaction.channelId !== ALLOWED_CHANNEL_ID) {
    await interaction.reply({
      content: `Este comando solo está disponible en <#${ALLOWED_CHANNEL_ID}>. Usa **@Aiko** en un hilo para seguir preguntando.`,
      ephemeral: true,
    }).catch(() => {});
    return;
  }

  const repo = interaction.options.getString('emu', true);
  const question = interaction.options.getString('ask', true);
  const userMention = `<@${interaction.user.id}>`;
  const emuName = emuDisplayName(repo);
  const userId = interaction.user.id;

  const { allowed } = checkAndConsumeUserLimit(userId);
  if (!allowed) {
    await interaction.reply({
      content: `Has alcanzado el límite de ${MAX_PER_USER} consultas por minuto. Espera un poco antes de continuar.`,
      ephemeral: true,
    }).catch(() => {});
    return;
  }

  await interaction.deferReply();

  const userIdLog = userId.slice(-6);
  const questionLog = truncate(question, 60);
  logger.info(`[/aiko] En cola usuario …${userIdLog} emu=${repo} ask="${questionLog}"`);

  try {
    orchestrator.enqueue(async () => {
      try {
        logger.info(`[/aiko] Procesando consulta usuario …${userIdLog} emu=${repo} ask="${questionLog}"`);
        const responseText = await askAikoViaDeepWiki(repo, question);

        if (!responseText || !responseText.trim()) {
          await interaction.editReply('No recibí contenido de Aiko. Prueba reformulando la pregunta.');
          return;
        }

        const pages = splitMessageProfessional(responseText, { maxLength: MAX_LEN });
        if (!pages || pages.length === 0) {
          await interaction.editReply('No se pudo formatear la respuesta para Discord.');
          return;
        }

        const summary = buildSummaryCard({ userMention, emuName, question });
        const replyMsg = await interaction.editReply({
          content: summary.slice(0, 1990),
          allowedMentions: { parse: [] },
        });

        const shortTitle = truncate(question, 40);
        const ch = replyMsg?.channel;
        const isGuildTextOrNews =
          ch?.type === ChannelType.GuildText || ch?.type === ChannelType.GuildAnnouncement;
        const canCreateThread = isGuildTextOrNews && typeof replyMsg.startThread === 'function';

        if (canCreateThread) {
          const emuShort = emuName.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 20);
          const thread = await replyMsg.startThread({
            name: `aiko [${emuShort}] ${shortTitle}`,
            autoArchiveDuration: THREAD_ARCHIVE_MIN,
          });
          for (const page of pages) {
            await thread.send({ content: page, allowedMentions: { parse: [] } });
          }
        } else {
          for (const page of pages) {
            await interaction.followUp({ content: page, allowedMentions: { parse: [] } });
          }
        }
        logger.info(`[/aiko] Consulta usuario …${userIdLog} completada`);
      } catch (err) {
        logger.error('[/aiko] error en cola', err);
        const isTimeout = err?.message === 'Job timeout';
        const userMsg = isTimeout
          ? 'La consulta tardó demasiado. Puedes intentar de nuevo.'
          : `❌ Error consultando Aiko: ${(String(err?.message || err) || '').slice(0, 1500)}`;
        try {
          await interaction.editReply(userMsg);
        } catch (editErr) {
          logger.error('[/aiko] no se pudo enviar error al usuario (interacción expirada?)', editErr?.message || editErr);
        }
      }
    });
  } catch (err) {
    if (err instanceof QueueFullError) {
      await interaction.editReply(
        '⏳ Aiko está procesando muchas consultas ahora mismo (cola llena). Intenta de nuevo en unos segundos.'
      ).catch(() => {});
    } else {
      logger.error('[/aiko] error inesperado al encolar', err);
      await interaction.editReply('❌ Error interno al procesar tu consulta.').catch(() => {});
    }
  }
}
