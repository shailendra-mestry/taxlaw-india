// TaxLaw India — Persistent local practitioner data (bookmarks, notes, history, highlights, calculations, settings)

const STORAGE_KEY = 'taxlaw_india_pwa_v1';

const DEFAULT_STATE = {
  bookmarks: [], // [sectionId]
  notes: {}, // { [sectionId]: { text, updatedAt } }
  history: [], // [sectionId] most recent first, max 25
  recentSearches: [], // [query] max 12
  highlights: {}, // { [sectionId]: [{ snippet, colorTag, createdAt }] }
  savedCalculations: [], // [{ id, title, toolType, summaryText, createdAt }]
  settings: {
    theme: 'LIGHT', // LIGHT | WHITE | SEPIA | DARK | VANTA | AUTO
    fontSize: 16,
    fontFamily: 'SPACE_GROTESK', // SPACE_GROTESK | PLUS_JAKARTA | INTER | APPLE_SYSTEM | LEXEND | LITERATA
    serifBody: false,
    lineSpacing: 'BALANCED', // COMPACT | BALANCED | AIRY
    narrowMeasure: true,     // 68ch editorial measure on desktop/tablets
    quietLinks: false,       // soft underline noise reduction
    focusGuide: true,        // dim surrounding clauses when focusing a clause
    collapseCallouts: false, // fold Provisos / Explanations by default
    tableCardView: true,     // stacked Card view for wide multi-column tables
    softContrast: false      // lower stark ink contrast for low-glare reading
  }
};

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const mergedSettings = { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) };
    if (!parsed.settings?.fontFamily && mergedSettings.serifBody) {
      mergedSettings.fontFamily = 'LITERATA';
    }
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      settings: mergedSettings
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function writeStore(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export const userStore = {
  getState: readStore,

  getSettings() {
    return readStore().settings;
  },

  updateSettings(patch) {
    const s = readStore();
    s.settings = { ...s.settings, ...patch };
    writeStore(s);
    return s.settings;
  },

  toggleBookmark(sectionId) {
    const s = readStore();
    const sid = Number(sectionId);
    const idx = s.bookmarks.indexOf(sid);
    if (idx >= 0) {
      s.bookmarks.splice(idx, 1);
    } else {
      s.bookmarks.unshift(sid);
    }
    writeStore(s);
    return idx < 0;
  },

  saveNote(sectionId, text) {
    const s = readStore();
    const clean = text.trim();
    if (!clean) {
      delete s.notes[String(sectionId)];
    } else {
      s.notes[String(sectionId)] = { text: clean, updatedAt: Date.now() };
    }
    writeStore(s);
  },

  recordHistory(sectionId) {
    const s = readStore();
    const sid = Number(sectionId);
    s.history = [sid, ...s.history.filter((id) => id !== sid)].slice(0, 20);
    writeStore(s);
  },

  recordSearch(query) {
    const q = query.trim();
    if (q.length < 2) return;
    const s = readStore();
    s.recentSearches = [q, ...s.recentSearches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
    writeStore(s);
  },

  clearSearches() {
    const s = readStore();
    s.recentSearches = [];
    writeStore(s);
  },

  toggleHighlight(sectionId, snippet, colorTag = 'GOLD') {
    const s = readStore();
    const key = String(sectionId);
    const list = s.highlights[key] || [];
    const idx = list.findIndex((h) => h.snippet === snippet);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push({ snippet, colorTag, createdAt: Date.now() });
    }
    if (list.length === 0) delete s.highlights[key];
    else s.highlights[key] = list;
    writeStore(s);
  },

  saveCalculation(title, toolType, summaryText) {
    const s = readStore();
    const item = {
      id: Date.now(),
      title: title.trim(),
      toolType: toolType.trim(),
      summaryText: summaryText.trim(),
      createdAt: Date.now()
    };
    s.savedCalculations = [item, ...s.savedCalculations].slice(0, 40);
    writeStore(s);
    return item;
  },

  deleteCalculation(id) {
    const s = readStore();
    s.savedCalculations = s.savedCalculations.filter((c) => c.id !== id);
    writeStore(s);
  }
};
