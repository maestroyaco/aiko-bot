import { Events } from 'discord.js';
import logger from '../lib/logger.js';

export default {
  name: Events.ClientReady,
  once: true,
  execute(client) {
    logger.info(`[Ready] Aiko conectado como ${client.user.tag}`);
    logger.info(`[Ready] Sirviendo ${client.guilds.cache.size} servidor(es)`);
  },
};
