// src/index.js
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Cargar .env desde el directorio src
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });

import { Client, GatewayIntentBits, Collection } from 'discord.js';

import logger from './lib/logger.js';

// Nuevo loader ESM-compatible
import { loadCommands, loadEvents } from './core/commandLoader.js';

// --- CLIENTE Y PERMISOS ---
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

// --- INICIALIZACIÓN DE MÓDULOS PROPIOS ---
client.commands = new Collection();

// --- FUNCIÓN DE CARGA ASÍNCRONA ---
async function initializeBot() {
  // 1) Cargar comandos con loader compatible (ESM/CJS)
  await loadCommands(client, logger);

  // 2) Cargar eventos con loader compatible (ESM/CJS)
  await loadEvents(client, logger);

  // 3) Login del Bot
  if (!process.env.DISCORD_TOKEN) {
    logger.error('[Login] ¡El DISCORD_TOKEN no se encuentra en el archivo .env!');
    process.exit(1);
  }

  logger.info('[Login] Intentando iniciar sesión en Discord...');
  await client.login(process.env.DISCORD_TOKEN);
}

// --- MANEJO DE ERRORES NO CAPTURADOS ---
process.on('unhandledRejection', error => {
  logger.error('Unhandled promise rejection:', error);
});
process.on('uncaughtException', error => {
  logger.error('Uncaught exception:', error);
  process.exit(1);
});

// --- INICIAR EL BOT ---
initializeBot().catch(error => {
  logger.error('❌ ERROR CRÍTICO DURANTE LA INICIALIZACIÓN:', { error });
  process.exit(1);
});
