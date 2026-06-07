// src/index.js
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Cargar .env: intentar primero src/.env, luego raíz del proyecto
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.join(rootDir, '.env') });

import { Client, GatewayIntentBits, Collection } from 'discord.js';
import logger from './lib/logger.js';
import { loadCommands, loadEvents } from './core/commandLoader.js';

// --- CLIENTE Y PERMISOS ---
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  // Reconexión automática ante caídas de WebSocket
  rest: { timeout: 60_000 },
});

// --- INICIALIZACIÓN DE MÓDULOS PROPIOS ---
client.commands = new Collection();

// --- EVENTOS DE ESTABILIDAD (24/7) ---
client.on('warn', (info) => {
  logger.warn(`[Discord] Warn: ${info}`);
});

client.on('error', (error) => {
  logger.error('[Discord] Client error:', error);
});

client.on('shardDisconnect', (event, shardId) => {
  logger.warn(`[Discord] Shard ${shardId} desconectado (code ${event?.code}). Reconectando automáticamente...`);
});

client.on('shardReconnecting', (shardId) => {
  logger.info(`[Discord] Shard ${shardId} reconectando...`);
});

client.on('shardResume', (shardId, replayedEvents) => {
  logger.info(`[Discord] Shard ${shardId} reconectado. Eventos reenviados: ${replayedEvents}`);
});

client.on('shardError', (error, shardId) => {
  logger.error(`[Discord] Shard ${shardId} error:`, error);
});

client.on('invalidated', () => {
  logger.error('[Discord] Sesión invalidada. Reiniciando proceso...');
  process.exit(1);
});

// --- FUNCIÓN DE CARGA ASÍNCRONA ---
async function initializeBot() {
  // 1) Cargar comandos
  await loadCommands(client, logger);

  // 2) Cargar eventos
  await loadEvents(client, logger);

  // 3) Validar token
  const token = process.env.DISCORD_TOKEN;
  if (!token || token.trim().length === 0) {
    logger.error('[Login] DISCORD_TOKEN no encontrado. Revisa que exista en src/.env o en la raíz .env del proyecto.');
    logger.error(`[Login] Rutas buscadas:\n  - ${path.join(__dirname, '.env')}\n  - ${path.join(rootDir, '.env')}`);
    process.exit(1);
  }

  // 4) Login con reintentos
  logger.info('[Login] Intentando iniciar sesión en Discord...');
  await loginWithRetry(client, token, 5);
}

/**
 * Login con reintentos y backoff exponencial.
 * Cubre fallos de red transitorios al conectar.
 */
async function loginWithRetry(client, token, maxAttempts) {
  let attempt = 0;
  let delay = 2000;

  while (attempt < maxAttempts) {
    try {
      await client.login(token);
      return;
    } catch (err) {
      attempt++;
      if (attempt >= maxAttempts) {
        logger.error(`[Login] Falló tras ${maxAttempts} intentos: ${err.message}`);
        throw err;
      }
      logger.warn(`[Login] Intento ${attempt}/${maxAttempts} falló: ${err.message}. Reintentando en ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
      delay = Math.min(delay * 2, 30_000);
    }
  }
}

// --- GRACEFUL SHUTDOWN ---
function gracefulShutdown(signal) {
  logger.info(`[Shutdown] Señal ${signal} recibida. Cerrando conexión de Discord...`);
  client.destroy();
  process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// --- MANEJO DE ERRORES NO CAPTURADOS ---
process.on('unhandledRejection', (error) => {
  logger.error('[Process] Unhandled promise rejection:', error);
  // No hacer exit: discord.js maneja reconexiones internamente
});

process.on('uncaughtException', (error) => {
  logger.error('[Process] Uncaught exception:', error);
  // Solo salir si es un error realmente fatal (no de red)
  if (error?.code === 'ERR_SOCKET_BAD_PORT' || error?.message?.includes('TOKEN_INVALID')) {
    process.exit(1);
  }
  // Para otros errores, loguear y continuar (PM2 reiniciará si muere)
});

// --- INICIAR EL BOT ---
initializeBot().catch(error => {
  logger.error('[Init] ERROR CRÍTICO DURANTE LA INICIALIZACIÓN:', error);
  process.exit(1);
});
