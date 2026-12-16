// TaxLaw India — Client-side SQLite WASM corpus database adapter (powered by exact taxlaw.db)

export class LawDatabase {
  constructor(sqliteDb) {
    this.db = sqliteDb;
    this._sec2Defs = null;
  }

  _all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      if (params.length) stmt.bind(params);
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  _one(sql, params = []) {
    return this._all(sql, params)[0] || null;
  }

  getDocuments() {
    return this._all(`
      SELECT id, title, short_title AS shortTitle, subtitle, source_url AS sourceUrl,
             effective_date AS effectiveDate, section_count AS sectionCount, chapter_count AS chapterCount
      FROM documents
      ORDER BY CASE id
        WHEN 'act_2025' THEN 1
        WHEN 'rules_2026' THEN 2
        WHEN 'act_1961' THEN 3
        WHEN 'rules_1962' THEN 4
        ELSE 5 END
    `);
  }

  getChapters(docId) {
    return this._all(`
      SELECT id, doc_id AS docId, sort_order AS sortOrder, chapter_number AS chapterNumber,
             title, section_range AS sectionRange, section_count AS sectionCount
      FROM chapters
      WHERE doc_id = ?
      ORDER BY sort_order ASC
    `, [docId]);
  }

  getSectionsByChapter(chapterId) {
    return this._all(`
      SELECT id, doc_id AS docId, chapter_id AS chapterId, sort_order AS sortOrder,
             item_type AS itemType, number, title, chapter_label AS chapterLabel
      FROM sections
      WHERE chapter_id = ?
      ORDER BY sort_order ASC
    `, [Number(chapterId)]);
  }

  getSectionsForDocument(docId) {
    return this._all(`
      SELECT id, doc_id AS docId, chapter_id AS chapterId, sort_order AS sortOrder,
             item_type AS itemType, number, title, chapter_label AS chapterLabel
      FROM sections
      WHERE doc_id = ?
      ORDER BY sort_order ASC
    `, [docId]);
  }

  getSummariesByIds(ids) {
    const clean = [...new Set(ids.map(Number).filter((x) => x > 0))];
    if (!clean.length) return [];
    const placeholders = clean.map(() => '?').join(',');
    const rows = this._all(`
      SELECT id, doc_id AS docId, chapter_id AS chapterId, sort_order AS sortOrder,
             item_type AS itemType, number, title, chapter_label AS chapterLabel
      FROM sections
      WHERE id IN (${placeholders})
    `, clean);
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.map((id) => byId.get(Number(id))).filter(Boolean);
  }

  getSectionById(sectionId) {
    const r = this._one(`
      SELECT id, doc_id AS docId, chapter_id AS chapterId, sort_order AS sortOrder,
             item_type AS itemType, number, title, chapter_label AS chapterLabel,
             body, footnotes, keywords, cross_refs AS crossRefsRaw
      FROM sections
      WHERE id = ?
      LIMIT 1
    `, [Number(sectionId)]);
    if (!r) return null;
    r.crossRefs = (r.crossRefsRaw || '').split(',').map((s) => s.trim()).filter(Boolean);
    return r;
  }

  findSectionByNumber(docId, number) {
    const clean = String(number || '').trim();
    if (!clean) return null;
    const cleanNoHyphen = clean.replace(/-/g, '');
    const row = this._one(`
      SELECT id FROM sections
      WHERE doc_id = ?
        AND (LOWER(number) = LOWER(?) OR REPLACE(LOWER(number), '-', '') = LOWER(?))
      ORDER BY CASE WHEN LOWER(number) = LOWER(?) THEN 0 ELSE 1 END
      LIMIT 1
    `, [docId, clean, cleanNoHyphen, clean]);
    return row ? this.getSectionById(row.id) : null;
  }

  resolveReference(currentDocId, referenceToken) {
    const trimmed = String(referenceToken || '').trim();
    const clauseMatch = trimmed.match(/(\([^)]+\))$/);
    const clausePart = clauseMatch ? clauseMatch[1] : null;
    const baseToken = clausePart ? trimmed.slice(0, trimmed.length - clausePart.length).trim() : trimmed;

    let targetDoc = currentDocId || 'act_2025';
    let targetNum = baseToken;

    if (/^Rule\s+/i.test(baseToken)) {
      targetNum = baseToken.replace(/^Rule\s+/i, '').trim();
      targetDoc = (currentDocId === 'act_1961' || currentDocId === 'rules_1962') ? 'rules_1962' : 'rules_2026';
    } else if (/^Appendix\s+/i.test(baseToken)) {
      targetNum = baseToken;
      targetDoc = (currentDocId === 'act_1961' || currentDocId === 'rules_1962') ? 'rules_1962' : 'rules_2026';
    } else if (/^Schedule\s+/i.test(baseToken)) {
      targetNum = baseToken;
      targetDoc = (currentDocId === 'act_1961' || currentDocId === 'rules_1962') ? 'act_1961' : 'act_2025';
    } else {
      if (currentDocId === 'rules_2026') targetDoc = 'act_2025';
      else if (currentDocId === 'rules_1962') targetDoc = 'act_1961';
    }

    const section = this.findSectionByNumber(targetDoc, targetNum)
      || (targetDoc !== 'act_2025' ? this.findSectionByNumber('act_2025', targetNum) : null);
    if (!section) return null;

    return { section, targetClause: clausePart };
  }

  getAdjacentSectionIds(docId, sortOrder) {
    const prev = this._one(
      'SELECT id FROM sections WHERE doc_id = ? AND sort_order < ? ORDER BY sort_order DESC LIMIT 1',
      [docId, Number(sortOrder)]
    );
    const next = this._one(
      'SELECT id FROM sections WHERE doc_id = ? AND sort_order > ? ORDER BY sort_order ASC LIMIT 1',
      [docId, Number(sortOrder)]
    );
    return { prevId: prev?.id ?? null, nextId: next?.id ?? null };
  }

  getRelatedProvisions(sectionId) {
    return this._all(`
      SELECT s.id AS sectionId, s.doc_id AS docId, d.short_title AS docShortTitle,
             s.item_type AS itemType, s.number, s.title, r.relation_tag AS relationTag
      FROM related_links r
      JOIN sections s ON s.id = r.target_section_id
      JOIN documents d ON d.id = s.doc_id
      WHERE r.source_section_id = ?
      ORDER BY CASE r.relation_tag
        WHEN 'Equivalent 1961 Act' THEN 1
        WHEN 'Equivalent 2025 Act' THEN 1
        WHEN '1962 Rule Equivalent' THEN 1
        WHEN '2026 Rule Equivalent' THEN 1
        WHEN 'Implements Section' THEN 2
        WHEN 'Related Rule' THEN 3
        ELSE 4 END, s.sort_order ASC
      LIMIT 25
    `, [Number(sectionId)]);
  }

  getRelatedFormsForSection(sectionNumber) {
    const clean = String(sectionNumber || '').trim();
    if (!clean) return [];
    return this._all(`
      SELECT id, form_number AS formNumber, title, section_ref AS sectionRef,
             category, rule_ref AS ruleRef, rule_id AS ruleId
      FROM tax_forms
      WHERE section_ref LIKE ? OR section_ref LIKE ?
      ORDER BY id ASC
      LIMIT 15
    `, [`%s. ${clean}%`, `%section ${clean}%`]);
  }

  getSectionMappings(query = '') {
    const trimmed = String(query || '').trim();
    if (!trimmed) {
      return this._all(`
        SELECT id, sec_2025_number AS sec2025Number, sec_2025_title AS sec2025Title,
               sec_1961_number AS sec1961Number, sec_1961_title AS sec1961Title,
               topic, notes, sec_2025_id AS sec2025Id, sec_1961_id AS sec1961Id
        FROM section_mappings
        ORDER BY id ASC
      `);
    }
    const like = `%${trimmed}%`;
    return this._all(`
      SELECT id, sec_2025_number AS sec2025Number, sec_2025_title AS sec2025Title,
             sec_1961_number AS sec1961Number, sec_1961_title AS sec1961Title,
             topic, notes, sec_2025_id AS sec2025Id, sec_1961_id AS sec1961Id
      FROM section_mappings
      WHERE sec_2025_number LIKE ? OR sec_1961_number LIKE ?
         OR sec_2025_title LIKE ? OR sec_1961_title LIKE ?
         OR topic LIKE ? OR notes LIKE ?
      ORDER BY CASE
        WHEN LOWER(sec_1961_number) = LOWER(?) OR LOWER(sec_2025_number) = LOWER(?) THEN 0
        ELSE 1 END, id ASC
    `, [like, like, like, like, like, like, trimmed, trimmed]);
  }

  getTaxForms(query = '', category = 'All') {
    const clauses = [];
    const args = [];
    if (category && category !== 'All') {
      clauses.push('category = ?');
      args.push(category);
    }
    const q = String(query || '').trim();
    if (q) {
      clauses.push('(form_number LIKE ? OR title LIKE ? OR section_ref LIKE ?)');
      const like = `%${q}%`;
      args.push(like, like, like);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    return this._all(`
      SELECT id, form_number AS formNumber, title, section_ref AS sectionRef,
             category, rule_ref AS ruleRef, rule_id AS ruleId
      FROM tax_forms ${where}
      ORDER BY id ASC
    `, args);
  }

  getTaxCalendar(category = 'All') {
    const where = (!category || category === 'All') ? '' : 'WHERE category = ?';
    const args = (!category || category === 'All') ? [] : [category];
    return this._all(`
      SELECT id, due_date AS dueDate, month_group AS monthGroup, category,
             title, description, section_ref AS sectionRef
      FROM tax_calendar ${where}
      ORDER BY id ASC
    `, args);
  }

  extractClauseSnippet(body, clauseToken) {
    const escaped = clauseToken.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\n)\\s*(?:\\d+[A-Za-z\\-]*\\.\\s*)?${escaped}[^\\n]*`, 'm');
    const m = body.match(re);
    if (!m) return body.replace(/\s+/g, ' ').slice(0, 220);
    return m[0].replace(/\s+/g, ' ').trim().slice(0, 220);
  }

  searchSections(query, docFilter = 'all', limit = 80) {
    const trimmed = String(query || '').trim();
    if (!trimmed) return [];

    const results = new Map();
    const stripped = trimmed.replace(/^(section|sec\.?|s\.?|rule|r\.?)\s+/i, '').trim();
    const clauseMatch = stripped.match(/^(\d+(?:-[A-Za-z]+|[A-Za-z]*))((?:\([^)]+\))+)$/);
    const normalizedNum = clauseMatch ? clauseMatch[1] : stripped;
    const targetClause = clauseMatch ? (clauseMatch[2].match(/\([^)]+\)/)?.[0] || null) : null;
    const normalizedNoHyphen = normalizedNum.replace(/-/g, '');

    const numArgs = [];
    let filterSql = '';
    if (docFilter === 'schedules') {
      filterSql = "AND s.item_type IN ('schedule', 'appendix')";
    } else if (docFilter && docFilter !== 'all') {
      filterSql = 'AND s.doc_id = ?';
      numArgs.push(docFilter);
    }
    numArgs.push(normalizedNum, `${normalizedNum}%`, normalizedNoHyphen, `${normalizedNoHyphen}%`, normalizedNum, normalizedNoHyphen);

    const selectBodyExpr = targetClause ? 's.body' : 'SUBSTR(s.body, 1, 220)';
    const numRows = this._all(`
      SELECT s.id, s.doc_id AS docId, d.short_title AS docShortTitle, s.item_type AS itemType,
             s.number, s.title, s.chapter_label AS chapterLabel, ${selectBodyExpr} AS rawBody
      FROM sections s
      JOIN documents d ON d.id = s.doc_id
      WHERE 1=1 ${filterSql}
        AND (
          LOWER(s.number) = LOWER(?) OR LOWER(s.number) LIKE LOWER(?)
          OR REPLACE(LOWER(s.number), '-', '') = LOWER(?)
          OR REPLACE(LOWER(s.number), '-', '') LIKE LOWER(?)
        )
      ORDER BY CASE
        WHEN LOWER(s.number) = LOWER(?) THEN 0
        WHEN REPLACE(LOWER(s.number), '-', '') = LOWER(?) THEN 1
        ELSE 2 END,
        CASE s.doc_id WHEN 'act_2025' THEN 1 WHEN 'rules_2026' THEN 2 WHEN 'act_1961' THEN 3 ELSE 4 END,
        s.sort_order ASC
      LIMIT 25
    `, numArgs);

    for (const r of numRows) {
      results.set(r.id, {
        ...r,
        snippet: targetClause ? this.extractClauseSnippet(r.rawBody, targetClause) : r.rawBody.replace(/\n/g, ' ').trim(),
        targetClause
      });
    }

    const tokens = trimmed.replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/).filter((t) => t.length >= 2);
    if (tokens.length > 0) {
      const ftsQuery = tokens.map((t) => `${t}*`).join(' AND ');
      const ftsArgs = [ftsQuery];
      let ftsFilter = '';
      if (docFilter === 'schedules') ftsFilter = "AND s.item_type IN ('schedule', 'appendix')";
      else if (docFilter && docFilter !== 'all') {
        ftsFilter = 'AND s.doc_id = ?';
        ftsArgs.push(docFilter);
      }
      ftsArgs.push(limit);

      try {
        const ftsRows = this._all(`
          SELECT s.id, s.doc_id AS docId, d.short_title AS docShortTitle, s.item_type AS itemType,
                 s.number, s.title, s.chapter_label AS chapterLabel,
                 snippet(sections_fts, '<b>', '</b>', '…', -1, 24) AS snippet
          FROM sections_fts
          JOIN sections s ON s.id = sections_fts.docid
          JOIN documents d ON d.id = s.doc_id
          WHERE sections_fts MATCH ? ${ftsFilter}
          LIMIT ?
        `, ftsArgs);
        for (const r of ftsRows) {
          if (!results.has(r.id)) {
            results.set(r.id, { ...r, snippet: (r.snippet || '').replace(/\n/g, ' ').trim(), targetClause: null });
          }
        }
      } catch {
        const like = `%${trimmed}%`;
        const likeArgs = [like, like];
        let likeFilter = '';
        if (docFilter === 'schedules') likeFilter = "AND s.item_type IN ('schedule', 'appendix')";
        else if (docFilter && docFilter !== 'all') {
          likeFilter = 'AND s.doc_id = ?';
          likeArgs.push(docFilter);
        }
        likeArgs.push(limit);
        const likeRows = this._all(`
          SELECT s.id, s.doc_id AS docId, d.short_title AS docShortTitle, s.item_type AS itemType,
                 s.number, s.title, s.chapter_label AS chapterLabel,
                 SUBSTR(s.body, 1, 180) AS snippet
          FROM sections s
          JOIN documents d ON d.id = s.doc_id
          WHERE (s.title LIKE ? OR s.body LIKE ?) ${likeFilter}
          LIMIT ?
        `, likeArgs);
        for (const r of likeRows) {
          if (!results.has(r.id)) {
            results.set(r.id, { ...r, snippet: (r.snippet || '').replace(/\n/g, ' ').trim(), targetClause: null });
          }
        }
      }
    }

    return [...results.values()].slice(0, limit);
  }

  getSec2DefinitionsMap() {
    if (this._sec2Defs) return this._sec2Defs;
    const map = new Map();
    const sec2 = this.findSectionByNumber('act_2025', '2');
    if (sec2) {
      const re = /\((\d+[A-Za-z]?)\)\s+"([^"]+)"\s+/g;
      const matches = [...sec2.body.matchAll(re)];
      for (let i = 0; i < matches.length; i++) {
        const m = matches[i];
        const clauseNumber = m[1];
        const term = m[2].trim();
        if (term.length < 7) continue;
        const endIdx = i + 1 < matches.length ? matches[i + 1].index : sec2.body.length;
        const rawSnippet = sec2.body.slice(m.index, Math.min(endIdx, m.index + 420)).replace(/\s+/g, ' ').trim();
        map.set(term.toLowerCase(), {
          term,
          clauseNumber,
          snippet: rawSnippet.length >= 415 ? `${rawSnippet}…` : rawSnippet
        });
      }
    }
    const sec3 = this.findSectionByNumber('act_2025', '3');
    if (sec3) {
      const clean = sec3.body.replace(/\s+/g, ' ').trim().slice(0, 360);
      map.set('tax year', {
        term: 'tax year',
        clauseNumber: 'Sec 3',
        snippet: clean.length >= 355 ? `${clean}…` : clean
      });
    }
    this._sec2Defs = map;
    return map;
  }
}

export async function sha256HexBuffer(arrayBuffer) {
  if (!window.crypto?.subtle) return '';
  const hashBuf = await window.crypto.subtle.digest('SHA-256', arrayBuffer);
  return [...new Uint8Array(hashBuf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function openBrowserDatabase({ onProgress } = {}) {
  const initSqlJs = window.initSqlJs;
  if (!initSqlJs) throw new Error('SQL.js runtime failed to load');
  onProgress?.('Starting SQLite WASM…');
  const SQL = await initSqlJs({
    locateFile: (file) => `./vendor/${file}`
  });
  onProgress?.('Loading offline Act 2025 & Rules 2026 corpus (11 MB)…');
  const resp = await fetch('./assets/taxlaw.db');
  if (!resp.ok) throw new Error(`Failed to load corpus (${resp.status})`);
  const buf = await resp.arrayBuffer();
  const sha256 = await sha256HexBuffer(buf);
  onProgress?.('Indexing statutory definitions…');
  const db = new LawDatabase(new SQL.Database(new Uint8Array(buf)));
  db.loadedSha256 = sha256;
  db.getSec2DefinitionsMap();
  return db;
}
