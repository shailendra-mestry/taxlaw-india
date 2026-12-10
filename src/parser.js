// TaxLaw India — Legal body block parser, table extractor & reference linker

const TABLE_SPLIT_RE = /(\[TABLE_JSON\]\s*[\s\S]*?\s*\[\/TABLE_JSON\]|\[TABLE\]\s*[\s\S]*?\s*\[\/TABLE\])/g;
const INLINE_SUBSECTION_SPLIT_RE = /(?<=[a-zA-Z\)"”]\.)[ \t]+(?=\(\d+[A-Za-z]?\)(?:\([a-z]{1,3}\))?\s+(?:[A-Z"“]|for\b|in\b|the\b|any\b|where\b|no\b))/g;
const SMALL_ROMAN_RE = /^(?:x{0,3}(?:ix|iv|v?i{1,3}|v|x{1,3}))$/;
const FEATURED_DEFINED_TERMS_RE = /\b(tax year|agricultural income|capital asset|assessee|dividend|virtual digital asset|business trust|charitable purpose|fair market value|specified person|demerged company|block of assets|Assessing Officer|Appellate Tribunal|previous year|advance tax)\b/gi;
const REF_RE = /\b(?:section\s+(\d+(?:-[A-Z]+|[A-Z]*)(?:\([^)]+\))?)|Schedule\s+([IVX]+)|rule\s+(\d+(?:-[A-Z]+|[A-Z]*)(?:\([^)]+\))?))\b/gi;
const PROVISO_RE = /\b(Provided\s+that|Provided\s+further\s+that|Provided\s+also\s+that|Explanation\.?—?|Illustration[s]?\.?—?)/g;
const STATUTORY_SHIFT_RE = /\b(tax year|previous year|assessment year|Competent Authority|Assessing Officer)\b/gi;

export function parseBodyBlocks(body = '') {
  const result = [];
  let lastLevel1Alpha = null;
  let inRomanSequence = false;

  function classifyLowercaseMarker(tok) {
    if (!SMALL_ROMAN_RE.test(tok)) {
      lastLevel1Alpha = tok;
      inRomanSequence = false;
      return 1;
    }
    if (tok === 'i') {
      if (lastLevel1Alpha === 'h' && !inRomanSequence) {
        lastLevel1Alpha = 'i';
        return 1;
      }
      inRomanSequence = true;
      return 2;
    }
    if (tok === 'v') {
      if (lastLevel1Alpha === 'u' && !inRomanSequence) {
        lastLevel1Alpha = 'v';
        return 1;
      }
      if (inRomanSequence) return 2;
      lastLevel1Alpha = 'v';
      return 1;
    }
    if (tok === 'x') {
      if (lastLevel1Alpha === 'w' && !inRomanSequence) {
        lastLevel1Alpha = 'x';
        return 1;
      }
      if (inRomanSequence) return 2;
      lastLevel1Alpha = 'x';
      return 1;
    }
    inRomanSequence = true;
    return 2;
  }

  function classifyCalloutKind(trimmedText) {
    if (/^Provided\s+(?:further\s+|also\s+)?that(?:\b|[—–:])/i.test(trimmedText)) return 'proviso';
    if (/^Explanation(?:\s+(?:[IVX]+|\d+[A-Za-z]*))?\s*(?:\.|—|–|:|\u2060|$)/i.test(trimmedText)) return 'explanation';
    if (/^Illustration[s]?(?:\s+\d+[A-Za-z]*)?(?:\s*(?:\.|—|–|:|\u2060)|\s+[A-Z])/i.test(trimmedText)) return 'illustration';
    return null;
  }

  function addProseChunk(chunk) {
    const normalized = chunk.replace(INLINE_SUBSECTION_SPLIT_RE, '\n\n');
    for (const rawPara of normalized.split(/\n{2,}/)) {
      const p = rawPara.trim();
      if (!p) continue;
      const calloutKind = classifyCalloutKind(p);

      const afterFn = p.replace(/^\d+[a-z]*\[/, '');
      const subMatch = p.match(/^(?:\d+[A-Za-z\-]*\.\s*)?(?:\d+[a-z]*\[)?\((\d+[A-Za-z]?)\)/);
      const clauseTag = subMatch ? `(${subMatch[1]})` : null;

      const compoundMatch = afterFn.match(/^\((\d+[A-Za-z]?)\)\(([a-z]{1,3})\)\s+([\s\S]+)$/);
      if (compoundMatch) {
        lastLevel1Alpha = compoundMatch[2];
        inRomanSequence = false;
        const subTag = `(${compoundMatch[1]})`;
        const clsTok = `(${compoundMatch[2]})`;
        result.push({
          type: 'prose',
          text: p,
          clauseTag: `${subTag}${clsTok}`,
          level: 1,
          markerPrefix: clsTok,
          bodyText: compoundMatch[3],
          subsectionLead: subTag,
          calloutKind
        });
        continue;
      }

      if (subMatch) {
        lastLevel1Alpha = null;
        inRomanSequence = false;
        result.push({
          type: 'prose',
          text: p,
          clauseTag,
          level: 0,
          markerPrefix: null,
          bodyText: p,
          subsectionLead: null,
          calloutKind
        });
        continue;
      }

      const upperMatch = afterFn.match(/^\(([A-Z]{1,3})\)\s+([\s\S]+)$/);
      if (upperMatch) {
        result.push({
          type: 'prose',
          text: p,
          clauseTag: null,
          level: 3,
          markerPrefix: `(${upperMatch[1]})`,
          bodyText: upperMatch[2],
          subsectionLead: null,
          calloutKind
        });
        continue;
      }

      const lowerMatch = afterFn.match(/^\(([a-z]{1,6})\)\s+([\s\S]+)$/);
      if (lowerMatch) {
        const tokRaw = lowerMatch[1];
        const level = classifyLowercaseMarker(tokRaw);
        result.push({
          type: 'prose',
          text: p,
          clauseTag: null,
          level,
          markerPrefix: `(${tokRaw})`,
          bodyText: lowerMatch[2],
          subsectionLead: null,
          calloutKind
        });
        continue;
      }

      result.push({
        type: 'prose',
        text: p,
        clauseTag: null,
        level: 0,
        markerPrefix: null,
        bodyText: p,
        subsectionLead: null,
        calloutKind
      });
    }
  }

  let lastEnd = 0;
  let m;
  TABLE_SPLIT_RE.lastIndex = 0;
  while ((m = TABLE_SPLIT_RE.exec(body)) !== null) {
    if (m.index > lastEnd) {
      addProseChunk(body.slice(lastEnd, m.index));
    }
    const token = m[1];
    if (token.startsWith('[TABLE_JSON]')) {
      const jsonStr = token.replace(/^\[TABLE_JSON\]/, '').replace(/\[\/TABLE_JSON\]$/, '').trim();
      try {
        const obj = JSON.parse(jsonStr);
        if (Array.isArray(obj.headers) && Array.isArray(obj.rows) && obj.headers.length && obj.rows.length) {
          result.push({ type: 'json_table', headers: obj.headers, rows: obj.rows });
        }
      } catch {
        // ignore malformed table json
      }
    } else {
      const lines = token
        .replace(/^\[TABLE\]/, '')
        .replace(/\[\/TABLE\]$/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && l !== 'TABLE' && l !== 'Table' && !/^(?:A\s+B\s+C(?:\s+D)?|\(1\)\s+\(2\)\s+\(3\))$/.test(l));
      if (lines.length) {
        result.push({ type: 'plain_table', lines });
      }
    }
    lastEnd = m.index + m[0].length;
  }
  if (lastEnd < body.length) {
    addProseChunk(body.slice(lastEnd));
  }
  return result;
}

export function extractSectionAnchors(blocks) {
  const anchors = [];
  let tableIdx = 0;
  blocks.forEach((blk, idx) => {
    if (blk.type === 'json_table' || blk.type === 'plain_table') {
      tableIdx += 1;
      anchors.push({ label: `Table ${tableIdx}`, blockIndex: idx });
    } else if (blk.type === 'prose') {
      const t = blk.text.trim();
      let label = null;
      if (blk.clauseTag) label = blk.clauseTag;
      else if (/^Provided further/i.test(t) || /^Provided that/i.test(t)) label = 'Proviso';
      else if (/^Explanation/i.test(t)) label = 'Explanation';
      if (label && (label.startsWith('(') || !anchors.some((a) => a.label === label))) {
        anchors.push({ label, blockIndex: idx });
      }
    }
  });
  return anchors;
}

export function findBlockIndexForClause(blocks, clauseToken) {
  if (!clauseToken) return -1;
  const escaped = clauseToken.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^(?:\\d+[A-Za-z\\-]*\\.\\s*)?(?:\\d+[a-z]*\\[)?${escaped}(?:\\(|\\s|$)`);
  return blocks.findIndex((blk) => blk.type === 'prose' && re.test(blk.text.trim()));
}

export function formatBodyForPlainExport(body = '') {
  return parseBodyBlocks(body).map((blk) => {
    if (blk.type === 'prose') return blk.text;
    if (blk.type === 'plain_table') return blk.lines.join('\n');
    const hdr = blk.headers.join(' | ');
    const rows = blk.rows.map((r) => r.join(' | ')).join('\n');
    return `${hdr}\n${rows}`;
  }).join('\n\n');
}

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderAnnotatedProseHtml(raw = '', {
  findQuery = '',
  definedTerms = null,
  highlightShifts = false,
  enableLinks = true
} = {}) {
  const spans = [];

  if (enableLinks) {
    REF_RE.lastIndex = 0;
    let m;
    while ((m = REF_RE.exec(raw)) !== null) {
      const target = m[1] || (m[2] ? `Schedule ${m[2]}` : (m[3] ? `Rule ${m[3]}` : null));
      if (target) {
        spans.push({ start: m.index, end: m.index + m[0].length, kind: 'ref', target });
      }
    }
  }

  if (definedTerms && definedTerms.size > 0) {
    FEATURED_DEFINED_TERMS_RE.lastIndex = 0;
    let m;
    while ((m = FEATURED_DEFINED_TERMS_RE.exec(raw)) !== null) {
      const key = m[0].toLowerCase();
      const s = m.index;
      const e = s + m[0].length;
      const overlaps = spans.some((r) => s < r.end && e > r.start);
      if (!overlaps && definedTerms.has(key)) {
        spans.push({ start: s, end: e, kind: 'def', target: key });
      }
    }
  }

  PROVISO_RE.lastIndex = 0;
  let pm;
  while ((pm = PROVISO_RE.exec(raw)) !== null) {
    const s = pm.index;
    const e = s + pm[0].length;
    if (!spans.some((r) => s < r.end && e > r.start)) {
      spans.push({ start: s, end: e, kind: 'proviso' });
    }
  }

  if (highlightShifts) {
    STATUTORY_SHIFT_RE.lastIndex = 0;
    let sm;
    while ((sm = STATUTORY_SHIFT_RE.exec(raw)) !== null) {
      const s = sm.index;
      const e = s + sm[0].length;
      if (!spans.some((r) => s < r.end && e > r.start)) {
        spans.push({ start: s, end: e, kind: 'shift' });
      }
    }
  }

  const q = findQuery.trim();
  if (q.length >= 2) {
    const lowRaw = raw.toLowerCase();
    const lowQ = q.toLowerCase();
    let idx = lowRaw.indexOf(lowQ);
    while (idx >= 0) {
      const e = idx + q.length;
      // Find highlights take precedence over passive styles
      if (!spans.some((r) => idx < r.end && e > r.start && (r.kind === 'ref' || r.kind === 'def'))) {
        spans.push({ start: idx, end: e, kind: 'find' });
      }
      idx = lowRaw.indexOf(lowQ, e);
    }
  }

  spans.sort((a, b) => a.start - b.start);

  // Merge safely avoiding overlaps
  const nonOverlapping = [];
  let cursorPos = 0;
  for (const sp of spans) {
    if (sp.start >= cursorPos) {
      nonOverlapping.push(sp);
      cursorPos = sp.end;
    }
  }

  let html = '';
  let pos = 0;
  for (const sp of nonOverlapping) {
    if (sp.start > pos) {
      html += styleLeadingMarkers(escapeHtml(raw.slice(pos, sp.start)), pos === 0);
    }
    const seg = escapeHtml(raw.slice(sp.start, sp.end));
    if (sp.kind === 'ref') {
      html += `<button type="button" class="inline-ref" data-ref="${escapeHtml(sp.target)}">${seg}</button>`;
    } else if (sp.kind === 'def') {
      html += `<button type="button" class="inline-def" data-def="${escapeHtml(sp.target)}">${seg}</button>`;
    } else if (sp.kind === 'proviso') {
      html += `<em class="proviso-lead">${seg}</em>`;
    } else if (sp.kind === 'shift') {
      html += `<mark class="shift-highlight">${seg}</mark>`;
    } else if (sp.kind === 'find') {
      html += `<mark class="find-highlight">${seg}</mark>`;
    }
    pos = sp.end;
  }
  if (pos < raw.length) {
    html += styleLeadingMarkers(escapeHtml(raw.slice(pos)), pos === 0);
  }
  return html;
}

function styleLeadingMarkers(chunk, isAtStart) {
  let out = chunk;
  if (isAtStart) {
    out = out.replace(
      /^(\d+[A-Za-z\-]*\.\s*)?(\d{1,3}[a-z]{0,2}\[)?((?:\((?:\d+[A-Za-z\-]*|[ivxlcdm]{1,6}|[a-z]{1,3}|[A-Z]{1,3})\)\s*)+)/,
      (full, secPart, amendPart, chain) => {
        const secHtml = secPart ? `<span class="sec-num-lead">${secPart}</span>` : '';
        const chainHtml = chain.replace(/\(([^)]+)\)/g, '<span class="clause-tag">($1)</span>');
        return `${secHtml}${amendPart || ''}${chainHtml}`;
      }
    );
  }
  return formatAmendmentMarkup(out);
}

/**
 * Formats bare-Act inline footnote/amendment openers (e.g. `86[2%]`, `88a[...]` or `[...]`)
 * as subdued superscript numerals with softened brackets without altering the statutory words.
 */
export function formatAmendmentMarkup(chunk) {
  return chunk.replace(/(^|[^A-Za-z0-9])(\d{1,3}[a-z]{0,2})\[|\[|\]/g, (m, prefix, num) => {
    if (num !== undefined) {
      return `${prefix}<sup class="amend-sup">${num}</sup><span class="amend-br">[</span>`;
    }
    if (m === '[') return '<span class="amend-br">[</span>';
    return '<span class="amend-br">]</span>';
  });
}
