import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { REST } from '@discordjs/rest';
import { Routes } from 'discord-api-types/v10';
import fs from 'node:fs';

// --- ¡CAMBIO CLAVE! - CONFIGURACIÓN DE RUTAS Y ENTORNO ---
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

// Cargar las variables de entorno desde el archivo .env en la raíz del proyecto
dotenv.config({ path: path.join(projectRoot, '.env') });

console.log('--- Iniciando despliegue de comandos de aplicación (/) ---');

// --- CARGADOR DE COMANDOS ---
const commands = [];
const commandsPath = path.join(__dirname, 'commands'); // Buscamos comandos dentro de 'src/commands'
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
    const filePath = path.join(commandsPath, file);
    // Usamos una URL de archivo para la importación dinámica
    const fileUrl = new URL(`file://${filePath}`);
    const { default: command } = await import(fileUrl.href);

    if ('data' in command && 'execute' in command) {
        commands.push(command.data.toJSON());
        console.log(`[Cargador] Comando /${command.data.name} preparado para despliegue.`);
    } else {
        console.warn(`[ADVERTENCIA] El comando en ${filePath} no tiene el formato esperado.`);
    }
}

// --- VALIDACIÓN DE VARIABLES DE ENTORNO ---
if (!process.env.DISCORD_TOKEN || !process.env.CLIENT_ID || !process.env.GUILD_ID) {
    console.error('❌ Faltan variables de entorno críticas (DISCORD_TOKEN, CLIENT_ID, GUILD_ID).');
    process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

// --- EJECUCIÓN DEL DESPLIEGUE ---
(async () => {
    try {
        console.log(`\n🔄 Iniciando actualización de ${commands.length} comando(s) en el servidor ID: ${process.env.GUILD_ID}`);
        
        const data = await rest.put(
            Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
            { body: commands },
        );

        console.log(`✅ ¡Éxito! Se recargaron ${data.length} comandos de aplicación (/).`);
    } catch (error) {
        console.error("❌ Error al desplegar los comandos:", error);
    }
})();