// src/lib/jsonPaginator.js
// Toma unidades {type:'text'|'code', content} y devuelve mensajes <= maxLen
// sin romper bloques de código. Si un bloque de código excede maxLen, lo
// divide en múltiples bloques conservando el fence y el lenguaje.

const DEFAULT_MAX = 1900;

function splitLargeCodeBlock(block, maxLen = DEFAULT_MAX) {
  // block: ```lang\n...\n```
  const m = block.match(/^```([a-zA-Z0-9]*)\n([\s\S]*?)\n```$/);
  const lang = m ? m[1] : '';
  const code = m ? m[2] : block.replace(/^```/, '').replace(/```$/, '');

  const header = '```' + (lang ? lang : '') + '\n';
  const footer = '\n```';
  const overhead = header.length + footer.length;

  const lines = code.split('\n');
  const parts = [];
  let buf = [];

  function pushBuf() {
    parts.push(header + buf.join('\n') + footer);
    buf = [];
  }

  for (const ln of lines) {
    const candidate = (buf.length ? buf.join('\n') + '\n' + ln : ln);
    if (overhead + candidate.length > maxLen) {
      if (buf.length) pushBuf();
      // Si una línea por sí sola excede, cortamos la línea en trozos
      if (overhead + ln.length > maxLen) {
        let rest = ln;
        while (overhead + rest.length > maxLen) {
          const sliceLen = Math.max(1, maxLen - overhead - 1);
          parts.push(header + rest.slice(0, sliceLen) + footer);
          rest = rest.slice(sliceLen);
        }
        if (rest.length) buf.push(rest);
      } else {
        buf = [ln];
      }
    } else {
      buf = buf.length ? [...buf, ln] : [ln];
    }
  }
  if (buf.length) pushBuf();
  return parts;
}

function splitTextSmart(text, maxLen = DEFAULT_MAX) {
  const out = [];
  const paras = text.split(/\n{2,}/g);
  let buf = '';

  function push() {
    if (buf.trim()) out.push(buf.trim());
    buf = '';
  }

  for (const p of paras) {
    const cand = (buf ? buf + '\n\n' : '') + p;
    if (cand.length > maxLen) {
      if (buf) push();
      // dividir por líneas
      const lines = p.split('\n');
      let chunk = '';
      for (const ln of lines) {
        if ((chunk + (chunk ? '\n' : '') + ln).length > maxLen) {
          if (chunk.trim()) out.push(chunk.trim());
          chunk = ln;
        } else {
          chunk = chunk ? chunk + '\n' + ln : ln;
        }
      }
      if (chunk.trim()) out.push(chunk.trim());
    } else {
      buf = cand;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.length ? out : [text.slice(0, maxLen)];
}

export function paginateUnitsToMessages(units, maxLen = DEFAULT_MAX) {
  if (!Array.isArray(units) || units.length === 0) return [];

  const pages = [];
  let buf = '';

  function pushBuf() {
    const trimmed = buf.trim();
    if (trimmed) pages.push(trimmed.slice(0, 1990)); // safety cap
    buf = '';
  }

  for (const u of units) {
    const piece = u.content;
    const sep = buf ? '\n\n' : '';

    if (piece.length <= maxLen) {
      // cabe entero
      const candidate = buf + sep + piece;
      if (candidate.length <= maxLen) {
        buf = candidate;
      } else {
        pushBuf();
        buf = piece;
      }
      continue;
    }

    // pieza excede maxLen → dividir según tipo
    pushBuf();
    if (u.type === 'code') {
      const chunks = splitLargeCodeBlock(piece, maxLen);
      for (const ch of chunks) pages.push(ch);
    } else {
      const chunks = splitTextSmart(piece, maxLen);
      for (const ch of chunks) pages.push(ch);
    }
  }
  pushBuf();

  // de-dup consecutivo y limpieza
  const out = [];
  let last = null;
  for (const p of pages) {
    const t = p.trim();
    if (!t) continue;
    if (t === last) continue;
    out.push(t);
    last = t;
  }
  return out;
}
