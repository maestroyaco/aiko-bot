// Discord/Aiko-Bot/src/lib/jsonToDiscord.js
const DISCORD_LIMIT = 2000;
const SAFE_LIMIT = 1990;

function escapeTripleBackticks(s) {
  return s.replace(/```/g, '``\u200b`');
}

function renderBlockToMarkdown(block) {
  const t = block?.type;
  if (t === 'heading') {
    const level = [2,3,4].includes(block.level) ? block.level : 2;
    const text = String(block.text || '').trim();
    return `${'#'.repeat(level)} ${text}`.trim();
  }
  if (t === 'text') {
    return String(block.text || '').trim();
  }
  if (t === 'bullets') {
    const items = Array.isArray(block.items) ? block.items : [];
    return items.map(i => `- ${String(i || '').trim()}`).filter(Boolean).join('\n');
  }
  if (t === 'numbers') {
    const items = Array.isArray(block.items) ? block.items : [];
    return items.map((i, idx) => `${idx + 1}. ${String(i || '').trim()}`).filter(Boolean).join('\n');
  }
  if (t === 'code') {
    const lang = String(block.language || 'text').trim().toLowerCase() || 'text';
    const src = block.source || {};
    const path = src.path || 'desconocido';
    const start = Number.isFinite(src.start_line) ? src.start_line : 1;
    const code = escapeTripleBackticks(String(block.code || ''));
    const header = `Fuente: \`${path}:${start}\``;
    return `${header}\n\`\`\`${lang}\n${code}\n\`\`\``;
  }
  return '';
}

function splitLongText(text, limit) {
  const chunks = [];
  const paras = text.split(/\n{2,}/);
  let buf = '';
  const flush = () => { if (buf.trim()) chunks.push(buf.trim()); buf = ''; };

  for (const p of paras) {
    const cand = (buf ? buf + '\n\n' : '') + p;
    if (cand.length <= limit) {
      buf = cand;
    } else {
      flush();
      const lines = p.split('\n');
      let cur = '';
      for (const ln of lines) {
        const nxt = (cur ? cur + '\n' : '') + ln;
        if (nxt.length <= limit) {
          cur = nxt;
        } else {
          if (cur.trim()) chunks.push(cur.trim());
          if (ln.length > limit) {
            // troceo duro
            for (let i = 0; i < ln.length; i += limit) {
              chunks.push(ln.slice(i, i + limit));
            }
            cur = '';
          } else {
            cur = ln;
          }
        }
      }
      if (cur.trim()) chunks.push(cur.trim());
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.length ? chunks : [text.slice(0, limit)];
}

function splitLongCodeBlock(blockMd, limit) {
  const lines = blockMd.split('\n');
  const header = (lines[0] && lines[0].startsWith('Fuente: `')) ? lines[0].trim() : '';
  let i = header ? 1 : 0;
  let fenceOpen = (i < lines.length ? lines[i] : '```');
  if (!fenceOpen.startsWith('```')) {
    // No fence donde esperábamos: tratar como texto
    return splitLongText(blockMd, limit);
  }
  const fenceLang = fenceOpen.slice(3).trim();

  // encontrar fence cierre
  let closeIdx = -1;
  for (let idx = lines.length - 1; idx >= 0; idx--) {
    if (lines[idx].trim() === '```') { closeIdx = idx; break; }
  }
  if (closeIdx <= i) return splitLongText(blockMd, limit);

  const codeStart = i + 1;
  const codeLines = lines.slice(codeStart, closeIdx);

  const headerMd = header ? (header + '\n') : '';
  const openFence = `\`\`\`${fenceLang}\n`;
  const closeFence = `\n\`\`\``;

  const pieces = [];
  let buf = headerMd + openFence;

  for (const ln of codeLines) {
    const candidate = buf + ln + '\n' + closeFence;
    if (candidate.length <= limit) {
      buf += ln + '\n';
    } else {
      if (buf.endsWith('\n')) buf = buf.slice(0, -1);
      pieces.push(buf + closeFence);
      buf = headerMd + openFence + ln + '\n';
      if ((buf + closeFence).length > limit) {
        // línea gigantesca -> corte duro dentro del fence
        const overhead = headerMd.length + openFence.length + closeFence.length + 1;
        let raw = ln;
        while ((headerMd + openFence + raw + closeFence).length > limit) {
          const take = Math.max(1, limit - overhead);
          pieces.push(headerMd + openFence + raw.slice(0, take) + closeFence);
          raw = raw.slice(take);
        }
        buf = headerMd + openFence + raw + '\n';
      }
    }
  }
  if (buf.endsWith('\n')) buf = buf.slice(0, -1);
  pieces.push(buf + closeFence);
  return pieces;
}

/**
 * Recibe el objeto JSON (schema aiko.dm.v1) y devuelve mensajes markdown (<=2000)
 */
export function jsonToDiscordMessages(doc, limit = SAFE_LIMIT) {
  if (!doc || doc.version !== 'aiko.dm.v1') {
    throw new Error('Documento JSON inválido o versión desconocida');
  }
  const title = (doc.title || '').trim();
  const intro = (doc.intro || '').trim();
  const blocks = Array.isArray(doc.blocks) ? doc.blocks : [];

  const units = [];
  if (title) units.push([`**${title}**`, false]);
  if (intro) units.push([intro, false]);

  for (const b of blocks) {
    const md = renderBlockToMarkdown(b);
    if (md && md.trim()) {
      units.push([md.trim(), b.type === 'code']);
    }
  }

  const messages = [];
  let buf = '';
  const flush = () => { if (buf.trim()) messages.push(buf.trim()); buf = ''; };

  for (const [md, isCode] of units) {
    const cand = (buf ? buf + '\n\n' : '') + md;
    if (cand.length <= limit) {
      buf = cand;
      continue;
    }
    flush();
    if (md.length <= limit) {
      buf = md;
    } else {
      const parts = isCode ? splitLongCodeBlock(md, limit) : splitLongText(md, limit);
      for (const part of parts) {
        if (part.length <= limit) {
          messages.push(part);
        } else {
          messages.push(part.slice(0, limit));
        }
      }
    }
  }
  flush();

  // de-dup simple
  const out = [];
  const seen = new Set();
  for (const m of messages) {
    const k = m.trim();
    if (k && !seen.has(k)) { seen.add(k); out.push(m); }
  }
  return out;
}
