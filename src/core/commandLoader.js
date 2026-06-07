// src/core/commandLoader.js
// Loader compatible con ESM y CJS para comandos y eventos.
// Carga módulos con import() dinámico, acepta export default o export nombrados.

import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';
import { Collection } from 'discord.js';

const ROOT = process.cwd();

function resolveDir(...parts) {
  return path.join(ROOT, ...parts);
}

async function importModule(absPath) {
  // import() con URL para máxima compatibilidad en ESM
  return import(pathToFileURL(absPath).href);
}

export async function loadCommands(client, logger = console) {
  const commandsDir = resolveDir('src', 'commands');

  // Asegura el Map de comandos en el cliente
  if (!client.commands) client.commands = new Collection();

  let entries = [];
  try {
    entries = await fs.readdir(commandsDir, { withFileTypes: true });
  } catch (err) {
    logger.error(`[CommandLoader] No se pudo leer ${commandsDir}`, err);
    return;
  }

  const files = entries
    .filter(e => e.isFile())
    .map(e => e.name)
    .filter(n => /\.(m?js)$/i.test(n));

  if (!files.length) {
    logger.warn(`[CommandLoader] No se encontraron archivos de comando en ${commandsDir}`);
    return;
  }

  for (const file of files) {
    const abs = path.join(commandsDir, file);
    try {
      const mod = await importModule(abs);
      const cmd = mod?.default ?? mod; // soporta ESM (export default) y CJS (module.exports)

      if (!cmd?.data || !cmd?.execute) {
        logger.warn(`[CommandLoader] Ignorado ${file}: falta export 'data' o 'execute'`);
        continue;
      }

      // Intenta resolver el nombre del slash
      let name = cmd.data?.name;
      if (!name && typeof cmd.data?.toJSON === 'function') {
        name = cmd.data.toJSON()?.name;
      }
      if (!name) {
        logger.warn(`[CommandLoader] Ignorado ${file}: no se pudo resolver el nombre del comando`);
        continue;
      }

      client.commands.set(name, cmd);
      logger.info(`[CommandLoader] Comando cargado: /${name}`);
    } catch (err) {
      logger.error(`[CommandLoader] Fallo al cargar comando en ${abs}`, err);
    }
  }
}

export async function loadEvents(client, logger = console) {
  const eventsDir = resolveDir('src', 'events');

  let entries = [];
  try {
    entries = await fs.readdir(eventsDir, { withFileTypes: true });
  } catch (err) {
    logger.error(`[EventLoader] No se pudo leer ${eventsDir}`, err);
    return;
  }

  const files = entries
    .filter(e => e.isFile())
    .map(e => e.name)
    .filter(n => /\.(m?js)$/i.test(n));

  if (!files.length) {
    logger.warn(`[EventLoader] No se encontraron archivos de eventos en ${eventsDir}`);
    return;
  }

  for (const file of files) {
    const abs = path.join(eventsDir, file);
    try {
      const mod = await importModule(abs);
      const event = mod?.default ?? mod; // ESM o CJS

      if (!event?.name || typeof event?.execute !== 'function') {
        logger.warn(`[EventLoader] Ignorado ${file}: falta 'name' o 'execute'`);
        continue;
      }

      if (event.once) {
        client.once(event.name, (...args) => event.execute(...args));
      } else {
        client.on(event.name, (...args) => event.execute(...args));
      }
      logger.info(`[EventLoader] Evento cargado: ${event.name}`);
    } catch (err) {
      logger.error(`[EventLoader] Fallo al cargar evento en ${abs}`, err);
    }
  }
}
