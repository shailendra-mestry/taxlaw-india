// TaxLaw India — Pure ES-module statutory calculation & redline diff engines

export const CII_ENTRIES = [
  ['2001-02', 100], ['2002-03', 105], ['2003-04', 109], ['2004-05', 113],
  ['2005-06', 117], ['2006-07', 122], ['2007-08', 129], ['2008-09', 137],
  ['2009-10', 148], ['2010-11', 167], ['2011-12', 184], ['2012-13', 200],
  ['2013-14', 220], ['2014-15', 240], ['2015-16', 254], ['2016-17', 264],
  ['2017-18', 272], ['2018-19', 280], ['2019-20', 289], ['2020-21', 301],
  ['2021-22', 317], ['2022-23', 331], ['2023-24', 348], ['2024-25', 363],
  ['2025-26', 376], ['2026-27', 384]
];

export function ciiIndexFor(fy) {
  const hit = CII_ENTRIES.find(([k]) => k === fy);
  return hit ? hit[1] : 384;
}

export function formatInr(amount) {
  const num = Math.round(Number(amount) || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}₹${Math.abs(num).toLocaleString('en-IN')}`;
}

export function formatInrShorthand(amount) {
  const v = Math.abs(Number(amount) || 0);
  if (v === 0) return '₹0';
  if (v >= 10_000_000) return `₹${(v / 10_000_000).toFixed(2)} Cr`;
  if (v >= 100_000) return `₹${(v / 100_000).toFixed(2)} L`;
  if (v >= 1_000) return `₹${(v / 1_000).toFixed(1)} K`;
  return formatInr(v);
}

// ---------------- 1A. Salary, HRA, Rule 15 Perquisites & Regime Tax Engine ----------------

export function computeSalaryTax(rawInput = {}) {
  const input = {
    basicPlusDa: 900_000,
    hraReceived: 360_000,
    rentPaid: 300_000,
    isMetroCity: true,
    otherTaxableSalary: 240_000,
    employerNps: 0,
    carPerkLargeEngine: false,
    hasMotorCarPerk: false,
    hasChauffeur: false,
    loanPrincipal: 0,
    loanRateGapPct: 0,
    exemptGratuityOrLeave: 0,
    salariedStdDedEnabled: true,
    oldChapterViiiDeductions: 200_000,
    ageBracket: 0,
    ...rawInput
  };

  const metroPct = input.isMetroCity ? 0.50 : 0.40;
  const hraLimitBySalary = Math.round(input.basicPlusDa * metroPct);
  const rentExcess = Math.max(0, input.rentPaid - Math.round(input.basicPlusDa * 0.10));
  const exemptHra = (input.hraReceived > 0 && input.rentPaid > 0)
    ? Math.min(input.hraReceived, hraLimitBySalary, rentExcess)
    : 0;

  const carMonthly = !input.hasMotorCarPerk
    ? 0
    : (input.carPerkLargeEngine ? 7000 : 5000) + (input.hasChauffeur ? 3000 : 0);
  // Rules 2026 Rule 15 Table IV Sl. 1(a): concessional/interest-free loan exempt if aggregate <= Rs. 2,00,000
  const loanPerk = (input.loanPrincipal > 200_000 && input.loanRateGapPct > 0)
    ? Math.round(input.loanPrincipal * (input.loanRateGapPct / 100))
    : 0;
  const perqs = (carMonthly * 12) + loanPerk;

  const grossBeforeExemptions = Math.max(
    0,
    input.basicPlusDa + input.hraReceived + input.otherTaxableSalary + input.employerNps + perqs - input.exemptGratuityOrLeave
  );

  // New Regime (Sec 202 + Sec 19 + Sec 124)
  const newStd = input.salariedStdDedEnabled ? Math.min(grossBeforeExemptions, 75_000) : 0;
  const newNpsDed = Math.min(input.employerNps, Math.round(input.basicPlusDa * 0.14));
  const newTaxable = Math.max(0, grossBeforeExemptions - newStd - newNpsDed);
  const newRegime = computeNewRegimeFromTaxable(grossBeforeExemptions, perqs, newStd, newNpsDed, newTaxable);

  // Old Regime
  const oldStd = input.salariedStdDedEnabled
    ? Math.min(Math.max(0, grossBeforeExemptions - exemptHra), 50_000)
    : 0;
  const oldNpsDed = Math.min(input.employerNps, Math.round(input.basicPlusDa * 0.10));
  const oldTaxable = Math.max(0, grossBeforeExemptions - exemptHra - oldStd - oldNpsDed - input.oldChapterViiiDeductions);
  const oldRegime = computeOldRegimeFromTaxable(
    grossBeforeExemptions, exemptHra, perqs, oldStd, oldNpsDed, input.oldChapterViiiDeductions, oldTaxable, input.ageBracket
  );

  return {
    newRegime,
    oldRegime,
    newRegimeSavings: oldRegime.totalTax - newRegime.totalTax
  };
}

function slabTaxNewRegime(taxable) {
  const slices = [
    [400_000, 0.0],
    [800_000, 0.05],
    [1_200_000, 0.10],
    [1_600_000, 0.15],
    [2_000_000, 0.20],
    [2_400_000, 0.25],
    [Number.MAX_SAFE_INTEGER, 0.30]
  ];
  let tax = 0;
  let prev = 0;
  for (const [limit, rate] of slices) {
    if (taxable > prev) {
      tax += (Math.min(taxable, limit) - prev) * rate;
      prev = limit;
    } else break;
  }
  return Math.round(tax);
}

function slabTaxOldRegime(taxable, ageBracket) {
  const exemptLimit = ageBracket === 1 ? 300_000 : ageBracket === 2 ? 500_000 : 250_000;
  let tax = 0;
  if (taxable > exemptLimit && exemptLimit < 500_000) {
    tax += (Math.min(taxable, 500_000) - exemptLimit) * 0.05;
  }
  if (taxable > 500_000) tax += (Math.min(taxable, 1_000_000) - 500_000) * 0.20;
  if (taxable > 1_000_000) tax += (taxable - 1_000_000) * 0.30;
  return Math.round(tax);
}

function computeSurchargeWithRelief(taxable, basicTax, slabTaxFn, tiers) {
  const hit = tiers.find(([limit]) => taxable > limit);
  if (!hit) return { surcharge: 0, surchargeMarginalRelief: 0 };
  const [limit, rate, prevRate] = hit;
  const rawSurcharge = Math.round(basicTax * rate);
  const taxAtLimit = slabTaxFn(limit);
  const surchargeAtLimit = Math.round(taxAtLimit * prevRate);
  const maxBeforeCess = taxAtLimit + surchargeAtLimit + (taxable - limit);
  if (basicTax + rawSurcharge > maxBeforeCess) {
    const netSurcharge = Math.max(0, maxBeforeCess - basicTax);
    return { surcharge: netSurcharge, surchargeMarginalRelief: rawSurcharge - netSurcharge };
  }
  return { surcharge: rawSurcharge, surchargeMarginalRelief: 0 };
}

function computeNewRegimeFromTaxable(gross, perqs, std, npsDed, taxable) {
  const slabTax = slabTaxNewRegime(taxable);
  const rebate = taxable <= 1_200_000 ? Math.min(slabTax, 60_000) : 0;
  const afterRebate = slabTax - rebate;
  const rebateMarginalRelief = taxable > 1_200_000
    ? Math.max(0, afterRebate - (taxable - 1_200_000))
    : 0;
  const basicTax = afterRebate - rebateMarginalRelief;
  const { surcharge, surchargeMarginalRelief } = computeSurchargeWithRelief(
    taxable,
    basicTax,
    slabTaxNewRegime,
    [
      [20_000_000, 0.25, 0.15],
      [10_000_000, 0.15, 0.10],
      [5_000_000, 0.10, 0.0]
    ]
  );
  const cess = Math.round((basicTax + surcharge) * 0.04);
  return {
    grossIncome: gross, exemptHra: 0, rule15Perquisites: perqs, stdDeduction: std,
    employerNpsDeduction: npsDed, chapterViiiDeductions: 0, taxableIncome: taxable,
    slabTax, rebate, marginalRelief: rebateMarginalRelief + surchargeMarginalRelief, surcharge, cess, totalTax: basicTax + surcharge + cess
  };
}

function computeOldRegimeFromTaxable(gross, exemptHra, perqs, std, npsDed, chViii, taxable, ageBracket) {
  const slabTax = slabTaxOldRegime(taxable, ageBracket);
  const rebate = taxable <= 500_000 ? Math.min(slabTax, 12_500) : 0;
  const basic = slabTax - rebate;
  const { surcharge, surchargeMarginalRelief } = computeSurchargeWithRelief(
    taxable,
    basic,
    (amt) => slabTaxOldRegime(amt, ageBracket),
    [
      [50_000_000, 0.37, 0.25],
      [20_000_000, 0.25, 0.15],
      [10_000_000, 0.15, 0.10],
      [5_000_000, 0.10, 0.0]
    ]
  );
  const cess = Math.round((basic + surcharge) * 0.04);
  return {
    grossIncome: gross, exemptHra, rule15Perquisites: perqs, stdDeduction: std,
    employerNpsDeduction: npsDed, chapterViiiDeductions: chViii, taxableIncome: taxable,
    slabTax, rebate, marginalRelief: surchargeMarginalRelief, surcharge, cess, totalTax: basic + surcharge + cess
  };
}

// ---------------- 1B. Capital Gains & Indexation Engine ----------------

export const CAPITAL_ASSET_CLASSES = [
  { id: 'LISTED_EQUITY', label: 'Listed Equity / Equity MF', ltcgMonths: 12 },
  { id: 'LAND_BUILDING', label: 'Land / Building', ltcgMonths: 24 },
  { id: 'UNLISTED_SHARES', label: 'Unlisted Shares', ltcgMonths: 24 },
  { id: 'DEBT_MUTUAL_FUND', label: 'Debt / Specified MF', ltcgMonths: 999 }
];

export function computeCapitalGains(rawInput = {}) {
  const input = {
    assetClass: 'LAND_BUILDING',
    saleConsideration: 10_000_000,
    transferExpenses: 100_000,
    costOfAcquisition: 4_000_000,
    costOfImprovement: 0,
    holdingMonths: 36,
    purchaseFy: '2018-19',
    saleFy: '2026-27',
    acquiredBeforeJuly23_2024: true,
    residentIndOrHuf: true,
    marginalSlabPct: 30,
    ...rawInput
  };

  const cls = CAPITAL_ASSET_CLASSES.find((c) => c.id === input.assetClass) || CAPITAL_ASSET_CLASSES[1];
  const netSale = Math.max(0, input.saleConsideration - input.transferExpenses);
  const rawCost = input.costOfAcquisition + input.costOfImprovement;
  const gainRaw = netSale - rawCost;
  const isLtcg = cls.id !== 'DEBT_MUTUAL_FUND' && input.holdingMonths > cls.ltcgMonths;

  const ciiBuy = ciiIndexFor(input.purchaseFy);
  const ciiSell = ciiIndexFor(input.saleFy);
  const indexedCost = Math.round((rawCost * ciiSell) / ciiBuy);
  const gainIdx = netSale - indexedCost;

  if (cls.id === 'LISTED_EQUITY' && isLtcg) {
    const exempt = gainRaw > 0 ? Math.min(gainRaw, 125_000) : 0;
    const taxable = Math.max(0, gainRaw - exempt);
    const baseTax = Math.round(taxable * 0.125);
    const cess = Math.round(baseTax * 0.04);
    return {
      isLongTerm: true, netSaleConsideration: netSale, gainWithoutIndexation: gainRaw,
      indexedCost: rawCost, gainWithIndexation: gainRaw, exemptionApplied: exempt,
      taxAtFlatRate: baseTax, taxWithIndexation20Pct: null, grandfatheringBenefitApplied: false,
      baseTax, cess, totalTax: baseTax + cess, governingSection: '198',
      advisoryNote: 'Sec 198: 12.5% on LTCG exceeding ₹1,25,000 (STT paid); no indexation.'
    };
  }
  if (cls.id === 'LISTED_EQUITY' && !isLtcg) {
    const baseTax = Math.round(Math.max(0, gainRaw) * 0.20);
    const cess = Math.round(baseTax * 0.04);
    return {
      isLongTerm: false, netSaleConsideration: netSale, gainWithoutIndexation: gainRaw,
      indexedCost: rawCost, gainWithIndexation: gainRaw, exemptionApplied: 0,
      taxAtFlatRate: baseTax, taxWithIndexation20Pct: null, grandfatheringBenefitApplied: false,
      baseTax, cess, totalTax: baseTax + cess, governingSection: '196',
      advisoryNote: 'Sec 196: STCG on listed equity / equity MF taxed at 20%.'
    };
  }
  if (cls.id === 'LAND_BUILDING' && isLtcg) {
    const tax125 = Math.round(Math.max(0, gainRaw) * 0.125);
    const eligible = input.residentIndOrHuf && input.acquiredBeforeJuly23_2024;
    const tax20Idx = eligible ? Math.round(Math.max(0, gainIdx) * 0.20) : null;
    const usedGrandfathering = tax20Idx !== null && tax20Idx < tax125;
    const baseTax = usedGrandfathering ? tax20Idx : tax125;
    const cess = Math.round(baseTax * 0.04);
    const note = usedGrandfathering
      ? `Sec 197(3) relief saves ${formatInr(tax125 - tax20Idx)}: 20% indexed tax applied over 12.5% flat tax.`
      : eligible
        ? 'Sec 197: 12.5% without indexation is lower than 20% with indexation.'
        : 'Sec 197: 12.5% flat LTCG rate applies (post-23 Jul 2024 / non-resident / entity).';
    return {
      isLongTerm: true, netSaleConsideration: netSale, gainWithoutIndexation: gainRaw,
      indexedCost, gainWithIndexation: gainIdx, exemptionApplied: 0,
      taxAtFlatRate: tax125, taxWithIndexation20Pct: tax20Idx, grandfatheringBenefitApplied: usedGrandfathering,
      baseTax, cess, totalTax: baseTax + cess, governingSection: '197', advisoryNote: note
    };
  }
  if (cls.id === 'UNLISTED_SHARES' && isLtcg) {
    const baseTax = Math.round(Math.max(0, gainRaw) * 0.125);
    const cess = Math.round(baseTax * 0.04);
    return {
      isLongTerm: true, netSaleConsideration: netSale, gainWithoutIndexation: gainRaw,
      indexedCost: rawCost, gainWithIndexation: gainRaw, exemptionApplied: 0,
      taxAtFlatRate: baseTax, taxWithIndexation20Pct: null, grandfatheringBenefitApplied: false,
      baseTax, cess, totalTax: baseTax + cess, governingSection: '197',
      advisoryNote: 'Sec 197: Unlisted shares held > 24 months taxed at 12.5% without indexation.'
    };
  }
  const rate = Math.min(39, Math.max(0, input.marginalSlabPct)) / 100;
  const baseTax = Math.round(Math.max(0, gainRaw) * rate);
  const cess = Math.round(baseTax * 0.04);
  return {
    isLongTerm: false, netSaleConsideration: netSale, gainWithoutIndexation: gainRaw,
    indexedCost: rawCost, gainWithIndexation: gainRaw, exemptionApplied: 0,
    taxAtFlatRate: baseTax, taxWithIndexation20Pct: null, grandfatheringBenefitApplied: false,
    baseTax, cess, totalTax: baseTax + cess, governingSection: '76',
    advisoryNote: `Taxed at normal slab rate (${input.marginalSlabPct}%) under Sec 76 / STCG rules.`
  };
}

// ---------------- 3A. Cap Gains Rollover Exemptions (Sec 82 / 85 / 86) ----------------

export function computeCapGainsExemption(rawInput = {}) {
  const TEN_CRORE = 100_000_000;
  const FIFTY_LAKH = 5_000_000;
  const input = {
    sourceType: 'OTHER_LONG_TERM_ASSET', // 'RESIDENTIAL_HOUSE' (82) or 'OTHER_LONG_TERM_ASSET' (86)
    netSaleConsideration: 20_000_000,
    longTermCapitalGain: 12_000_000,
    investedInNewHouse: 10_000_000,
    investedInSec85Bonds: 2_000_000,
    effectiveTaxRatePct: 12.5,
    ...rawInput
  };
  const grossGain = Math.max(0, input.longTermCapitalGain);
  const netSale = Math.max(1, input.netSaleConsideration);
  const cappedHouseCost = Math.min(Math.max(0, input.investedInNewHouse), TEN_CRORE);

  let exemptHouse = 0;
  if (grossGain > 0) {
    if (input.sourceType === 'RESIDENTIAL_HOUSE') {
      exemptHouse = Math.min(Math.min(grossGain, TEN_CRORE), cappedHouseCost);
    } else {
      // Sec 86(1): proportional formula is Gain * min(Cost, 10 Cr) / Net Sale.
      // Sec 86(8) caps Cost of new asset at 10 Cr; Sec 86(9) caps only CGAS deposit under sub-sec (2).
      const proportional = Math.round((grossGain * cappedHouseCost) / netSale);
      exemptHouse = Math.min(grossGain, proportional);
    }
  }
  const remaining = Math.max(0, grossGain - exemptHouse);
  const exemptBonds = Math.min(remaining, Math.min(Math.max(0, input.investedInSec85Bonds), FIFTY_LAKH));
  const totalExempt = exemptHouse + exemptBonds;
  const residual = Math.max(0, grossGain - totalExempt);

  const rateWithCess = (input.effectiveTaxRatePct / 100) * 1.04;
  const taxBefore = Math.round(grossGain * rateWithCess);
  const taxAfter = Math.round(residual * rateWithCess);

  const denom = Math.max(1, grossGain);
  const hRatio = Math.max(0, Math.min(1, exemptHouse / denom));
  const bRatio = Math.max(0, Math.min(1 - hRatio, exemptBonds / denom));
  const tRatio = Math.max(0, 1 - hRatio - bRatio);

  let advisoryNote = input.sourceType === 'RESIDENTIAL_HOUSE'
    ? 'Sec 82 (legacy 54): Reinvestment capped at ₹10 Cr.' + (grossGain <= 20_000_000 ? ' Once-in-lifetime option u/s 82(5) allows 2 houses (gain ≤ ₹2 Cr).' : '')
    : 'Sec 86 (legacy 54F): Proportional formula Gain × Cost / Net Sale; ₹10 Cr cap u/s 86(8)–(9).';
  if (input.investedInSec85Bonds > 0) {
    advisoryNote += ' Sec 85 bonds capped at ₹50 Lakh within 6 months.';
  }

  return {
    primarySection: input.sourceType === 'RESIDENTIAL_HOUSE' ? '82' : '86',
    grossGain, exemptHouseAmount: exemptHouse, exemptBondsAmount: exemptBonds,
    totalExemptGain: totalExempt, residualTaxableGain: residual,
    taxBeforeExemption: taxBefore, taxAfterExemption: taxAfter,
    taxSaved: Math.max(0, taxBefore - taxAfter),
    houseRatio: hRatio, bondRatio: bRatio, taxableRatio: tRatio,
    advisoryNote
  };
}

// ---------------- 1C. Advance Tax & Fees (Sec 408 / 423-425 / 428) ----------------

export function computeAdvanceTax(rawInput = {}) {
  const input = {
    totalEstimatedTax: 400_000,
    tdsTcsCredits: 50_000,
    q1Paid: 0, q2Paid: 0, q3Paid: 0, q4Paid: 0,
    lateReturnMonths: 0,
    lateReturnTotalIncome: 1_000_000,
    auditDelayMonths: 0,
    ...rawInput
  };
  const netTax = Math.max(0, input.totalEstimatedTax - input.tdsTcsCredits);
  const exemptAdvance = netTax < 10_000;
  const c1 = input.q1Paid;
  const c2 = c1 + input.q2Paid;
  const c3 = c2 + input.q3Paid;
  const c4 = c3 + input.q4Paid;

  const specs = [
    ['Q1', '15 Jun', 15, 12, c1, 3],
    ['Q2', '15 Sep', 45, 36, c2, 3],
    ['Q3', '15 Dec', 75, 75, c3, 3],
    ['Q4', '15 Mar', 100, 100, c4, 1]
  ];

  const quarterRows = specs.map(([quarterLabel, dueDate, targetPct, safePct, paidCum, months]) => {
    const targetAmt = Math.round((netTax * targetPct) / 100);
    const safeAmt = Math.round((netTax * safePct) / 100);
    const rawShortfall = Math.max(0, targetAmt - paidCum);
    const roundedShortfall = Math.floor(rawShortfall / 100) * 100;
    const interest425 = (exemptAdvance || paidCum >= safeAmt) ? 0 : Math.round(roundedShortfall * 0.01 * months);
    return {
      quarterLabel, dueDate, cumulativePct: targetPct, safeHarborPct: safePct,
      targetCumulativeAmount: targetAmt, paidCumulativeAmount: paidCum,
      shortfall: rawShortfall, interest425
    };
  });

  const finalShortfall = Math.floor(Math.max(0, netTax - c4) / 100) * 100;
  const int423 = Math.round(finalShortfall * 0.01 * Math.min(48, Math.max(0, input.lateReturnMonths)));
  const int424 = (!exemptAdvance && c4 < netTax * 0.90) ? Math.round(finalShortfall * 0.01 * 4) : 0;
  const lateReturnFee428 = input.lateReturnMonths <= 0 ? 0 : (input.lateReturnTotalIncome <= 500_000 ? 1_000 : 5_000);
  const auditDelayFee428c = input.auditDelayMonths <= 0 ? 0 : (input.auditDelayMonths === 1 ? 75_000 : 150_000);

  return {
    netAdvanceTaxPayable: netTax,
    quarterRows,
    totalInterest425: quarterRows.reduce((s, r) => s + r.interest425, 0),
    interest423: int423,
    interest424: int424,
    lateReturnFee428,
    auditDelayFee428c
  };
}

// ---------------- 3B. Penalty & Disallowance Matrix (Sec 439 / 35 / 448 / 450 / 451) ----------------

export function evaluatePenaltyMatrix(rawInput = {}) {
  const input = {
    assessedTaxAddition: 500_000,
    isMisreporting: false,
    expenseWithoutTds: 1_000_000,
    paidToNonResident: false,
    tdsDefaultAmount: 0,
    cashLoanSec185Amount: 0,
    cashReceiptSec186Amount: 0,
    ...rawInput
  };
  const additionTax = Math.max(0, input.assessedTaxAddition);
  const underReportingPenalty439 = Math.round(additionTax * 0.50);
  const misreportingPenalty439 = Math.round(additionTax * 2.00);
  const activePenalty439 = input.isMisreporting ? misreportingPenalty439 : underReportingPenalty439;
  const tdsDisallowance35 = input.paidToNonResident
    ? Math.max(0, input.expenseWithoutTds)
    : Math.round(Math.max(0, input.expenseWithoutTds) * 0.30);
  const tdsNonDeductionPenalty448 = Math.max(0, input.tdsDefaultAmount);
  const cashLoanPenalty450 = input.cashLoanSec185Amount >= 20_000 ? input.cashLoanSec185Amount : 0;
  const cashReceiptPenalty451 = input.cashReceiptSec186Amount >= 200_000 ? input.cashReceiptSec186Amount : 0;

  return {
    taxSoughtToBeEvaded: additionTax,
    underReportingPenalty439, misreportingPenalty439, activePenalty439,
    tdsDisallowance35, tdsNonDeductionPenalty448,
    cashLoanPenalty450, cashReceiptPenalty451,
    totalExposure: activePenalty439 + tdsNonDeductionPenalty448 + cashLoanPenalty450 + cashReceiptPenalty451
  };
}

// ---------------- 3C. DTAA Withholding & Form 10F ----------------

export const DTAA_COUNTRIES = [
  { isoCode: 'US', countryName: 'United States', dividendPct: 15, interestPct: 15, royaltyPct: 15, ftsPct: 15, complianceNote: "Art. 10/11/12 · 15%/25% div, 'make available' FTS clause" },
  { isoCode: 'GB', countryName: 'United Kingdom', dividendPct: 10, interestPct: 15, royaltyPct: 15, ftsPct: 15, complianceNote: "Art. 11/12/13 · 10% div (15% real estate), 'make available' FTS" },
  { isoCode: 'AE', countryName: 'U.A.E.', dividendPct: 10, interestPct: 12.5, royaltyPct: 10, ftsPct: 20, complianceNote: 'No dedicated FTS article; check independent personal / business profits Art. 7' },
  { isoCode: 'SG', countryName: 'Singapore', dividendPct: 10, interestPct: 15, royaltyPct: 10, ftsPct: 10, complianceNote: "Art. 10/11/12 · 'make available' FTS; LoB compliance u/s 207" },
  { isoCode: 'MU', countryName: 'Mauritius', dividendPct: 5, interestPct: 7.5, royaltyPct: 15, ftsPct: 10, complianceNote: 'Art. 10/11/12/12A · 5% div if ≥10% holding (else 15%); 7.5% int; 10% FTS (2016 Protocol)' },
  { isoCode: 'DE', countryName: 'Germany', dividendPct: 10, interestPct: 10, royaltyPct: 10, ftsPct: 10, complianceNote: 'Uniform 10% treaty cap on Div/Int/Royalty/FTS' },
  { isoCode: 'NL', countryName: 'Netherlands', dividendPct: 10, interestPct: 10, royaltyPct: 10, ftsPct: 10, complianceNote: 'Art. 10/11/12 · Check MFN SC ruling & GAAR / PPT' },
  { isoCode: 'JP', countryName: 'Japan', dividendPct: 10, interestPct: 10, royaltyPct: 10, ftsPct: 10, complianceNote: 'Uniform 10% withholding across passive flows' }
];

export const DTAA_PAYMENT_NATURES = [
  { id: 'DIVIDEND', label: 'Dividends', domesticAct2025Pct: 20, domesticNote: '20% (+SC/Cess) u/s 393 / 207' },
  { id: 'INTEREST', label: 'Interest', domesticAct2025Pct: 20, domesticNote: '20% (+SC/Cess) u/s 393 / 207' },
  { id: 'ROYALTY', label: 'Royalty', domesticAct2025Pct: 20, domesticNote: '20% (+SC/Cess) u/s 207' },
  { id: 'FTS', label: 'Fees for Technical Services', domesticAct2025Pct: 20, domesticNote: '20% (+SC/Cess) u/s 207' }
];

export function evaluateDtaa({ isoCode = 'US', natureId = 'FTS', grossRemittance = 2_500_000, hasTrcAndForm10F = true } = {}) {
  const country = DTAA_COUNTRIES.find((c) => c.isoCode === isoCode) || DTAA_COUNTRIES[0];
  const nature = DTAA_PAYMENT_NATURES.find((n) => n.id === natureId) || DTAA_PAYMENT_NATURES[3];
  const gross = Math.max(0, grossRemittance);
  const domRate = nature.domesticAct2025Pct;
  const treatyRate = natureId === 'DIVIDEND' ? country.dividendPct
    : natureId === 'INTEREST' ? country.interestPct
    : natureId === 'ROYALTY' ? country.royaltyPct
    : country.ftsPct;
  const effectiveRate = hasTrcAndForm10F ? Math.min(domRate, treatyRate) : domRate;
  const domesticTax = Math.round((gross * domRate) / 100);
  const treatyTax = Math.round((gross * effectiveRate) / 100);

  return {
    country,
    nature,
    domesticRatePct: domRate,
    treatyRatePct: treatyRate,
    effectiveRatePct: effectiveRate,
    domesticTax,
    treatyTax,
    taxSaved: Math.max(0, domesticTax - treatyTax),
    documentationChecklist: hasTrcAndForm10F
      ? 'TRC + electronic Form 10F + No-PE declaration + Beneficial Ownership letter verified. Apply treaty benefit.'
      : `Missing TRC / Form 10F: Treaty rate cannot be granted u/s 159(8); deduct at domestic ${domRate}% (no-PAN 20%).`
  };
}

// ---------------- 2A-2D & 3.2 Wizards ----------------

export function evaluateAuditApplicability({
  isProfession = false, turnoverOrReceipts = 18_000_000, cashReceiptsPct = 3, cashPaymentsPct = 4, optedOutPresumptiveLockIn = false
} = {}) {
  if (isProfession) {
    const req = turnoverOrReceipts > 5_000_000 || optedOutPresumptiveLockIn;
    return {
      auditRequired: req,
      applicableThresholdLabel: '₹50,00,000 (Profession)',
      citedClause: (optedOutPresumptiveLockIn && turnoverOrReceipts <= 5_000_000) ? 'Sec 63(1) Sl. No. 2' : 'Sec 63(1)(c)',
      reason: turnoverOrReceipts > 5_000_000
        ? 'Gross professional receipts exceed ₹50 Lakh u/s 63(1)(c).'
        : optedOutPresumptiveLockIn
          ? 'Opting out of Sec 58 presumptive scheme triggers mandatory audit.'
          : 'Gross receipts are within the ₹50 Lakh threshold — Tax Audit not mandatory u/s 63(1)(c).',
      delayFeeRisk: req ? 'Sec 428(c) delay fee: ₹75,000 (≤1 mo) / ₹1,50,000 (>1 mo)' : 'None'
    };
  }
  const qualifies10Cr = cashReceiptsPct <= 5 && cashPaymentsPct <= 5;
  const limit = qualifies10Cr ? 100_000_000 : 10_000_000;
  const req = turnoverOrReceipts > limit || optedOutPresumptiveLockIn;
  const citedClause = (optedOutPresumptiveLockIn && turnoverOrReceipts <= limit)
    ? 'Sec 63(1) Sl. No. 2'
    : qualifies10Cr ? 'Sec 63(1)(b)' : 'Sec 63(1)(a)';
  const reason = turnoverOrReceipts > limit && qualifies10Cr
    ? 'Turnover exceeds ₹10 Crore even after meeting both ≤5% cash receipt & payment conditions.'
    : turnoverOrReceipts > limit
      ? `Turnover exceeds ₹1 Crore and cash receipts (${cashReceiptsPct}%) or payments (${cashPaymentsPct}%) exceed 5%.`
      : optedOutPresumptiveLockIn
        ? 'Declared profit lower than Sec 58 presumptive rate within 5-year lock-in period.'
        : qualifies10Cr
          ? 'Both cash receipts and payments are ≤5% and turnover is ≤ ₹10 Crore — Audit NOT required u/s 63(1)(b).'
          : 'Turnover is ≤ ₹1 Crore — Audit NOT required u/s 63(1)(a).';
  return {
    auditRequired: req,
    applicableThresholdLabel: qualifies10Cr ? '₹10 Crore (≤5% cash mode)' : '₹1 Crore (>5% cash mode)',
    citedClause,
    reason,
    delayFeeRisk: req ? 'Sec 428(c) delay fee: ₹75,000 (≤1 mo) / ₹1,50,000 (>1 mo)' : 'None'
  };
}

export function evaluateResidency({
  daysCurrentYear = 190, daysPrev4Years = 420, daysPrev7Years = 800, yearsResidentInPrev10 = 5,
  indianCitizenVisitingOrCrew = false, indianIncomeAbove15Lakh = false, notTaxResidentAnywhereElse = false
} = {}) {
  const cond182 = daysCurrentYear >= 182;
  const sixtyThreshold = (indianCitizenVisitingOrCrew && indianIncomeAbove15Lakh) ? 120
    : indianCitizenVisitingOrCrew ? 182 : 60;
  const condBasicSecondary = daysCurrentYear >= sixtyThreshold && daysPrev4Years >= 365;
  const deemedResident = indianCitizenVisitingOrCrew && indianIncomeAbove15Lakh && notTaxResidentAnywhereElse;

  if (!cond182 && !condBasicSecondary && !deemedResident) {
    return {
      code: 'NR',
      title: 'Non-Resident (NR)',
      scopeSummary: 'Sec 5(2): Only income received/deemed received or accruing/arising in India is taxable.',
      citedClause: 'Sec 6(2) / 6(4)',
      rationale: `Spent ${daysCurrentYear} days (< ${sixtyThreshold} / 182 days threshold) or < 365 days in preceding 4 years.`
    };
  }
  if (deemedResident && !cond182 && !condBasicSecondary) {
    return {
      code: 'RNOR',
      title: 'Resident but Not Ordinarily Resident (RNOR)',
      scopeSummary: 'Sec 5(1) Proviso: Indian income + foreign income from business controlled/profession set up in India is taxable.',
      citedClause: 'Sec 6(7) & 6(13)(c) · Deemed Resident',
      rationale: 'Indian citizen with Indian-sourced income > ₹15L not liable to tax elsewhere is deemed RNOR.'
    };
  }
  if (indianCitizenVisitingOrCrew && indianIncomeAbove15Lakh && !cond182 && condBasicSecondary) {
    return {
      code: 'RNOR',
      title: 'Resident but Not Ordinarily Resident (RNOR)',
      scopeSummary: 'Sec 5(1) Proviso: Indian income + foreign income from business controlled/profession set up in India is taxable.',
      citedClause: 'Sec 6(5) & 6(13)(b) · 120-Day Rule',
      rationale: 'Visiting Indian citizen/PIO with 120–181 days in India & Indian income > ₹15L qualifies as RNOR.'
    };
  }
  const nrIn9Of10 = (10 - Math.min(10, Math.max(0, yearsResidentInPrev10))) >= 9;
  const days729OrLess = daysPrev7Years <= 729;
  if (nrIn9Of10 || days729OrLess) {
    return {
      code: 'RNOR',
      title: 'Resident but Not Ordinarily Resident (RNOR)',
      scopeSummary: 'Sec 5(1) Proviso: Indian income + foreign income from business controlled/profession set up in India is taxable.',
      citedClause: 'Sec 6(13)(a)',
      rationale: `Resident satisfying RNOR condition (${nrIn9Of10 ? 'non-resident in ≥9 of 10 years' : '≤729 days in 7 years'}).`
    };
  }
  return {
    code: 'ROR',
    title: 'Resident & Ordinarily Resident (ROR)',
    scopeSummary: 'Sec 5(1): Global income is taxable in India (both Indian and foreign income).',
    citedClause: 'Sec 6(2) & 6(13)',
    rationale: 'Satisfied stay threshold and present in India >729 days in 7 yrs & resident in ≥2 of 10 yrs.'
  };
}

export function recommendItrForm({
  entity = 'INDIVIDUAL_HUF', incomeAbove50Lakh = false, hasCapitalGainsOrMultipleHp = false,
  hasForeignAssetsOrDirectorOrUnlisted = false, hasBusinessOrProfession = false,
  usesPresumptiveSec58 = false, agriIncomeAbove5000 = false
} = {}) {
  const warnings = [];
  if (entity === 'COMPANY') {
    return { formName: 'ITR-6', explanation: 'Companies (other than Sec 332–355 registered non-profit entities) file ITR-6.', warnings };
  }
  if (entity === 'TRUST_CHARITABLE') {
    return { formName: 'ITR-7', explanation: 'Trusts, political parties & institutions claiming exemption/registration u/s 12 / 332–355 & 263(1)(a)(iv)–(v) file ITR-7.', warnings };
  }
  if (entity === 'FIRM_LLP') {
    return {
      formName: (usesPresumptiveSec58 && !hasCapitalGainsOrMultipleHp && !incomeAbove50Lakh) ? 'ITR-4 (Sugam) or ITR-5' : 'ITR-5',
      explanation: 'Firms (other than LLPs opting for Sugam) and LLPs file ITR-5.',
      warnings
    };
  }
  if (incomeAbove50Lakh) warnings.push('Income > ₹50L disqualifies ITR-1 and ITR-4.');
  if (hasForeignAssetsOrDirectorOrUnlisted) warnings.push('Foreign assets, directorship, or unlisted equity requires ITR-2 or ITR-3.');
  if (agriIncomeAbove5000) warnings.push('Agricultural income > ₹5,000 disqualifies ITR-1 and ITR-4.');

  if (hasBusinessOrProfession && usesPresumptiveSec58 && !incomeAbove50Lakh && !hasCapitalGainsOrMultipleHp && !hasForeignAssetsOrDirectorOrUnlisted && !agriIncomeAbove5000) {
    return { formName: 'ITR-4 (Sugam)', explanation: 'Resident Ind/HUF under Sec 58 presumptive scheme with total income ≤ ₹50L.', warnings };
  }
  if (hasBusinessOrProfession) {
    return { formName: 'ITR-3', explanation: 'Individuals/HUFs having profits from business or profession (books or non-Sugam cases).', warnings };
  }
  if (!incomeAbove50Lakh && !hasCapitalGainsOrMultipleHp && !hasForeignAssetsOrDirectorOrUnlisted && !agriIncomeAbove5000) {
    return { formName: 'ITR-1 (Sahaj)', explanation: 'Resident individual with Salary / 1 HP / Other Sources and total income ≤ ₹50L.', warnings };
  }
  return { formName: 'ITR-2', explanation: 'Individuals/HUFs without business income having Capital Gains, >1 HP, Foreign Assets, or income > ₹50L.', warnings };
}

export function evaluatePresumptive({
  isProfession = false, turnover = 12_000_000, digitalReceiptPct = 85, actualExpenses = 9_500_000
} = {}) {
  const digPct = Math.min(100, Math.max(0, Number(digitalReceiptPct) || 0));
  const cashPct = 100 - digPct;
  const actualProfit = Math.max(0, turnover - actualExpenses);
  if (isProfession) {
    const limit = cashPct <= 5 ? 7_500_000 : 5_000_000;
    const eligible = turnover <= limit;
    const presumptiveProfit = Math.round(turnover * 0.50);
    const recommendation = !eligible
      ? `Receipts exceed Sec 58 ₹${limit / 100_000}L limit; regular books + Sec 63 audit apply.`
      : presumptiveProfit <= actualProfit
        ? `Presumptive (Sec 58 · 50%) is beneficial by ${formatInr(actualProfit - presumptiveProfit)} lower/equal profit & skips full books.`
        : 'Actual profit is lower than 50%; keeping books + Sec 63 audit saves tax if net margin justifies compliance.';
    return { eligible, maxThresholdLabel: cashPct <= 5 ? '₹75L (≤5% cash)' : '₹50L', presumptiveProfit, actualProfit, recommendation };
  }
  const limit = cashPct <= 5 ? 30_000_000 : 20_000_000;
  const eligible = turnover <= limit;
  const digPart = Math.round(((turnover * digPct) / 100) * 0.06);
  const cashPart = Math.round(((turnover * cashPct) / 100) * 0.08);
  const presumptiveProfit = digPart + cashPart;
  const recommendation = !eligible
    ? `Turnover exceeds Sec 58 ₹${limit / 10_000_000} Cr cap; maintain regular books.`
    : presumptiveProfit <= actualProfit
      ? 'Presumptive (6% digital / 8% other) yields lower or equal deemed profit without audit.'
      : `Actual book profit is lower than ${formatInr(presumptiveProfit)}; maintaining books + audit u/s 63 lowers taxable base.`;
  return { eligible, maxThresholdLabel: cashPct <= 5 ? '₹3 Cr (≤5% cash)' : '₹2 Cr', presumptiveProfit, actualProfit, recommendation };
}

export const STATUTORY_ACTIONS = [
  { id: 'BELATED_RETURN', label: 'Belated Return (9m)', sectionRef: '263', baseHint: 'Relevant Tax Year Date' },
  { id: 'REVISED_RETURN', label: 'Revised Return (12m)', sectionRef: '263', baseHint: 'Relevant Tax Year Date' },
  { id: 'ITR_U', label: 'Updated Return (ITR-U · 48m)', sectionRef: '263', baseHint: 'Relevant Tax Year Date' },
  { id: 'REOPENING_NOTICE', label: 'Notice u/s 280 (Escaped Income)', sectionRef: '282', baseHint: 'Relevant Tax Year Date' },
  { id: 'SHOW_CAUSE_281', label: 'Show-Cause Notice u/s 281', sectionRef: '282', baseHint: 'Relevant Tax Year Date' },
  { id: 'SCRUTINY_ORDER', label: 'Assessment Order u/s 270(10)/271', sectionRef: '286', baseHint: 'Relevant Tax Year Date' },
  { id: 'RECTIFICATION_ORDER', label: 'Rectification Order (4 Years)', sectionRef: '287', baseHint: 'Order Date' },
  { id: 'CITA_APPEAL', label: 'CIT(A) / JCIT(A) First Appeal (30d)', sectionRef: '358', baseHint: 'Order Service Date' },
  { id: 'ITAT_APPEAL', label: 'ITAT Second Appeal (2m eom)', sectionRef: '362', baseHint: 'Order Receipt Date' }
];

function addMonthsUTC(date, months) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const origDay = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < origDay) d.setUTCDate(0);
  return d;
}

export function computeLimitationDate({
  actionId = 'BELATED_RETURN',
  referenceIsoDate = '2026-03-31',
  escapedIncomeAbove50L = false,
  asOfIsoDate = new Date().toISOString().slice(0, 10)
} = {}) {
  const [y, m, day] = referenceIsoDate.split('-').map(Number);
  const refDate = new Date(Date.UTC(y || 2026, (m || 3) - 1, day || 31));
  const [ay, am, ad] = asOfIsoDate.split('-').map(Number);
  const asOf = new Date(Date.UTC(ay || 2026, (am || 12) - 1, ad || 6));

  const fyEndYear = refDate.getUTCMonth() + 1 >= 4 ? refDate.getUTCFullYear() + 1 : refDate.getUTCFullYear();
  const relevantFyEnd = new Date(Date.UTC(fyEndYear, 2, 31));
  const succeedingFyEnd = new Date(Date.UTC(fyEndYear + 1, 2, 31));
  const action = STATUTORY_ACTIONS.find((a) => a.id === actionId) || STATUTORY_ACTIONS[0];

  let due;
  let extraDetail;
  if (actionId === 'BELATED_RETURN' || actionId === 'BELATED_REVISED') {
    due = new Date(Date.UTC(fyEndYear, 11, 31));
    extraDetail = 'Sec 263(4): Within 9 months from end of relevant tax year (31 Dec), or before assessment.';
  } else if (actionId === 'REVISED_RETURN') {
    due = succeedingFyEnd;
    extraDetail = 'Sec 263(5): Within 12 months from end of relevant tax year (31 Mar; fee u/s 428(b) if revised after 9m).';
  } else if (actionId === 'ITR_U') {
    due = addMonthsUTC(succeedingFyEnd, 48);
    const monthsDiff = (asOf.getUTCFullYear() - succeedingFyEnd.getUTCFullYear()) * 12 + (asOf.getUTCMonth() - succeedingFyEnd.getUTCMonth());
    const tier = monthsDiff <= 12 ? '25% Additional Tax (≤ 12 months u/s 267)'
      : monthsDiff <= 24 ? '50% Additional Tax (12–24 months u/s 267)'
      : monthsDiff <= 36 ? '60% Additional Tax (24–36 months u/s 267)'
      : monthsDiff <= 48 ? '70% Additional Tax (36–48 months u/s 267)'
      : 'Past 48-month statutory window';
    extraDetail = `Sec 263(6): Within 48 months from end of succeeding FY. Current tier: ${tier}.`;
  } else if (actionId === 'REOPENING_NOTICE') {
    due = addMonthsUTC(relevantFyEnd, escapedIncomeAbove50L ? 75 : 51);
    extraDetail = escapedIncomeAbove50L
      ? 'Sec 282(1)(b): 6 years + 3 months from end of relevant tax year (escaped income ≥ ₹50L).'
      : 'Sec 282(1)(a): 4 years + 3 months from end of relevant tax year.';
  } else if (actionId === 'SHOW_CAUSE_281') {
    const yrs = escapedIncomeAbove50L ? 6 : 4;
    due = addMonthsUTC(relevantFyEnd, yrs * 12);
    extraDetail = `Sec 282(2): ${yrs} years from end of relevant tax year.`;
  } else if (actionId === 'SCRUTINY_ORDER') {
    due = addMonthsUTC(succeedingFyEnd, 12);
    extraDetail = 'Sec 286(1) Sl. 1: 1 year from end of financial year succeeding the relevant tax year.';
  } else if (actionId === 'RECTIFICATION_ORDER') {
    due = addMonthsUTC(relevantFyEnd, 48);
    extraDetail = 'Sec 287: 4 years from end of financial year in which the order/intimation was passed.';
  } else if (actionId === 'CITA_APPEAL') {
    due = new Date(refDate.getTime() + 30 * 86_400_000);
    extraDetail = 'Sec 358(3): Within 30 days from date of service of order / demand notice.';
  } else {
    due = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth() + 3, 0));
    extraDetail = 'Sec 362(3): Within 2 months from the end of the month in which the CIT(A)/order is communicated.';
  }

  const diffDays = Math.round((due.getTime() - asOf.getTime()) / 86_400_000);
  const summary = diffDays > 0 ? `${diffDays} days remaining` : diffDays === 0 ? 'Due today' : `${-diffDays} days overdue`;
  return {
    dueDateIso: due.toISOString().slice(0, 10),
    dueDateFormatted: due.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    daysRemaining: diffDays,
    sectionRef: action.sectionRef,
    summary,
    extraDetail
  };
}

export const NOTICE_PACKS = [
  {
    id: 'INQUIRY_268',
    label: 'Notice u/s 268 (Inquiry)',
    sectionRef: '268',
    legacyRef: '142(1)',
    filingForm: 'e-Proceedings Response',
    responseRule: 'Reply strictly within notice compliance date to avoid best-judgment u/s 271 & penalty.',
    items: [
      'Point-wise written submission in PDF (<5 MB/file)',
      'Audited Balance Sheet, P&L & Form 3CD / Tax Audit Report',
      'Bank statements covering relevant tax year',
      'Ledger extracts & sample invoices for queried expenses',
      '26AS / AIS / TIS reconciliation sheet',
      'Signed verification & Board Resolution / POA'
    ]
  },
  {
    id: 'INTIMATION_270',
    label: 'Intimation Adjustment u/s 270(1)',
    sectionRef: '270',
    legacyRef: '143(1)(a)',
    filingForm: 'Sec 287 Rectification / Response',
    responseRule: '30 days from receipt of proposed adjustment notice before automated CPC processing.',
    items: [
      'Compare ITR XML/JSON vs CPC proposed adjustment schedule',
      'Verify Form 16 / 26AS / AIS TDS mismatch credits',
      'Check Form 3CD disallowance flags (Sec 43B / 36(1)(va) eq.)',
      'Prepare revised return u/s 263(5) or CPC e-response',
      'Upload supporting challans (ITNS 280 / BSR code)'
    ]
  },
  {
    id: 'SCRUTINY_270_8',
    label: 'Scrutiny Notice u/s 270(8)',
    sectionRef: '270',
    legacyRef: '143(2)',
    filingForm: 'NaFAC Faceless Response',
    responseRule: 'Notice must be served within 3 months from end of FY in which return is furnished.',
    items: [
      'Verify notice service validity (3-month statutory limit)',
      'Identify CASS parameters (Complete vs Limited Scrutiny)',
      'Index of statutory submissions & paper-book',
      'Identity, creditworthiness & genuineness proofs (if cash credits)',
      'Request Video Conferencing before adverse draft order'
    ]
  },
  {
    id: 'REOPENING_280',
    label: 'Escaped Assessment u/s 280',
    sectionRef: '280',
    legacyRef: '148 / 148A',
    filingForm: 'Return u/s 280 + Legal Objections',
    responseRule: 'Check Sec 282 time limit (4y3m / 6y3m if ≥₹50L) & prior Sec 281 show-cause.',
    items: [
      'Verify Sec 282 limitation date (4y3m or 6y3m for ≥₹50L)',
      'Review Sec 281 show-cause order & sanction u/s 284',
      'File return of income in response to Sec 280 notice',
      'Draft jurisdictional & merits objections separately',
      'Attach documentary rebuttal against Insight/AIS flagged entry'
    ]
  },
  {
    id: 'CITA_APPEAL_358',
    label: 'First Appeal u/s 358 (CIT(A))',
    sectionRef: '358',
    legacyRef: '246A',
    filingForm: 'Form 35 + Statement of Facts',
    responseRule: '30 days from date of service of demand notice / assessment order.',
    items: [
      'Certified assessment order & Demand Notice (Sec 289)',
      'Statement of Facts & Grounds of Appeal',
      'Condonation affidavit (if filed after 30 days)',
      'Appeal filing fee challan paid',
      'Rule 46A application if additional evidence attached',
      'Stay of demand application u/s 411 (20% norm)'
    ]
  }
];

// ---------------- 2. Word-Level Redline Diff Engine ----------------

export function computeWordDiff(oldText, newText) {
  const tokenRegex = /\S+\s*/g;
  const oldTokens = (oldText.match(tokenRegex) || []).slice(0, 900);
  const newTokens = (newText.match(tokenRegex) || []).slice(0, 900);
  const n = oldTokens.length;
  const m = newTokens.length;

  if (n * m > 360_000) {
    return {
      tokens: oldTokens.map((t) => ({ text: t, op: 'EQUAL' })),
      insertionCount: 0,
      deletionCount: 0,
      changedNumbersSummary: 'Long schedule: switch to Split view for full tables'
    };
  }

  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = oldTokens[i].trim() === newTokens[j].trim()
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const tokens = [];
  let i = 0;
  let j = 0;
  let insertionCount = 0;
  let deletionCount = 0;
  while (i < n && j < m) {
    if (oldTokens[i].trim() === newTokens[j].trim()) {
      tokens.push({ text: newTokens[j], op: 'EQUAL' });
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ text: oldTokens[i], op: 'DELETE' });
      deletionCount++; i++;
    } else {
      tokens.push({ text: newTokens[j], op: 'INSERT' });
      insertionCount++; j++;
    }
  }
  while (i < n) {
    tokens.push({ text: oldTokens[i++], op: 'DELETE' });
    deletionCount++;
  }
  while (j < m) {
    tokens.push({ text: newTokens[j++], op: 'INSERT' });
    insertionCount++;
  }

  const numRegex = /(?:₹\s*[\d,]+(?:\.\d+)?(?:\s*(?:crore|lakh|thousand))?|\b\d+\s*(?:years?|months?|days?|per cent\.?|%))/gi;
  const oldNums = new Set((oldText.match(numRegex) || []).map((s) => s.trim()));
  const newNums = [...new Set((newText.match(numRegex) || []).map((s) => s.trim()))];
  const addedNums = newNums.filter((x) => !oldNums.has(x)).slice(0, 3);
  const changedNumbersSummary = addedNums.length > 0
    ? `New limits/timelines: ${addedNums.join(', ')}`
    : `${deletionCount} omitted · ${insertionCount} added tokens`;

  return { tokens, insertionCount, deletionCount, changedNumbersSummary };
}

// ---------------- 6. Interactive Sec 393 TDS Instant Matrix ----------------

export const TDS_RULE_CATEGORIES = [
  { id: 'ALL', label: 'All' },
  { id: 'BUSINESS_PROF', label: 'Business & Prof' },
  { id: 'RENT_PROPERTY', label: 'Rent & Property' },
  { id: 'INTEREST_CAP', label: 'Interest & Capital' },
  { id: 'CASH_VDA_PARTNER', label: 'Partner, Cash & VDA' },
  { id: 'TCS_394', label: 'TCS (§ 394)' }
];

export const SEC_393_TDS_ENTRIES = [
  { id: 'PROF_6_III_B', title: 'Professional Services / Royalty', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(iii)(b)', act1961Ref: '194J(b)', ratePct: 10, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,000 / tax year', formNumber: 'Form 140 (26Q)', searchTags: 'legal ca doctor audit consultant architect professional royalty 194j 140' },
  { id: 'TECH_6_III_A', title: 'Technical Fees / Call Centre / Film', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(iii)(a)', act1961Ref: '194J(a)', ratePct: 2, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,000 / tax year', formNumber: 'Form 140 (26Q)', searchTags: 'fts software it technical services call centre cinematographic 194j 140' },
  { id: 'DIRECTOR_6_III_C', title: 'Director Sitting Fees / Non-Salary', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(iii)(c)', act1961Ref: '194J(ba)', ratePct: 10, noPanRatePct: 20, thresholdRupees: 0, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Nil (from ₹1)', formNumber: 'Form 140 (26Q)', searchTags: 'director sitting fees remuneration board 194j 140' },
  { id: 'CONTRACTOR_IND_6_I_A', title: 'Contractor (Individual / HUF)', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(i)(a)', act1961Ref: '194C', ratePct: 1, noPanRatePct: 20, thresholdRupees: 30_000, aggregateThresholdRupees: 100_000, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹30,000 single / ₹1,00,000 agg.', formNumber: 'Form 140 (26Q)', searchTags: 'work labour job contract advertising catering transport 194c 140' },
  { id: 'CONTRACTOR_OTH_6_I_B', title: 'Contractor (Company / Firm)', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(i)(b)', act1961Ref: '194C', ratePct: 2, noPanRatePct: 20, thresholdRupees: 30_000, aggregateThresholdRupees: 100_000, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹30,000 single / ₹1,00,000 agg.', formNumber: 'Form 140 (26Q)', searchTags: 'work labour contract company firm llp 194c 140' },
  { id: 'COMM_1_II', title: 'Commission or Brokerage', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 1(ii)', act1961Ref: '194H', ratePct: 2, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 / tax year', formNumber: 'Form 140 (26Q)', searchTags: 'broker agent sales commission 194h 140' },
  { id: 'INS_COMM_1_I', title: 'Insurance Commission', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 1(i)', act1961Ref: '194D', ratePct: 2, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 (Rates in force: 2% Ind)', formNumber: 'Form 140 (26Q)', searchTags: 'insurance agent renewal commission 194d 140' },
  { id: 'GOODS_8_II', title: 'Purchase of Goods (> ₹50L)', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 8(ii)', act1961Ref: '194Q', ratePct: 0.1, noPanRatePct: 5, thresholdRupees: 5_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'EXCESS_ONLY', thresholdLabel: 'Excess over ₹50,00,000', formNumber: 'Form 140 (26Q)', searchTags: 'goods buyer purchase material 194q 140' },
  { id: 'BENEFIT_8_IV', title: 'Business Benefit or Perquisite', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 8(iv)', act1961Ref: '194R', ratePct: 10, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 / tax year', formNumber: 'Form 140 (26Q)', searchTags: 'gift trip car dealer incentive benefit perquisite 194r 140' },
  { id: 'ECOMM_8_V', title: 'E-Commerce Operator Payout', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 8(v)', act1961Ref: '194O', ratePct: 0.1, noPanRatePct: 5, thresholdRupees: 500_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹5,00,000 (Ind/HUF w/ PAN)', formNumber: 'Form 140 (26Q)', searchTags: 'marketplace amazon flipkart digital platform seller 194o 140' },
  { id: 'IND_PERSONAL_6_II', title: 'Ind/HUF Personal Contract / Prof.', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(ii)', act1961Ref: '194M', ratePct: 2, noPanRatePct: 20, thresholdRupees: 5_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,00,000 / tax year', formNumber: 'Form 141 (26QD)', searchTags: 'individual huf personal wedding renovation contractor 194m 141' },
  { id: 'RENT_BLDG_2_II_B', title: 'Rent · Land / Building / Furniture', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 2(ii)(b)', act1961Ref: '194I(b)', ratePct: 10, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'MONTHLY_RENT', thresholdLabel: '₹50,000 / month or part', formNumber: 'Form 140 (26Q)', searchTags: 'office shop warehouse factory lease building rent 194i 140' },
  { id: 'RENT_PLANT_2_II_A', title: 'Rent · Plant / Machinery / Equip.', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 2(ii)(a)', act1961Ref: '194I(a)', ratePct: 2, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'MONTHLY_RENT', thresholdLabel: '₹50,000 / month or part', formNumber: 'Form 140 (26Q)', searchTags: 'equipment crane server vehicle machinery hire rent 194i 140' },
  { id: 'RENT_IND_2_I', title: 'Rent by Non-Audit Ind / HUF', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 2(i)', act1961Ref: '194IB', ratePct: 2, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'MONTHLY_RENT', thresholdLabel: '₹50,000 / month (last mo/tenancy)', formNumber: 'Form 141 (26QC)', searchTags: 'house rent residential tenant salaried 194ib 141' },
  { id: 'PROP_TRANSFER_3_I', title: 'Purchase of Immovable Property', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 3(i)', act1961Ref: '194IA', ratePct: 1, noPanRatePct: 20, thresholdRupees: 5_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: true, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '≥ ₹50,00,000 (price or SDV)', formNumber: 'Form 141 (26QB)', searchTags: 'flat house plot real estate stamp duty 194ia 141' },
  { id: 'BANK_INT_GEN_5_II', title: 'Bank / Post Interest (General)', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 5(ii)', act1961Ref: '194A', ratePct: 10, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,000 / bank / tax year', formNumber: 'Form 140 (26Q)', searchTags: 'fd fixed deposit bank post office interest 194a 140' },
  { id: 'BANK_INT_SR_5_II', title: 'Bank Interest (Senior Citizen)', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 5(ii)', act1961Ref: '194A', ratePct: 10, noPanRatePct: 20, thresholdRupees: 100_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹1,00,000 / bank (Senior Citizen)', formNumber: 'Form 140 (26Q)', searchTags: 'senior citizen fd interest pensioner 194a 140' },
  { id: 'OTHER_INT_5_III', title: 'Interest Other Than Bank / Sec.', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 5(iii)', act1961Ref: '194A', ratePct: 10, noPanRatePct: 20, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 / tax year', formNumber: 'Form 140 (26Q)', searchTags: 'unsecured loan nbfc inter corporate deposit interest 194a 140' },
  { id: 'DIVIDEND_7', title: 'Dividend (Domestic Company)', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 7', act1961Ref: '194', ratePct: 10, noPanRatePct: 20, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 non-cash (§ 393(4) Sl. 10)', formNumber: 'Form 140 (26Q)', searchTags: 'dividend equity preference shares 194 140' },
  { id: 'PARTNER_3_7', title: 'Partner Salary / Bonus / Interest', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 7', act1961Ref: '194T', ratePct: 10, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 / tax year (by Firm)', formNumber: 'Form 140 (26Q)', searchTags: 'partner remuneration salary bonus commission interest firm llp 194t 140' },
  { id: 'VDA_8_VI', title: 'Virtual Digital Asset (Crypto)', category: 'CASH_VDA_PARTNER', act2025Clause: '393(1) Sl. 8(vi)', act1961Ref: '194S', ratePct: 1, noPanRatePct: 20, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 (₹50,000 specified person)', formNumber: 'Form 141/142 (26QE)', searchTags: 'crypto bitcoin nft virtual digital asset vda 194s 141 142' },
  { id: 'CASH_WITHDRAW_3_5', title: 'Cash Withdrawal from Bank', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 5', act1961Ref: '194N', ratePct: 2, noPanRatePct: 20, thresholdRupees: 10_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'EXCESS_ONLY', thresholdLabel: 'Excess over ₹1 Cr (₹3 Cr Co-op)', formNumber: 'Form 140 (26Q)', searchTags: 'cash withdrawal bank post office cooperative 194n 140' },
  { id: 'LOTTERY_3_1', title: 'Lottery / Crossword / Horse Race', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 1 & 3', act1961Ref: '194B / 194BB', ratePct: 30, noPanRatePct: 30, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 single transaction', formNumber: 'Form 140 (26Q)', searchTags: 'lottery betting horse race puzzle winnings 194b 194bb 140' },
  { id: 'ONLINE_GAME_3_2', title: 'Online Game Net Winnings', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 2', act1961Ref: '194BA', ratePct: 30, noPanRatePct: 30, thresholdRupees: 0, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Nil (on net winnings)', formNumber: 'Form 140 (26Q)', searchTags: 'online gaming fantasy poker esports 194ba 140' },
  { id: 'TCS_LRS_EDU_MED_7A', title: 'TCS · LRS Edu / Medical (> ₹10L)', category: 'TCS_394', isTcs: true, act2025Clause: '394(1) Sl. 7(a)', act1961Ref: '206C(1G)(i)', ratePct: 2, noPanRatePct: 5, thresholdRupees: 1_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'EXCESS_ONLY', thresholdLabel: 'Excess over ₹10,00,000 (0% if edu loan u/s 129)', formNumber: 'Form 143 (27EQ)', searchTags: 'tcs lrs forex remittance education medical 206c 1g 394 143' },
  { id: 'TCS_LRS_OTHER_7B', title: 'TCS · LRS Other Purposes (> ₹10L)', category: 'TCS_394', isTcs: true, act2025Clause: '394(1) Sl. 7(b)', act1961Ref: '206C(1G)(ii)', ratePct: 20, noPanRatePct: 20, thresholdRupees: 1_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'EXCESS_ONLY', thresholdLabel: 'Excess over ₹10,00,000 / tax year', formNumber: 'Form 143 (27EQ)', searchTags: 'tcs lrs forex remittance investment gift foreign 206c 1g 394 143' },
  { id: 'TCS_OVERSEAS_TOUR_8', title: 'TCS · Overseas Tour Package', category: 'TCS_394', isTcs: true, act2025Clause: '394(1) Sl. 8', act1961Ref: '206C(1G)(b)', ratePct: 2, noPanRatePct: 5, thresholdRupees: 0, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Nil threshold (2% flat u/s 394(1) Sl. 8)', formNumber: 'Form 143 (27EQ)', searchTags: 'tcs overseas tour holiday package travel forex 206c 394 143' },
  { id: 'TCS_MOTOR_VEH_6A', title: 'TCS · Motor Vehicle / Luxury Goods', category: 'TCS_394', isTcs: true, act2025Clause: '394(1) Sl. 6(a)', act1961Ref: '206C(1F)', ratePct: 1, noPanRatePct: 5, thresholdRupees: 1_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Exceeding ₹10,00,000 per vehicle/item', formNumber: 'Form 143 (27EQ)', searchTags: 'tcs car motor vehicle luxury goods 206c 1f 394 143' },
  { id: 'TCS_SCRAP_MINERAL_4', title: 'TCS · Scrap / Timber / Minerals', category: 'TCS_394', isTcs: true, act2025Clause: '394(1) Sl. 3–5', act1961Ref: '206C(1)', ratePct: 2, noPanRatePct: 5, thresholdRupees: 0, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Nil (exempt if Form 127/27C mfg u/s 394(2))', formNumber: 'Form 143 (27EQ)', searchTags: 'tcs scrap timber tendu coal iron ore minerals 206c 394 143 127' },
  { id: 'TCS_LIQUOR_PARKING_1_9', title: 'TCS · Liquor / Parking / Toll / Quarry', category: 'TCS_394', isTcs: true, act2025Clause: '394(1) Sl. 1 & 9', act1961Ref: '206C(1)/(1C)', ratePct: 2, noPanRatePct: 5, thresholdRupees: 0, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Nil (debit or receipt earlier)', formNumber: 'Form 143 (27EQ)', searchTags: 'tcs liquor alcohol parking toll plaza mine quarry 206c 394 143' }
];

export function searchSec393Tds(query = '', category = 'ALL') {
  const q = String(query || '').trim().toLowerCase();
  const normQ = q.replace(/-/g, '');
  return SEC_393_TDS_ENTRIES.filter((e) =>
    (category === 'ALL' || e.category === category) &&
    (!q ||
      e.title.toLowerCase().includes(q) ||
      e.act2025Clause.toLowerCase().includes(q) ||
      e.act1961Ref.toLowerCase().replace(/-/g, '').includes(normQ) ||
      e.searchTags.includes(normQ) ||
      e.formNumber.toLowerCase().includes(q))
  );
}

export function evaluateSec393Tds({ entryId = 'PROF_6_III_B', paymentAmount = 120_000, priorAnnualPayments = 0, noPan = false } = {}) {
  const entry = SEC_393_TDS_ENTRIES.find((e) => e.id === entryId) || SEC_393_TDS_ENTRIES[0];
  const pay = Math.max(0, Number(paymentAmount) || 0);
  const prior = Math.max(0, Number(priorAnnualPayments) || 0);
  const total = pay + prior;
  const effRate = noPan ? entry.noPanRatePct : entry.ratePct;

  let crossed = false;
  let taxableBase = 0;
  if (entry.thresholdMode === 'EXCESS_ONLY') {
    taxableBase = prior >= entry.thresholdRupees ? pay : Math.max(0, total - entry.thresholdRupees);
    crossed = taxableBase > 0;
  } else if (entry.thresholdMode === 'MONTHLY_RENT') {
    crossed = pay > entry.thresholdRupees;
    taxableBase = crossed ? pay : 0;
  } else {
    // Sec 393(4) Sl. 11(c): E-commerce Ind/HUF ₹5L threshold applies only if PAN/Aadhaar is furnished
    const mandatoryNoPanEcomm = entry.id === 'ECOMM_8_V' && noPan;
    crossed = (entry.thresholdRupees === 0 || mandatoryNoPanEcomm)
      ? pay > 0
      : entry.inclusiveThreshold
        ? total >= entry.thresholdRupees
        : entry.aggregateThresholdRupees > 0
          ? (pay > entry.thresholdRupees || total > entry.aggregateThresholdRupees)
          : total > entry.thresholdRupees;
    taxableBase = crossed ? pay : 0;
  }

  const isTcs = !!entry.isTcs || entry.act2025Clause.startsWith('394');
  const taxTag = isTcs ? 'TCS' : 'TDS';
  const tdsAmount = Math.round((taxableBase * effRate) / 100);
  const complianceNote = pay === 0
    ? `Enter invoice or remittance amount to compute ${taxTag}.`
    : !crossed
      ? `Below ${entry.thresholdLabel} threshold — verify annual aggregate before skipping ${taxTag}.`
      : noPan
        ? isTcs
          ? `Sec 397(2)(b)(ii) No-PAN TCS higher rate (${entry.noPanRatePct}% — 2× rate or 5%, max 20%) applied.`
          : entry.id === 'ECOMM_8_V'
            ? `Sec 393(4) Sl. 11(c): ₹5L Ind/HUF exemption forfeited without PAN/Aadhaar; ${entry.noPanRatePct}% TDS applies from ₹1.`
            : `Sec 397(2)(b) No-PAN higher rate (${entry.noPanRatePct}%) applied.`
        : entry.thresholdMode === 'EXCESS_ONLY'
          ? `${taxTag} applied on ${formatInr(taxableBase)} exceeding ${formatInr(entry.thresholdRupees)} threshold.`
          : `Threshold crossed (${entry.thresholdLabel}); ${taxTag} applies on full ${formatInr(pay)} u/s ${entry.act2025Clause}.`;

  return {
    entry,
    isTcs,
    paymentAmount: pay,
    priorAnnualPayments: prior,
    effectiveRatePct: effRate,
    taxableBase,
    tdsAmount,
    netPayable: isTcs ? pay + tdsAmount : Math.max(0, pay - tdsAmount),
    thresholdCrossed: crossed,
    complianceNote
  };
}

// ---------------- 5A. Partnership Firm / LLP Remuneration & Interest Cap (Sec 35(e)) ----------------

export function computeFirmRemuneration(rawInput = {}) {
  const input = {
    profitBeforePartnerPayout: 1_500_000,
    isBookLoss: false,
    partnerCapital: 2_000_000,
    interestRatePct: 12,
    actualRemuneration: 900_000,
    deedAuthorised: true,
    allWorkingPartners: true,
    ...rawInput
  };

  const basePnl = Math.max(0, Number(input.profitBeforePartnerPayout) || 0);
  const signedProfitBeforePayout = input.isBookLoss ? -basePnl : basePnl;
  const capital = Math.max(0, Number(input.partnerCapital) || 0);
  const ratePct = Math.max(0, Number(input.interestRatePct) || 0);
  const actualRem = Math.max(0, Number(input.actualRemuneration) || 0);

  const actualInterest = Math.round(capital * (ratePct / 100));
  const allowableInterest = input.deedAuthorised
    ? Math.round(capital * (Math.min(12, ratePct) / 100))
    : 0;
  const disallowedInterest = Math.max(0, actualInterest - allowableInterest);

  // Sec 35(e) Book Profit: net profit per Ch IV-D before partner remuneration (after allowable <= 12% interest)
  const bookProfit = signedProfitBeforePayout - allowableInterest;

  let maxAllowableRemuneration = 0;
  if (input.deedAuthorised && input.allWorkingPartners) {
    if (bookProfit <= 0) {
      maxAllowableRemuneration = 300_000;
    } else {
      const slab1Base = Math.min(bookProfit, 600_000);
      const slab1Cap = Math.max(300_000, Math.round(slab1Base * 0.90));
      const slab2Base = Math.max(0, bookProfit - 600_000);
      const slab2Cap = Math.round(slab2Base * 0.60);
      maxAllowableRemuneration = slab1Cap + slab2Cap;
    }
  }

  const allowableRemuneration = Math.min(actualRem, maxAllowableRemuneration);
  const disallowedRemuneration = Math.max(0, actualRem - allowableRemuneration);
  const totalDisallowed35e = disallowedInterest + disallowedRemuneration;

  const firmTaxableIncome = Math.max(0, bookProfit - allowableRemuneration);
  const baseTax = Math.round(firmTaxableIncome * 0.30);
  const surcharge = firmTaxableIncome > 10_000_000
    ? Math.max(0, Math.min(
      Math.round(baseTax * 0.12),
      (3_000_000 + (firmTaxableIncome - 10_000_000)) - baseTax
    ))
    : 0;
  const cess = Math.round((baseTax + surcharge) * 0.04);
  const firmTotalTax = baseTax + surcharge + cess;

  // Sec 393(3) Sl. 7 (legacy 194T): 10% TDS when aggregate partner payouts exceed ₹20,000
  const grossPartnerPayout = actualInterest + actualRem;
  const tds194TEstimate = grossPartnerPayout > 20_000 ? Math.round(grossPartnerPayout * 0.10) : 0;

  const advisoryNote = !input.deedAuthorised
    ? 'Partnership deed authorisation is mandatory u/s 35(e)(ii); otherwise entire partner interest & salary is disallowed.'
    : !input.allWorkingPartners
      ? 'Remuneration paid to non-working partners is 100% disallowed u/s 35(e)(i).'
      : 'Act 2025 § 35(e) sets 90% limit on first ₹6,00,000 book profit (min ₹3,00,000) and 60% on balance; interest capped at 12% p.a.';

  return {
    bookProfit,
    actualInterest,
    allowableInterest,
    disallowedInterest,
    maxAllowableRemuneration,
    allowableRemuneration,
    disallowedRemuneration,
    totalDisallowed35e,
    firmTaxableIncome,
    baseTax,
    surcharge,
    cess,
    firmTotalTax,
    grossPartnerPayout,
    tds194TEstimate,
    advisoryNote
  };
}

// ---------------- 5B. Block-of-Assets WDV Depreciation Calculator (Sec 33 & Rule 25 Appendix I) ----------------

export const DEPRECIATION_ASSET_BLOCKS = [
  { id: 'PLANT_15', label: 'Plant & Cars (15%)', ratePct: 15, additionalEligible: true, ruleNote: 'Appendix I Part A III(1)–(2)' },
  { id: 'COMPUTERS_40', label: 'Computers & SW (40%)', ratePct: 40, additionalEligible: false, ruleNote: 'Appendix I Part A III(5)' },
  { id: 'BUILDINGS_10', label: 'Commercial Bldg (10%)', ratePct: 10, additionalEligible: false, ruleNote: 'Appendix I Part A I(2)' },
  { id: 'BUILDINGS_5', label: 'Residential Bldg (5%)', ratePct: 5, additionalEligible: false, ruleNote: 'Appendix I Part A I(1)' },
  { id: 'FURNITURE_10', label: 'Furniture & Elec (10%)', ratePct: 10, additionalEligible: false, ruleNote: 'Appendix I Part A II' },
  { id: 'VEHICLES_HIRE_30', label: 'Hire Buses / Moulds (30%)', ratePct: 30, additionalEligible: false, ruleNote: 'Appendix I Part A III(3)' },
  { id: 'INTANGIBLE_25', label: 'Intangibles (25%)', ratePct: 25, additionalEligible: false, ruleNote: 'Appendix I Part B (excl. Goodwill)' },
  { id: 'TEMP_40', label: 'Temp Struct / Books (40%)', ratePct: 40, additionalEligible: false, ruleNote: 'Appendix I Part A I(4) / III(8)' }
];

export function computeBlockDepreciation(rawInput = {}) {
  const input = {
    blockId: 'PLANT_15',
    openingWdv: 2_000_000,
    additionsFullYear: 600_000,
    additionsHalfYear: 400_000,
    disposalProceeds: 0,
    isConcessionalRegime: true,
    claimAdditionalDep: false,
    allAssetsSold: false,
    ...rawInput
  };

  const block = DEPRECIATION_ASSET_BLOCKS.find((b) => b.id === input.blockId) || DEPRECIATION_ASSET_BLOCKS[0];
  const opening = Math.max(0, Number(input.openingWdv) || 0);
  const addFull = Math.max(0, Number(input.additionsFullYear) || 0);
  const addHalf = Math.max(0, Number(input.additionsHalfYear) || 0);
  const sale = Math.max(0, Number(input.disposalProceeds) || 0);

  const grossBlock = opening + addFull + addHalf;
  const netBlockBeforeDep = Math.max(0, grossBlock - sale);
  const stcgOnBlockDepletion = Math.max(0, sale - grossBlock);

  // Rule 25(2) caps depreciation rate at 40% for Sec 202 / 199 / 200 / 201 / 203 / 204 concessional regimes
  const effectiveRatePct = input.isConcessionalRegime ? Math.min(40, block.ratePct) : block.ratePct;

  let halfRateBase = 0;
  let fullRateBase = 0;
  let normalDepFull = 0;
  let normalDepHalf = 0;
  let normalDepreciation = 0;

  if (!input.allAssetsSold && netBlockBeforeDep > 0) {
    halfRateBase = Math.min(netBlockBeforeDep, addHalf);
    fullRateBase = Math.max(0, netBlockBeforeDep - halfRateBase);
    normalDepFull = Math.round(fullRateBase * (effectiveRatePct / 100));
    normalDepHalf = Math.round(halfRateBase * (effectiveRatePct / 200));
    normalDepreciation = normalDepFull + normalDepHalf;
  }

  let additionalDep = 0;
  let additionalDepDeferredNextYear = 0;
  const addlPermitted = input.claimAdditionalDep && !input.isConcessionalRegime && !input.allAssetsSold && block.additionalEligible;
  if (addlPermitted && netBlockBeforeDep > normalDepreciation) {
    const eligibleFullCost = Math.min(fullRateBase, addFull);
    const eligibleHalfCost = Math.min(halfRateBase, addHalf);
    const rawAddl = Math.round(eligibleFullCost * 0.20) + Math.round(eligibleHalfCost * 0.10);
    additionalDep = Math.min(Math.max(0, netBlockBeforeDep - normalDepreciation), rawAddl);
    additionalDepDeferredNextYear = Math.round(eligibleHalfCost * 0.10);
  }

  const totalDepreciation = normalDepreciation + additionalDep;
  const closingWdv = input.allAssetsSold ? 0 : Math.max(0, netBlockBeforeDep - totalDepreciation);
  const stclOnEmptyBlock = (input.allAssetsSold && netBlockBeforeDep > 0) ? netBlockBeforeDep : 0;

  const advisoryNote = stcgOnBlockDepletion > 0
    ? 'Disposal proceeds exceed Opening WDV + Additions; surplus is Short-Term Capital Gain u/s 74 (legacy § 50).'
    : input.allAssetsSold && stclOnEmptyBlock > 0
      ? 'All assets in block transferred; unabsorbed WDV shortfall is Short-Term Capital Loss u/s 74.'
      : input.isConcessionalRegime
        ? 'New/Concessional regime (§ 202) caps rates at 40% (Rule 25(2)) and bars § 33(8) additional depreciation (§ 202(2)(a)(vi)).'
        : addHalf > 0
          ? 'Sec 33(4): Additions put to use < 180 days receive 50% of normal rate (and 10% additional dep deferred u/s 33(9)(b)).'
          : `${block.ruleNote} applied at ${effectiveRatePct}% WDV rate.`;

  return {
    block,
    effectiveRatePct,
    grossBlock,
    netBlockBeforeDep,
    fullRateBase,
    halfRateBase,
    normalDepFull,
    normalDepHalf,
    normalDepreciation,
    additionalDep,
    additionalDepDeferredNextYear,
    totalDepreciation,
    closingWdv,
    stcgOnBlockDepletion,
    stclOnEmptyBlock,
    advisoryNote
  };
}

// ---------------- 5C. House Property & Co-Owner Split Calculator (Sec 20–22 & Sec 109) ----------------

export function computeHouseProperty(rawInput = {}) {
  const input = {
    occupancyType: 'SELF_OCCUPIED', // 'SELF_OCCUPIED' | 'LET_OUT'
    grossAnnualRent: 480_000,
    municipalTaxesPaid: 24_000,
    annualLoanInterest: 240_000,
    preConstructionTotalInterest: 0,
    within5YrAcquisitionCap: true,
    coOwnerSharePct: 100,
    ...rawInput
  };

  const sharePct = Math.min(100, Math.max(1, Number(input.coOwnerSharePct) || 100));
  const share = sharePct / 100;
  const isSelfOccupied = input.occupancyType === 'SELF_OCCUPIED';

  const preConFifth = Math.round((Math.max(0, Number(input.preConstructionTotalInterest) || 0)) / 5);
  const shareInterest = Math.round((Math.max(0, Number(input.annualLoanInterest) || 0) + preConFifth) * share);

  let shareGav = 0;
  let shareMunicipalTax = 0;
  let netAnnualValue = 0;
  let stdDeduction30 = 0;
  let oldInterestAllowed = 0;
  let newInterestAllowed = 0;

  if (isSelfOccupied) {
    const soCap = input.within5YrAcquisitionCap ? 200_000 : 30_000;
    oldInterestAllowed = Math.min(shareInterest, soCap);
    newInterestAllowed = 0; // Sec 202(2)(a)(v) disallows Sec 22(1)(b) interest on Sec 21(6) self-occupied property
  } else {
    shareGav = Math.round(Math.max(0, Number(input.grossAnnualRent) || 0) * share);
    shareMunicipalTax = Math.round(Math.max(0, Number(input.municipalTaxesPaid) || 0) * share);
    netAnnualValue = Math.max(0, shareGav - shareMunicipalTax);
    stdDeduction30 = Math.round(netAnnualValue * 0.30);
    oldInterestAllowed = shareInterest;
    newInterestAllowed = shareInterest;
  }

  const oldTaxableHpIncome = netAnnualValue - stdDeduction30 - oldInterestAllowed;
  const newTaxableHpIncome = netAnnualValue - stdDeduction30 - newInterestAllowed;

  const oldInterHeadSetOff = oldTaxableHpIncome < 0 ? Math.min(Math.abs(oldTaxableHpIncome), 200_000) : 0;
  const oldCarryForward110 = oldTaxableHpIncome < 0 ? Math.max(0, Math.abs(oldTaxableHpIncome) - 200_000) : 0;

  // Sec 202(2)(b)(ii) prohibits cross-head set-off of House Property loss under New Regime
  const newInterHeadSetOff = 0;
  const newDisallowedLossImpact = newTaxableHpIncome < 0 ? Math.abs(newTaxableHpIncome) : 0;

  const advisoryNote = isSelfOccupied
    ? `Sec 21(6)–(7): Up to 2 houses may be claimed nil NAV. Old Regime allows ${formatInr(oldInterestAllowed)} interest deduction; New Regime (§ 202(2)(a)(v)) allows ₹0.`
    : newTaxableHpIncome < 0
      ? 'Let-out interest is deductible u/s 22(1)(b), but New Regime (§ 202(2)(b)(ii)) bars cross-head HP loss set-off against Salary/Business; Old Regime allows up to ₹2,00,000 u/s 109(1)(b).'
      : '30% standard deduction u/s 22(1)(a) and borrowed capital interest u/s 22(1)(b) both apply cleanly for let-out properties under either regime.';

  return {
    isSelfOccupied,
    sharePct,
    shareGav,
    shareMunicipalTax,
    netAnnualValue,
    stdDeduction30,
    preConFifth,
    shareInterest,
    oldInterestAllowed,
    newInterestAllowed,
    oldTaxableHpIncome,
    newTaxableHpIncome,
    oldInterHeadSetOff,
    oldCarryForward110,
    newInterHeadSetOff,
    newDisallowedLossImpact,
    advisoryNote
  };
}

// ---------------- 7A. Loss Set-Off & Carry-Forward Sequencer (Sec 108–115 & Sec 194) ----------------

export function evaluateLossSetOff(rawInput = {}) {
  const input = {
    salaryIncome: 1_200_000,
    hpIncome: 0,
    businessProfit: 400_000,
    speculativeProfit: 0,
    stcgIncome: 150_000,
    ltcgIncome: 300_000,
    hpLoss: 250_000,
    businessLoss: 500_000,
    speculativeLoss: 80_000,
    stclLoss: 200_000,
    ltclLoss: 120_000,
    vdaLoss: 50_000,
    isNewRegime: false,
    filedOnTime: true,
    ...rawInput
  };

  let remSalary = Math.max(0, Number(input.salaryIncome) || 0);
  let remHp = Math.max(0, Number(input.hpIncome) || 0);
  let remBiz = Math.max(0, Number(input.businessProfit) || 0);
  let remSpec = Math.max(0, Number(input.speculativeProfit) || 0);
  let remStcg = Math.max(0, Number(input.stcgIncome) || 0);
  let remLtcg = Math.max(0, Number(input.ltcgIncome) || 0);

  const hpLossIn = Math.max(0, Number(input.hpLoss) || 0);
  const bizLossIn = Math.max(0, Number(input.businessLoss) || 0);
  const specLossIn = Math.max(0, Number(input.speculativeLoss) || 0);
  const stclIn = Math.max(0, Number(input.stclLoss) || 0);
  const ltclIn = Math.max(0, Number(input.ltclLoss) || 0);
  const vdaLapsed = Math.max(0, Number(input.vdaLoss) || 0);

  let setOffTotal = 0;

  // 1. House Property intra-head (§ 108)
  const hpIntra = Math.min(hpLossIn, remHp);
  remHp -= hpIntra;
  const hpAfterIntra = hpLossIn - hpIntra;
  setOffTotal += hpIntra;

  // 2. Speculation loss (§ 113): only against speculation profit
  const specIntra = Math.min(specLossIn, remSpec);
  remSpec -= specIntra;
  const specCfRaw = specLossIn - specIntra;
  setOffTotal += specIntra;

  // 3. Normal business loss (§ 108 + § 109(1)(a)): against business, spec profit, HP, STCG, LTCG (NOT Salary!)
  const bizVsBiz = Math.min(bizLossIn, remBiz);
  remBiz -= bizVsBiz;
  let bizLeft = bizLossIn - bizVsBiz;
  const bizVsSpec = Math.min(bizLeft, remSpec);
  remSpec -= bizVsSpec;
  bizLeft -= bizVsSpec;

  // 4. Capital Gains intra-head (§ 108(2)): LTCL -> LTCG first; STCL -> STCG then LTCG
  const ltclVsLtcg = Math.min(ltclIn, remLtcg);
  remLtcg -= ltclVsLtcg;
  const ltclCfRaw = ltclIn - ltclVsLtcg;

  const stclVsStcg = Math.min(stclIn, remStcg);
  remStcg -= stclVsStcg;
  let stclLeft = stclIn - stclVsStcg;
  const stclVsLtcg = Math.min(stclLeft, remLtcg);
  remLtcg -= stclVsLtcg;
  stclLeft -= stclVsLtcg;
  const stclCfRaw = stclLeft;
  setOffTotal += bizVsBiz + bizVsSpec + ltclVsLtcg + stclVsStcg + stclVsLtcg;

  // 5. Business loss inter-head (§ 109(1)(a)): HP, STCG, LTCG (Salary immune)
  const bizVsHp = Math.min(bizLeft, remHp);
  remHp -= bizVsHp;
  bizLeft -= bizVsHp;
  const bizVsStcg = Math.min(bizLeft, remStcg);
  remStcg -= bizVsStcg;
  bizLeft -= bizVsStcg;
  const bizVsLtcg = Math.min(bizLeft, remLtcg);
  remLtcg -= bizVsLtcg;
  bizLeft -= bizVsLtcg;
  const bizCfRaw = bizLeft;
  setOffTotal += bizVsHp + bizVsStcg + bizVsLtcg;

  // 6. House Property inter-head (§ 109(1)(b) vs § 202(2)(b)(ii))
  let hpInterHead = 0;
  if (!input.isNewRegime && hpAfterIntra > 0) {
    let cap = Math.min(hpAfterIntra, 200_000);
    for (const [val, apply] of [
      [remSalary, (d) => { remSalary -= d; }],
      [remHp, (d) => { remHp -= d; }],
      [remBiz, (d) => { remBiz -= d; }],
      [remSpec, (d) => { remSpec -= d; }],
      [remStcg, (d) => { remStcg -= d; }],
      [remLtcg, (d) => { remLtcg -= d; }]
    ]) {
      const used = Math.min(cap, val);
      if (used > 0) {
        apply(used);
        cap -= used;
        hpInterHead += used;
      }
    }
  }
  setOffTotal += hpInterHead;
  const hpCarryForward = hpAfterIntra - hpInterHead; // § 110 allows 8 yrs even if filed belated

  const dueDateValid = !!input.filedOnTime;
  const bizCarryForward = dueDateValid ? bizCfRaw : 0;
  const specCarryForward = dueDateValid ? specCfRaw : 0;
  const stclCarryForward = dueDateValid ? stclCfRaw : 0;
  const ltclCarryForward = dueDateValid ? ltclCfRaw : 0;
  const totalCarryForward = hpCarryForward + bizCarryForward + specCarryForward + stclCarryForward + ltclCarryForward;
  const belatedForfeited = dueDateValid ? 0 : (bizCfRaw + specCfRaw + stclCfRaw + ltclCfRaw);

  const postSetOffIncome = remSalary + remHp + remBiz + remSpec + remStcg + remLtcg;
  const advisoryParts = [];
  if (input.isNewRegime && hpAfterIntra > 0) {
    advisoryParts.push('New Regime (§ 202(2)(b)(ii)) blocks cross-head HP loss set-off against Salary/Business.');
  } else if (!input.isNewRegime && hpAfterIntra > 200_000) {
    advisoryParts.push('Cross-head HP loss capped at ₹2,00,000 u/s 109(1)(b); excess carried forward 8 yrs u/s 110.');
  }
  if (!dueDateValid && belatedForfeited > 0) {
    advisoryParts.push(`Belated ITR forfeits ${formatInr(belatedForfeited)} in Business/Spec/Capital loss carry-forward u/s 121 (§ 111–113); HP loss (§ 110) survives.`);
  }
  if (vdaLapsed > 0) {
    advisoryParts.push(`VDA/Crypto loss of ${formatInr(vdaLapsed)} permanently lapses u/s 194 Sl. No. 4 (cannot set off or carry forward).`);
  }
  if (bizLossIn > 0 && remSalary > 0) {
    advisoryParts.push('Business loss cannot set off against Salary u/s 109(1)(a).');
  }

  return {
    postSetOffIncome,
    setOffTotal,
    hpInterHead,
    hpCarryForward,
    bizCarryForward,
    specCarryForward,
    stclCarryForward,
    ltclCarryForward,
    totalCarryForward,
    belatedForfeited,
    vdaLapsed,
    remSalary,
    remCgNet: remStcg + remLtcg,
    remBizNet: remBiz + remSpec,
    advisoryNote: advisoryParts.join(' ') || 'Losses sequenced as per § 108–115 priority order.'
  };
}

// ---------------- 7B. Pre-Audit Disallowance & Cash Red-Flag Scanner (Sec 35–37, 185–187) ----------------

export function evaluatePreAuditRedFlags(rawInput = {}) {
  const input = {
    cashExpenseSingleDay: 18_000,
    isTransportPayment: false,
    msmeOverduePayable: 125_000,
    statDuesUnpaidAfterItr: 0,
    cashLoanSec185: 0,
    cashReceiptSec186: 0,
    expenseWithoutTds35: 0,
    paidToNonResident: false,
    ...rawInput
  };

  const cashExpAmt = Math.max(0, Number(input.cashExpenseSingleDay) || 0);
  const cashExpLimit = input.isTransportPayment ? 35_000 : 10_000;
  const cashExpenseDisallowed36 = cashExpAmt > cashExpLimit ? cashExpAmt : 0;

  const msmeDisallowed37 = Math.max(0, Number(input.msmeOverduePayable) || 0);
  const statDuesDisallowed37 = Math.max(0, Number(input.statDuesUnpaidAfterItr) || 0);

  const rawTdsExp = Math.max(0, Number(input.expenseWithoutTds35) || 0);
  const tdsDisallowed35 = input.paidToNonResident ? rawTdsExp : Math.round(rawTdsExp * 0.30);

  const cashLoanAmt = Math.max(0, Number(input.cashLoanSec185) || 0);
  const cashLoanPenalty450 = cashLoanAmt >= 20_000 ? cashLoanAmt : 0;

  const cashRecAmt = Math.max(0, Number(input.cashReceiptSec186) || 0);
  const cashReceiptPenalty451 = cashRecAmt >= 2_00_000 ? cashRecAmt : 0;

  const totalIncomeAddBack = cashExpenseDisallowed36 + msmeDisallowed37 + statDuesDisallowed37 + tdsDisallowed35;
  const totalCashPenalties = cashLoanPenalty450 + cashReceiptPenalty451;

  const checks = [
    {
      id: 'CASH_EXP_36',
      label: `Cash Expense Limit (${input.isTransportPayment ? '>₹35k Goods Carriage' : '>₹10k Daily'} · § 36(4)/(6))`,
      flagged: cashExpenseDisallowed36 > 0,
      exposure: cashExpenseDisallowed36,
      sectionRef: '36',
      note: cashExpenseDisallowed36 > 0 ? '100% disallowance in P&L computation + Form No. 26 (3CD) reporting.' : 'Within daily cash threshold.'
    },
    {
      id: 'MSME_37_2G',
      label: 'Micro & Small Enterprise Overdue (>15/45d · § 37(2)(g))',
      flagged: msmeDisallowed37 > 0,
      exposure: msmeDisallowed37,
      sectionRef: '37',
      note: msmeDisallowed37 > 0 ? 'Added back in accrual year even if paid before ITR due date (§ 37(3) exception).' : 'MSME dues settled within MSMED § 15.'
    },
    {
      id: 'STAT_37_3',
      label: 'Statutory / PF / Tax Dues Unpaid by ITR Due Date (§ 37(3))',
      flagged: statDuesDisallowed37 > 0,
      exposure: statDuesDisallowed37,
      sectionRef: '37',
      note: statDuesDisallowed37 > 0 ? 'Disallowed u/s 37 until year of actual payment.' : 'Paid on or before § 263(1) due date.'
    },
    {
      id: 'LOAN_185',
      label: 'Cash Loan / Deposit / Property Adv ≥ ₹20k (§ 185 / § 450)',
      flagged: cashLoanPenalty450 > 0,
      exposure: cashLoanPenalty450,
      sectionRef: '185',
      note: cashLoanPenalty450 > 0 ? '100% direct penalty u/s 450 (Form No. 26 (3CD) reporting).' : 'No § 185 breach.'
    },
    {
      id: 'CASH_186',
      label: 'Cash Receipt ≥ ₹2,00,000 in Day/Event (§ 186 / § 451)',
      flagged: cashReceiptPenalty451 > 0,
      exposure: cashReceiptPenalty451,
      sectionRef: '186',
      note: cashReceiptPenalty451 > 0 ? '100% penalty u/s 451.' : 'No § 186 breach.'
    },
    {
      id: 'TDS_35',
      label: `Expense Without TDS (${input.paidToNonResident ? '100% NR' : '30% Domestic'} · § 35)`,
      flagged: tdsDisallowed35 > 0,
      exposure: tdsDisallowed35,
      sectionRef: '35',
      note: tdsDisallowed35 > 0 ? 'Disallowed in computing business income u/s 35.' : 'No TDS disallowance.'
    }
  ];

  const redFlagCount = checks.filter((c) => c.flagged).length;

  return {
    redFlagCount,
    totalIncomeAddBack,
    totalCashPenalties,
    combinedExposure: totalIncomeAddBack + totalCashPenalties,
    checks,
    advisoryNote: redFlagCount === 0
      ? 'Clean pre-audit ledger check across § 35–37 and § 185–186; ready for Form No. 26 (3CD · § 63) sign-off.'
      : `${redFlagCount} compliance red flag(s) detected before ITR/Form No. 26 (3CD) finalisation.`
  };
}

// ---------------- 8. One-Tap Client Advisory Note Formatter ----------------

export function formatClientAdvisoryBrief({
  eyebrow = '',
  hero = '',
  verdict = '',
  note = '',
  breakdownRows = [],
  citations = []
} = {}) {
  const lines = ['*TAXLAW INDIA · CLIENT ADVISORY NOTE*'];
  if (eyebrow) lines.push(String(eyebrow).trim());
  lines.push('');
  if (hero) lines.push(`*Key Figure:* ${String(hero).trim()}`);
  if (verdict) lines.push(`*Summary:* ${String(verdict).trim()}`);

  const cleanRows = (breakdownRows || []).filter(([l, v]) => l && l !== '---');
  if (cleanRows.length > 0) {
    lines.push('');
    lines.push('*Working Breakdown:*');
    for (const [label, value] of cleanRows) {
      lines.push(value ? `• ${label}: ${value}` : `• ${label}`);
    }
  }

  if (note && String(note).trim() && String(note).trim() !== String(verdict).trim()) {
    lines.push('');
    lines.push(`*Advisory Note:* ${String(note).trim()}`);
  }

  const cleanRefs = [...new Set((citations || []).map((c) => String(c).replace(/^Read\s+/i, '').replace(/\s*→$/, '').trim()).filter(Boolean))];
  if (cleanRefs.length > 0) {
    lines.push(`*Statutory Basis:* ${cleanRefs.join(' · ')}`);
  }

  lines.push('');
  lines.push('_Prepared offline with TaxLaw India (Income-tax Act, 2025 & Rules, 2026)_');
  return lines.join('\n');
}
