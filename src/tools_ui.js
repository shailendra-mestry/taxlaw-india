import {
  CII_ENTRIES,
  CAPITAL_ASSET_CLASSES,
  DEPRECIATION_ASSET_BLOCKS,
  DTAA_COUNTRIES,
  DTAA_PAYMENT_NATURES,
  NOTICE_PACKS,
  STATUTORY_ACTIONS,
  TDS_RULE_CATEGORIES,
  computeAdvanceTax,
  computeBlockDepreciation,
  computeCapGainsExemption,
  computeCapitalGains,
  computeFirmRemuneration,
  computeHouseProperty,
  computeLimitationDate,
  computeSalaryTax,
  evaluateAuditApplicability,
  evaluateDtaa,
  evaluateLossSetOff,
  evaluatePenaltyMatrix,
  evaluatePreAuditRedFlags,
  evaluatePresumptive,
  evaluateResidency,
  evaluateSec393Tds,
  formatInr,
  formatInrShorthand,
  searchSec393Tds
} from './engines.js';
import { recommendItrForm } from './engines.js';
import { escapeHtml } from './parser.js';
import { formatIndianDigits } from './motion.js';
import { ICONS } from './icons.js';

const TOOL_TABS = ['1961 ↔ 2025', 'Calculators', 'Wizards', 'Tax Rates', 'Calendar', 'Forms 2026'];
const CALC_DOMAINS = [
  { id: 'tax', label: 'Salary & HP' },
  { id: 'biz', label: 'Firm & WDV' },
  { id: 'cap', label: 'Cap Gains' },
  { id: 'adv', label: 'Adv & Pen' },
  { id: 'dtaa', label: 'TDS & DTAA' }
];
const WIZARD_MODES = ['Audit 63', 'Residency 6', 'ITR Form', '58 Presumptive', 'Deadlines', 'Notice Pack', 'Losses 108', 'Red Flags'];
const FORM_CATEGORIES = ['All', 'TDS & TCS', 'Audit & Reports', 'Certificates', 'Compliance', 'International', 'Transfer Pricing', 'NPO & Trusts', 'Appeals', 'PAN & TAN'];
const CAL_CATEGORIES = ['All', 'TDS/TCS', 'Tax Payment', 'ITR', 'Audit', 'Other IT Forms'];
const CAL_ENTITIES = ['All', 'Salaried', 'Company', 'Audit Case', 'Deductor'];

export function createInitialToolsState() {
  return {
    tab: 1, // Calculators default or 0 (1961 <-> 2025)
    mappingQuery: '',
    formsQuery: '',
    formsCategory: 'All',
    calCategory: 'All',
    calEntity: 'All',
    calcDomain: 'tax', // tax | biz | cap | adv | dtaa
    taxSub: 'salary', // salary | hp
    bizSub: 'firm', // firm | dep
    capSub: 'cg', // cg | exempt
    advSub: 'adv', // adv | pen
    tdsSub: 'matrix', // matrix | dtaa
    wizardIdx: 0,
    focusedNumericField: null,

    // Salary Tax state
    salary: {
      basicPlusDa: 900_000, hraReceived: 360_000, rentPaid: 300_000, isMetroCity: true,
      otherTaxableSalary: 240_000, employerNps: 0, salariedStdDedEnabled: true,
      hasMotorCarPerk: false, carPerkLargeEngine: false, hasChauffeur: false,
      loanPrincipal: 0, loanRateGapPct: 0, exemptGratuityOrLeave: 0,
      oldChapterViiiDeductions: 200_000, ageBracket: 0,
      showPerks: false
    },
    // House Property state (Sec 20–22)
    houseProp: {
      occupancyType: 'SELF_OCCUPIED',
      grossAnnualRent: 480_000,
      municipalTaxesPaid: 24_000,
      annualLoanInterest: 240_000,
      preConstructionTotalInterest: 0,
      within5YrAcquisitionCap: true,
      coOwnerSharePct: 100
    },
    // Firm / LLP Remuneration state (Sec 35(e))
    firmRem: {
      profitBeforePartnerPayout: 1_500_000,
      isBookLoss: false,
      partnerCapital: 2_000_000,
      interestRatePct: 12,
      actualRemuneration: 900_000,
      deedAuthorised: true,
      allWorkingPartners: true
    },
    // WDV Depreciation state (Sec 33 & Rule 25 Appendix I)
    depreciation: {
      blockId: 'PLANT_15',
      openingWdv: 2_000_000,
      additionsFullYear: 600_000,
      additionsHalfYear: 400_000,
      disposalProceeds: 0,
      isConcessionalRegime: true,
      claimAdditionalDep: false,
      allAssetsSold: false
    },
    // Capital Gains state
    capGains: {
      assetClass: 'LAND_BUILDING', saleConsideration: 10_000_000, transferExpenses: 100_000,
      costOfAcquisition: 4_000_000, costOfImprovement: 0, holdingMonths: 36,
      purchaseFy: '2018-19', saleFy: '2026-27',
      acquiredBeforeJuly23_2024: true, residentIndOrHuf: true, marginalSlabPct: 30
    },
    // Rollover Exemptions 82 / 85 / 86
    exempt: {
      sourceType: 'OTHER_LONG_TERM_ASSET', netSaleConsideration: 20_000_000,
      longTermCapitalGain: 12_000_000, investedInNewHouse: 10_000_000,
      investedInSec85Bonds: 2_000_000, effectiveTaxRatePct: 12.5
    },
    // Advance Tax state
    advTax: {
      totalEstimatedTax: 400_000, tdsTcsCredits: 50_000,
      q1Paid: 0, q2Paid: 0, q3Paid: 0, q4Paid: 0,
      lateReturnMonths: 0, lateReturnTotalIncome: 1_000_000, auditDelayMonths: 0,
      showLateFee: false
    },
    // Penalty Matrix state
    penalty: {
      assessedTaxAddition: 500_000, isMisreporting: false,
      expenseWithoutTds: 1_000_000, paidToNonResident: false,
      tdsDefaultAmount: 0, cashLoanSec185Amount: 0, cashReceiptSec186Amount: 0,
      showSecondary: false
    },
    // Sec 393 TDS Instant Matrix state
    tdsMatrix: {
      query: '', category: 'ALL', entryId: 'PROF_6_III_B',
      paymentAmount: 120_000, priorAnnualPayments: 0, noPan: false
    },
    // DTAA & Form 10F state
    dtaa: {
      isoCode: 'US', natureId: 'FTS', grossRemittance: 2_500_000, hasTrcAndForm10F: true
    },
    // Wizards states
    auditWiz: { isProfession: false, turnoverOrReceipts: 18_000_000, cashReceiptsPct: 3, cashPaymentsPct: 4, optedOutPresumptiveLockIn: false },
    resWiz: { daysCurrentYear: 190, daysPrev4Years: 420, daysPrev7Years: 800, yearsResidentInPrev10: 5, indianCitizenVisitingOrCrew: false, indianIncomeAbove15Lakh: false, notTaxResidentAnywhereElse: false },
    itrWiz: { entity: 'INDIVIDUAL_HUF', incomeAbove50Lakh: false, hasCapitalGainsOrMultipleHp: false, hasForeignAssetsOrDirectorOrUnlisted: false, hasBusinessOrProfession: false, usesPresumptiveSec58: false, agriIncomeAbove5000: false },
    presWiz: { isProfession: false, turnover: 12_000_000, digitalReceiptPct: 85, actualExpenses: 9_500_000 },
    limWiz: { actionId: 'BELATED_RETURN', referenceIsoDate: '2026-03-31', escapedIncomeAbove50L: false },
    noticeWiz: { selectedPackId: 'INQUIRY_268', checked: {} },
    lossWiz: {
      salaryIncome: 1_200_000, hpIncome: 0, businessProfit: 400_000, speculativeProfit: 0,
      stcgIncome: 150_000, ltcgIncome: 300_000,
      hpLoss: 250_000, businessLoss: 500_000, speculativeLoss: 80_000, stclLoss: 200_000, ltclLoss: 120_000, vdaLoss: 50_000,
      isNewRegime: false, filedOnTime: true
    },
    redFlagWiz: {
      cashExpenseSingleDay: 18_000, isTransportPayment: false,
      msmeOverduePayable: 125_000, statDuesUnpaidAfterItr: 0,
      cashLoanSec185: 0, cashReceiptSec186: 0,
      expenseWithoutTds35: 0, paidToNonResident: false
    }
  };
}

function renderNumRow(group, key, label, value, { unit = '₹', showShorthand = true, max = null } = {}) {
  const isInr = unit === '₹';
  const displayVal = isInr ? formatIndianDigits(value) : value;
  const stepChips = isInr
    ? `<div class="quick-step-row" data-step-target="${group}.${key}">
         <button type="button" class="step-chip" data-step-delta="100000">+1L</button>
         <button type="button" class="step-chip" data-step-delta="500000">+5L</button>
         <button type="button" class="step-chip" data-step-delta="2500000">+25L</button>
         <button type="button" class="step-chip" data-step-clear="1">Clear</button>
       </div>`
    : '';
  return `
    <div class="num-block">
      <div class="num-row">
        <span style="font-size:14.5px;font-weight:500;">${escapeHtml(label)}</span>
        <div class="num-input-box">
          <div class="num-input-wrap">
            ${isInr ? '<span style="color:var(--on-surface-var);font-weight:600;">₹</span>' : ''}
            <input type="text" inputmode="numeric" pattern="[0-9,]*"
                   class="num-input" data-num-path="${group}.${key}"
                   data-format="${isInr ? 'inr' : 'raw'}"
                   ${max !== null ? `data-max="${max}"` : ''}
                   value="${displayVal}" aria-label="${escapeHtml(label)}" />
            ${unit !== '₹' ? `<span style="color:var(--on-surface-var);font-size:12px;">${escapeHtml(unit)}</span>` : ''}
          </div>
          ${showShorthand && isInr ? `<span class="num-shorthand" data-shorthand="${group}.${key}">${formatInrShorthand(value)}</span>` : ''}
        </div>
      </div>
      ${stepChips}
    </div>
  `;
}

function renderToggleRow(group, key, label, sub, checked) {
  return `
    <label class="list-row" style="cursor:pointer;">
      <div style="flex:1;padding-right:12px;">
        <div style="font-size:14.5px;font-weight:500;">${escapeHtml(label)}</div>
        ${sub ? `<div style="font-size:12px;color:var(--on-surface-var);">${escapeHtml(sub)}</div>` : ''}
      </div>
      <input type="checkbox" data-bool-path="${group}.${key}" ${checked ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--primary);" />
    </label>
  `;
}

function renderBreakdownRow(label, value, emphasis = false) {
  return `
    <div class="list-row ${emphasis ? 'breakdown-emphasis' : ''}" style="padding:10px 16px;cursor:default;">
      <span style="font-size:14px;${emphasis ? 'font-weight:600;' : 'color:var(--on-surface-var);'}">${escapeHtml(label)}</span>
      <span class="tnum" style="font-size:14px;font-weight:${emphasis ? '700' : '600'};">${escapeHtml(value)}</span>
    </div>
  `;
}

export function renderToolsScreen(db, state) {
  const ts = state.tools;
  const subTabsHtml = TOOL_TABS.map((t, idx) =>
    `<button type="button" class="underline-tab ${ts.tab === idx ? 'selected' : ''}" data-tool-tab="${idx}">${t}</button>`
  ).join('');

  let bodyHtml = '';
  if (ts.tab === 0) bodyHtml = renderMappingsTab(db, ts);
  else if (ts.tab === 1) bodyHtml = renderCalculatorsTab(ts);
  else if (ts.tab === 2) bodyHtml = renderWizardsTab(ts);
  else if (ts.tab === 3) bodyHtml = renderTaxRatesTab();
  else if (ts.tab === 4) bodyHtml = renderCalendarTab(db, ts);
  else bodyHtml = renderFormsTab(db, ts);

  return `
    <div class="shell">
      <div class="masthead" style="margin-bottom:8px;">
        <div class="screen-title-row">
          <h1 class="screen-title">Tools</h1>
          <div class="header-actions">
            <button type="button" class="icon-btn" data-action="go-home" title="Home">${ICONS.home}</button>
            <button type="button" class="icon-btn" data-action="open-settings" title="Theme & Display Settings">${ICONS.settings}</button>
          </div>
        </div>
        <div class="underline-tabs">${subTabsHtml}</div>
      </div>
      <div id="tools-body">${bodyHtml}</div>
    </div>
  `;
}

// Live refresh helper for Calculator/Wizard tickets without rebuilding <input> elements
export function buildLiveTicketAndResults(ts) {
  if (ts.tab === 1) {
    if (ts.calcDomain === 'tax') {
      return ts.taxSub === 'salary' ? renderSalaryResultsHtml(ts.salary) : renderHousePropertyResultsHtml(ts.houseProp);
    }
    if (ts.calcDomain === 'biz') {
      return ts.bizSub === 'firm' ? renderFirmRemunerationResultsHtml(ts.firmRem) : renderDepreciationResultsHtml(ts.depreciation);
    }
    if (ts.calcDomain === 'cap') {
      return ts.capSub === 'cg' ? renderCapGainsResultsHtml(ts.capGains) : renderExemptionsResultsHtml(ts.exempt);
    }
    if (ts.calcDomain === 'adv') {
      return ts.advSub === 'adv' ? renderAdvTaxResultsHtml(ts.advTax) : renderPenaltyResultsHtml(ts.penalty);
    }
    return ts.tdsSub === 'matrix' ? renderTdsMatrixResultsHtml(ts.tdsMatrix) : renderDtaaResultsHtml(ts.dtaa);
  }
  if (ts.tab === 2) {
    if (ts.wizardIdx === 0) return renderAuditWizardResultHtml(ts.auditWiz);
    if (ts.wizardIdx === 1) return renderResidencyWizardResultHtml(ts.resWiz);
    if (ts.wizardIdx === 2) return renderItrWizardResultHtml(ts.itrWiz);
    if (ts.wizardIdx === 3) return renderPresumptiveWizardResultHtml(ts.presWiz);
    if (ts.wizardIdx === 4) return renderLimitationResultHtml(ts.limWiz);
    if (ts.wizardIdx === 6) return renderLossWizardResultHtml(ts.lossWiz);
    if (ts.wizardIdx === 7) return renderRedFlagWizardResultHtml(ts.redFlagWiz);
  }
  return null;
}

function renderMappingsTab(db, ts) {
  const rows = db.getSectionMappings(ts.mappingQuery);
  const cards = rows.map((m) => `
    <div class="card" style="padding:14px 16px;">
      <div style="font-size:12px;font-weight:600;color:var(--secondary);margin-bottom:8px;">${escapeHtml(m.topic)}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" data-open-section="${m.sec2025Id || ''}"
                style="text-align:left;padding:10px;border-radius:10px;border:none;background:var(--primary-container);color:var(--on-primary-container);cursor:pointer;">
          <div style="font-size:11px;font-weight:600;color:var(--primary);">Act 2025 · Sec ${escapeHtml(m.sec2025Number)}</div>
          <div style="font-size:12.5px;margin-top:2px;">${escapeHtml(m.sec2025Title)}</div>
        </button>
        <button type="button" data-open-section="${m.sec1961Id || ''}"
                style="text-align:left;padding:10px;border-radius:10px;border:none;background:var(--surface-var);color:var(--on-bg);cursor:pointer;">
          <div style="font-size:11px;font-weight:600;color:var(--on-surface-var);">Act 1961 · Sec ${escapeHtml(m.sec1961Number)}</div>
          <div style="font-size:12.5px;margin-top:2px;">${escapeHtml(m.sec1961Title)}</div>
        </button>
      </div>
      ${m.notes ? `<div style="font-size:12px;color:var(--on-surface-var);margin-top:8px;">${escapeHtml(m.notes)}</div>` : ''}
      ${(m.sec2025Id && m.sec1961Id) ? `
        <button type="button" data-compare-pair="${m.sec2025Id}:${m.sec1961Id}"
                style="margin-top:8px;border:none;background:none;padding:2px 0;color:var(--primary);font-size:12.5px;font-weight:600;cursor:pointer;">
          Compare Side-by-Side →
        </button>
      ` : ''}
    </div>
  `).join('');

  return `
    <div class="search-input-wrap" style="margin-bottom:12px;">
      <span>${ICONS.search}</span>
      <input type="search" class="search-input" id="mapping-query-input" value="${escapeHtml(ts.mappingQuery)}"
             placeholder="Search 1961 or 2025 section (e.g. 80C, 115BAC, 54F)" />
    </div>
    <div class="section-label">${rows.length} section mappings</div>
    <div id="mapping-list" style="display:flex;flex-direction:column;gap:12px;">${cards}</div>
  `;
}

function renderCalculatorsTab(ts) {
  const domainSeg = CALC_DOMAINS.map((d) =>
    `<button type="button" class="chip-btn ${ts.calcDomain === d.id ? 'selected' : ''}" data-calc-domain="${d.id}">${d.label}</button>`
  ).join('');

  let inner = '';
  if (ts.calcDomain === 'tax') {
    const subSeg = `
      <div class="h-scroll" style="margin-bottom:12px;">
        <button type="button" class="chip-btn ${ts.taxSub === 'salary' ? 'selected' : ''}" data-tax-sub="salary">Salary (19/202)</button>
        <button type="button" class="chip-btn ${ts.taxSub === 'hp' ? 'selected' : ''}" data-tax-sub="hp">House Prop (20–22)</button>
      </div>
    `;
    if (ts.taxSub === 'salary') {
      const s = ts.salary;
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderSalaryResultsHtml(s)}</div>
        <div class="section-label">Salary & Deductions</div>
        <div class="card">
          ${renderNumRow('salary', 'basicPlusDa', 'Basic + DA', s.basicPlusDa)}
          <div class="inset-divider"></div>
          ${renderNumRow('salary', 'hraReceived', 'HRA Received', s.hraReceived)}
          <div class="inset-divider"></div>
          ${renderNumRow('salary', 'rentPaid', 'Annual Rent Paid', s.rentPaid)}
          <div class="inset-divider"></div>
          ${renderToggleRow('salary', 'isMetroCity', 'Metro City (50% HRA limit)', 'Delhi, Mumbai, Kolkata or Chennai', s.isMetroCity)}
          <div class="inset-divider"></div>
          ${renderNumRow('salary', 'otherTaxableSalary', 'Allowances / Bonus / Other', s.otherTaxableSalary)}
          <div class="inset-divider"></div>
          ${renderNumRow('salary', 'oldChapterViiiDeductions', 'Old Regime Ch. VIII (80C/D)', s.oldChapterViiiDeductions)}
          <div class="inset-divider"></div>
          ${renderToggleRow('salary', 'salariedStdDedEnabled', 'Standard Deduction (§ 19)', '₹75,000 New / ₹50,000 Old', s.salariedStdDedEnabled)}
        </div>
        <div class="card section-gap">
          <button type="button" class="list-row" data-toggle-section="salary.showPerks">
            <span style="font-weight:600;font-size:14px;">Rule 15 Perquisites, NPS & Exempt Retirals</span>
            <span style="font-size:12px;color:var(--primary);">${s.showPerks ? 'Hide' : 'Expand'}</span>
          </button>
          ${s.showPerks ? `
            <div class="inset-divider"></div>
            ${renderNumRow('salary', 'employerNps', 'Employer NPS Contribution', s.employerNps)}
            <div class="inset-divider"></div>
            ${renderToggleRow('salary', 'hasMotorCarPerk', 'Motor Car Perquisite (Rule 15)', 'Employer car partly personal (₹5,000 / ₹7,000 pm)', s.hasMotorCarPerk)}
            <div class="inset-divider"></div>
            ${renderToggleRow('salary', 'carPerkLargeEngine', 'Engine > 1.6 Litre', '₹7,000/mo vs ₹5,000/mo', s.carPerkLargeEngine)}
            <div class="inset-divider"></div>
            ${renderToggleRow('salary', 'hasChauffeur', 'Chauffeur Provided', '+₹3,000/mo perquisite', s.hasChauffeur)}
            <div class="inset-divider"></div>
            ${renderNumRow('salary', 'exemptGratuityOrLeave', 'Exempt Gratuity / Leave', s.exemptGratuityOrLeave)}
          ` : ''}
        </div>
      `;
    } else {
      const h = ts.houseProp;
      const isLetOut = h.occupancyType === 'LET_OUT';
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderHousePropertyResultsHtml(h)}</div>
        <div class="section-label">Occupancy & Property Profile (§ 20–22)</div>
        <div class="segmented" data-seg-key="hp-occ" style="margin-bottom:12px;">
          <span class="sliding-pill" aria-hidden="true"></span>
          <button type="button" class="${!isLetOut ? 'selected' : ''}" data-set-choice="houseProp.occupancyType:SELF_OCCUPIED">Self-Occupied (§ 21(6))</button>
          <button type="button" class="${isLetOut ? 'selected' : ''}" data-set-choice="houseProp.occupancyType:LET_OUT">Let-Out / Deemed</button>
        </div>
        <div class="card">
          ${isLetOut ? `
            ${renderNumRow('houseProp', 'grossAnnualRent', 'Gross Annual Value / Rent (§ 21(1))', h.grossAnnualRent)}
            <div class="inset-divider"></div>
            ${renderNumRow('houseProp', 'municipalTaxesPaid', 'Municipal Taxes Paid (§ 21(3))', h.municipalTaxesPaid)}
            <div class="inset-divider"></div>
          ` : ''}
          ${renderNumRow('houseProp', 'annualLoanInterest', 'Home Loan Interest (§ 22(1)(b))', h.annualLoanInterest)}
          <div class="inset-divider"></div>
          ${renderNumRow('houseProp', 'preConstructionTotalInterest', 'Total Pre-Construction Int. (1/5th)', h.preConstructionTotalInterest)}
          <div class="inset-divider"></div>
          ${renderNumRow('houseProp', 'coOwnerSharePct', 'Ownership Share %', h.coOwnerSharePct, { unit: '%', showShorthand: false, max: 100 })}
          ${!isLetOut ? `
            <div class="inset-divider"></div>
            ${renderToggleRow('houseProp', 'within5YrAcquisitionCap', 'Completed Within 5 Yrs (§ 22(2)(a))', 'Unchecked caps Self-Occupied interest at ₹30,000 u/s 22(2)(b)', h.within5YrAcquisitionCap)}
          ` : ''}
        </div>
      `;
    }
  } else if (ts.calcDomain === 'biz') {
    const subSeg = `
      <div class="h-scroll" style="margin-bottom:12px;">
        <button type="button" class="chip-btn ${ts.bizSub === 'firm' ? 'selected' : ''}" data-biz-sub="firm">Firm § 35(e)</button>
        <button type="button" class="chip-btn ${ts.bizSub === 'dep' ? 'selected' : ''}" data-biz-sub="dep">Depreciation § 33</button>
      </div>
    `;
    if (ts.bizSub === 'firm') {
      const f = ts.firmRem;
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderFirmRemunerationResultsHtml(f)}</div>
        <div class="section-label">Firm / LLP Profit & Partner Payouts</div>
        <div class="card">
          ${renderNumRow('firmRem', 'profitBeforePartnerPayout', 'Profit Before Partner Int. & Sal.', f.profitBeforePartnerPayout)}
          <div class="inset-divider"></div>
          ${renderToggleRow('firmRem', 'isBookLoss', 'Net Book Loss', 'Applies ₹3,00,000 minimum loss remuneration cap u/s 35(e)', f.isBookLoss)}
          <div class="inset-divider"></div>
          ${renderNumRow('firmRem', 'partnerCapital', 'Eligible Partner Capital', f.partnerCapital)}
          <div class="inset-divider"></div>
          ${renderNumRow('firmRem', 'interestRatePct', 'Deed Interest Rate % p.a.', f.interestRatePct, { unit: '%', showShorthand: false, max: 50 })}
          <div class="inset-divider"></div>
          ${renderNumRow('firmRem', 'actualRemuneration', 'Working Partner Remuneration', f.actualRemuneration)}
          <div class="inset-divider"></div>
          ${renderToggleRow('firmRem', 'deedAuthorised', 'Authorised by Partnership Deed', 'Mandatory u/s 35(e)(ii)', f.deedAuthorised)}
          <div class="inset-divider"></div>
          ${renderToggleRow('firmRem', 'allWorkingPartners', 'Paid Only to Working Partners', 'Non-working partner salary disallowed u/s 35(e)(i)', f.allWorkingPartners)}
        </div>
      `;
    } else {
      const dep = ts.depreciation;
      const blockChips = DEPRECIATION_ASSET_BLOCKS.map((b) =>
        `<button type="button" class="chip-btn ${dep.blockId === b.id ? 'selected' : ''}" data-set-choice="depreciation.blockId:${b.id}">${escapeHtml(b.label)}</button>`
      ).join('');
      const selectedBlock = DEPRECIATION_ASSET_BLOCKS.find((b) => b.id === dep.blockId) || DEPRECIATION_ASSET_BLOCKS[0];
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderDepreciationResultsHtml(dep)}</div>
        <div class="section-label">Rule 25 Appendix I Asset Block</div>
        <div class="h-scroll" style="margin-bottom:10px;">${blockChips}</div>
        <div class="card">
          ${renderNumRow('depreciation', 'openingWdv', 'Opening WDV of Block', dep.openingWdv)}
          <div class="inset-divider"></div>
          ${renderNumRow('depreciation', 'additionsFullYear', 'Additions ≥ 180 Days (Full Rate)', dep.additionsFullYear)}
          <div class="inset-divider"></div>
          ${renderNumRow('depreciation', 'additionsHalfYear', 'Additions < 180 Days (50% Rate · § 33(4))', dep.additionsHalfYear)}
          <div class="inset-divider"></div>
          ${renderNumRow('depreciation', 'disposalProceeds', 'Asset Sale / Scrap Proceeds', dep.disposalProceeds)}
          <div class="inset-divider"></div>
          ${renderToggleRow('depreciation', 'isConcessionalRegime', 'New / Concessional Regime (§ 202 / 200)', 'Caps rate at 40% (Rule 25(2)) & disables § 33(8) additional dep.', dep.isConcessionalRegime)}
          ${selectedBlock.additionalEligible ? `
            <div class="inset-divider"></div>
            ${renderToggleRow('depreciation', 'claimAdditionalDep', 'New Manufacturing Plant (§ 33(8))', '+20% (+10% if <180d) Old Regime additional depreciation', dep.claimAdditionalDep)}
          ` : ''}
          <div class="inset-divider"></div>
          ${renderToggleRow('depreciation', 'allAssetsSold', 'Block Ceased (All Assets Sold)', 'Treats remaining WDV as STCL u/s 74', dep.allAssetsSold)}
        </div>
      `;
    }
  } else if (ts.calcDomain === 'cap') {
    const subSeg = `
      <div class="h-scroll" style="margin-bottom:12px;">
        <button type="button" class="chip-btn ${ts.capSub === 'cg' ? 'selected' : ''}" data-cap-sub="cg">Cap Gains (196-198)</button>
        <button type="button" class="chip-btn ${ts.capSub === 'exempt' ? 'selected' : ''}" data-cap-sub="exempt">Exemptions (82/85/86)</button>
      </div>
    `;
    if (ts.capSub === 'cg') {
      const c = ts.capGains;
      const clsChips = CAPITAL_ASSET_CLASSES.map((a) =>
        `<button type="button" class="chip-btn ${c.assetClass === a.id ? 'selected' : ''}" data-set-choice="capGains.assetClass:${a.id}">${a.label}</button>`
      ).join('');
      const fyOptions = CII_ENTRIES.map(([fy]) => `<option value="${fy}" ${fy === c.purchaseFy ? 'selected' : ''}>${fy}</option>`).join('');
      const saleFyOpts = CII_ENTRIES.map(([fy]) => `<option value="${fy}" ${fy === c.saleFy ? 'selected' : ''}>${fy}</option>`).join('');
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderCapGainsResultsHtml(c)}</div>
        <div class="section-label">Asset & Consideration</div>
        <div class="h-scroll" style="margin-bottom:10px;">${clsChips}</div>
        <div class="card">
          ${renderNumRow('capGains', 'saleConsideration', 'Sale Consideration', c.saleConsideration)}
          <div class="inset-divider"></div>
          ${renderNumRow('capGains', 'transferExpenses', 'Transfer / Brokerage', c.transferExpenses)}
          <div class="inset-divider"></div>
          ${renderNumRow('capGains', 'costOfAcquisition', 'Cost of Acquisition', c.costOfAcquisition)}
          <div class="inset-divider"></div>
          ${renderNumRow('capGains', 'holdingMonths', 'Holding Period', c.holdingMonths, { unit: 'mo', showShorthand: false })}
          <div class="inset-divider"></div>
          <div class="list-row" style="cursor:default;">
            <span style="font-size:14.5px;font-weight:500;">Purchase / Sale FY (CII)</span>
            <div style="display:flex;gap:6px;">
              <select data-select-path="capGains.purchaseFy" style="padding:6px 8px;border-radius:8px;border:1px solid var(--outline);background:var(--surface-var);">${fyOptions}</select>
              <select data-select-path="capGains.saleFy" style="padding:6px 8px;border-radius:8px;border:1px solid var(--outline);background:var(--surface-var);">${saleFyOpts}</select>
            </div>
          </div>
          <div class="inset-divider"></div>
          ${renderToggleRow('capGains', 'acquiredBeforeJuly23_2024', 'Acquired before 23 Jul 2024', 'Sec 197(3) 20% indexation grandfathering', c.acquiredBeforeJuly23_2024)}
          <div class="inset-divider"></div>
          ${renderToggleRow('capGains', 'residentIndOrHuf', 'Resident Individual / HUF', 'Required for grandfathering option', c.residentIndOrHuf)}
        </div>
      `;
    } else {
      const e = ts.exempt;
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderExemptionsResultsHtml(e)}</div>
        <div class="section-label">Rollover Inputs (Sec 82 / 85 / 86)</div>
        <div class="segmented" data-seg-key="exempt-src" style="margin-bottom:12px;">
          <span class="sliding-pill" aria-hidden="true"></span>
          <button type="button" class="${e.sourceType === 'RESIDENTIAL_HOUSE' ? 'selected' : ''}" data-set-choice="exempt.sourceType:RESIDENTIAL_HOUSE">House Sale (Sec 82)</button>
          <button type="button" class="${e.sourceType === 'OTHER_LONG_TERM_ASSET' ? 'selected' : ''}" data-set-choice="exempt.sourceType:OTHER_LONG_TERM_ASSET">Other Asset (Sec 86)</button>
        </div>
        <div class="card">
          ${renderNumRow('exempt', 'netSaleConsideration', 'Net Sale Consideration', e.netSaleConsideration)}
          <div class="inset-divider"></div>
          ${renderNumRow('exempt', 'longTermCapitalGain', 'Long-Term Capital Gain', e.longTermCapitalGain)}
          <div class="inset-divider"></div>
          ${renderNumRow('exempt', 'investedInNewHouse', 'New Residential House Cost', e.investedInNewHouse)}
          <div class="inset-divider"></div>
          ${renderNumRow('exempt', 'investedInSec85Bonds', '54EC / Sec 85 Bonds (Cap ₹50L)', e.investedInSec85Bonds)}
        </div>
      `;
    }
  } else if (ts.calcDomain === 'adv') {
    const subSeg = `
      <div class="h-scroll" style="margin-bottom:12px;">
        <button type="button" class="chip-btn ${ts.advSub === 'adv' ? 'selected' : ''}" data-adv-sub="adv">Adv Tax (408/425)</button>
        <button type="button" class="chip-btn ${ts.advSub === 'pen' ? 'selected' : ''}" data-adv-sub="pen">Penalties (439/35)</button>
      </div>
    `;
    if (ts.advSub === 'adv') {
      const a = ts.advTax;
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderAdvTaxResultsHtml(a)}</div>
        <div class="section-label">Estimated Liability & Instalments</div>
        <div class="card">
          ${renderNumRow('advTax', 'totalEstimatedTax', 'Total Estimated Tax + Cess', a.totalEstimatedTax)}
          <div class="inset-divider"></div>
          ${renderNumRow('advTax', 'tdsTcsCredits', 'TDS / TCS Credits', a.tdsTcsCredits)}
          <div class="inset-divider"></div>
          ${renderNumRow('advTax', 'q1Paid', 'Q1 Paid (by 15 Jun · 15%)', a.q1Paid)}
          <div class="inset-divider"></div>
          ${renderNumRow('advTax', 'q2Paid', 'Q2 Paid (by 15 Sep · 45%)', a.q2Paid)}
          <div class="inset-divider"></div>
          ${renderNumRow('advTax', 'q3Paid', 'Q3 Paid (by 15 Dec · 75%)', a.q3Paid)}
          <div class="inset-divider"></div>
          ${renderNumRow('advTax', 'q4Paid', 'Q4 Paid (by 15 Mar · 100%)', a.q4Paid)}
        </div>
        <div class="card section-gap">
          <button type="button" class="list-row" data-toggle-section="advTax.showLateFee">
            <span style="font-weight:600;font-size:14px;">Late Return & Audit Fees (Sec 423/428)</span>
            <span style="font-size:12px;color:var(--primary);">${a.showLateFee ? 'Hide' : 'Expand'}</span>
          </button>
          ${a.showLateFee ? `
            <div class="inset-divider"></div>
            ${renderNumRow('advTax', 'lateReturnMonths', 'Late Return Delay', a.lateReturnMonths, { unit: 'mo', showShorthand: false })}
            <div class="inset-divider"></div>
            ${renderNumRow('advTax', 'auditDelayMonths', 'Tax Audit Delay', a.auditDelayMonths, { unit: 'mo', showShorthand: false })}
          ` : ''}
        </div>
      `;
    } else {
      const p = ts.penalty;
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderPenaltyResultsHtml(p)}</div>
        <div class="section-label">Exposure Inputs</div>
        <div class="card">
          ${renderNumRow('penalty', 'assessedTaxAddition', 'Tax on Assessed Addition', p.assessedTaxAddition)}
          <div class="inset-divider"></div>
          <div style="padding:12px 16px;">
            <div style="font-size:12px;color:var(--on-surface-var);margin-bottom:6px;">Sec 439 Severity Tier</div>
            <div class="segmented" data-seg-key="penalty-tier">
              <span class="sliding-pill" aria-hidden="true"></span>
              <button type="button" class="${!p.isMisreporting ? 'selected' : ''}" data-set-bool="penalty.isMisreporting:false">Under-report (50%)</button>
              <button type="button" class="${p.isMisreporting ? 'selected' : ''}" data-set-bool="penalty.isMisreporting:true">Misreport (200%)</button>
            </div>
          </div>
          <div class="inset-divider"></div>
          ${renderNumRow('penalty', 'expenseWithoutTds', 'Expense Without TDS (§ 35)', p.expenseWithoutTds)}
          <div class="inset-divider"></div>
          ${renderToggleRow('penalty', 'paidToNonResident', 'Payment to Non-Resident (100%)', 'Unchecked = 30% domestic disallowance u/s 35', p.paidToNonResident)}
        </div>
        <div class="card section-gap">
          <button type="button" class="list-row" data-toggle-section="penalty.showSecondary">
            <span style="font-weight:600;font-size:14px;">TDS Default & Cash Limits (§ 448/450/451)</span>
            <span style="font-size:12px;color:var(--primary);">${p.showSecondary ? 'Hide' : 'Expand'}</span>
          </button>
          ${p.showSecondary ? `
            <div class="inset-divider"></div>
            ${renderNumRow('penalty', 'tdsDefaultAmount', 'TDS Non-Deduction (§ 448)', p.tdsDefaultAmount)}
            <div class="inset-divider"></div>
            ${renderNumRow('penalty', 'cashLoanSec185Amount', 'Cash Loan / Deposit (≥₹20k · § 450)', p.cashLoanSec185Amount)}
            <div class="inset-divider"></div>
            ${renderNumRow('penalty', 'cashReceiptSec186Amount', 'Cash Receipt (≥₹2L · § 451)', p.cashReceiptSec186Amount)}
          ` : ''}
        </div>
      `;
    }
  } else {
    const subSeg = `
      <div class="h-scroll" style="margin-bottom:12px;">
        <button type="button" class="chip-btn ${ts.tdsSub === 'matrix' ? 'selected' : ''}" data-tds-sub="matrix">TDS & TCS (393/394)</button>
        <button type="button" class="chip-btn ${ts.tdsSub === 'dtaa' ? 'selected' : ''}" data-tds-sub="dtaa">DTAA & Form 10F</button>
      </div>
    `;
    if (ts.tdsSub === 'matrix') {
      const m = ts.tdsMatrix;
      const matches = searchSec393Tds(m.query, m.category);
      const selected = matches.find((e) => e.id === m.entryId) || searchSec393Tds('', 'ALL').find((e) => e.id === m.entryId) || matches[0];
      const catChips = TDS_RULE_CATEGORIES.map((c) =>
        `<button type="button" class="chip-btn ${m.category === c.id ? 'selected' : ''}" data-tds-cat="${c.id}">${escapeHtml(c.label)}</button>`
      ).join('');
      const rowsHtml = matches.length ? matches.map((item, idx) => {
        const isSel = selected && item.id === selected.id;
        return `
          ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
          <button type="button" class="list-row" data-select-tds-id="${item.id}"
                  style="${isSel ? 'background:color-mix(in srgb,var(--primary-container) 65%,transparent);' : ''}">
            <div style="flex:1;min-width:0;">
              <div style="font-size:14.5px;font-weight:${isSel ? '700' : '600'};color:${isSel ? 'var(--primary)' : 'var(--on-bg)'};">${escapeHtml(item.title)}</div>
              <div style="font-size:11.5px;color:var(--on-surface-var);margin-top:2px;">§ ${escapeHtml(item.act2025Clause)} · Old ${escapeHtml(item.act1961Ref)} · ${escapeHtml(item.thresholdLabel)} · ${escapeHtml(item.formNumber)}</div>
            </div>
            <span class="tnum" style="font-weight:600;font-size:15px;color:var(--secondary);">${item.ratePct}%</span>
          </button>
        `;
      }).join('') : `<div style="padding:16px;font-size:13px;color:var(--on-surface-var);">No § 393 / § 394 rules match "${escapeHtml(m.query)}".</div>`;

      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderTdsMatrixResultsHtml(m)}</div>
        <div class="section-label">Payment & Aggregate Inputs</div>
        <div class="card">
          ${renderNumRow('tdsMatrix', 'paymentAmount', selected?.isTcs ? 'Gross Receipt / Sale Value' : 'Current Invoice / Payment', m.paymentAmount)}
          <div class="inset-divider"></div>
          ${renderNumRow('tdsMatrix', 'priorAnnualPayments', 'Prior Same Year (Agg.)', m.priorAnnualPayments)}
          <div class="inset-divider"></div>
          ${renderToggleRow('tdsMatrix', 'noPan', 'No PAN Furnished (§ 397)', `Higher rate applies (${selected ? selected.noPanRatePct : 20}% u/s 397(2)(b))`, m.noPan)}
        </div>
        <div class="section-label" id="tds-matrix-count">§ 393 / § 394 Instant Matrix (${matches.length} ${matches.length === 1 ? 'provision' : 'provisions'})</div>
        <div class="search-input-wrap" style="margin-bottom:8px;">
          <span>${ICONS.search}</span>
          <input type="search" id="tds-query-input" class="search-input" value="${escapeHtml(m.query)}"
                 placeholder="Filter: 194J, 194T, 206C, LRS, tour, rent…" />
        </div>
        <div class="h-scroll" style="margin-bottom:10px;">${catChips}</div>
        <div class="card" id="tds-matrix-list">${rowsHtml}</div>
      `;
    } else {
      const d = ts.dtaa;
      const countryPills = DTAA_COUNTRIES.map((c) =>
        `<button type="button" class="chip-btn ${d.isoCode === c.isoCode ? 'selected' : ''}" data-set-choice="dtaa.isoCode:${c.isoCode}">${c.isoCode} · ${c.countryName}</button>`
      ).join('');
      const naturePills = DTAA_PAYMENT_NATURES.map((n) =>
        `<button type="button" class="chip-btn ${d.natureId === n.id ? 'selected' : ''}" data-set-choice="dtaa.natureId:${n.id}">${n.label}</button>`
      ).join('');
      inner = `
        ${subSeg}
        <div id="live-tool-result">${renderDtaaResultsHtml(d)}</div>
        <div class="section-label">Treaty Country & Payment Nature</div>
        <div class="h-scroll" style="margin-bottom:8px;">${countryPills}</div>
        <div class="h-scroll" style="margin-bottom:12px;">${naturePills}</div>
        <div class="card">
          ${renderNumRow('dtaa', 'grossRemittance', 'Gross Remittance (INR)', d.grossRemittance)}
          <div class="inset-divider"></div>
          ${renderToggleRow('dtaa', 'hasTrcAndForm10F', 'Valid TRC & Form 10F Held', 'Mandatory u/s 159(8) for treaty rate relief', d.hasTrcAndForm10F)}
        </div>
      `;
    }
  }

  return `
    <div class="h-scroll" style="margin-bottom:12px;">${domainSeg}</div>
    ${inner}
  `;
}

function renderHousePropertyResultsHtml(h) {
  const res = computeHouseProperty(h);
  const oldLabel = res.oldTaxableHpIncome < 0 ? `Loss ${formatInr(Math.abs(res.oldTaxableHpIncome))}` : `Income ${formatInr(res.oldTaxableHpIncome)}`;
  const newLabel = res.newTaxableHpIncome < 0 ? `Loss ${formatInr(Math.abs(res.newTaxableHpIncome))}` : `Income ${formatInr(res.newTaxableHpIncome)}`;
  const heroAmt = res.isSelfOccupied ? res.oldInterestAllowed : Math.abs(res.oldTaxableHpIncome);
  const eyebrow = res.isSelfOccupied
    ? `SELF-OCCUPIED (${res.sharePct}% SHARE) · OLD REGIME DEDUCTION`
    : `LET-OUT PROPERTY (${res.sharePct}% SHARE) · § 20–22`;
  const summary = `House Property § 20–22 (${res.isSelfOccupied ? 'SO' : 'Let-Out'}, ${res.sharePct}%) · Old ${oldLabel} vs New ${newLabel}`;
  return `
    <div class="ticket ${res.oldTaxableHpIncome <= 0 ? 'tone-jade' : 'tone-brass'}">
      <div class="ticket-eyebrow">${eyebrow}</div>
      <div class="ticket-hero">${formatInr(heroAmt)}</div>
      <div class="ticket-sub">Old Regime: ${oldLabel} · New Regime (§ 202): ${newLabel}</div>
      <div style="font-size:12px;color:#A6C9D8;margin-top:6px;">${escapeHtml(res.advisoryNote)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="House Property § 20–22|House Property|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:21">§ 21 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:22">§ 22 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:109">§ 109 →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Net Annual Value (Share Adjusted)', formatInr(res.netAnnualValue))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('30% Standard Deduction (§ 22(1)(a))', formatInr(res.stdDeduction30))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Interest Allowed (Old vs New)', `${formatInr(res.oldInterestAllowed)} vs ${formatInr(res.newInterestAllowed)}`)}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Cross-Head Loss Set-Off (§ 109(1)(b))', `${formatInr(res.oldInterHeadSetOff)} (New: ₹0)`, true)}
      ${res.oldCarryForward110 > 0 ? `<div class="inset-divider"></div>${renderBreakdownRow('Old Regime Loss Carry-Forward (§ 110)', formatInr(res.oldCarryForward110))}` : ''}
    </div>
  `;
}

function renderFirmRemunerationResultsHtml(f) {
  const res = computeFirmRemuneration(f);
  const hasExcess = res.totalDisallowed35e > 0;
  const summary = `Firm § 35(e) · Book Profit ${formatInr(res.bookProfit)} · Max Rem ${formatInr(res.maxAllowableRemuneration)} · Firm Tax ${formatInr(res.firmTotalTax)}`;
  return `
    <div class="ticket ${hasExcess ? 'tone-verm' : 'tone-jade'}">
      <div class="ticket-eyebrow">FIRM / LLP REMUNERATION CAP · § 35(e)</div>
      <div class="ticket-hero">${formatInr(res.maxAllowableRemuneration)}</div>
      <div class="ticket-sub">Allowable Claim: ${formatInr(res.allowableRemuneration)} · Firm Tax (30%+Cess): ${formatInr(res.firmTotalTax)}</div>
      <div style="font-size:12px;color:${hasExcess ? '#E69482' : '#A6C9D8'};margin-top:6px;">${escapeHtml(res.advisoryNote)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Firm Remuneration § 35(e)|Firm Tax|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:35(e)">§ 35(e) →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:393">§ 393 (194T) →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Book Profit (after ≤12% Int.)', formatInr(res.bookProfit))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Partner Interest Allowed vs Excess', `${formatInr(res.allowableInterest)} / ${formatInr(res.disallowedInterest)}`)}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Disallowed § 35(e) Add-Back', formatInr(res.totalDisallowed35e))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Firm Taxable Income', formatInr(res.firmTaxableIncome), true)}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Est. TDS u/s 393(3) Sl. 7 (10%, >₹20k)', formatInr(res.tds194TEstimate))}
    </div>
  `;
}

function renderDepreciationResultsHtml(dep) {
  const res = computeBlockDepreciation(dep);
  const summary = `WDV Dep § 33 (${res.block.label}) · Dep ${formatInr(res.totalDepreciation)} · Closing WDV ${formatInr(res.closingWdv)}`;
  return `
    <div class="ticket ${res.stcgOnBlockDepletion > 0 ? 'tone-verm' : 'tone-brass'}">
      <div class="ticket-eyebrow">BLOCK DEPRECIATION · § 33 & RULE 25 (${res.effectiveRatePct}%)</div>
      <div class="ticket-hero">${formatInr(res.totalDepreciation)}</div>
      <div class="ticket-sub">Closing WDV: ${formatInr(res.closingWdv)} · Normal: ${formatInr(res.normalDepreciation)}${res.additionalDep > 0 ? ` · Addl: ${formatInr(res.additionalDep)}` : ''}</div>
      <div style="font-size:12px;color:#A6C9D8;margin-top:6px;">${escapeHtml(res.advisoryNote)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Depreciation § 33 (${escapeHtml(res.block.label)})|WDV Block|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:33">§ 33 →</button>
        <button type="button" class="ticket-btn" data-open-ref="rules_2026:Rule 25">Rule 25 →</button>
        <button type="button" class="ticket-btn" data-open-ref="rules_2026:Appendix I">Appendix I →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow(`Full-Rate Base (${res.effectiveRatePct}%)`, `${formatInr(res.fullRateBase)} → ${formatInr(res.normalDepFull)}`)}
      <div class="inset-divider"></div>
      ${renderBreakdownRow(`Half-Rate <180d Base (${res.effectiveRatePct / 2}%)`, `${formatInr(res.halfRateBase)} → ${formatInr(res.normalDepHalf)}`)}
      ${res.additionalDep > 0 || res.additionalDepDeferredNextYear > 0 ? `
        <div class="inset-divider"></div>
        ${renderBreakdownRow('Additional Dep. (§ 33(8)–(9))', `${formatInr(res.additionalDep)}${res.additionalDepDeferredNextYear > 0 ? ` (+${formatInr(res.additionalDepDeferredNextYear)} next yr)` : ''}`)}
      ` : ''}
      ${res.stcgOnBlockDepletion > 0 ? `<div class="inset-divider"></div>${renderBreakdownRow('STCG on Block Depletion (§ 74)', formatInr(res.stcgOnBlockDepletion))}` : ''}
      ${res.stclOnEmptyBlock > 0 ? `<div class="inset-divider"></div>${renderBreakdownRow('Terminal STCL (§ 74)', formatInr(res.stclOnEmptyBlock))}` : ''}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Closing WDV Carried Forward', formatInr(res.closingWdv), true)}
    </div>
  `;
}

function renderSalaryResultsHtml(s) {
  const res = computeSalaryTax(s);
  const newWins = res.newRegimeSavings >= 0;
  const diffAbs = Math.abs(res.newRegimeSavings);
  const betterLabel = diffAbs === 0 ? 'BOTH REGIMES EQUAL' : newWins ? 'NEW REGIME (§ 202) SAVES' : 'OLD REGIME SAVES';
  const summary = `Salary Tax AY 2026-27 · Gross ${formatInr(res.newRegime.grossIncome)} · New ${formatInr(res.newRegime.totalTax)} vs Old ${formatInr(res.oldRegime.totalTax)}`;
  return `
    <div class="ticket ${diffAbs === 0 ? 'tone-brass' : 'tone-jade'}">
      <div class="ticket-eyebrow">${betterLabel}</div>
      <div class="ticket-hero">${diffAbs === 0 ? formatInr(res.newRegime.totalTax) : formatInr(diffAbs)}</div>
      <div class="ticket-sub">New Regime: ${formatInr(res.newRegime.totalTax)} · Old Regime: ${formatInr(res.oldRegime.totalTax)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Salary Regime Comparison|Salary Tax|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:202">§ 202 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:156">§ 156 →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Gross Income (incl. Rule 15 perks)', formatInr(res.newRegime.grossIncome))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('New Taxable Income (Std ₹75k)', formatInr(res.newRegime.taxableIncome))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Rebate / Marginal Relief', formatInr(res.newRegime.rebate + res.newRegime.marginalRelief))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Old Regime HRA Exempt', formatInr(res.oldRegime.exemptHra))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Old Taxable Income', formatInr(res.oldRegime.taxableIncome))}
    </div>
  `;
}

function renderCapGainsResultsHtml(c) {
  const res = computeCapitalGains(c);
  const gain = res.grandfatheringBenefitApplied ? res.gainWithIndexation : res.gainWithoutIndexation;
  const summary = `Cap Gains (§ ${res.governingSection}) · Gain ${formatInr(gain)} · Tax ${formatInr(res.totalTax)}`;
  return `
    <div class="ticket tone-brass">
      <div class="ticket-eyebrow">${res.isLongTerm ? 'LTCG' : 'STCG'} · SECTION ${res.governingSection}</div>
      <div class="ticket-hero">${formatInr(res.totalTax)}</div>
      <div class="ticket-sub">Taxable Gain: ${formatInr(gain)} · 4% Cess: ${formatInr(res.cess)}</div>
      <div style="font-size:12px;color:#A6C9D8;margin-top:6px;">${escapeHtml(res.advisoryNote)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Capital Gains § ${res.governingSection}|Capital Gains|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:${res.governingSection}">§ ${res.governingSection} →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Net Sale Consideration', formatInr(res.netSaleConsideration))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Gain Without Indexation', formatInr(res.gainWithoutIndexation))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('12.5% Base Tax', formatInr(res.taxAtFlatRate))}
      ${res.taxWithIndexation20Pct !== null ? `<div class="inset-divider"></div>${renderBreakdownRow('20% Indexed Tax (§ 197(3))', formatInr(res.taxWithIndexation20Pct))}` : ''}
    </div>
  `;
}

function renderExemptionsResultsHtml(e) {
  const res = computeCapGainsExemption(e);
  const summary = `Cap Gains Rollover (§ ${res.primarySection}/85) · Exempt ${formatInr(res.totalExemptGain)} · Tax Saved ${formatInr(res.taxSaved)}`;
  return `
    <div class="ticket ${res.residualTaxableGain === 0 ? 'tone-jade' : 'tone-brass'}">
      <div class="ticket-eyebrow">ROLLOVER TAX SAVED · SEC ${res.primarySection} + 85</div>
      <div class="ticket-hero">${formatInr(res.taxSaved)}</div>
      <div class="ticket-sub">Exempt Gain: ${formatInr(res.totalExemptGain)} · Taxable Residual: ${formatInr(res.residualTaxableGain)}</div>
      <div class="alloc-bar">
        <div class="alloc-seg-jade" style="width:${(res.houseRatio * 100).toFixed(1)}%"></div>
        <div class="alloc-seg-brass" style="width:${(res.bondRatio * 100).toFixed(1)}%"></div>
        <div class="alloc-seg-verm" style="width:${(res.taxableRatio * 100).toFixed(1)}%"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--ticket-muted);">
        <span>House: ${formatInrShorthand(res.exemptHouseAmount)}</span>
        <span>Bonds: ${formatInrShorthand(res.exemptBondsAmount)}</span>
        <span>Taxable: ${formatInrShorthand(res.residualTaxableGain)}</span>
      </div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Cap Gains Exemption § ${res.primarySection}|Exemptions|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:${res.primarySection}">§ ${res.primarySection} →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:85">§ 85 →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Tax Before Exemptions', formatInr(res.taxBeforeExemption))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Tax After Rollover', formatInr(res.taxAfterExemption), true)}
      <div class="inset-divider"></div>
      <div style="padding:12px 16px;font-size:12.5px;color:var(--on-surface-var);">${escapeHtml(res.advisoryNote)}</div>
    </div>
  `;
}

function renderAdvTaxResultsHtml(a) {
  const res = computeAdvanceTax(a);
  const totalIntFee = res.totalInterest425 + res.interest423 + res.interest424 + res.lateReturnFee428 + res.auditDelayFee428c;
  const rowsHtml = res.quarterRows.map((r) => `
    <div class="inset-divider"></div>
    ${renderBreakdownRow(`${r.quarterLabel} · ${r.dueDate} (${r.cumulativePct}%)`, `Target ${formatInr(r.targetCumulativeAmount)} · §425: ${formatInr(r.interest425)}`)}
  `).join('');
  return `
    <div class="ticket ${totalIntFee > 0 ? 'tone-verm' : 'tone-jade'}">
      <div class="ticket-eyebrow">ADVANCE TAX · § 408 / 425 / 428</div>
      <div class="ticket-hero">${formatInr(totalIntFee)}</div>
      <div class="ticket-sub">Net Advance Tax: ${formatInr(res.netAdvanceTaxPayable)} · § 425 Int: ${formatInr(res.totalInterest425)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Advance Tax & Interest|Advance Tax|Net ${formatInr(res.netAdvanceTaxPayable)} · Interest/Fee ${formatInr(totalIntFee)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:408">§ 408 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:425">§ 425 →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Interest u/s 423 (Late Return) + 424', formatInr(res.interest423 + res.interest424))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Fees u/s 428 / 428(c)', formatInr(res.lateReturnFee428 + res.auditDelayFee428c))}
      ${rowsHtml}
    </div>
  `;
}

function renderPenaltyResultsHtml(p) {
  const res = evaluatePenaltyMatrix(p);
  const summary = `Penalty Exposure §439/448/450/451: ${formatInr(res.totalExposure)} + §35 disallowance ${formatInr(res.tdsDisallowance35)}`;
  return `
    <div class="ticket ${res.totalExposure > 0 ? 'tone-verm' : 'tone-jade'}">
      <div class="ticket-eyebrow">PENALTY EXPOSURE · ${p.isMisreporting ? 'MISREPORTING 200%' : 'UNDER-REPORTING 50%'} (§ 439)</div>
      <div class="ticket-hero">${formatInr(res.totalExposure)}</div>
      <div class="ticket-sub">Plus ${formatInr(res.tdsDisallowance35)} Income Disallowance u/s 35 · § 439: ${formatInr(res.activePenalty439)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Penalty & Disallowance Matrix|Penalties|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:439">§ 439 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:35">§ 35 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:448">§ 448 →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Under-reporting Penalty (50% u/s 439)', formatInr(res.underReportingPenalty439))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Misreporting Penalty (200% u/s 439)', formatInr(res.misreportingPenalty439))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Expense Disallowance (§ 35)', formatInr(res.tdsDisallowance35))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Cash Defaults (§ 450 + § 451)', formatInr(res.cashLoanPenalty450 + res.cashReceiptPenalty451))}
    </div>
  `;
}

function renderTdsMatrixResultsHtml(m) {
  const res = evaluateSec393Tds(m);
  const e = res.entry;
  const legacySec = e.act1961Ref.split(/[/(]/)[0];
  const taxTag = res.isTcs ? 'TCS' : 'TDS';
  const mainSec = res.isTcs ? '394' : '393';
  const netLabel = res.isTcs ? 'Total Collectible (Receipt + TCS)' : 'Net Payable After TDS';
  const summary = `${res.isTcs ? 'Receipt' : 'Pay'} ${formatInr(res.paymentAmount)} -> ${taxTag} ${formatInr(res.tdsAmount)} (${res.effectiveRatePct}%, ${e.formNumber})`;
  return `
    <div class="ticket ${m.noPan ? 'tone-verm' : (!res.thresholdCrossed ? 'tone-brass' : 'tone-jade')}">
      <div class="ticket-eyebrow">§ ${escapeHtml(e.act2025Clause)} · OLD ${escapeHtml(e.act1961Ref)} · ${escapeHtml(e.formNumber)}</div>
      <div class="ticket-hero">${formatInr(res.tdsAmount)}</div>
      <div class="ticket-sub">${escapeHtml(e.title)} @ ${res.effectiveRatePct}% · ${res.isTcs ? 'Total Invoice + TCS' : 'Net Payable'}: ${formatInr(res.netPayable)}</div>
      <div style="font-size:12px;color:${(!res.thresholdCrossed || m.noPan) ? '#E69482' : '#78CE9F'};margin-top:6px;">${escapeHtml(res.complianceNote)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="${taxTag} · ${escapeHtml(e.title)}|§ ${escapeHtml(e.act2025Clause)}|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:${mainSec}">§ ${mainSec} →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:397">§ 397 (PAN) →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_1961:${escapeHtml(legacySec)}">${escapeHtml(legacySec)} (1961) →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Threshold Rule', e.thresholdLabel)}
      <div class="inset-divider"></div>
      ${renderBreakdownRow(`Taxable ${taxTag} Base`, formatInr(res.taxableBase))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow(netLabel, formatInr(res.netPayable), true)}
    </div>
  `;
}

function renderDtaaResultsHtml(d) {
  const res = evaluateDtaa(d);
  const summary = `${res.country.countryName} ${res.nature.label} · ${res.effectiveRatePct}% · Tax ${formatInr(res.treatyTax)} (Saved ${formatInr(res.taxSaved)})`;
  return `
    <div class="ticket ${d.hasTrcAndForm10F ? 'tone-jade' : 'tone-verm'}">
      <div class="ticket-eyebrow">${escapeHtml(res.country.countryName)} · ${escapeHtml(res.nature.label)} (${res.effectiveRatePct}%)</div>
      <div class="ticket-hero">${formatInr(res.treatyTax)}</div>
      <div class="ticket-sub">Domestic ${res.domesticRatePct}% (${formatInr(res.domesticTax)}) · Saved: ${formatInr(res.taxSaved)}</div>
      <div style="font-size:12px;color:${d.hasTrcAndForm10F ? '#78CE9F' : '#E69482'};margin-top:6px;">${escapeHtml(res.documentationChecklist)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="DTAA ${res.country.isoCode} ${res.nature.label}|DTAA|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:159">§ 159(8) →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:207">§ 207 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:393">§ 393 →</button>
      </div>
    </div>
    <div class="card section-gap">
      <div style="padding:12px 16px;font-size:13px;color:var(--on-surface-var);">
        <strong>Treaty Note:</strong> ${escapeHtml(res.country.complianceNote)}
      </div>
    </div>
  `;
}

function renderWizardsTab(ts) {
  const pills = WIZARD_MODES.map((m, idx) =>
    `<button type="button" class="chip-btn ${ts.wizardIdx === idx ? 'selected' : ''}" data-wizard-idx="${idx}">${m}</button>`
  ).join('');

  let inner = '';
  if (ts.wizardIdx === 0) {
    const w = ts.auditWiz;
    inner = `
      <div id="live-tool-result">${renderAuditWizardResultHtml(w)}</div>
      <div class="card section-gap">
        ${renderToggleRow('auditWiz', 'isProfession', 'Specified Profession', 'Doctor, CA, Lawyer, Architect, Engineer', w.isProfession)}
        <div class="inset-divider"></div>
        ${renderNumRow('auditWiz', 'turnoverOrReceipts', w.isProfession ? 'Gross Professional Receipts' : 'Total Business Turnover', w.turnoverOrReceipts)}
        ${!w.isProfession ? `
          <div class="inset-divider"></div>
          ${renderNumRow('auditWiz', 'cashReceiptsPct', 'Cash Receipts %', w.cashReceiptsPct, { unit: '%', showShorthand: false, max: 100 })}
          <div class="inset-divider"></div>
          ${renderNumRow('auditWiz', 'cashPaymentsPct', 'Cash Payments %', w.cashPaymentsPct, { unit: '%', showShorthand: false, max: 100 })}
        ` : ''}
        <div class="inset-divider"></div>
        ${renderToggleRow('auditWiz', 'optedOutPresumptiveLockIn', 'Opted out of Sec 58 within 5 yrs', 'Triggers audit if income > basic exemption', w.optedOutPresumptiveLockIn)}
      </div>
    `;
  } else if (ts.wizardIdx === 1) {
    const w = ts.resWiz;
    inner = `
      <div id="live-tool-result">${renderResidencyWizardResultHtml(w)}</div>
      <div class="card section-gap">
        ${renderNumRow('resWiz', 'daysCurrentYear', 'Days in India (Current Tax Year)', w.daysCurrentYear, { unit: 'days', showShorthand: false, max: 366 })}
        <div class="inset-divider"></div>
        ${renderNumRow('resWiz', 'daysPrev4Years', 'Days in India (Prev 4 Years)', w.daysPrev4Years, { unit: 'days', showShorthand: false, max: 1461 })}
        <div class="inset-divider"></div>
        ${renderNumRow('resWiz', 'daysPrev7Years', 'Days in India (Prev 7 Years)', w.daysPrev7Years, { unit: 'days', showShorthand: false, max: 2557 })}
        <div class="inset-divider"></div>
        ${renderNumRow('resWiz', 'yearsResidentInPrev10', 'Years Resident (out of Prev 10)', w.yearsResidentInPrev10, { unit: 'yrs', showShorthand: false, max: 10 })}
        <div class="inset-divider"></div>
        ${renderToggleRow('resWiz', 'indianCitizenVisitingOrCrew', 'Visiting Indian Citizen / PIO / Crew', 'Applies 182 / 120-day relaxed rule', w.indianCitizenVisitingOrCrew)}
        <div class="inset-divider"></div>
        ${renderToggleRow('resWiz', 'indianIncomeAbove15Lakh', 'Indian-sourced Income > ₹15L', 'Triggers 120-day (§ 6(5)) / Deemed (§ 6(7)) rules', w.indianIncomeAbove15Lakh)}
        <div class="inset-divider"></div>
        ${renderToggleRow('resWiz', 'notTaxResidentAnywhereElse', 'Not liable to tax in any other country', 'Sec 6(7) Deemed Resident test', w.notTaxResidentAnywhereElse)}
      </div>
    `;
  } else if (ts.wizardIdx === 2) {
    const w = ts.itrWiz;
    const entities = [
      ['INDIVIDUAL_HUF', 'Individual / HUF'],
      ['FIRM_LLP', 'Firm / LLP / AOP'],
      ['COMPANY', 'Company'],
      ['TRUST_CHARITABLE', 'Charitable Trust']
    ].map(([id, label]) =>
      `<button type="button" class="chip-btn ${w.entity === id ? 'selected' : ''}" data-set-choice="itrWiz.entity:${id}">${label}</button>`
    ).join('');
    inner = `
      <div id="live-tool-result">${renderItrWizardResultHtml(w)}</div>
      <div class="section-label">Assessee Profile</div>
      <div class="h-scroll" style="margin-bottom:10px;">${entities}</div>
      <div class="card">
        ${renderToggleRow('itrWiz', 'hasBusinessOrProfession', 'Has Business or Profession Income', 'Proprietor, freelancer or partner', w.hasBusinessOrProfession)}
        <div class="inset-divider"></div>
        ${renderToggleRow('itrWiz', 'usesPresumptiveSec58', 'Presumptive Scheme (Sec 58 / 44AD-ADA)', 'Opting for 6%/8%/50% deemed income', w.usesPresumptiveSec58)}
        <div class="inset-divider"></div>
        ${renderToggleRow('itrWiz', 'incomeAbove50Lakh', 'Total Income > ₹50 Lakh', 'Disqualifies ITR-1 & ITR-4', w.incomeAbove50Lakh)}
        <div class="inset-divider"></div>
        ${renderToggleRow('itrWiz', 'hasCapitalGainsOrMultipleHp', 'Capital Gains or >1 House Property', 'Requires ITR-2 / ITR-3', w.hasCapitalGainsOrMultipleHp)}
        <div class="inset-divider"></div>
        ${renderToggleRow('itrWiz', 'hasForeignAssetsOrDirectorOrUnlisted', 'Foreign Assets / Director / Unlisted Shares', 'Disqualifies ITR-1 & ITR-4', w.hasForeignAssetsOrDirectorOrUnlisted)}
      </div>
    `;
  } else if (ts.wizardIdx === 3) {
    const w = ts.presWiz;
    inner = `
      <div id="live-tool-result">${renderPresumptiveWizardResultHtml(w)}</div>
      <div class="card section-gap">
        ${renderToggleRow('presWiz', 'isProfession', 'Specified Profession (50% rate)', 'Off = Business (6% digital / 8% cash)', w.isProfession)}
        <div class="inset-divider"></div>
        ${renderNumRow('presWiz', 'turnover', 'Gross Turnover / Receipts', w.turnover)}
        <div class="inset-divider"></div>
        ${renderNumRow('presWiz', 'digitalReceiptPct', 'Digital Receipts %', w.digitalReceiptPct, { unit: '%', showShorthand: false, max: 100 })}
        <div class="inset-divider"></div>
        ${renderNumRow('presWiz', 'actualExpenses', 'Actual Deductible Expenses', w.actualExpenses)}
      </div>
    `;
  } else if (ts.wizardIdx === 4) {
    const w = ts.limWiz;
    const actionChips = STATUTORY_ACTIONS.map((a) =>
      `<button type="button" class="chip-btn ${w.actionId === a.id ? 'selected' : ''}" data-set-choice="limWiz.actionId:${a.id}">${a.label}</button>`
    ).join('');
    const action = STATUTORY_ACTIONS.find((a) => a.id === w.actionId) || STATUTORY_ACTIONS[0];
    inner = `
      <div id="live-tool-result">${renderLimitationResultHtml(w)}</div>
      <div class="section-label">Statutory Proceeding</div>
      <div class="h-scroll" style="margin-bottom:10px;">${actionChips}</div>
      <div class="card">
        <div class="num-row">
          <span style="font-size:14.5px;font-weight:500;">${escapeHtml(action.baseHint)}</span>
          <input type="date" id="lim-date-input" value="${escapeHtml(w.referenceIsoDate)}"
                 style="padding:7px 10px;border-radius:10px;border:1px solid var(--outline);background:var(--surface-var);font-size:14px;" />
        </div>
        ${(w.actionId === 'REOPENING_NOTICE' || w.actionId === 'SHOW_CAUSE_281') ? `
          <div class="inset-divider"></div>
          ${renderToggleRow('limWiz', 'escapedIncomeAbove50L', 'Escaped Income ≥ ₹50 Lakh', 'Extends limit to 6y+3m (u/s 282)', w.escapedIncomeAbove50L)}
        ` : ''}
      </div>
    `;
  } else if (ts.wizardIdx === 5) {
    const nw = ts.noticeWiz;
    const pack = NOTICE_PACKS.find((p) => p.id === nw.selectedPackId) || NOTICE_PACKS[0];
    const packChips = NOTICE_PACKS.map((p) =>
      `<button type="button" class="chip-btn ${nw.selectedPackId === p.id ? 'selected' : ''}" data-set-choice="noticeWiz.selectedPackId:${p.id}">${escapeHtml(p.label)}</button>`
    ).join('');
    const checkedMap = nw.checked[pack.id] || {};
    const doneCount = pack.items.filter((_, idx) => !!checkedMap[idx]).length;
    const itemRows = pack.items.map((item, idx) => {
      const done = !!checkedMap[idx];
      return `
        ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
        <label class="list-row" style="cursor:pointer;">
          <span style="flex:1;font-size:14px;${done ? 'text-decoration:line-through;color:var(--on-surface-var);' : ''}">${escapeHtml(item)}</span>
          <input type="checkbox" data-notice-check="${pack.id}:${idx}" ${done ? 'checked' : ''} style="width:19px;height:19px;accent-color:var(--jade);" />
        </label>
      `;
    }).join('');
    inner = `
      <div class="h-scroll" style="margin-bottom:12px;">${packChips}</div>
      <div class="ticket">
        <div class="ticket-eyebrow">SEC ${pack.sectionRef} · LEGACY ${pack.legacyRef}</div>
        <div class="ticket-hero">${doneCount} / ${pack.items.length} Ready</div>
        <div class="ticket-sub">${escapeHtml(pack.filingForm)}</div>
        <div style="font-size:12px;color:#A6C9D8;margin-top:6px;">${escapeHtml(pack.responseRule)}</div>
        <div class="ticket-actions">
          <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
          <button type="button" class="ticket-btn" data-open-ref="act_2025:${pack.sectionRef}">Read § ${pack.sectionRef} →</button>
          <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print Checklist</button>
        </div>
      </div>
      <div class="section-label">Required Evidentiary Pack</div>
      <div class="card">${itemRows}</div>
    `;
  } else if (ts.wizardIdx === 6) {
    const l = ts.lossWiz;
    inner = `
      <div id="live-tool-result">${renderLossWizardResultHtml(l)}</div>
      <div class="section-label">Positive Incomes</div>
      <div class="card">
        ${renderNumRow('lossWiz', 'salaryIncome', 'Salary Income', l.salaryIncome)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'businessProfit', 'Business / Prof. Profit', l.businessProfit)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'stcgIncome', 'Short-Term Capital Gains', l.stcgIncome)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'ltcgIncome', 'Long-Term Capital Gains', l.ltcgIncome)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'hpIncome', 'House Property Income', l.hpIncome)}
      </div>
      <div class="section-label">Current-Year Losses & Regime Rules</div>
      <div class="card">
        ${renderNumRow('lossWiz', 'hpLoss', 'House Property Loss (§ 109/110)', l.hpLoss)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'businessLoss', 'Business Loss (§ 112)', l.businessLoss)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'speculativeLoss', 'Speculation Loss (§ 113 · 4 yrs)', l.speculativeLoss)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'stclLoss', 'Short-Term Capital Loss (§ 111)', l.stclLoss)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'ltclLoss', 'Long-Term Capital Loss (§ 111)', l.ltclLoss)}
        <div class="inset-divider"></div>
        ${renderNumRow('lossWiz', 'vdaLoss', 'VDA / Crypto Loss (§ 194 Sl. 4)', l.vdaLoss)}
        <div class="inset-divider"></div>
        ${renderToggleRow('lossWiz', 'isNewRegime', 'New Tax Regime (§ 202)', 'Bars cross-head HP loss set-off u/s 202(2)(b)(ii)', l.isNewRegime)}
        <div class="inset-divider"></div>
        ${renderToggleRow('lossWiz', 'filedOnTime', 'Filed Within § 263(1) Due Date', 'Late ITR forfeits Business, Spec & CG loss carry-forward', l.filedOnTime)}
      </div>
    `;
  } else {
    const r = ts.redFlagWiz;
    inner = `
      <div id="live-tool-result">${renderRedFlagWizardResultHtml(r)}</div>
      <div class="section-label">Ledger & Cash Risk Inputs</div>
      <div class="card">
        ${renderNumRow('redFlagWiz', 'cashExpenseSingleDay', 'Single-Day Cash Expense (§ 36(4))', r.cashExpenseSingleDay)}
        <div class="inset-divider"></div>
        ${renderToggleRow('redFlagWiz', 'isTransportPayment', 'Goods Carriage Payment (§ 36(6))', 'Raises daily cash cap from ₹10,000 to ₹35,000', r.isTransportPayment)}
        <div class="inset-divider"></div>
        ${renderNumRow('redFlagWiz', 'msmeOverduePayable', 'MSME Overdue >15/45d (§ 37(2)(g))', r.msmeOverduePayable)}
        <div class="inset-divider"></div>
        ${renderNumRow('redFlagWiz', 'statDuesUnpaidAfterItr', 'Stat. Dues Unpaid Post-ITR Due Date', r.statDuesUnpaidAfterItr)}
        <div class="inset-divider"></div>
        ${renderNumRow('redFlagWiz', 'cashLoanSec185', 'Cash Loan / Dep / Prop Adv ≥₹20k (§ 185)', r.cashLoanSec185)}
        <div class="inset-divider"></div>
        ${renderNumRow('redFlagWiz', 'cashReceiptSec186', 'Cash Receipt ≥₹2L Single Day/Event (§ 186)', r.cashReceiptSec186)}
        <div class="inset-divider"></div>
        ${renderNumRow('redFlagWiz', 'expenseWithoutTds35', 'Expense Without TDS (§ 35)', r.expenseWithoutTds35)}
        <div class="inset-divider"></div>
        ${renderToggleRow('redFlagWiz', 'paidToNonResident', 'Paid to Non-Resident (100% Add-Back)', 'Unchecked = 30% domestic disallowance', r.paidToNonResident)}
      </div>
    `;
  }

  return `
    <div class="h-scroll" style="margin-bottom:12px;">${pills}</div>
    ${inner}
  `;
}

function renderAuditWizardResultHtml(w) {
  const res = evaluateAuditApplicability(w);
  return `
    <div class="ticket ${res.auditRequired ? 'tone-verm' : 'tone-jade'}">
      <div class="ticket-eyebrow">${res.citedClause} · ${res.applicableThresholdLabel}</div>
      <div class="ticket-hero" style="color:${res.auditRequired ? '#E69482' : '#78CE9F'};">${res.auditRequired ? 'TAX AUDIT REQUIRED' : 'AUDIT NOT MANDATORY'}</div>
      <div class="ticket-sub">${escapeHtml(res.reason)}</div>
      ${res.auditRequired ? `<div style="font-size:12px;color:#E2C178;margin-top:6px;">${escapeHtml(res.delayFeeRisk)}</div>` : ''}
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:63">Read § 63 →</button>
        <button type="button" class="ticket-btn" data-open-ref="rules_2026:Rule 47">Rule 47 →</button>
      </div>
    </div>
  `;
}

function renderResidencyWizardResultHtml(w) {
  const res = evaluateResidency(w);
  return `
    <div class="ticket">
      <div class="ticket-eyebrow">${res.citedClause}</div>
      <div class="ticket-hero">${res.code}</div>
      <div class="ticket-sub">${escapeHtml(res.title)} · ${escapeHtml(res.rationale)}</div>
      <div style="font-size:12px;color:#A6C9D8;margin-top:6px;">${escapeHtml(res.scopeSummary)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:6">Read § 6 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:5">Read § 5 →</button>
      </div>
    </div>
  `;
}

function renderItrWizardResultHtml(w) {
  const res = recommendItrForm(w);
  return `
    <div class="ticket">
      <div class="ticket-eyebrow">RECOMMENDED RETURN</div>
      <div class="ticket-hero">${escapeHtml(res.formName)}</div>
      <div class="ticket-sub">${escapeHtml(res.explanation)}</div>
      ${res.warnings.length ? `<div style="font-size:12px;color:#E2C178;margin-top:6px;">${escapeHtml(res.warnings.join(' '))}</div>` : ''}
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:263">Read § 263 →</button>
      </div>
    </div>
  `;
}

function renderPresumptiveWizardResultHtml(w) {
  const res = evaluatePresumptive(w);
  return `
    <div class="ticket">
      <div class="ticket-eyebrow">SEC 58 · LIMIT ${escapeHtml(res.maxThresholdLabel)}</div>
      <div class="ticket-hero">${res.eligible ? formatInr(res.presumptiveProfit) : 'INELIGIBLE'}</div>
      <div class="ticket-sub">Presumptive Profit: ${formatInr(res.presumptiveProfit)} vs Actual: ${formatInr(res.actualProfit)}</div>
      <div style="font-size:12px;color:#A6C9D8;margin-top:6px;">${escapeHtml(res.recommendation)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:58">Read § 58 →</button>
      </div>
    </div>
  `;
}

function renderLimitationResultHtml(w) {
  const res = computeLimitationDate(w);
  return `
    <div class="ticket ${res.daysRemaining < 0 ? 'tone-verm' : 'tone-jade'}">
      <div class="ticket-eyebrow">STATUTORY DUE DATE · SEC ${res.sectionRef}</div>
      <div class="ticket-hero">${escapeHtml(res.dueDateFormatted)}</div>
      <div class="ticket-sub" style="color:${res.daysRemaining < 0 ? '#E69482' : '#78CE9F'};font-weight:600;">${escapeHtml(res.summary)}</div>
      <div style="font-size:12px;color:#A6C9D8;margin-top:6px;">${escapeHtml(res.extraDetail)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:${res.sectionRef}">Read § ${res.sectionRef} →</button>
      </div>
    </div>
  `;
}

function renderLossWizardResultHtml(l) {
  const res = evaluateLossSetOff(l);
  const summary = `Loss Set-Off § 108–115 · Absorbed ${formatInr(res.setOffTotal)} · C/F ${formatInr(res.totalCarryForward)} · Post Income ${formatInr(res.postSetOffIncome)}`;
  return `
    <div class="ticket ${res.belatedForfeited > 0 || res.vdaLapsed > 0 ? 'tone-verm' : 'tone-jade'}">
      <div class="ticket-eyebrow">LOSS SET-OFF & CARRY-FORWARD · § 108–115</div>
      <div class="ticket-hero">${formatInr(res.postSetOffIncome)}</div>
      <div class="ticket-sub">Net Post-Set-Off Income · Absorbed: ${formatInr(res.setOffTotal)} · C/F: ${formatInr(res.totalCarryForward)}</div>
      <div style="font-size:12px;color:${res.belatedForfeited > 0 ? '#E69482' : '#A6C9D8'};margin-top:6px;">${escapeHtml(res.advisoryNote)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Loss Sequencer § 108–115|Loss Set-Off|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:108">§ 108 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:109">§ 109 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:111">§ 111 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:194">§ 194 (VDA) →</button>
      </div>
    </div>
    <div class="card section-gap">
      ${renderBreakdownRow('Remaining Salary / Biz / CG', `${formatInr(res.remSalary)} / ${formatInr(res.remBizNet)} / ${formatInr(res.remCgNet)}`)}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('House Prop. C/F (8 yrs · § 110)', formatInr(res.hpCarryForward))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Business Loss C/F (8 yrs · § 112)', formatInr(res.bizCarryForward))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('Speculation Loss C/F (4 yrs · § 113)', formatInr(res.specCarryForward))}
      <div class="inset-divider"></div>
      ${renderBreakdownRow('STCL / LTCL C/F (8 yrs · § 111)', `${formatInr(res.stclCarryForward)} / ${formatInr(res.ltclCarryForward)}`)}
      ${res.vdaLapsed > 0 ? `<div class="inset-divider"></div>${renderBreakdownRow('Lapsed VDA Loss (§ 194 Sl. 4)', formatInr(res.vdaLapsed))}` : ''}
      ${res.belatedForfeited > 0 ? `<div class="inset-divider"></div>${renderBreakdownRow('Forfeited on Belated Return (§ 263(1))', formatInr(res.belatedForfeited), true)}` : ''}
    </div>
  `;
}

function renderRedFlagWizardResultHtml(r) {
  const res = evaluatePreAuditRedFlags(r);
  const summary = `Pre-Audit Red Flags (${res.redFlagCount}) · Add-back ${formatInr(res.totalIncomeAddBack)} · Cash Penalties ${formatInr(res.totalCashPenalties)}`;
  const checkRows = res.checks.map((c, idx) => `
    ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
    <div class="list-row" style="cursor:pointer;" data-open-ref="act_2025:${c.sectionRef}">
      <div style="flex:1;padding-right:10px;">
        <div style="font-size:13.5px;font-weight:600;color:${c.flagged ? 'var(--verm, #C83E2B)' : 'var(--jade, #1F7A52)'};">${c.flagged ? 'FLAGGED' : 'CLEAR'} · ${escapeHtml(c.label)}</div>
        <div style="font-size:12px;color:var(--on-surface-var);margin-top:2px;">${escapeHtml(c.note)}</div>
      </div>
      <span class="tnum" style="font-weight:600;font-size:13.5px;">${formatInr(c.exposure)}</span>
    </div>
  `).join('');
  return `
    <div class="ticket ${res.redFlagCount > 0 ? 'tone-verm' : 'tone-jade'}">
      <div class="ticket-eyebrow">PRE-AUDIT LEDGER CHECK · § 35–37 & § 185–186</div>
      <div class="ticket-hero">${formatInr(res.combinedExposure)}</div>
      <div class="ticket-sub">${res.redFlagCount} Flag(s) · Income Add-Back: ${formatInr(res.totalIncomeAddBack)} · Cash Penalties: ${formatInr(res.totalCashPenalties)}</div>
      <div style="font-size:12px;color:${res.redFlagCount > 0 ? '#E69482' : '#78CE9F'};margin-top:6px;">${escapeHtml(res.advisoryNote)}</div>
      <div class="ticket-actions">
        <button type="button" class="ticket-btn" data-copy-brief="1">${ICONS.copy} Client Brief</button>
        <button type="button" class="ticket-btn" data-save-calc="Pre-Audit Red Flags (${res.redFlagCount})|Pre-Audit Scan|${escapeHtml(summary)}">Save Run</button>
        <button type="button" class="ticket-btn" data-print-report="1">${ICONS.print} Print / PDF</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:36">§ 36 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:37">§ 37 (MSME) →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:185">§ 185 →</button>
        <button type="button" class="ticket-btn" data-open-ref="act_2025:186">§ 186 →</button>
      </div>
    </div>
    <div class="card section-gap">${checkRows}</div>
  `;
}

function renderTaxRatesTab() {
  const cards = [
    {
      title: 'New Tax Regime (TY 2026-27 · AY 2026-27+)',
      sub: 'Section 202 (Act 2025) · Section 115BAC(1A) (Act 1961)',
      rows: [
        ['Up to ₹4,00,000', 'Nil'], ['₹4,00,001 – ₹8,00,000', '5%'], ['₹8,00,001 – ₹12,00,000', '10%'],
        ['₹12,00,001 – ₹16,00,000', '15%'], ['₹16,00,001 – ₹20,00,000', '20%'],
        ['₹20,00,001 – ₹24,00,000', '25%'], ['Above ₹24,00,000', '30%']
      ],
      foot: 'Rebate u/s 156: up to ₹60,000 for resident individuals ≤ ₹12,00,000 (+ marginal relief). 4% Cess.',
      ref: 'act_2025:202',
      refLabel: 'Read Sec 202 →'
    },
    {
      title: 'Old / Optional Tax Regime',
      sub: 'Individuals, HUF, AOP, BOI',
      rows: [
        ['Up to ₹2,50,000 (₹3L Sr / ₹5L Super Sr)', 'Nil'],
        ['₹2,50,001 – ₹5,00,000', '5%'],
        ['₹5,00,001 – ₹10,00,000', '20%'],
        ['Above ₹10,00,000', '30%']
      ],
      foot: 'Rebate up to ₹12,500 if total income ≤ ₹5,00,000. Chapter VIII deductions available.',
      ref: 'act_2025:156',
      refLabel: 'Read Sec 156 →'
    },
    {
      title: 'Corporates, LLPs, MAT & Capital Gains',
      sub: 'Tax Year 2026-27 (Act 2025)',
      rows: [
        ['Domestic Co. (s. 200 / 115BAA)', '22%'], ['New Manufacturing Co. (s. 201 / 115BAB)', '15%'],
        ['Domestic Co. (Turnover ≤ ₹400 Cr / Others)', '25% / 30%'], ['MAT Rate (TY 2026-27 vs FY 2025-26)', '14% vs 15%'],
        ['Partnership Firm / LLP', '30%'], ['Foreign Company', '35%'],
        ['STCG Listed Equity (s. 196 / 111A)', '20%'], ['LTCG Listed Equity > ₹1.25L (s. 198 / 112A)', '12.5%']
      ],
      foot: 'Plus applicable surcharge and 4% Health & Education Cess.',
      ref: 'act_2025:206',
      refLabel: 'Read Sec 206 →'
    }
  ];

  return cards.map((c) => `
    <div class="section-label">${escapeHtml(c.title)}</div>
    <div class="card">
      <div style="padding:12px 16px 4px;font-size:12px;color:var(--on-surface-var);">${escapeHtml(c.sub)}</div>
      ${c.rows.map(([l, r], idx) => `
        ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
        <div class="list-row static-row" style="padding:10px 16px;">
          <span style="font-size:14px;">${escapeHtml(l)}</span>
          <span class="tnum" style="font-weight:600;color:var(--primary);">${escapeHtml(r)}</span>
        </div>
      `).join('')}
      <div class="inset-divider"></div>
      <div style="padding:12px 16px;">
        <div style="font-size:12px;color:var(--on-surface-var);margin-bottom:6px;">${escapeHtml(c.foot)}</div>
        <button type="button" data-open-ref="${c.ref}" style="border:none;background:none;padding:0;color:var(--primary);font-size:13px;font-weight:600;cursor:pointer;">${escapeHtml(c.refLabel)}</button>
      </div>
    </div>
  `).join('');
}

function renderCalendarTab(db, ts) {
  let items = db.getTaxCalendar(ts.calCategory);
  if (ts.calEntity !== 'All') {
    items = items.filter((ev) => {
      const blob = `${ev.title} ${ev.description} ${ev.category}`.toLowerCase();
      if (ts.calEntity === 'Salaried') return /non-audit|individual|itr|advance tax/.test(blob);
      if (ts.calEntity === 'Company') return /company|corporate|transfer pricing|audit/.test(blob);
      if (ts.calEntity === 'Audit Case') return /audit|3cb|3cd|3ce|transfer pricing|92e/.test(blob);
      if (ts.calEntity === 'Deductor') return /tds|tcs|challan|24q|26q|form 16|138|140|142|143|144|147|148|15cc|remittance/.test(blob);
      return true;
    });
  }

  return `
    <div class="h-scroll" style="margin-bottom:6px;">
      ${CAL_CATEGORIES.map((c) => `<button type="button" class="chip-btn ${ts.calCategory === c ? 'selected' : ''}" data-cal-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}
    </div>
    <div class="h-scroll" style="margin-bottom:12px;">
      ${CAL_ENTITIES.map((e) => `<button type="button" class="chip-btn ${ts.calEntity === e ? 'selected' : ''}" data-cal-ent="${escapeHtml(e)}">${escapeHtml(e)}</button>`).join('')}
    </div>
    <div class="section-label">${items.length} statutory deadlines</div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${items.map((ev) => `
        <div class="card" style="padding:14px 16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="pill-badge" style="color:var(--primary);background:var(--primary-container);border:none;">${escapeHtml(ev.dueDate)}</span>
            <span style="font-size:11.5px;color:var(--on-surface-var);">${escapeHtml(ev.category)}</span>
          </div>
          <div style="font-weight:600;font-size:15px;margin-top:8px;">${escapeHtml(ev.title)}</div>
          <div style="font-size:13px;color:var(--on-surface-var);margin-top:3px;">${escapeHtml(ev.description)}</div>
          ${ev.sectionRef ? (() => {
            const primaryRef = ev.sectionRef.split('/')[0].replace(/^s\.?\s*/i, '').trim();
            return `
            <button type="button" data-open-ref="act_2025:${escapeHtml(primaryRef)}"
                    style="margin-top:8px;border:none;background:none;padding:0;color:var(--primary);font-size:12.5px;font-weight:600;cursor:pointer;">
              § ${escapeHtml(ev.sectionRef)} →
            </button>`;
          })() : ''}
        </div>
      `).join('')}
    </div>
  `;
}

function renderFormsTab(db, ts) {
  const forms = db.getTaxForms(ts.formsQuery, ts.formsCategory);
  return `
    <div class="search-input-wrap" style="margin-bottom:10px;">
      <span>${ICONS.search}</span>
      <input type="search" class="search-input" id="forms-query-input" value="${escapeHtml(ts.formsQuery)}"
             placeholder="Search Form 3CD, 10F, 16, 26AS…" />
    </div>
    <div class="h-scroll" style="margin-bottom:10px;">
      ${FORM_CATEGORIES.map((c) => `<button type="button" class="chip-btn ${ts.formsCategory === c ? 'selected' : ''}" data-form-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}
    </div>
    <div class="section-label">${forms.length} statutory forms</div>
    <div class="card" id="forms-list">
      ${forms.map((f, idx) => `
        ${idx > 0 ? '<div class="inset-divider"></div>' : ''}
        <div class="list-row" style="cursor:${f.ruleId ? 'pointer' : 'default'};" ${f.ruleId ? `data-open-section="${f.ruleId}"` : ''}>
          <div style="flex:1;">
            <div style="font-weight:600;font-size:14.5px;color:var(--primary);">${escapeHtml(f.formNumber)}</div>
            <div style="font-size:13.5px;margin-top:2px;">${escapeHtml(f.title)}</div>
            <div style="font-size:11.5px;color:var(--on-surface-var);margin-top:3px;">${escapeHtml(f.sectionRef)}${f.ruleRef ? ` · ${escapeHtml(f.ruleRef)}` : ''}</div>
          </div>
          ${f.ruleId ? `<span>${ICONS.next}</span>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}
