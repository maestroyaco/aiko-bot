// scripts/deploy-commands.mjs
import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';

const ROOT = process.cwd();
const COMMANDS_DIR = path.join(ROOT, 'src', 'commands');

const { DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID } = process.env;

if (!DISCORD_TOKEN || !DISCORD_CLIENT_ID || !DISCORD_GUILD_ID) {
  console.error('❌ Falta DISCORD_TOKEN, DISCORD_CLIENT_ID o DISCORD_GUILD_ID en .env');
  process.exit(1);
}

async function loadCommands() {
  const entries = await fs.readdir(COMMANDS_DIR, { withFileTypes: true });
  const files = entries
    .filter(e => e.isFile())
    .map(e => e.name)
    .filter(n => /\.(m?js)$/i.test(n));

  if (!files.length) {
    console.error(`❌ No se encontraron archivos de comando en ${COMMANDS_DIR}`);
    return [];
  }

  console.log(`🔎 Buscando comandos en: ${COMMANDS_DIR}`);
  const commands = [];

  for (const file of files) {
    const abs = path.join(COMMANDS_DIR, file);
    try {
      const mod = await import(pathToFileURL(abs).href);
      if (!mod?.data || !mod?.execute) {
        console.warn(`⚠️  Ignorando ${file}: falta export 'data' o 'execute'`);
        continue;
      }
      const json = typeof mod.data.toJSON === 'function' ? mod.data.toJSON() : mod.data;
      commands.push({ file, json });
      console.log(`✅ Cargado: ${file} → /${json?.name}`);
    } catch (err) {
      console.error(`❌ Error al importar ${file}:`, err);
    }
  }

  return commands;
}

async function main() {
  const commands = await loadCommands();
  if (!commands.length) {
    console.error('❌ No se encontraron comandos para registrar.');
    process.exit(1);
  }

  const body = commands.map(c => c.json);
  const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);

  console.log(`🚀 Registrando ${body.length} comando(s) en guild ${DISCORD_GUILD_ID}...`);
  try {
    await rest.put(
      Routes.applicationGuildCommands(DISCORD_CLIENT_ID, DISCORD_GUILD_ID),
      { body }
    );
    console.log('✅ Comandos registrados correctamente.');
  } catch (err) {
    console.error('❌ Fallo al registrar comandos:', err);
    process.exit(1);
  }
}

main();
