// src/lib/formatUtils.js
import logger from "./logger.js";

const PAGE_TOKEN = process.env.AIKO_PAGE_SPLIT_TOKEN || "<PAGE_BREAK>";
const END_TOKEN  = "AIKO_END";
const MAX_LEN    = 1900;
const DEBUG      = process.env.AIKO_DEBUG === "1";

// --- Utilidades menores ---
export function chunkForDiscord(text, max = 1900) {
  const out = [];
  let s = text;
  while (s.length > max) {
    out.push(s.slice(0, max));
    s = s.slice(max);
  }
  if (s.length) out.push(s);
  return out;
}

function stripLLMPageHeadings(text) {
  const lines = text.split("\n");
  const re = /^(p[aá]gina|pagina|page)\s+\d+(?:\s*\/\s*\d+)?\s*:?/i;
  return lines.filter(l => !re.test(l.trim())).join("\n").trim();
}
function stripFrontMatterOnContinuation(text) {
  const badHeadings = [/^t[ií]tulo principal/i, /^introducci[oó]n/i, /^[ií]ndice/i];
  const lines = text.split("\n").filter(l => !badHeadings.some(rx => rx.test(l.trim())));
  return lines.join("\n").replaceAll(END_TOKEN, "").trim();
}
function stripEndToken(text) {
  return text.replaceAll(END_TOKEN, "").trim();
}

function repairUnclosedFences(text) {
  const count = (text.match(/```/g) || []).length;
  if (count % 2 !== 0) {
    if (DEBUG) logger.debug(`[fmt] fences desbalanceados (${count}), agregando cierre al final`);
    return text + "\n```";
  }
  return text;
}

function splitByTokenOutsideFences(text, token) {
  const parts = [];
  let i = 0, inside = false, buf = "";
  while (i < text.length) {
    if (text.startsWith("```", i)) {
      inside = !inside;
      buf += "```";
      i += 3;
      continue;
    }
    if (!inside && text.startsWith(token, i)) {
      parts.push(buf);
      buf = "";
      i += token.length;
      continue;
    }
    buf += text[i];
    i++;
  }
  parts.push(buf);
  return parts.map(s => s.trim()).filter(Boolean);
}

function segmentByCodeFence(text) {
  const parts = [];
  const fenceRe = /```[a-zA-Z0-9]*\n[\s\S]*?\n```/gm;
  let last = 0, m;
  while ((m = fenceRe.exec(text)) !== null) {
    if (m.index > last) {
      const pre = text.slice(last, m.index).trim();
      if (pre) parts.push({ type: "text", content: pre });
    }
    parts.push({ type: "code", content: m[0].trim() });
    last = fenceRe.lastIndex;
  }
  const tail = text.slice(last).trim();
  if (tail) parts.push({ type: "text", content: tail });
  return parts;
}

function splitTextSmart(txt, maxLen = MAX_LEN) {
  const out = [];
  const paras = txt.split(/\n{2,}/g);
  let buf = "";
  const push = () => { if (buf.trim()) { out.push(buf.trim()); buf = ""; } };
  for (const p of paras) {
    const cand = (buf ? buf + "\n\n" : "") + p;
    if (cand.length > maxLen) {
      if (buf) push();
      const lines = p.split("\n");
      let chunk = "";
      for (const ln of lines) {
        if ((chunk + ln + "\n").length > maxLen) {
          out.push(chunk);
          chunk = "";
        }
        chunk += ln + "\n";
      }
      if (chunk.trim()) out.push(chunk.trim());
    } else {
      buf = cand;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.length ? out : [txt.slice(0, maxLen)];
}

function splitLargeCodeBlock(block, maxLen = MAX_LEN) {
  const m = block.match(/^```([a-zA-Z0-9]*)\n([\s\S]*?)\n```$/);
  const lang = m ? m[1] : "";
  const code = m ? m[2] : block.replace(/^```/, "").replace(/```$/, "");
  const lines = code.split("\n");
  const header = "```" + (lang ? lang : "") + "\n";
  const footer = "\n```";
  const overhead = header.length + footer.length;

  const chunks = [];
  let buf = [];
  const push = () => { chunks.push(header + buf.join("\n") + footer); buf = []; };

  for (const ln of lines) {
    const candidate = (buf.length ? buf.join("\n") + "\n" + ln : ln);
    if (overhead + candidate.length > maxLen) {
      if (buf.length) push();
      if (overhead + ln.length > maxLen) {
        let rest = ln;
        while (overhead + rest.length > maxLen) {
          const cut = rest.slice(0, maxLen - overhead - 1);
          chunks.push(header + cut + footer);
          rest = rest.slice(maxLen - overhead - 1);
        }
        buf.push(rest);
      } else {
        buf = [ln];
      }
    } else {
      buf = buf.length ? [...buf, ln] : [ln];
    }
  }
  if (buf.length) push();
  return chunks;
}

function packUnitsToMessages(units, maxLen = MAX_LEN) {
  const out = [];
  let buf = "";
  const push = () => { if (buf.trim()) { out.push(buf.trim()); buf = ""; } };

  for (const u of units) {
    const piece = u.content;
    const extra = (buf ? "\n\n" : "");
    if ((buf + extra + piece).length <= maxLen) {
      buf = buf + extra + piece;
      continue;
    }
    push();
    if (piece.length <= maxLen) {
      buf = piece;
    } else if (u.type === "code") {
      out.push(...splitLargeCodeBlock(piece, maxLen));
    } else {
      out.push(...splitTextSmart(piece, maxLen));
    }
  }
  push();
  return out;
}

function dropRestartSections(pages, isContinuation) {
  const bad = /^(t[ií]tulo principal|introducci[oó]n|[ií]ndice)\b/i;
  return pages.filter((p, idx) => {
    if (idx === 0 && !isContinuation) return true;
    const firstLine = (p.split("\n").find(x => x.trim()) || "").trim();
    const drop = bad.test(firstLine);
    if (drop && DEBUG) logger.debug(`[fmt] drop reinicio idx=${idx} first="${firstLine}"`);
    return !drop;
  });
}

export function analyzeForDebug(stage, text) {
  const fences = (text.match(/```/g) || []).length;
  const unbalanced = (fences % 2) !== 0;
  const hasRestart = /(^|\n)(t[ií]tulo principal|introducci[oó]n|[ií]ndice)\b/i.test(text);
  const hasEnd = text.includes(END_TOKEN);
  const fuentes = (text.match(/Fuente:\s*`[^`]+`/g) || []).length;

  let inside = false, insideHits = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.startsWith("```", i)) { inside = !inside; i += 2; continue; }
    if (inside && text.startsWith(PAGE_TOKEN, i)) { insideHits++; i += PAGE_TOKEN.length - 1; }
  }

  logger.info(`[fmt] ${stage}: chars=${text.length} fences=${fences} unbalanced=${unbalanced} tokenInsideFences=${insideHits} restartHeadings=${hasRestart} hasEnd=${hasEnd} fuentes=${fuentes}`);
}

export function paginateAnswer(answer, { continuation = false } = {}) {
  if (!answer) return ["(sin contenido)"];

  const cleaned = continuation
    ? stripFrontMatterOnContinuation(answer)
    : stripLLMPageHeadings(stripEndToken(answer));

  const repaired = repairUnclosedFences(cleaned);
  if (DEBUG) analyzeForDebug(continuation ? "cont.raw" : "first.raw", repaired);

  const sections = splitByTokenOutsideFences(repaired, PAGE_TOKEN);
  const buckets = sections.length ? sections : [repaired];

  let messages = [];
  for (const sec of buckets) {
    const units = segmentByCodeFence(sec);
    const packed = packUnitsToMessages(units, MAX_LEN);
    messages.push(...packed);
  }

  messages = dropRestartSections(messages, continuation);

  // de-dup
  const unique = [];
  const seen = new Set();
  for (const m of messages) {
    const t = m.trim();
    if (t && !seen.has(t)) { seen.add(t); unique.push(m); }
  }
  return unique.length ? unique : ["(sin contenido)"];
}

export function countItemsByFuente(text) {
  const re = /Fuente:\s*`[^`]+`/g;
  const m = text.replaceAll(END_TOKEN, "").match(re);
  return m ? m.length : 0;
}

export function extractExpectedFromQuestion(q) {
  const m = q.match(/(\d{1,3})\s*(ejemplos?|items?|ítems?|fragmentos?|casos?)/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) ? n : null;
}

export function normalizeQuestionForLimit(q, expected, maxHard = 12) {
  if (!expected) return q;
  const target = Math.min(expected, maxHard);
  if (expected > maxHard) {
    return `${q}\n\nIMPORTANTE: Entrega exactamente ${target} ítems numerados (1..${target}) en esta entrega. Si hay más, menciónalo en "Notas de Aiko" para continuar.`;
  }
  return `${q}\n\nIMPORTANTE: Entrega exactamente ${target} ítems numerados (1..${target}) si hay evidencia suficiente.`;
}
