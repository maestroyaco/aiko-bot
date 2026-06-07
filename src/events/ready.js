import { Events } from 'discord.js';

export default {
  name: Events.ClientReady, // Usamos la constante para el evento 'ready'
  once: true, // Este evento solo debe ejecutarse una vez
  execute(client) {
    console.log(`🤖 Aiko listo como ${client.user.tag}`);
  },
};