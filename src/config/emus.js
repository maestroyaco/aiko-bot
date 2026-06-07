// src/config/emus.js
// Carga lista de emuladores visibles (label) y su repo real (repo).
// Soporta:
//  - AIKO_EMUS_JSON='[{"label":"Starloco-Fun","repo":"maestroyaco/emu-s"}]'
//  - AIKO_EMUS='Starloco-Fun=maestroyaco/emu-s, Classic=org/emu-classic'

function parseFromEnv() {
  const out = [];

  // 1) JSON primero (si existe, tiene prioridad)
  const jsonRaw = process.env.AIKO_EMUS_JSON;
  if (jsonRaw) {
    try {
      const arr = JSON.parse(jsonRaw);
      if (Array.isArray(arr)) {
        for (const it of arr) {
          if (it && typeof it.label === 'string' && typeof it.repo === 'string') {
            out.push({ label: it.label.trim(), repo: it.repo.trim() });
          }
        }
      }
    } catch (e) {
      console.warn('[emus] AIKO_EMUS_JSON inválido:', e.message);
    }
  }

  // 2) Fallback: formato CSV label=repo
  if (!out.length) {
    const csv = process.env.AIKO_EMUS || '';
    for (const piece of csv.split(',')) {
      const s = piece.trim();
      if (!s) continue;
      const eq = s.indexOf('=');
      if (eq === -1) continue;
      const label = s.slice(0, eq).trim();
      const repo = s.slice(eq + 1).trim();
      if (label && repo) out.push({ label, repo });
    }
  }

  // 3) Ultimo fallback: un solo emu por defecto
  if (!out.length) {
    out.push({ label: 'Starloco-Fun', repo: 'maestroyaco/emu-s' });
  }

  // De-dup por label
  const seen = new Set();
  const deduped = [];
  for (const it of out) {
    if (seen.has(it.label.toLowerCase())) continue;
    seen.add(it.label.toLowerCase());
    deduped.push(it);
  }
  return deduped.slice(0, 25); // Discord autocomplete máx 25
}

export const EMUS = parseFromEnv();

export function findRepoByLabel(label) {
  if (!label) return null;
  const found = EMUS.find(e => e.label.toLowerCase() === String(label).toLowerCase());
  return found?.repo || null;
}
