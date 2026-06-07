// src/events/interactionCreate.js
export default {
  name: 'interactionCreate',
  once: false,
  async execute(interaction) {
    try {
      if (interaction.isAutocomplete()) {
        const cmd = interaction.client.commands.get(interaction.commandName);
        if (cmd?.autocomplete) await cmd.autocomplete(interaction);
        return;
      }

      if (!interaction.isChatInputCommand()) return;

      const cmd = interaction.client.commands.get(interaction.commandName);
      if (!cmd?.execute) {
        console.warn(`[interactionCreate] Comando no encontrado o no cargado: ${interaction.commandName}`);
        if (interaction.isRepliable?.()) {
          await interaction.reply({
            content: 'Este comando no está disponible. Revisa los logs del bot.',
            ephemeral: true,
          }).catch(() => {});
        }
        return;
      }

      await cmd.execute(interaction);
    } catch (err) {
      console.error('[interactionCreate] error:', err);
      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.editReply('Error procesando interacción.').catch(() => {});
        } else if (interaction.isRepliable?.()) {
          await interaction.reply({
            content: 'Error procesando interacción.',
            ephemeral: true,
          }).catch(() => {});
        }
      } catch (e) {
        console.error('[interactionCreate] no se pudo enviar mensaje de error:', e);
      }
    }
  },
};
