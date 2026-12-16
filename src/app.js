import { openBrowserDatabase, sha256HexBuffer } from './db.js';
import { computeWordDiff, formatClientAdvisoryBrief, formatInrShorthand } from './engines.js';
import { ICONS } from './icons.js';
import {
  animateHeroOdometer,
  attachActiveClauseTracker,
  attachClauseScrubber,
  attachHorizontalEdgeFades,
  attachReaderProgressBar,
  attachSheetDragToDismiss,
  formatIndianDigits,
  setupSlidingPill
} from './motion.js';

const TAB_ORDER = ['home', 'browse', 'search', 'tools', 'saved'];
import {
  escapeHtml,
  extractSectionAnchors,
  findBlockIndexForClause,
  formatBodyForPlainExport,
  parseBodyBlocks,
  renderAnnotatedProseHtml
} from './parser.js';
import { userStore } from './storage.js';
import { buildLiveTicketAndResults, createInitialToolsState, renderToolsScreen } from './tools_ui.js';

const THEME_META_COLOR = {
  LIGHT: '#F6F3EC',
  WHITE: '#F8F9FA',
  SEPIA: '#F3EBDA',
  DARK: '#0B0C0E',
  VANTA: '#000000'
};

const QUICK_TOPICS = [
  { label: '§ 202 · New Regime', docId: 'act_2025', ref: '202' },
  { label: '§ 393 · TDS Table', docId: 'act_2025', ref: '393' },
  { label: '§ 2 · Definitions', docId: 'act_2025', ref: '2' },
  { label: '§ 156 · Rebate', docId: 'act_2025', ref: '156' },
  { label: 'Schedule I', docId: 'act_2025', ref: 'Schedule I' },
  { label: 'Rule 15 · Perks', docId: 'rules_2026', ref: 'Rule 15' }
];

const ACT_RULE_PRESETS = [
  { label: '§ 17 ↔ Rule 15 · Perquisites', actSec: '17', ruleNum: '15' },
  { label: '§ 19 ↔ Rule 20 · VRS', actSec: '19', ruleNum: '20' },
  { label: '§ 63 ↔ Rule 47 · Tax Audit', actSec: '63', ruleNum: '47' },
  { label: '§ 358 ↔ Rule 191 · Appeals', actSec: '358', ruleNum: '191' },
  { label: '§ 393 ↔ Rule 209 · TDS Cert', actSec: '393', ruleNum: '209' }
];

const state = {
  db: null,
  tab: 'home', // home | browse | search | tools | saved
  pendingTransition: 'none', // push | pop | tab-next | tab-prev | fade | none
  readerStack: [], // [sectionId]
  readerBadges: {}, // { [id]: badge }
  activeSection: null,
  pendingScrollClause: null,
  selectedBlockIdx: null,
  showFindBar: false,
  readerFindQuery: '',
  activeDef: null,
  showNoteModal: false,
  showSettingsModal: false,

  compareOpen: false,
  compareMode: 0, // 0 Split | 1 Redline | 2 Act<->Rule
  compareLeft: null,
  compareRight: null,
  compareHighlightShifts: true,
  comparePresetIdx: 0,
  comparePickerSide: null, // 'left' | 'right' | null

  browseDocId: 'act_2025',
  expandedChapterId: null,

  searchQuery: '',
  searchFilter: 'all',

  savedTab: 0, // 0 Bookmarks | 1 Notes | 2 Highlights | 3 Calculations
  tools: createInitialToolsState(),

  offlineCached: false,
  showIosInstallHint: false,
  otaReadyVersion: null,
  lastTapOrigin: null,
  calloutToggles: {},
  tableModes: {}
};

const appEl = document.getElementById('app');
const toastEl = document.getElementById('toast');
let toastTimer = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

const READING_FONTS = [
  { id: 'SPACE_GROTESK', name: 'Space Grotesk', sub: 'Geometric Default', css: "'Space Grotesk', -apple-system, sans-serif" },
  { id: 'PLUS_JAKARTA', name: 'Plus Jakarta', sub: 'Google-Style Sans', css: "'Plus Jakarta Sans', -apple-system, sans-serif" },
  { id: 'INTER', name: 'Inter', sub: 'Screen Precision', css: "'Inter', -apple-system, sans-serif" },
  { id: 'APPLE_SYSTEM', name: 'Apple / System', sub: 'SF Pro · Native Sans', css: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif" },
  { id: 'LEXEND', name: 'Lexend', sub: 'Low-Fatigue Reading', css: "'Lexend', -apple-system, sans-serif" },
  { id: 'LITERATA', name: 'Literata Serif', sub: 'Book & Statute Serif', css: "'Literata', Georgia, serif" }
];

const LINE_SPACING_VALUES = { COMPACT: '1.42', BALANCED: '1.58', AIRY: '1.75' };
const SYSTEM_DARK_MQ = window.matchMedia?.('(prefers-color-scheme: dark)');
if (SYSTEM_DARK_MQ?.addEventListener) {
  SYSTEM_DARK_MQ.addEventListener('change', () => {
    if (userStore.getSettings().theme === 'AUTO') applyThemeAndFontSettings();
  });
}

function applyThemeAndFontSettings() {
  const s = userStore.getSettings();
  const resolvedTheme = s.theme === 'AUTO'
    ? (SYSTEM_DARK_MQ?.matches ? 'DARK' : 'LIGHT')
    : (s.theme || 'LIGHT');
  document.documentElement.setAttribute('data-theme', resolvedTheme);
  document.documentElement.setAttribute('data-soft-contrast', s.softContrast ? '1' : '0');
  const resolvedFont = s.fontFamily || (s.serifBody ? 'LITERATA' : 'SPACE_GROTESK');
  document.documentElement.setAttribute('data-font', resolvedFont);
  document.documentElement.style.setProperty('--reader-font-size', `${s.fontSize || 16}px`);
  document.documentElement.style.setProperty('--reader-line-height', LINE_SPACING_VALUES[s.lineSpacing] || '1.58');
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', THEME_META_COLOR[resolvedTheme] || '#F6F3EC');
}

function shortBadgeFor(sec) {
  if (!sec) return '§';
  if (sec.itemType === 'schedule' || sec.itemType === 'appendix') return sec.number;
  if (sec.itemType === 'rule') return `R.${sec.number}`;
  return `§ ${sec.number}`;
}

function openSection(sectionId, { pushToStack = true, scrollToClause = null, transition = null } = {}) {
  const sec = state.db.getSectionById(sectionId);
  if (!sec) {
    showToast('Provision not found in offline corpus');
    return;
  }
  state.pendingTransition = transition || (pushToStack ? 'push' : 'fade');
  state.compareOpen = false;
  state.activeSection = sec;
  state.pendingScrollClause = scrollToClause;
  state.selectedBlockIdx = null;
  state.activeDef = null;
  state.showFindBar = false;
  state.readerFindQuery = '';
  state.readerBadges[sec.id] = shortBadgeFor(sec);

  if (pushToStack) {
    if (state.readerStack[state.readerStack.length - 1] !== sec.id) {
      state.readerStack.push(sec.id);
    }
  } else if (state.readerStack.length) {
    state.readerStack[state.readerStack.length - 1] = sec.id;
  } else {
    state.readerStack.push(sec.id);
  }
  userStore.recordHistory(sec.id);
  render();

  requestAnimationFrame(() => {
    if (scrollToClause) {
      const blocks = parseBodyBlocks(sec.body);
      const idx = findBlockIndexForClause(blocks, scrollToClause);
      if (idx >= 0) {
        const el = document.querySelector(`[data-block-idx="${idx}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  });
}

function openReference(docId, refToken) {
  const resolved = state.db.resolveReference(docId, refToken);
  if (!resolved) {
    showToast(`Reference "${refToken}" not found`);
    return;
  }
  openSection(resolved.section.id, { pushToStack: true, scrollToClause: resolved.targetClause });
}

function goHome() {
  state.pendingTransition = (state.activeSection || state.compareOpen) ? 'pop' : (state.tab !== 'home' ? 'tab-prev' : 'none');
  state.compareOpen = false;
  state.activeSection = null;
  state.readerStack = [];
  state.activeDef = null;
  state.tab = 'home';
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

// ---------------- Renderers ----------------

function renderHome() {
  const db = state.db;
  const docs = db.getDocuments();
  const store = userStore.getState();
  const recent = db.getSummariesByIds(store.history.slice(0, 6));

  const iosBanner = state.showIosInstallHint ? `
    <div class="ios-banner">
      <div><strong>Install on iPhone / iPad:</strong> Tap Safari <strong>Share</strong> → <strong>Add to Home Screen</strong> to use 100% offline.</div>
      <button type="button" class="icon-btn" style="width:30px;height:30px;border-radius:9px;" data-action="dismiss-ios-hint">${ICONS.close}</button>
    </div>
  ` : '';

  const recentHtml = recent.length ? `
    <div class="section-label">Recently Opened</div>
    <div class="card">
      ${recent.map((s, idx) => `
        ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
        <button type="button" class="list-row" data-open-section="${s.id}">
          <div style="flex:1;min-width:0;">
            <div style="font-size:11.5px;font-weight:600;color:var(--primary);">${escapeHtml(shortBadgeFor(s))}</div>
            <div style="font-size:14.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(s.title)}</div>
          </div>
          <span>${ICONS.next}</span>
        </button>
      `).join('')}
    </div>
  ` : '';

  const otaBanner = state.otaReadyVersion ? `
    <div class="ios-banner" style="background:var(--jade-container);color:var(--jade);border-color:color-mix(in srgb,var(--jade) 30%,transparent);">
      <div><strong>Corpus v${state.otaReadyVersion} Cached Offline</strong> · Reload to switch to updated statutes.</div>
      <button type="button" class="chip-btn selected" data-action="reload-ota">Reload Now</button>
    </div>
  ` : '';

  return `
    <div class="shell">
      ${iosBanner}
      ${otaBanner}
      <div class="masthead">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span class="eyebrow">FINANCE ACT 2026 · OFFLINE CORPUS</span>
          <span class="pill-badge ${state.offlineCached ? 'jade' : ''}">
            ${state.offlineCached ? ICONS.offline : ''} ${state.offlineCached ? 'Offline Ready' : 'SQLite Loaded'}
          </span>
        </div>
        <div class="screen-title-row">
          <h1 class="screen-title">TaxLaw</h1>
          <div class="header-actions">
            <button type="button" class="icon-btn" data-action="open-compare-home" title="Compare Acts & Rules">${ICONS.compare}</button>
            <button type="button" class="icon-btn" data-action="open-settings" title="Display & Theme">${ICONS.settings}</button>
          </div>
        </div>
        <button type="button" class="search-strip" data-nav="search">
          <span style="color:var(--on-surface-var);">${ICONS.search}</span>
          <span style="font-size:14.5px;color:var(--on-surface-var);">Search § 202, 2(92), Rule 15, or keywords</span>
        </button>
      </div>

      <div class="section-label">Quick Reference</div>
      <div class="h-scroll" style="margin-bottom:4px;">
        ${QUICK_TOPICS.map((q) => `
          <button type="button" class="chip-btn" data-open-ref="${q.docId}:${escapeHtml(q.ref)}">${escapeHtml(q.label)}</button>
        `).join('')}
      </div>

      <div class="section-label">Statutory Corpus</div>
      <div class="doc-grid">
        ${docs.map((d, idx) => {
          const isActiveLaw = d.id === 'act_2025' || d.id === 'rules_2026';
          const isRules = d.id.startsWith('rules');
          const wmYear = d.id === 'act_2025' ? '25' : d.id === 'rules_2026' ? '26' : d.id === 'act_1961' ? '61' : '62';
          const badgeLabel = isActiveLaw ? 'ACTIVE' : 'LEGACY';
          return `
            <button type="button" class="doc-card stagger-in ${isActiveLaw ? 'active-law' : 'legacy-law'} ${isRules ? 'doc-rules' : ''}" style="--stagger:${idx};" data-browse-doc="${escapeHtml(d.id)}">
              <div class="doc-card-head">
                <span class="doc-card-tag">${d.sectionCount} provisions · ${d.chapterCount} chapters</span>
                <span class="doc-card-badge ${isActiveLaw ? 'active' : 'legacy'}">${badgeLabel}</span>
              </div>
              <span class="doc-card-title">${escapeHtml(d.shortTitle)}</span>
              <span class="doc-card-sub">${escapeHtml(d.title)}</span>
              <span class="doc-card-wm" aria-hidden="true">${wmYear}</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="section-label">Practitioner Workbench</div>
      <div class="card">
        <button type="button" class="list-row" data-jump-tool="1">
          <div>
            <div style="font-weight:600;font-size:15px;">Tax, Cap Gains, Penalty & DTAA Calculators</div>
            <div style="font-size:12.5px;color:var(--on-surface-var);">Regimes (§ 202), Exemptions (§ 82/85/86), Penalties (§ 439/35), 10F</div>
          </div>
          <span>${ICONS.next}</span>
        </button>
        <div class="inset-divider"></div>
        <button type="button" class="list-row" data-jump-tool="2">
          <div>
            <div style="font-weight:600;font-size:15px;">Wizards & Notice Reply Packs</div>
            <div style="font-size:12.5px;color:var(--on-surface-var);">Audit § 63, Residency § 6, ITR Selector, Deadlines, Notice § 268/280/358</div>
          </div>
          <span>${ICONS.next}</span>
        </button>
        <div class="inset-divider"></div>
        <button type="button" class="list-row" data-jump-tool="0">
          <div>
            <div style="font-weight:600;font-size:15px;">1961 ↔ 2025 Section Concordance</div>
            <div style="font-size:12.5px;color:var(--on-surface-var);">Side-by-side legacy to new Income-tax Act mapping & Redline Diff</div>
          </div>
          <span>${ICONS.next}</span>
        </button>
      </div>

      ${recentHtml}
    </div>
  `;
}

function renderBrowse() {
  const db = state.db;
  const docs = db.getDocuments();
  const chapters = db.getChapters(state.browseDocId);
  if (!state.expandedChapterId && chapters.length) {
    state.expandedChapterId = chapters[0].id;
  }

  return `
    <div class="shell">
      <div class="masthead" style="margin-bottom:10px;">
        <div class="screen-title-row">
          <h1 class="screen-title">Library</h1>
          <div class="header-actions">
            <button type="button" class="icon-btn" data-action="go-home" title="Home">${ICONS.home}</button>
            <button type="button" class="icon-btn" data-action="open-settings" title="Display & Theme">${ICONS.settings}</button>
          </div>
        </div>
        <div class="h-scroll">
          ${docs.map((d) => `
            <button type="button" class="chip-btn ${state.browseDocId === d.id ? 'selected' : ''}" data-select-browse-doc="${escapeHtml(d.id)}">
              ${escapeHtml(d.shortTitle)}
            </button>
          `).join('')}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        ${chapters.map((ch) => {
          const isOpen = state.expandedChapterId === ch.id;
          const secs = isOpen ? db.getSectionsByChapter(ch.id) : [];
          return `
            <div class="card ${isOpen ? 'chapter-open' : ''}">
              <button type="button" class="list-row" data-toggle-chapter="${ch.id}">
                <div style="flex:1;min-width:0;">
                  <div style="font-size:11px;font-weight:600;color:var(--secondary);letter-spacing:0.05em;">CHAPTER ${escapeHtml(ch.chapterNumber)} · ${escapeHtml(ch.sectionRange)}</div>
                  <div style="font-size:15px;font-weight:600;margin-top:2px;">${escapeHtml(ch.title)}</div>
                  <div style="font-size:12px;color:var(--on-surface-var);margin-top:2px;">${ch.sectionCount} provisions</div>
                </div>
                <span class="browse-chevron" aria-hidden="true">${ICONS.next}</span>
              </button>
              ${isOpen ? `
                <div class="chapter-secs-wrap">
                  ${secs.map((s) => `
                    <div class="inset-divider"></div>
                    <button type="button" class="list-row" data-open-section="${s.id}">
                      <div style="flex:1;min-width:0;">
                        <span class="tnum" style="font-weight:600;color:var(--primary);margin-right:6px;">${escapeHtml(shortBadgeFor(s))}</span>
                        <span style="font-size:14px;">${escapeHtml(s.title)}</span>
                      </div>
                      <span>${ICONS.next}</span>
                    </button>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderSearchResultsOnly() {
  const q = state.searchQuery.trim();
  const store = userStore.getState();
  if (!q) {
    const rec = store.recentSearches;
    if (!rec.length) {
      const sampleQueries = ['202', '2(22)', 'Rule 15', 'Appendix I', 'capital gain'];
      return `
        <div class="card" style="padding:22px 18px;text-align:center;">
          <div style="width:40px;height:40px;margin:0 auto 10px;border-radius:12px;background:var(--primary-container);color:var(--primary);display:flex;align-items:center;justify-content:center;">${ICONS.search}</div>
          <div style="font-size:15px;font-weight:600;margin-bottom:4px;">Instant Statutory Lookup</div>
          <div style="color:var(--on-surface-var);font-size:13px;line-height:1.45;max-width:42ch;margin:0 auto 14px;">
            Search section numbers (<code>202</code>, <code>2(22)</code>, <code>Rule 15</code>) or FTS keywords across all 2,339 provisions.
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;">
            ${sampleQueries.map((sq) => `<button type="button" class="chip-btn" data-use-recent-search="${escapeHtml(sq)}">${escapeHtml(sq)}</button>`).join('')}
          </div>
        </div>
      `;
    }
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div class="section-label">Recent Searches</div>
        <button type="button" data-action="clear-searches" style="border:none;background:none;color:var(--primary);font-size:12px;font-weight:600;cursor:pointer;">Clear</button>
      </div>
      <div class="h-scroll">
        ${rec.map((r) => `<button type="button" class="chip-btn" data-use-recent-search="${escapeHtml(r)}">${escapeHtml(r)}</button>`).join('')}
      </div>
    `;
  }

  const hits = state.db.searchSections(q, state.searchFilter);
  if (!hits.length) {
    return `<div class="card" style="padding:18px;color:var(--on-surface-var);">No matching sections or rules for "${escapeHtml(q)}".</div>`;
  }

  return `
    <div class="section-label">${hits.length} results</div>
    <div class="card">
      ${hits.map((r, idx) => `
        ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
        <button type="button" class="list-row" data-open-search-hit="${r.id}:${escapeHtml(r.targetClause || '')}">
          <div style="flex:1;min-width:0;">
            <div style="font-size:11.5px;font-weight:600;color:var(--primary);">
              ${escapeHtml(r.docShortTitle)} · ${escapeHtml(shortBadgeFor(r))}${r.targetClause ? escapeHtml(r.targetClause) : ''}
            </div>
            <div style="font-size:14.5px;font-weight:600;margin-top:2px;">${escapeHtml(r.title)}</div>
            <div style="font-size:12.5px;color:var(--on-surface-var);margin-top:3px;line-height:1.4;">${r.snippet}</div>
          </div>
          <span>${ICONS.next}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function renderSearch() {
  const filters = [
    ['all', 'All Laws'],
    ['act_2025', 'Act 2025'],
    ['rules_2026', 'Rules 2026'],
    ['act_1961', 'Act 1961'],
    ['rules_1962', 'Rules 1962'],
    ['schedules', 'Schedules']
  ];
  return `
    <div class="shell">
      <div class="masthead" style="margin-bottom:10px;">
        <div class="screen-title-row">
          <h1 class="screen-title">Search</h1>
          <div class="header-actions">
            <button type="button" class="icon-btn" data-action="go-home" title="Home">${ICONS.home}</button>
            <button type="button" class="icon-btn" data-action="open-settings" title="Display & Theme">${ICONS.settings}</button>
          </div>
        </div>
        <div class="search-input-wrap">
          <span style="color:var(--on-surface-var);">${ICONS.search}</span>
          <input type="search" id="global-search-input" class="search-input" value="${escapeHtml(state.searchQuery)}"
                 placeholder="Section, Rule, e.g. 2(22) or capital asset…" autocomplete="off" />
          ${state.searchQuery ? `<button type="button" id="clear-global-search" style="border:none;background:none;cursor:pointer;color:var(--on-surface-var);">${ICONS.close}</button>` : ''}
        </div>
        <div class="h-scroll">
          ${filters.map(([id, label]) => `
            <button type="button" class="chip-btn ${state.searchFilter === id ? 'selected' : ''}" data-search-filter="${id}">${label}</button>
          `).join('')}
        </div>
      </div>
      <div id="search-results-container">${renderSearchResultsOnly()}</div>
    </div>
  `;
}

function renderSaved() {
  const db = state.db;
  const store = userStore.getState();
  const tabs = ['Bookmarks', 'Notes', 'Highlights', 'Calculations'];
  let content = '';

  if (state.savedTab === 0) {
    const secs = db.getSummariesByIds(store.bookmarks);
    content = secs.length ? `
      <div class="card">
        ${secs.map((s, idx) => `
          ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
          <div class="list-row" style="cursor:default;">
            <button type="button" data-open-section="${s.id}" style="flex:1;border:none;background:none;text-align:left;padding:0;cursor:pointer;">
              <div style="font-size:11.5px;font-weight:600;color:var(--primary);">${escapeHtml(shortBadgeFor(s))}</div>
              <div style="font-size:14.5px;font-weight:600;">${escapeHtml(s.title)}</div>
            </button>
            <button type="button" class="mini-action" data-toggle-bookmark="${s.id}">Remove</button>
          </div>
        `).join('')}
      </div>
    ` : `<div class="card" style="padding:20px;color:var(--on-surface-var);">No bookmarked sections yet. Tap the bookmark icon inside any provision.</div>`;
  } else if (state.savedTab === 1) {
    const entries = Object.entries(store.notes);
    const secs = db.getSummariesByIds(entries.map(([id]) => Number(id)));
    content = secs.length ? `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${secs.map((s) => `
          <div class="card" style="padding:14px 16px;">
            <button type="button" data-open-section="${s.id}" style="border:none;background:none;padding:0;text-align:left;cursor:pointer;width:100%;">
              <div style="font-size:11.5px;font-weight:600;color:var(--primary);">${escapeHtml(shortBadgeFor(s))} · ${escapeHtml(s.title)}</div>
              <div style="font-size:13.5px;margin-top:6px;white-space:pre-wrap;">${escapeHtml(store.notes[String(s.id)]?.text || '')}</div>
            </button>
          </div>
        `).join('')}
      </div>
    ` : `<div class="card" style="padding:20px;color:var(--on-surface-var);">No notes saved yet. Tap "Note" while reading any section.</div>`;
  } else if (state.savedTab === 2) {
    const entries = Object.entries(store.highlights);
    const secs = new Map(db.getSummariesByIds(entries.map(([id]) => Number(id))).map((s) => [String(s.id), s]));
    const flat = entries.flatMap(([id, list]) => list.map((h) => ({ sec: secs.get(id), id, h }))).filter((x) => x.sec);
    content = flat.length ? `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${flat.map(({ sec, h }) => `
          <button type="button" class="card" style="padding:14px 16px;text-align:left;cursor:pointer;" data-open-section="${sec.id}">
            <div style="font-size:11.5px;font-weight:600;color:var(--secondary);">${escapeHtml(shortBadgeFor(sec))} · ${escapeHtml(sec.title)}</div>
            <div style="font-size:13.5px;margin-top:6px;background:color-mix(in srgb, #FDF2D0 70%, transparent);color:#141518;padding:6px 8px;border-radius:8px;">
              ${escapeHtml(h.snippet.slice(0, 220))}${h.snippet.length > 220 ? '…' : ''}
            </div>
          </button>
        `).join('')}
      </div>
    ` : `<div class="card" style="padding:20px;color:var(--on-surface-var);">Tap any paragraph in Reader to highlight or copy clauses.</div>`;
  } else {
    const calcs = store.savedCalculations;
    content = calcs.length ? `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${calcs.map((c) => `
          <div class="card" style="padding:14px 16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span class="pill-badge" style="color:var(--primary);border:none;background:var(--primary-container);">${escapeHtml(c.toolType)}</span>
              <button type="button" class="mini-action" data-delete-calc="${c.id}">Delete</button>
            </div>
            <div style="font-weight:600;font-size:15px;margin-top:8px;">${escapeHtml(c.title)}</div>
            <div style="font-size:13px;color:var(--on-surface-var);margin-top:4px;">${escapeHtml(c.summaryText)}</div>
          </div>
        `).join('')}
      </div>
    ` : `<div class="card" style="padding:20px;color:var(--on-surface-var);">Tap "Save Run" on any Calculator result ticket to keep it offline.</div>`;
  }

  return `
    <div class="shell">
      <div class="masthead" style="margin-bottom:8px;">
        <div class="screen-title-row">
          <h1 class="screen-title">Saved</h1>
          <div class="header-actions">
            <button type="button" class="icon-btn" data-action="go-home" title="Home">${ICONS.home}</button>
            <button type="button" class="icon-btn" data-action="open-settings" title="Display & Theme">${ICONS.settings}</button>
          </div>
        </div>
        <div class="underline-tabs">
          ${tabs.map((t, i) => `<button type="button" class="underline-tab ${state.savedTab === i ? 'selected' : ''}" data-saved-tab="${i}">${t}</button>`).join('')}
        </div>
      </div>
      ${content}
    </div>
  `;
}

function renderSingleProseBlock(blk, idx, {
  findQuery = '',
  definedTerms = null,
  highlightShifts = false,
  highlightsSet = new Set(),
  focusedClause = null,
  selectedBlockIdx = null,
  interactive = true,
  inCalloutGroup = false,
  groupCopyIdx = null
}) {
  const isSelected = interactive && selectedBlockIdx === idx;
  const isFocused = (focusedClause && blk.clauseTag && blk.clauseTag.startsWith(focusedClause)) || isSelected;
  const isHighlighted = highlightsSet.has(blk.text);
  const htmlBody = renderAnnotatedProseHtml(blk.bodyText, {
    findQuery,
    definedTerms,
    highlightShifts,
    enableLinks: interactive
  });

  const leadBadge = blk.subsectionLead
    ? `<div class="subsection-lead-badge">Sub-section ${escapeHtml(blk.subsectionLead)}</div>`
    : '';
  const calloutBadge = (!inCalloutGroup && blk.calloutKind)
    ? `<div class="callout-badge ${blk.calloutKind}">${blk.calloutKind}</div>`
    : '';

  const contentHtml = (blk.level >= 1 && blk.markerPrefix)
    ? `<div class="legal-clause-row lvl-${blk.level}">
         <div class="clause-rail"></div>
         <div class="clause-marker">${escapeHtml(blk.markerPrefix)}</div>
         <div style="flex:1;min-width:0;">${htmlBody}</div>
       </div>`
    : `<div>${htmlBody}</div>`;

  const copyLabel = groupCopyIdx !== null
    ? `Copy ${blk.calloutKind ? blk.calloutKind.charAt(0).toUpperCase() + blk.calloutKind.slice(1) : 'Block'}`
    : `Copy ${blk.clauseTag ? escapeHtml(blk.clauseTag) : ''}`;

  const actionBar = isSelected ? `
    <div class="clause-toolbar no-print">
      <button type="button" class="mini-action" data-copy-block="${groupCopyIdx ?? idx}">${ICONS.copy} ${copyLabel}</button>
      <button type="button" class="mini-action" data-highlight-block="${idx}">${isHighlighted ? 'Unhighlight' : 'Highlight'}</button>
    </div>
  ` : '';

  const classes = [
    'legal-block',
    inCalloutGroup ? 'in-callout' : (blk.calloutKind ? `callout-${blk.calloutKind}` : ''),
    isFocused ? 'focused' : '',
    isHighlighted ? 'highlighted' : ''
  ].filter(Boolean).join(' ');

  return `
    <div class="${classes}"
         data-block-idx="${idx}" ${interactive ? `data-select-block="${idx}"` : ''}>
      ${calloutBadge}
      ${leadBadge}
      ${contentHtml}
      ${actionBar}
    </div>
  `;
}

function getCalloutGroupEndIdx(blocks, startIdx) {
  const head = blocks[startIdx];
  if (!head || head.type !== 'prose' || !head.calloutKind) return startIdx;
  let end = startIdx;
  while (end + 1 < blocks.length) {
    const nxt = blocks[end + 1];
    if (nxt.type === 'prose' && nxt.level > 0 && !nxt.calloutKind) {
      end += 1;
    } else {
      break;
    }
  }
  return end;
}

function isCalloutExpanded(sectionId, startIdx, collapseDefault) {
  const key = `${sectionId || 'static'}:${startIdx}`;
  if (key in state.calloutToggles) return state.calloutToggles[key];
  return !collapseDefault;
}

function renderJsonTableBlockHtml(blk, idx, { sectionId = null, interactive = true, tableCardView = true } = {}) {
  const supportsCards = blk.headers.length >= 3 && blk.rows.length > 0;
  const key = `${sectionId || 'static'}:${idx}`;
  const showCards = interactive && supportsCards && (key in state.tableModes ? state.tableModes[key] : tableCardView);
  const tableHtml = `
    <div class="table-scroll" ${!supportsCards || !interactive ? `data-block-idx="${idx}"` : ''}>
      <table class="legal-table">
        <thead><tr>${blk.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
        <tbody>${blk.rows.map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>
  `;
  if (!supportsCards || !interactive) return tableHtml;
  const cardsHtml = `
    <div class="table-cards-grid">
      ${blk.rows.map((r) => `
        <div class="table-row-card">
          <div class="table-row-card-title">${escapeHtml(blk.headers[0] || 'Item')}: ${escapeHtml(r[0] || '—')}</div>
          ${blk.headers.slice(1).map((h, ci) => `
            <div class="table-row-card-kv">
              <span class="table-row-card-k">${escapeHtml(h)}</span>
              <span class="table-row-card-v">${escapeHtml(r[ci + 1] || '—')}</span>
            </div>
          `).join('')}
        </div>
      `).join('')}
    </div>
  `;
  return `
    <div class="table-wrap-box" data-block-idx="${idx}">
      <div class="table-toolbar no-print">
        <span class="table-toolbar-meta">${blk.rows.length} ${blk.rows.length === 1 ? 'entry' : 'entries'} · ${blk.headers.length} cols</span>
        <div class="table-mode-pills">
          <button type="button" class="table-mode-pill ${showCards ? 'selected' : ''}" data-table-mode="${escapeHtml(key)}:cards">Cards</button>
          <button type="button" class="table-mode-pill ${!showCards ? 'selected' : ''}" data-table-mode="${escapeHtml(key)}:table">Table</button>
        </div>
      </div>
      ${showCards ? cardsHtml : tableHtml}
    </div>
  `;
}

function renderLegalBlocksHtml(blocks, opts = {}) {
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    if (blk.type === 'json_table') {
      out.push(renderJsonTableBlockHtml(blk, i, opts));
      continue;
    }
    if (blk.type === 'plain_table') {
      out.push(`
        <div class="card" style="padding:10px 12px;margin:10px 0;" data-block-idx="${i}">
          ${blk.lines.map((l, rowIdx) => `<div style="padding:4px 0;${rowIdx > 0 ? 'border-top:1px solid var(--outline);' : ''}">${escapeHtml(l)}</div>`).join('')}
        </div>
      `);
      continue;
    }

    if (blk.calloutKind) {
      const endIdx = getCalloutGroupEndIdx(blocks, i);
      const interactive = opts.interactive !== false;
      const calloutKey = `${opts.sectionId || 'static'}:${i}`;
      const expanded = !interactive || isCalloutExpanded(opts.sectionId, i, Boolean(opts.collapseCallouts));
      const clauseCount = endIdx - i + 1;
      const countLabel = clauseCount > 1 ? ` · ${clauseCount} clauses` : '';
      if (!expanded) {
        const previewRaw = (blk.bodyText || '').replace(/\s+/g, ' ').trim();
        const preview = previewRaw.length > 96 ? `${previewRaw.slice(0, 96)}…` : previewRaw;
        out.push(`
          <div class="callout-group callout-${blk.calloutKind}" data-block-idx="${i}" data-callout-end="${endIdx}">
            <div class="callout-header-row">
              <span class="callout-badge ${blk.calloutKind}">${blk.calloutKind}${countLabel}</span>
              <button type="button" class="callout-toggle-pill no-print" data-toggle-callout="${escapeHtml(calloutKey)}">Show ▾</button>
            </div>
            <div class="callout-collapsed-summary" data-toggle-callout="${escapeHtml(calloutKey)}">${escapeHtml(preview)}</div>
          </div>
        `);
        i = endIdx;
        continue;
      }
      if (endIdx > i || interactive) {
        const innerBlocks = [];
        for (let j = i; j <= endIdx; j++) {
          innerBlocks.push(renderSingleProseBlock(blocks[j], j, {
            ...opts,
            inCalloutGroup: true,
            groupCopyIdx: j === i ? i : null
          }));
        }
        out.push(`
          <div class="callout-group callout-${blk.calloutKind}" data-callout-end="${endIdx}">
            <div class="callout-header-row">
              <span class="callout-badge ${blk.calloutKind}">${blk.calloutKind}${countLabel}</span>
              ${interactive ? `<button type="button" class="callout-toggle-pill no-print" data-toggle-callout="${escapeHtml(calloutKey)}">Hide ▴</button>` : ''}
            </div>
            ${innerBlocks.join('')}
          </div>
        `);
        i = endIdx;
        continue;
      }
    }

    out.push(renderSingleProseBlock(blk, i, opts));
  }
  return out.join('');
}

function renderReader() {
  const sec = state.activeSection;
  const db = state.db;
  const settings = userStore.getSettings();
  const store = userStore.getState();
  const isBookmarked = store.bookmarks.includes(sec.id);
  const noteObj = store.notes[String(sec.id)];
  const highlightsSet = new Set((store.highlights[String(sec.id)] || []).map((h) => h.snippet));
  const adj = db.getAdjacentSectionIds(sec.docId, sec.sortOrder);
  const related = db.getRelatedProvisions(sec.id);
  const forms = db.getRelatedFormsForSection(sec.number);

  const isDefSection = sec.docId === 'act_2025' && (sec.number === '2' || sec.number === '3');
  const definedTerms = isDefSection ? new Set() : new Set(db.getSec2DefinitionsMap().keys());

  const blocks = parseBodyBlocks(sec.body);
  const anchors = extractSectionAnchors(blocks);

  const hops = state.readerStack.slice(-4);
  const breadcrumbHtml = hops.length > 1
    ? `<div class="breadcrumb-trail">
         ${hops.map((hopId, idx) => `
           ${idx > 0 ? '<span style="color:var(--on-surface-var);">›</span>' : ''}
           <button type="button" class="breadcrumb-hop ${idx === hops.length - 1 ? 'current' : ''}" data-jump-hop="${hopId}">
             ${escapeHtml(state.readerBadges[hopId] || '§')}
           </button>
         `).join('')}
       </div>`
    : `<div class="topbar-sub">${escapeHtml(sec.chapterLabel)}</div>`;

  return `
    <div class="topbar">
      <div class="topbar-inner">
        <button type="button" class="icon-btn" data-action="reader-back" title="Back">${ICONS.back}</button>
        <div class="topbar-title-wrap">
          <div class="topbar-title">${(sec.itemType === 'schedule' || sec.itemType === 'appendix') ? escapeHtml(sec.number) : sec.itemType === 'rule' ? `Rule ${escapeHtml(sec.number)}` : `Section ${escapeHtml(sec.number)}`}</div>
          ${breadcrumbHtml}
        </div>
        <button type="button" class="icon-btn ${state.showFindBar ? 'active' : ''}" data-action="toggle-find" title="Find in section">${ICONS.find}</button>
        <button type="button" class="icon-btn" data-action="open-compare-from-reader" title="Compare">${ICONS.compare}</button>
        <button type="button" class="icon-btn ${isBookmarked ? 'active' : ''}" data-toggle-bookmark="${sec.id}" title="Bookmark">${ICONS.saved}</button>
        <button type="button" class="icon-btn" data-action="open-settings" title="Display & Theme">${ICONS.typography}</button>
        <button type="button" class="icon-btn" data-action="go-home" title="Home">${ICONS.home}</button>
      </div>
      ${state.showFindBar ? `
        <div style="max-width:880px;margin:8px auto 0;">
          <div class="search-input-wrap">
            <span>${ICONS.search}</span>
            <input type="search" id="reader-find-input" class="search-input" value="${escapeHtml(state.readerFindQuery)}" placeholder="Find word in this provision…" />
          </div>
        </div>
      ` : ''}
      <div class="reader-progress-track" aria-hidden="true"><div class="reader-progress-fill" id="reader-progress-fill"></div></div>
    </div>

    <div class="shell" style="padding-top:16px;">
      <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:var(--secondary);">
        ${escapeHtml(sec.docId.replace('_', ' '))} · ${escapeHtml(sec.chapterLabel)}
      </div>
      <h1 style="margin:6px 0 12px;font-size:24px;letter-spacing:-0.02em;line-height:1.2;">${escapeHtml(sec.title)}</h1>

      ${anchors.length ? `
        <div class="h-scroll no-print" id="reader-clauses-strip" style="margin-bottom:14px;">
          <span style="font-size:11.5px;font-weight:600;color:var(--on-surface-var);">Clauses</span>
          ${anchors.map((a) => `<button type="button" class="chip-btn clause-chip" data-scroll-block="${a.blockIndex}">${escapeHtml(a.label)}</button>`).join('')}
        </div>
      ` : ''}

      <article id="reader-blocks-host" class="reader-article ${[
        settings.serifBody ? 'serif' : '',
        settings.narrowMeasure !== false ? 'narrow-measure' : '',
        settings.quietLinks ? 'quiet-links' : '',
        settings.lineSpacing === 'COMPACT' ? 'line-compact' : settings.lineSpacing === 'AIRY' ? 'line-airy' : 'line-balanced',
        settings.focusGuide !== false && (state.pendingScrollClause || state.selectedBlockIdx !== null) ? 'has-focus-guide' : ''
      ].filter(Boolean).join(' ')}">
        ${renderLegalBlocksHtml(blocks, {
          sectionId: sec.id,
          findQuery: state.readerFindQuery,
          definedTerms,
          highlightsSet,
          focusedClause: state.pendingScrollClause,
          selectedBlockIdx: state.selectedBlockIdx,
          collapseCallouts: settings.collapseCallouts,
          tableCardView: settings.tableCardView !== false,
          interactive: true
        })}
      </article>

      ${related.length ? `
        <div class="section-label">Connected Acts & Rules</div>
        <div class="card">
          ${related.map((r, idx) => `
            ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
            <button type="button" class="list-row" data-open-section="${r.sectionId}">
              <div style="flex:1;min-width:0;">
                <div style="font-size:11px;font-weight:600;color:var(--secondary);">${escapeHtml(r.relationTag)} · ${escapeHtml(r.docShortTitle)}</div>
                <div style="font-size:14px;font-weight:600;">${escapeHtml(shortBadgeFor(r))} · ${escapeHtml(r.title)}</div>
              </div>
              <span>${ICONS.next}</span>
            </button>
          `).join('')}
        </div>
      ` : ''}

      ${forms.length ? `
        <div class="section-label">Linked Statutory Forms</div>
        <div class="card">
          ${forms.map((f, idx) => `
            ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
            <div class="list-row" style="cursor:${f.ruleId ? 'pointer' : 'default'};" ${f.ruleId ? `data-open-section="${f.ruleId}"` : ''}>
              <div style="flex:1;">
                <div style="font-size:13.5px;font-weight:600;color:var(--primary);">${escapeHtml(f.formNumber)}</div>
                <div style="font-size:13px;">${escapeHtml(f.title)}</div>
              </div>
              ${f.ruleId ? `<span>${ICONS.next}</span>` : ''}
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>

    ${state.activeDef ? `
      <div class="popover-card" id="sec2-popover-card" style="${state.lastTapOrigin ? `transform-origin:${state.lastTapOrigin.x}px ${state.lastTapOrigin.y}px;` : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span class="eyebrow">DEFINED TERM · ${state.activeDef.clauseNumber.startsWith('Sec') ? escapeHtml(state.activeDef.clauseNumber) : `SEC 2(${escapeHtml(state.activeDef.clauseNumber)})`}</span>
          <button type="button" style="border:none;background:none;cursor:pointer;color:var(--on-surface-var);" data-action="dismiss-def">${ICONS.close}</button>
        </div>
        <div style="font-weight:600;font-size:16px;margin:4px 0;">"${escapeHtml(state.activeDef.term)}"</div>
        <div style="font-size:13px;color:var(--on-surface-var);line-height:1.45;">${escapeHtml(state.activeDef.snippet)}</div>
        <div style="display:flex;gap:14px;margin-top:10px;">
          <button type="button" class="mini-action" data-action="open-def-section">
            ${state.activeDef.clauseNumber.startsWith('Sec') ? `Open ${escapeHtml(state.activeDef.clauseNumber)} →` : `Open Sec 2(${escapeHtml(state.activeDef.clauseNumber)}) →`}
          </button>
          <button type="button" class="mini-action" data-action="copy-def">${ICONS.copy} Copy</button>
        </div>
      </div>
    ` : ''}

    ${anchors.length >= 6 ? `
      <div class="clause-scrubber no-print" id="clause-scrubber" aria-label="Clause index scrubber">
        <div class="clause-scrubber-track"></div>
        <div class="clause-loupe" id="clause-loupe"></div>
      </div>
    ` : ''}

    <div class="reader-bottom-bar no-print">
      <div class="reader-bottom-inner">
        <button type="button" class="icon-btn" ${adj.prevId ? `data-open-section="${adj.prevId}"` : 'disabled style="opacity:0.35;"'}>${ICONS.back}</button>
        <button type="button" class="mini-action" data-action="open-note">${ICONS.note} ${noteObj ? 'Edit Note' : 'Note'}</button>
        <button type="button" class="mini-action" data-print-report="1">${ICONS.print} PDF</button>
        <button type="button" class="mini-action" data-action="copy-section">${ICONS.copy} Copy</button>
        <button type="button" class="icon-btn" ${adj.nextId ? `data-open-section="${adj.nextId}"` : 'disabled style="opacity:0.35;"'}>${ICONS.next}</button>
      </div>
    </div>
  `;
}

function renderCompare() {
  const left = state.compareLeft;
  const right = state.compareRight;
  const settings = userStore.getSettings();

  let bodyHtml = '';
  if (state.compareMode === 1 && left && right) {
    const diff = computeWordDiff(
      formatBodyForPlainExport(right.body),
      formatBodyForPlainExport(left.body)
    );
    const tokensHtml = diff.tokens.map((tok) => {
      if (tok.op === 'DELETE') return `<span class="diff-del">${escapeHtml(tok.text)}</span>`;
      if (tok.op === 'INSERT') return `<span class="diff-ins">${escapeHtml(tok.text)}</span>`;
      return escapeHtml(tok.text);
    }).join('');
    bodyHtml = `
      <div class="card" style="padding:14px 16px;margin-bottom:12px;">
        <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;color:var(--secondary);">REDLINE DIFF · ${escapeHtml(shortBadgeFor(right))} → ${escapeHtml(shortBadgeFor(left))}</div>
        <div style="font-size:13px;font-weight:600;margin-top:4px;">${escapeHtml(diff.changedNumbersSummary)}</div>
        <div style="display:flex;gap:14px;margin-top:6px;font-size:12px;">
          <span style="color:var(--del-fg);font-weight:600;">■ Stripped (${diff.deletionCount})</span>
          <span style="color:var(--ins-fg);font-weight:600;">■ Added (${diff.insertionCount})</span>
        </div>
      </div>
      <div class="card reader-article ${settings.serifBody ? 'serif' : ''}" style="padding:16px;white-space:pre-wrap;">${tokensHtml}</div>
    `;
  } else {
    const presetStrip = state.compareMode === 2 ? `
      <div class="h-scroll" style="margin-bottom:12px;">
        ${ACT_RULE_PRESETS.map((p, idx) => `
          <button type="button" class="chip-btn ${state.comparePresetIdx === idx ? 'selected' : ''}" data-act-rule-preset="${idx}">
            ${escapeHtml(p.label)}
          </button>
        `).join('')}
      </div>
    ` : '';

    const renderPane = (sec, side) => `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--outline);">
          <div>
            <div style="font-size:11px;font-weight:600;color:var(--primary);text-transform:uppercase;">
              ${sec ? `${escapeHtml(sec.docId.replace('_', ' '))} · ${escapeHtml(shortBadgeFor(sec))}` : (side === 'left' ? 'Left Pane' : 'Right Pane')}
            </div>
            <div style="font-size:13.5px;font-weight:600;">${sec ? escapeHtml(sec.title) : 'Select a section or rule'}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="mini-action" data-pick-compare="${side}">Pick</button>
            ${sec ? `<button type="button" class="mini-action" data-open-section="${sec.id}">Open</button>` : ''}
          </div>
        </div>
        ${sec ? `
          <div class="reader-article ${settings.serifBody ? 'serif' : ''}" style="font-size:${Math.max(13, (settings.fontSize || 16) - 2)}px;">
            ${renderLegalBlocksHtml(parseBodyBlocks(sec.body), { highlightShifts: state.compareHighlightShifts, interactive: false })}
          </div>
        ` : `<div style="padding:20px 0;color:var(--on-surface-var);font-size:13.5px;">Tap Pick to choose an Act or Rule number.</div>`}
      </div>
    `;

    bodyHtml = `
      ${presetStrip}
      <div class="split-grid">
        ${renderPane(left, 'left')}
        ${renderPane(right, 'right')}
      </div>
    `;
  }

  return `
    <div class="topbar">
      <div class="topbar-inner">
        <button type="button" class="icon-btn" data-action="close-compare">${ICONS.back}</button>
        <div class="topbar-title-wrap">
          <div class="topbar-title">Parallel Compare</div>
          <div class="topbar-sub">Split · Redline Diff · Act ↔ Rule</div>
        </div>
        <button type="button" class="icon-btn" data-action="swap-compare" title="Swap panes">${ICONS.swap}</button>
        <button type="button" class="icon-btn" data-action="open-settings" title="Settings">${ICONS.settings}</button>
        <button type="button" class="icon-btn" data-action="go-home" title="Home">${ICONS.home}</button>
      </div>
    </div>
    <div class="shell" style="padding-top:14px;">
      <div class="segmented" data-seg-key="compare-mode" style="margin-bottom:14px;">
        <span class="sliding-pill" aria-hidden="true"></span>
        <button type="button" class="${state.compareMode === 0 ? 'selected' : ''}" data-compare-mode="0">Split View</button>
        <button type="button" class="${state.compareMode === 1 ? 'selected' : ''}" data-compare-mode="1">Redline Diff</button>
        <button type="button" class="${state.compareMode === 2 ? 'selected' : ''}" data-compare-mode="2">Act ↔ Rule</button>
      </div>
      ${bodyHtml}
    </div>
  `;
}

function renderModals() {
  const s = userStore.getSettings();
  let html = '';

  if (state.showSettingsModal) {
    const themes = [
      ['AUTO', 'Auto', 'A/D', 'linear-gradient(135deg,#F6F3EC 50%,#141519 50%)', '#1A4B5C'],
      ['LIGHT', 'Alabaster', 'Aa', '#F6F3EC', '#1B1D21'],
      ['WHITE', 'White', 'Aa', '#FFFFFF', '#141518'],
      ['SEPIA', 'Sepia', 'Aa', '#F3EBDA', '#292016'],
      ['DARK', 'Dark', 'Aa', '#141519', '#DCD8CF'],
      ['VANTA', 'Vanta', 'Aa', '#000000', '#DFDDD6']
    ];
    const lineSpacings = [
      ['COMPACT', 'Compact'], ['BALANCED', 'Balanced'], ['AIRY', 'Relaxed']
    ];
    const comfortToggles = [
      ['narrowMeasure', 'Comfortable Column', 'Cap line width to ~68 characters for faster scanning', s.narrowMeasure !== false],
      ['quietLinks', 'Quiet Cross-Links', 'Soften section & defined-term underlines while reading', Boolean(s.quietLinks)],
      ['focusGuide', 'Clause Focus Guide', 'Dim surrounding clauses when one clause is selected', s.focusGuide !== false],
      ['collapseCallouts', 'Collapse Provisos by Default', 'Show Provisos, Explanations & Illustrations collapsed', Boolean(s.collapseCallouts)],
      ['tableCardView', 'Mobile Table Cards', 'Show wide statutory tables as stacked cards', s.tableCardView !== false],
      ['softContrast', 'Soft Contrast Ink', 'Slightly ease ink contrast to reduce eye glare', Boolean(s.softContrast)]
    ];
    const activeFont = s.fontFamily || (s.serifBody ? 'LITERATA' : 'SPACE_GROTESK');
    const activeFontObj = READING_FONTS.find((f) => f.id === activeFont) || READING_FONTS[0];
    html += `
      <div class="sheet-backdrop" data-close-modal="1">
        <div class="sheet-panel">
          <div class="sheet-handle" aria-hidden="true"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong style="font-size:18px;">Display & Typography</strong>
            <button type="button" class="icon-btn" data-action="close-settings">${ICONS.close}</button>
          </div>
          <div class="specimen-preview" style="font-family:${activeFontObj.css};line-height:${LINE_SPACING_VALUES[s.lineSpacing] || '1.58'};">
            <span style="font-weight:600;color:var(--secondary);margin-right:6px;">(1)</span><sup class="amend-sup">86</sup><span class="amend-br">[</span>Tax on income up to <span class="tnum">₹12,00,000</span><span class="amend-br">]</span> u/s 156 receives rebate as specified.
          </div>
          <div class="section-label">Reading Theme</div>
          <div class="theme-grid">
            ${themes.map(([id, label, glyph, bg, ink]) => `
              <button type="button" class="theme-swatch-btn ${s.theme === id ? 'selected' : ''}" data-set-theme="${id}">
                <span class="theme-swatch-tile" style="background:${bg};color:${ink};">${glyph}</span>
                <span class="theme-swatch-label">${label}</span>
              </button>
            `).join('')}
          </div>
          <div class="section-label">Reading Font</div>
          <div class="font-grid">
            ${READING_FONTS.map((f) => `
              <button type="button" class="font-card ${activeFont === f.id ? 'selected' : ''}" data-set-font="${f.id}">
                <span class="font-card-sample" style="font-family:${f.css};">Aa § ₹</span>
                <span class="font-card-name" style="font-family:${f.css};">${f.name}</span>
                <span class="font-card-sub">${f.sub}</span>
              </button>
            `).join('')}
          </div>
          <div class="section-label">Line Spacing</div>
          <div class="segmented" data-seg-key="line-spacing" style="margin-bottom:14px;">
            <span class="sliding-pill" aria-hidden="true"></span>
            ${lineSpacings.map(([id, label]) => `
              <button type="button" class="${(s.lineSpacing || 'BALANCED') === id ? 'selected' : ''}" data-set-line-spacing="${id}">${label}</button>
            `).join('')}
          </div>
          <div class="section-label">Text Size (${s.fontSize} pt)</div>
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
            <button type="button" class="icon-btn" data-font-delta="-1">A−</button>
            <div style="flex:1;height:5px;border-radius:99px;background:var(--surface-var);overflow:hidden;">
              <div style="height:100%;background:var(--primary);border-radius:99px;transition:width 220ms cubic-bezier(0.22,1,0.36,1);width:${((s.fontSize - 13) / 9) * 100}%;"></div>
            </div>
            <button type="button" class="icon-btn" data-font-delta="1">A+</button>
          </div>
          <div class="section-label">Reading Comfort</div>
          <div class="comfort-list">
            ${comfortToggles.map(([key, title, sub, isOn]) => `
              <button type="button" class="comfort-row" data-toggle-setting="${key}">
                <div class="comfort-row-text">
                  <span class="comfort-row-title">${title}</span>
                  <span class="comfort-row-sub">${sub}</span>
                </div>
                <span class="comfort-switch ${isOn ? 'on' : ''}" aria-hidden="true"></span>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (state.showNoteModal && state.activeSection) {
    const existing = userStore.getState().notes[String(state.activeSection.id)]?.text || '';
    html += `
      <div class="sheet-backdrop" data-close-modal="1">
        <div class="sheet-panel">
          <div class="sheet-handle" aria-hidden="true"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong style="font-size:17px;">Note · ${escapeHtml(shortBadgeFor(state.activeSection))}</strong>
            <button type="button" class="icon-btn" data-action="close-note">${ICONS.close}</button>
          </div>
          <textarea id="section-note-textarea" rows="5" placeholder="Add legal commentary, client precedent, or CBDT circular note…"
                    style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--outline);background:var(--bg);font-size:14px;">${escapeHtml(existing)}</textarea>
          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
            <button type="button" class="mini-action" data-action="close-note">Cancel</button>
            <button type="button" class="chip-btn selected" data-action="save-note">Save Note</button>
          </div>
        </div>
      </div>
    `;
  }

  if (state.comparePickerSide) {
    const docs = state.db.getDocuments();
    html += `
      <div class="sheet-backdrop" data-close-modal="1">
        <div class="sheet-panel">
          <div class="sheet-handle" aria-hidden="true"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong style="font-size:17px;">Choose ${state.comparePickerSide === 'left' ? 'Left' : 'Right'} Provision</strong>
            <button type="button" class="icon-btn" data-action="close-compare-picker">${ICONS.close}</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            <select id="cmp-pick-doc" style="padding:10px;border-radius:10px;border:1px solid var(--outline);background:var(--bg);">
              ${docs.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.shortTitle)} — ${escapeHtml(d.title)}</option>`).join('')}
            </select>
            <input type="text" id="cmp-pick-num" placeholder="Section or Rule number (e.g. 202, 115BAC, 15)"
                   style="padding:10px;border-radius:10px;border:1px solid var(--outline);background:var(--bg);font-size:15px;" />
            <button type="button" class="chip-btn selected" style="justify-content:center;padding:11px;" data-action="apply-compare-picker">Load Provision</button>
          </div>
        </div>
      </div>
    `;
  }

  return html;
}

function renderDock() {
  if (state.activeSection || state.compareOpen) return '';
  const items = [
    ['home', 'Home', ICONS.home],
    ['browse', 'Library', ICONS.library],
    ['search', 'Search', ICONS.search],
    ['tools', 'Tools', ICONS.tools],
    ['saved', 'Saved', ICONS.saved]
  ];
  return `
    <div class="nav-dock-wrap no-print">
      <nav class="nav-dock" aria-label="Main Navigation">
        <span class="sliding-pill" aria-hidden="true"></span>
        ${items.map(([id, label, svg]) => `
          <button type="button" class="nav-item ${state.tab === id ? 'active' : ''}" data-nav="${id}">
            ${svg}
            <span>${label}</span>
          </button>
        `).join('')}
      </nav>
    </div>
  `;
}

function render() {
  applyThemeAndFontSettings();
  let mainHtml = '';
  if (state.compareOpen) mainHtml = renderCompare();
  else if (state.activeSection) mainHtml = renderReader();
  else if (state.tab === 'home') mainHtml = renderHome();
  else if (state.tab === 'browse') mainHtml = renderBrowse();
  else if (state.tab === 'search') mainHtml = renderSearch();
  else if (state.tab === 'tools') mainHtml = renderToolsScreen(state.db, state);
  else mainHtml = renderSaved();

  const tx = state.pendingTransition || 'none';
  state.pendingTransition = 'none';
  const txClass = tx === 'push' ? 'view-stage-push'
    : tx === 'pop' ? 'view-stage-pop'
      : tx === 'tab-next' ? 'view-stage-tab-next'
        : tx === 'tab-prev' ? 'view-stage-tab-prev'
          : tx === 'fade' ? 'view-stage-fade'
            : '';

  const wrappedMain = txClass ? `<div class="${txClass}">${mainHtml}</div>` : mainHtml;
  appEl.innerHTML = `${wrappedMain}${renderDock()}${renderModals()}`;
  wireMotionAfterRender();
}

function updateTopbarScrollChrome() {
  const bar = document.querySelector('.topbar');
  if (!bar) return;
  bar.classList.toggle('scrolled', window.scrollY > 10);
}

function activeCalcTicketKey() {
  const ts = state.tools;
  if (ts.tab !== 1) return `wiz:${ts.wizardIdx}`;
  if (ts.calcDomain === 'tax') return `tax:${ts.taxSub}`;
  if (ts.calcDomain === 'biz') return `biz:${ts.bizSub}`;
  if (ts.calcDomain === 'cap') return `cap:${ts.capSub}`;
  if (ts.calcDomain === 'adv') return `adv:${ts.advSub}`;
  if (ts.calcDomain === 'dtaa') return `tds:${ts.tdsSub}`;
  return 'tax';
}

function wireMotionAfterRender() {
  updateTopbarScrollChrome();

  const dock = document.querySelector('.nav-dock');
  if (dock) {
    const tabIds = ['home', 'browse', 'search', 'tools', 'saved'];
    const idx = Math.max(0, tabIds.indexOf(state.tab));
    setupSlidingPill(dock, {
      key: 'nav-dock',
      itemSelector: '.nav-item',
      activeIdx: idx,
      onSelectIdx: (nextIdx) => {
        state.tab = tabIds[nextIdx];
        state.activeSection = null;
        state.compareOpen = false;
        render();
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    });
  }

  document.querySelectorAll('.segmented[data-seg-key]').forEach((seg) => {
    const btns = [...seg.querySelectorAll('button')];
    const activeIdx = Math.max(0, btns.findIndex((b) => b.classList.contains('selected')));
    setupSlidingPill(seg, {
      key: seg.dataset.segKey,
      itemSelector: 'button',
      activeIdx,
      onSelectIdx: (nextIdx) => btns[nextIdx]?.click()
    });
  });

  const modalPanel = document.querySelector('.sheet-panel');
  const modalBackdrop = document.querySelector('.sheet-backdrop');
  document.body.classList.toggle('has-sheet', Boolean(modalPanel));
  if (modalPanel) {
    attachSheetDragToDismiss(modalPanel, modalBackdrop, () => {
      document.body.classList.remove('has-sheet');
      state.showSettingsModal = false;
      state.showNoteModal = false;
      state.comparePickerSide = null;
      render();
    });
  }

  attachReaderProgressBar(document.getElementById('reader-progress-fill'));

  const defCard = document.getElementById('sec2-popover-card');
  if (defCard) {
    attachSheetDragToDismiss(defCard, null, () => {
      state.activeDef = null;
      render();
    });
  }

  const scrubber = document.getElementById('clause-scrubber');
  const loupe = document.getElementById('clause-loupe');
  if (scrubber && state.activeSection) {
    const anchors = extractSectionAnchors(parseBodyBlocks(state.activeSection.body));
    attachClauseScrubber(scrubber, loupe, anchors, (blockIdx) => {
      document.querySelector(`[data-block-idx="${blockIdx}"]`)?.scrollIntoView({ behavior: 'auto', block: 'center' });
    });
  }

  const hero = document.querySelector('#live-tool-result .ticket-hero');
  if (hero) {
    animateHeroOdometer(hero, activeCalcTicketKey());
  }

  document.querySelectorAll('.h-scroll').forEach((strip) => attachHorizontalEdgeFades(strip));
  const clausesStrip = document.getElementById('reader-clauses-strip');
  const blocksHost = document.getElementById('reader-blocks-host');
  attachActiveClauseTracker(clausesStrip, blocksHost);
}

window.addEventListener('scroll', updateTopbarScrollChrome, { passive: true });

// ---------------- Event Handling & Keyboard-Safe Updates ----------------

function setDeepProp(path, rawVal, { clampMax = null } = {}) {
  const [group, key] = path.split('.');
  if (!state.tools[group]) return;
  if (typeof state.tools[group][key] === 'boolean') {
    state.tools[group][key] = Boolean(rawVal);
  } else if (typeof state.tools[group][key] === 'number') {
    let n = Number(String(rawVal).replace(/[^\d]/g, '')) || 0;
    if (clampMax !== null) n = Math.min(clampMax, n);
    state.tools[group][key] = n;
  } else {
    state.tools[group][key] = rawVal;
  }
}

function refreshToolsLiveResult() {
  const liveHost = document.getElementById('live-tool-result');
  if (!liveHost) return;
  const oldWidths = [...liveHost.querySelectorAll('.alloc-bar > div')].map((d) => d.style.width);
  const html = buildLiveTicketAndResults(state.tools);
  if (html !== null) {
    liveHost.innerHTML = html;
    const newSegs = [...liveHost.querySelectorAll('.alloc-bar > div')];
    if (oldWidths.length === newSegs.length && newSegs.length > 0) {
      const targetWidths = newSegs.map((d) => d.style.width);
      newSegs.forEach((d, i) => { d.style.transition = 'none'; d.style.width = oldWidths[i]; });
      liveHost.getBoundingClientRect();
      newSegs.forEach((d, i) => { d.style.transition = ''; d.style.width = targetWidths[i]; });
    }
    const hero = liveHost.querySelector('.ticket-hero');
    if (hero) animateHeroOdometer(hero, activeCalcTicketKey());
  }
}

appEl.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'global-search-input') {
    state.searchQuery = t.value;
    const host = document.getElementById('search-results-container');
    if (host) host.innerHTML = renderSearchResultsOnly();
    return;
  }
  if (t.id === 'reader-find-input') {
    state.readerFindQuery = t.value;
    if (state.activeSection) {
      const host = document.getElementById('reader-blocks-host');
      if (host) {
        const blocks = parseBodyBlocks(state.activeSection.body);
        const isDef = state.activeSection.docId === 'act_2025' && (state.activeSection.number === '2' || state.activeSection.number === '3');
        const definedTerms = isDef ? new Set() : new Set(state.db.getSec2DefinitionsMap().keys());
        const store = userStore.getState();
        const highlightsSet = new Set((store.highlights[String(state.activeSection.id)] || []).map((h) => h.snippet));
        host.innerHTML = renderLegalBlocksHtml(blocks, {
          findQuery: state.readerFindQuery,
          definedTerms,
          highlightsSet,
          selectedBlockIdx: state.selectedBlockIdx,
          interactive: true
        });
      }
    }
    return;
  }
  if (t.id === 'mapping-query-input') {
    state.tools.mappingQuery = t.value;
    const host = document.getElementById('tools-body');
    if (host) {
      const caret = t.selectionStart;
      const html = renderToolsScreen(state.db, state);
      const wrap = document.createElement('div');
      wrap.innerHTML = html;
      const nextBody = wrap.querySelector('#mapping-list');
      const curList = document.getElementById('mapping-list');
      if (nextBody && curList) curList.innerHTML = nextBody.innerHTML;
    }
    return;
  }
  if (t.id === 'forms-query-input') {
    state.tools.formsQuery = t.value;
    const wrap = document.createElement('div');
    wrap.innerHTML = renderToolsScreen(state.db, state);
    const nextList = wrap.querySelector('#forms-list');
    const curList = document.getElementById('forms-list');
    if (nextList && curList) curList.innerHTML = nextList.innerHTML;
    return;
  }
  if (t.id === 'tds-query-input') {
    state.tools.tdsMatrix.query = t.value;
    const wrap = document.createElement('div');
    wrap.innerHTML = renderToolsScreen(state.db, state);
    const nextList = wrap.querySelector('#tds-matrix-list');
    const curList = document.getElementById('tds-matrix-list');
    if (nextList && curList) curList.innerHTML = nextList.innerHTML;
    const nextCount = wrap.querySelector('#tds-matrix-count');
    const curCount = document.getElementById('tds-matrix-count');
    if (nextCount && curCount) curCount.textContent = nextCount.textContent;
    return;
  }
  const numPath = t.dataset.numPath;
  if (numPath) {
    const rawVal = t.value;
    const caretEnd = t.selectionStart ?? rawVal.length;
    const digitsAfterCaret = rawVal.slice(caretEnd).replace(/[^\d]/g, '').length;
    const maxAttr = t.dataset.max ? Number(t.dataset.max) : null;
    setDeepProp(numPath, rawVal, { clampMax: maxAttr });
    const [g, k] = numPath.split('.');
    const val = state.tools[g][k];
    const formatted = t.dataset.format === 'inr' ? formatIndianDigits(val) : String(val);
    if (t.value !== formatted) {
      t.value = formatted;
      if (document.activeElement === t) {
        let pos = formatted.length;
        let seen = 0;
        while (pos > 0 && seen < digitsAfterCaret) {
          pos -= 1;
          if (/\d/.test(formatted[pos])) seen += 1;
        }
        try { t.setSelectionRange(pos, pos); } catch {}
      }
    }
    const sh = document.querySelector(`[data-shorthand="${numPath}"]`);
    if (sh) sh.textContent = formatInrShorthand(val);
    refreshToolsLiveResult();
  }
});

appEl.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'toggle-serif-body') {
    userStore.updateSettings({ serifBody: t.checked });
    render();
    return;
  }
  if (t.id === 'lim-date-input') {
    state.tools.limWiz.referenceIsoDate = t.value || '2026-03-31';
    refreshToolsLiveResult();
    return;
  }
  if (t.dataset.boolPath) {
    setDeepProp(t.dataset.boolPath, t.checked);
    render();
    return;
  }
  if (t.dataset.selectPath) {
    setDeepProp(t.dataset.selectPath, t.value);
    refreshToolsLiveResult();
    return;
  }
  if (t.dataset.noticeCheck) {
    const [packId, idx] = t.dataset.noticeCheck.split(':');
    state.tools.noticeWiz.checked[packId] = state.tools.noticeWiz.checked[packId] || {};
    state.tools.noticeWiz.checked[packId][idx] = t.checked;
    render();
  }
});

appEl.addEventListener('click', async (ev) => {
  const target = ev.target.closest('button, [data-open-section], [data-open-search-hit], [data-select-block]');
  if (!target) {
    if (ev.target.dataset.closeModal) {
      state.showSettingsModal = false;
      state.showNoteModal = false;
      state.comparePickerSide = null;
      render();
    }
    return;
  }

  // Inline reference / definition inside legal prose should stop parent block selection
  if (target.dataset.ref) {
    ev.stopPropagation();
    const docId = state.compareOpen ? (state.compareLeft?.docId || 'act_2025') : state.activeSection?.docId || 'act_2025';
    openReference(docId, target.dataset.ref);
    return;
  }
  if (target.dataset.def) {
    ev.stopPropagation();
    const def = state.db.getSec2DefinitionsMap().get(target.dataset.def.toLowerCase());
    if (def) {
      const rect = target.getBoundingClientRect();
      state.lastTapOrigin = {
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(Math.max(40, window.innerHeight - rect.top))
      };
      state.activeDef = def;
      render();
    }
    return;
  }

  if (target.dataset.nav) {
    const nextTab = target.dataset.nav;
    const prevIdx = TAB_ORDER.indexOf(state.tab);
    const nextIdx = TAB_ORDER.indexOf(nextTab);
    if (nextTab !== state.tab) {
      state.pendingTransition = nextIdx > prevIdx ? 'tab-next' : 'tab-prev';
    }
    state.tab = nextTab;
    state.activeSection = null;
    state.compareOpen = false;
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (state.tab === 'search') {
      requestAnimationFrame(() => document.getElementById('global-search-input')?.focus());
    }
    return;
  }

  if (target.id === 'clear-global-search') {
    state.searchQuery = '';
    render();
    requestAnimationFrame(() => document.getElementById('global-search-input')?.focus());
    return;
  }
  if (target.dataset.searchFilter) {
    state.searchFilter = target.dataset.searchFilter;
    render();
    return;
  }
  if (target.dataset.useRecentSearch) {
    state.searchQuery = target.dataset.useRecentSearch;
    render();
    return;
  }
  if (target.dataset.openSearchHit) {
    if (state.searchQuery.trim().length >= 2) userStore.recordSearch(state.searchQuery);
    const [idStr, clause] = target.dataset.openSearchHit.split(':');
    openSection(Number(idStr), { pushToStack: true, scrollToClause: clause || null });
    return;
  }

  if (target.dataset.browseDoc) {
    state.browseDocId = target.dataset.browseDoc;
    state.expandedChapterId = null;
    state.pendingTransition = 'tab-next';
    state.tab = 'browse';
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  if (target.dataset.selectBrowseDoc) {
    state.browseDocId = target.dataset.selectBrowseDoc;
    state.expandedChapterId = null;
    state.pendingTransition = 'fade';
    render();
    return;
  }
  if (target.dataset.toggleChapter) {
    const cid = Number(target.dataset.toggleChapter);
    state.expandedChapterId = state.expandedChapterId === cid ? null : cid;
    render();
    return;
  }

  if (target.dataset.jumpTool !== undefined) {
    state.tools.tab = Number(target.dataset.jumpTool);
    state.pendingTransition = 'tab-next';
    state.tab = 'tools';
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  if (target.dataset.toolTab !== undefined) {
    const nextTool = Number(target.dataset.toolTab);
    if (nextTool !== state.tools.tab) {
      state.pendingTransition = nextTool > state.tools.tab ? 'tab-next' : 'tab-prev';
    }
    state.tools.tab = nextTool;
    render();
    return;
  }
  if (target.dataset.calcDomain) {
    state.tools.calcDomain = target.dataset.calcDomain;
    render();
    return;
  }
  if (target.dataset.taxSub) {
    state.tools.taxSub = target.dataset.taxSub;
    render();
    return;
  }
  if (target.dataset.bizSub) {
    state.tools.bizSub = target.dataset.bizSub;
    render();
    return;
  }
  if (target.dataset.capSub) {
    state.tools.capSub = target.dataset.capSub;
    render();
    return;
  }
  if (target.dataset.advSub) {
    state.tools.advSub = target.dataset.advSub;
    render();
    return;
  }
  if (target.dataset.tdsSub) {
    state.tools.tdsSub = target.dataset.tdsSub;
    render();
    return;
  }
  if (target.dataset.tdsCat) {
    state.tools.tdsMatrix.category = target.dataset.tdsCat;
    render();
    return;
  }
  if (target.dataset.selectTdsId) {
    state.tools.tdsMatrix.entryId = target.dataset.selectTdsId;
    render();
    return;
  }
  if (target.dataset.wizardIdx !== undefined) {
    state.tools.wizardIdx = Number(target.dataset.wizardIdx);
    render();
    return;
  }
  if (target.dataset.savedTab !== undefined) {
    const nextSaved = Number(target.dataset.savedTab);
    if (nextSaved !== state.savedTab) {
      state.pendingTransition = nextSaved > state.savedTab ? 'tab-next' : 'tab-prev';
    }
    state.savedTab = nextSaved;
    render();
    return;
  }
  if (target.dataset.calCat) {
    state.tools.calCategory = target.dataset.calCat;
    render();
    return;
  }
  if (target.dataset.calEnt) {
    state.tools.calEntity = target.dataset.calEnt;
    render();
    return;
  }
  if (target.dataset.formCat) {
    state.tools.formsCategory = target.dataset.formCat;
    render();
    return;
  }

  // Calculator quick steps (+1L / +5L / +25L / Clear)
  if (target.dataset.stepDelta || target.dataset.stepClear) {
    const row = target.closest('[data-step-target]');
    const path = row?.dataset.stepTarget;
    if (path) {
      const [g, k] = path.split('.');
      const cur = state.tools[g][k] || 0;
      const next = target.dataset.stepClear ? 0 : cur + Number(target.dataset.stepDelta);
      state.tools[g][k] = next;
      const inp = document.querySelector(`[data-num-path="${path}"]`);
      if (inp) inp.value = inp.dataset.format === 'inr' ? formatIndianDigits(next) : String(next);
      const sh = document.querySelector(`[data-shorthand="${path}"]`);
      if (sh) sh.textContent = formatInrShorthand(next);
      refreshToolsLiveResult();
    }
    return;
  }
  if (target.dataset.toggleSection) {
    const [g, k] = target.dataset.toggleSection.split('.');
    state.tools[g][k] = !state.tools[g][k];
    render();
    return;
  }
  if (target.dataset.setChoice) {
    const [path, val] = target.dataset.setChoice.split(':');
    setDeepProp(path, val);
    render();
    return;
  }
  if (target.dataset.setBool) {
    const [path, val] = target.dataset.setBool.split(':');
    setDeepProp(path, val === 'true');
    render();
    return;
  }
  if (target.dataset.saveCalc) {
    const [title, toolType, summaryText] = target.dataset.saveCalc.split('|');
    userStore.saveCalculation(title, toolType, summaryText);
    showToast('Saved calculation offline');
    return;
  }
  if (target.dataset.deleteCalc) {
    userStore.deleteCalculation(Number(target.dataset.deleteCalc));
    render();
    return;
  }
  if (target.dataset.printReport) {
    window.print();
    return;
  }
  if (target.dataset.copyBrief) {
    const ticket = target.closest('.ticket');
    const scope = ticket?.closest('#live-tool-result') || ticket?.parentElement || document;
    const eyebrow = ticket?.querySelector('.ticket-eyebrow')?.textContent?.trim() || '';
    const hero = ticket?.querySelector('.ticket-hero')?.textContent?.trim() || '';
    const verdict = ticket?.querySelector('.ticket-sub')?.textContent?.trim() || '';
    const noteEl = [...(ticket?.children || [])].find((el) =>
      el.tagName === 'DIV' &&
      !el.classList.contains('ticket-eyebrow') &&
      !el.classList.contains('ticket-hero') &&
      !el.classList.contains('ticket-sub') &&
      !el.classList.contains('alloc-bar') &&
      !el.classList.contains('ticket-actions') &&
      el.style.display !== 'flex'
    );
    const note = noteEl?.textContent?.trim() || '';
    const breakdownRows = [];
    const resultCard = scope.querySelector('.card.section-gap') || ticket?.nextElementSibling?.nextElementSibling;
    const cardTarget = resultCard?.classList?.contains('card') ? resultCard : scope.querySelector('.card');
    if (cardTarget) {
      cardTarget.querySelectorAll('.list-row').forEach((row) => {
        const cb = row.querySelector('input[type="checkbox"]');
        if (cb) {
          const itemTxt = row.querySelector('span')?.textContent?.trim() || '';
          if (itemTxt) breakdownRows.push([itemTxt, cb.checked ? 'READY' : 'PENDING']);
        } else if (row.children.length >= 2) {
          const left = row.children[0]?.textContent?.replace(/\s+/g, ' ').trim() || '';
          const right = row.children[row.children.length - 1]?.textContent?.replace(/\s+/g, ' ').trim() || '';
          if (left) breakdownRows.push([left, right]);
        } else {
          const solo = row.textContent?.replace(/\s+/g, ' ').trim() || '';
          if (solo) breakdownRows.push([solo, '']);
        }
      });
    }
    const citations = [...(ticket?.querySelectorAll('.ticket-btn[data-open-ref]') || [])]
      .map((btn) => btn.textContent?.trim() || '')
      .filter(Boolean);
    const brief = formatClientAdvisoryBrief({ eyebrow, hero, verdict, note, breakdownRows, citations });
    try {
      await navigator.clipboard?.writeText(brief);
      showToast('Client Advisory Note copied');
    } catch {
      showToast('Clipboard blocked — use Print / PDF');
    }
    return;
  }

  if (target.dataset.openRef) {
    const idx = target.dataset.openRef.indexOf(':');
    const docId = target.dataset.openRef.slice(0, idx);
    const refToken = target.dataset.openRef.slice(idx + 1);
    openReference(docId, refToken);
    return;
  }
  if (target.dataset.openSection) {
    const sid = Number(target.dataset.openSection);
    if (sid) openSection(sid, { pushToStack: true });
    return;
  }
  if (target.dataset.jumpHop) {
    const hopId = Number(target.dataset.jumpHop);
    const idx = state.readerStack.lastIndexOf(hopId);
    if (idx >= 0) {
      state.readerStack = state.readerStack.slice(0, idx + 1);
    }
    openSection(hopId, { pushToStack: false, transition: 'pop' });
    return;
  }
  if (target.dataset.scrollBlock !== undefined) {
    const blkEl = document.querySelector(`[data-block-idx="${target.dataset.scrollBlock}"]`);
    blkEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  if (target.dataset.copyBlock !== undefined && state.activeSection) {
    ev.stopPropagation();
    const blocks = parseBodyBlocks(state.activeSection.body);
    const idx = Number(target.dataset.copyBlock);
    const blk = blocks[idx];
    if (blk) {
      const endIdx = blk.calloutKind ? getCalloutGroupEndIdx(blocks, idx) : idx;
      const bodyCopy = endIdx > idx
        ? blocks.slice(idx, endIdx + 1).map((b) => b.text).join('\n\n')
        : blk.text;
      await navigator.clipboard?.writeText(`Section ${state.activeSection.number} ${blk.clauseTag || ''}:\n${bodyCopy}`);
      showToast(endIdx > idx ? 'Callout copied' : 'Clause copied');
    }
    return;
  }
  if (target.dataset.highlightBlock !== undefined && state.activeSection) {
    ev.stopPropagation();
    const blk = parseBodyBlocks(state.activeSection.body)[Number(target.dataset.highlightBlock)];
    if (blk) {
      userStore.toggleHighlight(state.activeSection.id, blk.text, 'GOLD');
      render();
    }
    return;
  }
  if (target.dataset.selectBlock !== undefined) {
    const idx = Number(target.dataset.selectBlock);
    state.selectedBlockIdx = state.selectedBlockIdx === idx ? null : idx;
    render();
    return;
  }
  if (target.dataset.toggleBookmark) {
    const added = userStore.toggleBookmark(Number(target.dataset.toggleBookmark));
    showToast(added ? 'Bookmarked' : 'Removed bookmark');
    render();
    return;
  }

  // Compare
  if (target.dataset.comparePair) {
    const [l, r] = target.dataset.comparePair.split(':').map(Number);
    state.compareLeft = state.db.getSectionById(l);
    state.compareRight = state.db.getSectionById(r);
    state.compareMode = 0;
    state.compareOpen = true;
    render();
    return;
  }
  if (target.dataset.compareMode !== undefined) {
    state.compareMode = Number(target.dataset.compareMode);
    if (state.compareMode === 2) {
      const p = ACT_RULE_PRESETS[state.comparePresetIdx];
      state.compareLeft = state.db.findSectionByNumber('act_2025', p.actSec);
      state.compareRight = state.db.findSectionByNumber('rules_2026', p.ruleNum);
    }
    render();
    return;
  }
  if (target.dataset.actRulePreset !== undefined) {
    state.comparePresetIdx = Number(target.dataset.actRulePreset);
    const p = ACT_RULE_PRESETS[state.comparePresetIdx];
    state.compareLeft = state.db.findSectionByNumber('act_2025', p.actSec);
    state.compareRight = state.db.findSectionByNumber('rules_2026', p.ruleNum);
    render();
    return;
  }
  if (target.dataset.pickCompare) {
    state.comparePickerSide = target.dataset.pickCompare;
    render();
    return;
  }

  // Named actions
  const act = target.dataset.action;
  if (act === 'go-home') { goHome(); return; }
  if (act === 'clear-searches') { userStore.clearSearches(); render(); return; }
  if (act === 'reader-back') {
    state.readerStack.pop();
    const prev = state.readerStack[state.readerStack.length - 1];
    if (prev) openSection(prev, { pushToStack: false, transition: 'pop' });
    else { state.pendingTransition = 'pop'; state.activeSection = null; render(); }
    return;
  }
  if (act === 'toggle-find') {
    state.showFindBar = !state.showFindBar;
    if (!state.showFindBar) state.readerFindQuery = '';
    render();
    if (state.showFindBar) requestAnimationFrame(() => document.getElementById('reader-find-input')?.focus());
    return;
  }
  if (act === 'dismiss-def') { state.activeDef = null; render(); return; }
  if (act === 'open-def-section' && state.activeDef) {
    const targetRef = state.activeDef.clauseNumber.startsWith('Sec') ? '3' : `2(${state.activeDef.clauseNumber})`;
    state.activeDef = null;
    openReference('act_2025', targetRef);
    return;
  }
  if (act === 'copy-def' && state.activeDef) {
    await navigator.clipboard?.writeText(`${state.activeDef.term}: ${state.activeDef.snippet}`);
    showToast('Definition copied');
    return;
  }
  if (act === 'copy-section' && state.activeSection) {
    await navigator.clipboard?.writeText(`Section ${state.activeSection.number}: ${state.activeSection.title}\n\n${state.activeSection.body}`);
    showToast('Section copied');
    return;
  }
  if (act === 'open-note') { state.showNoteModal = true; render(); return; }
  if (act === 'close-note') { state.showNoteModal = false; render(); return; }
  if (act === 'save-note' && state.activeSection) {
    const val = document.getElementById('section-note-textarea')?.value || '';
    userStore.saveNote(state.activeSection.id, val);
    state.showNoteModal = false;
    showToast('Note saved');
    render();
    return;
  }
  if (act === 'open-settings') { state.showSettingsModal = true; render(); return; }
  if (act === 'close-settings') { state.showSettingsModal = false; render(); return; }
  if (act === 'open-compare-home') {
    state.pendingTransition = 'push';
    state.compareLeft = state.db.findSectionByNumber('act_2025', '202');
    state.compareRight = state.db.findSectionByNumber('act_1961', '115BAC');
    state.compareMode = 0;
    state.compareOpen = true;
    render();
    return;
  }
  if (act === 'open-compare-from-reader' && state.activeSection) {
    state.pendingTransition = 'push';
    const related = state.db.getRelatedProvisions(state.activeSection.id);
    const eq = related.find((r) => /Equivalent|Implements|Related Rule/.test(r.relationTag));
    state.compareLeft = state.activeSection;
    const fallbackDoc = state.activeSection.docId === 'act_2025' ? 'act_1961'
      : state.activeSection.docId === 'act_1961' ? 'act_2025'
      : state.activeSection.docId === 'rules_2026' ? 'rules_1962'
      : 'rules_2026';
    state.compareRight = eq ? state.db.getSectionById(eq.sectionId) : state.db.findSectionByNumber(fallbackDoc, state.activeSection.number);
    state.compareMode = 0;
    state.compareOpen = true;
    render();
    return;
  }
  if (act === 'close-compare') { state.pendingTransition = 'pop'; state.compareOpen = false; render(); return; }
  if (act === 'swap-compare') {
    [state.compareLeft, state.compareRight] = [state.compareRight, state.compareLeft];
    render();
    return;
  }
  if (act === 'close-compare-picker') { state.comparePickerSide = null; render(); return; }
  if (act === 'apply-compare-picker') {
    const docId = document.getElementById('cmp-pick-doc')?.value;
    const num = document.getElementById('cmp-pick-num')?.value;
    const sec = state.db.findSectionByNumber(docId, num);
    if (!sec) { showToast(`Section "${num}" not found`); return; }
    if (state.comparePickerSide === 'left') state.compareLeft = sec;
    else state.compareRight = sec;
    state.comparePickerSide = null;
    render();
    return;
  }
  if (act === 'dismiss-ios-hint') {
    state.showIosInstallHint = false;
    render();
    return;
  }
  if (act === 'reload-ota') {
    window.location.reload();
    return;
  }

  if (target.dataset.toggleCallout !== undefined) {
    ev.stopPropagation();
    const key = target.dataset.toggleCallout;
    const collapseDefault = Boolean(userStore.getSettings().collapseCallouts);
    const cur = key in state.calloutToggles ? state.calloutToggles[key] : !collapseDefault;
    state.calloutToggles[key] = !cur;
    render();
    return;
  }
  if (target.dataset.tableMode !== undefined) {
    ev.stopPropagation();
    const rawMode = target.dataset.tableMode;
    const splitAt = rawMode.lastIndexOf(':');
    const key = rawMode.slice(0, splitAt);
    const mode = rawMode.slice(splitAt + 1);
    state.tableModes[key] = mode === 'cards';
    render();
    return;
  }
  if (target.dataset.setTheme) {
    userStore.updateSettings({ theme: target.dataset.setTheme });
    render();
    return;
  }
  if (target.dataset.setFont) {
    const nextFont = target.dataset.setFont;
    userStore.updateSettings({ fontFamily: nextFont, serifBody: nextFont === 'LITERATA' });
    render();
    return;
  }
  if (target.dataset.setLineSpacing) {
    userStore.updateSettings({ lineSpacing: target.dataset.setLineSpacing });
    render();
    return;
  }
  if (target.dataset.toggleSetting) {
    const k = target.dataset.toggleSetting;
    const curSettings = userStore.getSettings();
    const curVal = curSettings[k] === undefined ? false : Boolean(curSettings[k]);
    userStore.updateSettings({ [k]: !curVal });
    render();
    return;
  }
  if (target.dataset.fontDelta) {
    const cur = userStore.getSettings().fontSize || 16;
    const next = Math.min(22, Math.max(13, cur + Number(target.dataset.fontDelta)));
    userStore.updateSettings({ fontSize: next });
    render();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && (state.showSettingsModal || state.showNoteModal || state.comparePickerSide)) {
    state.showSettingsModal = false;
    state.showNoteModal = false;
    state.comparePickerSide = null;
    render();
    return;
  }
  if (ev.key === 'Enter' && ev.target?.id === 'cmp-pick-num' && state.comparePickerSide) {
    const docId = document.getElementById('cmp-pick-doc')?.value;
    const num = document.getElementById('cmp-pick-num')?.value;
    const sec = state.db.findSectionByNumber(docId, num);
    if (!sec) { showToast(`Section "${num}" not found`); return; }
    if (state.comparePickerSide === 'left') state.compareLeft = sec;
    else state.compareRight = sec;
    state.comparePickerSide = null;
    render();
  }
});

// ---------------- Boot & Offline Service Worker ----------------

async function registerOfflineWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    if (reg.active || navigator.serviceWorker.controller) {
      state.offlineCached = true;
    }
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'activated') {
          state.offlineCached = true;
          if (!state.activeSection && state.tab === 'home') render();
        }
      });
    });
  } catch {
    // Non-HTTPS or restricted mode cleanly skipped
  }
}

async function checkPwaCorpusOta() {
  try {
    const resp = await fetch(`./corpus_manifest.json?t=${Date.now()}`, { cache: 'no-cache' });
    if (!resp.ok) return;
    const manifest = await resp.json();
    const localSha = state.db?.loadedSha256;
    if (!localSha || !manifest?.sha256 || manifest.sha256 === localSha) return;

    const dbResp = await fetch(`./assets/taxlaw.db?v=${manifest.dbVersion}&t=${Date.now()}`, { cache: 'reload' });
    if (!dbResp.ok) return;
    const buf = await dbResp.arrayBuffer();
    const sha = await sha256HexBuffer(buf);
    if (sha !== manifest.sha256) return;

    if ('caches' in window) {
      const keys = await caches.keys();
      const targetCaches = keys.filter((k) => k.startsWith('taxlaw-india-'));
      for (const k of targetCaches) {
        const cache = await caches.open(k);
        await cache.put('./assets/taxlaw.db', new Response(buf, {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream' }
        }));
      }
    }
    state.otaReadyVersion = manifest.dbVersion;
    if (!state.activeSection && state.tab === 'home') render();
    showToast(`Corpus v${manifest.dbVersion} updated offline`);
  } catch {
    // Offline or network blocked; active cached corpus continues normally
  }
}

async function boot() {
  applyThemeAndFontSettings();
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  state.showIosInstallHint = isIos && !isStandalone;

  try {
    state.db = await openBrowserDatabase({
      onProgress: (txt) => {
        const el = document.getElementById('boot-status');
        if (el) el.textContent = txt;
      }
    });
    render();
    registerOfflineWorker();
    checkPwaCorpusOta();
  } catch (err) {
    appEl.innerHTML = `
      <div class="boot-splash">
        <h2>Failed to Initialize Corpus</h2>
        <p>${escapeHtml(err?.message || String(err))}</p>
      </div>
    `;
  }
}

boot();
