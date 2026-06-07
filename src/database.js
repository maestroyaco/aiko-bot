import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

// --- ¡CAMBIO CLAVE! - RUTA ABSOLUTA Y ROBUSTA ---
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Construimos la ruta a la carpeta 'data' en la raíz del proyecto (un nivel arriba de 'src')
const dataDir = path.resolve(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'context.db');

// Asegurarnos de que el directorio 'data' exista antes de abrir la base de datos.
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir);
}

// Creamos la conexión a la base de datos.
const db = new Database(dbPath);

// --- INICIALIZACIÓN DE LA BASE DE DATOS ---
const createTableStmt = `
  CREATE TABLE IF NOT EXISTS threads (
    thread_id TEXT PRIMARY KEY,
    repo_name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`;
db.exec(createTableStmt);

// --- PREPARACIÓN DE QUERIES ---
const getContextQuery = db.prepare('SELECT repo_name FROM threads WHERE thread_id = ?');
const setContextQuery = db.prepare('INSERT OR REPLACE INTO threads (thread_id, repo_name) VALUES (?, ?)');

/**
 * Guarda o actualiza el contexto de un hilo en la base de datos.
 * @param {string} threadId - El ID del hilo de Discord.
 * @param {string} repoName - El nombre del repositorio (ej. 'owner/repo').
 */
export function setContext(threadId, repoName) {
  setContextQuery.run(threadId, repoName);
}

/**
 * Obtiene el contexto (nombre del repositorio) de un hilo desde la base de datos.
 * @param {string} threadId - El ID del hilo de Discord.
 * @returns {string | undefined} El nombre del repositorio o undefined si no se encuentra.
 */
export function getContext(threadId) {
  const result = getContextQuery.get(threadId);
  return result?.repo_name;
}