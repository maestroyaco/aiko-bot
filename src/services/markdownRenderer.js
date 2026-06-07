// src/services/markdownRenderer.js
import logger from '../lib/logger.js';

/**
 * Valida el shape mínimo del JSON. No lanza: devuelve objeto "normalizado".
 */
function normalizeJson(json) {
  if (!json || typeof json !== 'object') {
    return {
      title: 'Salida no JSON',
      intro: 'El modelo no devolvió un JSON válido.',
      sections: [],
      items: [],
      conclusion: '',
      recommendations: [],
    };
  }
  const norm = {
    title: typeof json.title === 'string' ? json.title : '',
    intro: typeof json.intro === 'string' ? json.intro : '',
    sections: Array.isArray(json.sections) ? json.sections : [],
    items: Array.isArray(json.items) ? json.items : [],
    conclusion: typeof json.conclusion === 'string' ? json.conclusion : '',
    recommendations: Array.isArray(json.recommendations) ? json.recommendations : [],
  };

  // Sanea secciones
  norm.sections = norm.sections
    .filter(s => s && typeof s === 'object')
    .map(s => ({
      heading: typeof s.heading === 'string' ? s.heading : '',
      body: typeof s.body === 'string' ? s.body : '',
      code: typeof s.code === 'string' ? s.code : '',
      source_path: typeof s.source_path === 'string' ? s.source_path : '',
      source_line: Number.isFinite(s.source_line) ? s.source_line : undefined,
      citations: Array.isArray(s.citations) ? s.citations : [],
    }));

  // Sanea ítems
  norm.items = norm.items
    .filter(it => it && typeof it === 'object')
    .map((it, idx) => ({
      title: typeof it.title === 'string' ? it.title : `Ítem ${idx + 1}`,
      explanation: typeof it.explanation === 'string' ? it.explanation : '',
      code: typeof it.code === 'string' ? it.code : '',
      source_path: typeof it.source_path === 'string' ? it.source_path : '',
      source_line: Number.isFinite(it.source_line) ? it.source_line : undefined,
      refactor: typeof it.refactor === 'string' ? it.refactor : '',
      pitfalls: Array.isArray(it.pitfalls) ? it.pitfalls : [],
      how_to_practice: Array.isArray(it.how_to_practice) ? it.how_to_practice : [],
      next_steps: Array.isArray(it.next_steps) ? it.next_steps : [],
      citations: Array.isArray(it.citations) ? it.citations : [],
    }));

  return norm;
}

/**
 * Convierte JSON estructurado a "unidades" de Markdown.
 * Cada unidad es un bloque lógico (texto o code) que luego el paginador corta a 2000 chars sin romper fences.
 * @param {object} json
 * @returns {Array<{type:'text'|'code', content:string}>}
 */
export function renderJsonToUnits(json) {
  const data = normalizeJson(json);
  const units = [];

  // Título
  if (data.title) {
    units.push({ type: 'text', content: `**${data.title}**` });
  }

  // Intro
  if (data.intro) {
    units.push({ type: 'text', content: data.intro.trim() });
  }

  // Secciones
  for (const s of data.sections) {
    if (s.heading) {
      units.push({ type: 'text', content: `### ${s.heading}` });
    }
    if (s.body) {
      units.push({ type: 'text', content: s.body.trim() });
    }
    if (s.source_path && Number.isFinite(s.source_line)) {
      units.push({ type: 'text', content: `Fuente: \`${s.source_path}:${s.source_line}\`` });
    } else if (s.source_path) {
      units.push({ type: 'text', content: `Fuente: \`${s.source_path}\`` });
    }
    if (s.code) {
      // Asegura bloques bien formados
      const codeBlock = s.code.startsWith('```')
        ? s.code
        : `\`\`\`java\n${s.code.trim()}\n\`\`\``;
      units.push({ type: 'code', content: codeBlock });
    }
  }

  // Ítems
  if (data.items.length) {
    units.push({ type: 'text', content: `### Ejemplos` });
  }
  data.items.forEach((it, i) => {
    const header = `**${i + 1}. ${it.title}**`;
    const lines = [header];
    if (it.explanation) lines.push(it.explanation.trim());
    if (it.source_path && Number.isFinite(it.source_line)) {
      lines.push(`Fuente: \`${it.source_path}:${it.source_line}\``);
    } else if (it.source_path) {
      lines.push(`Fuente: \`${it.source_path}\``);
    }
    units.push({ type: 'text', content: lines.join('\n\n') });

    if (it.code) {
      const codeBlock = it.code.startsWith('```')
        ? it.code
        : `\`\`\`java\n${it.code.trim()}\n\`\`\``;
      units.push({ type: 'code', content: codeBlock });
    }
    if (it.refactor) {
      const codeBlock = it.refactor.startsWith('```')
        ? it.refactor
        : `\`\`\`java\n${it.refactor.trim()}\n\`\`\``;
      units.push({ type: 'code', content: codeBlock });
    }

    // Listas opcionales
    if (it.pitfalls?.length) {
      units.push({ type: 'text', content: `**Pitfalls:**\n- ${it.pitfalls.map(x => String(x)).join('\n- ')}` });
    }
    if (it.how_to_practice?.length) {
      units.push({ type: 'text', content: `**Cómo practicar:**\n- ${it.how_to_practice.map(x => String(x)).join('\n- ')}` });
    }
    if (it.next_steps?.length) {
      units.push({ type: 'text', content: `**Siguientes pasos:**\n- ${it.next_steps.map(x => String(x)).join('\n- ')}` });
    }
  });

  // Conclusión
  if (data.conclusion) {
    units.push({ type: 'text', content: `### Conclusión\n${data.conclusion.trim()}` });
  }

  // Recomendaciones
  if (data.recommendations?.length) {
    units.push({
      type: 'text',
      content: `### Recomendaciones de Aiko\n- ${data.recommendations.map(x => String(x)).join('\n- ')}`
    });
  }

  // Filtro final por seguridad
  return units
    .filter(u => u && typeof u.content === 'string' && u.content.trim().length > 0)
    .map(u => ({ ...u, content: u.content.trim() }));
}

/**
 * Resumen breve para el mensaje “preview” del canal principal.
 * Devuelve 1-2 líneas, sin saltos largos.
 */
export function summarizeForHeader(json, maxLen = 220) {
  const data = normalizeJson(json);
  const pieces = [];
  if (data.title) pieces.push(data.title);
  if (data.intro) pieces.push(data.intro);

  const text = pieces.join(' — ');
  if (text.length <= maxLen) return text;

  return text.slice(0, maxLen - 1) + '…';
}
