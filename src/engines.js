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
    : (input.carPerkLargeEngine ? 2400 : 1800) + (input.hasChauffeur ? 900 : 0);
  const loanPerk = (input.loanPrincipal > 0 && input.loanRateGapPct > 0)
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

function computeNewRegimeFromTaxable(gross, perqs, std, npsDed, taxable) {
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
  const slabTax = Math.round(tax);
  const rebate = taxable <= 1_200_000 ? Math.min(slabTax, 60_000) : 0;
  const afterRebate = slabTax - rebate;
  const marginalRelief = taxable > 1_200_000
    ? Math.max(0, afterRebate - (taxable - 1_200_000))
    : 0;
  const basicTax = afterRebate - marginalRelief;
  const surRate = taxable > 20_000_000 ? 0.25 : taxable > 10_000_000 ? 0.15 : taxable > 5_000_000 ? 0.10 : 0.0;
  const surcharge = Math.round(basicTax * surRate);
  const cess = Math.round((basicTax + surcharge) * 0.04);
  return {
    grossIncome: gross, exemptHra: 0, rule15Perquisites: perqs, stdDeduction: std,
    employerNpsDeduction: npsDed, chapterViiiDeductions: 0, taxableIncome: taxable,
    slabTax, rebate, marginalRelief, surcharge, cess, totalTax: basicTax + surcharge + cess
  };
}

function computeOldRegimeFromTaxable(gross, exemptHra, perqs, std, npsDed, chViii, taxable, ageBracket) {
  const exemptLimit = ageBracket === 1 ? 300_000 : ageBracket === 2 ? 500_000 : 250_000;
  let tax = 0;
  if (taxable > exemptLimit && exemptLimit < 500_000) {
    tax += (Math.min(taxable, 500_000) - exemptLimit) * 0.05;
  }
  if (taxable > 500_000) tax += (Math.min(taxable, 1_000_000) - 500_000) * 0.20;
  if (taxable > 1_000_000) tax += (taxable - 1_000_000) * 0.30;
  const slabTax = Math.round(tax);
  const rebate = taxable <= 500_000 ? Math.min(slabTax, 12_500) : 0;
  const basic = slabTax - rebate;
  const surRate = taxable > 50_000_000 ? 0.37 : taxable > 20_000_000 ? 0.25 : taxable > 10_000_000 ? 0.15 : taxable > 5_000_000 ? 0.10 : 0.0;
  const surcharge = Math.round(basic * surRate);
  const cess = Math.round((basic + surcharge) * 0.04);
  return {
    grossIncome: gross, exemptHra, rule15Perquisites: perqs, stdDeduction: std,
    employerNpsDeduction: npsDed, chapterViiiDeductions: chViii, taxableIncome: taxable,
    slabTax, rebate, marginalRelief: 0, surcharge, cess, totalTax: basic + surcharge + cess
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
      const effectiveSale = Math.min(netSale, TEN_CRORE);
      const proportional = Math.round((grossGain * cappedHouseCost) / effectiveSale);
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
  { isoCode: 'MU', countryName: 'Mauritius', dividendPct: 5, interestPct: 7.5, royaltyPct: 15, ftsPct: 20, complianceNote: '5% div if ≥10% holding else 15%; no separate FTS article' },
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
      : `Missing TRC / Form 10F: Treaty rate cannot be granted u/s 159(6); deduct at domestic ${domRate}% (no-PAN 20%).`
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
      citedClause: 'Sec 6(5) · Deemed Resident',
      rationale: 'Indian citizen with Indian-sourced income > ₹15L not liable to tax elsewhere is deemed RNOR.'
    };
  }
  if (indianCitizenVisitingOrCrew && indianIncomeAbove15Lakh && !cond182 && condBasicSecondary) {
    return {
      code: 'RNOR',
      title: 'Resident but Not Ordinarily Resident (RNOR)',
      scopeSummary: 'Sec 5(1) Proviso: Indian income + foreign income from business controlled/profession set up in India is taxable.',
      citedClause: 'Sec 6(6) · 120-Day Rule',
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
      citedClause: 'Sec 6(6)',
      rationale: `Resident satisfying RNOR condition (${nrIn9Of10 ? 'non-resident in ≥9 of 10 years' : '≤729 days in 7 years'}).`
    };
  }
  return {
    code: 'ROR',
    title: 'Resident & Ordinarily Resident (ROR)',
    scopeSummary: 'Sec 5(1): Global income is taxable in India (both Indian and foreign income).',
    citedClause: 'Sec 6(2) & 6(6)',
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
    return { formName: 'ITR-6', explanation: 'Companies (other than Sec 11/12 charitable claims) file ITR-6.', warnings };
  }
  if (entity === 'TRUST_CHARITABLE') {
    return { formName: 'ITR-7', explanation: 'Trusts, political parties & institutions claiming exemptions u/s 11/12/139(4A-4F) file ITR-7.', warnings };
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
  const cashPct = Math.min(100, Math.max(0, 100 - digitalReceiptPct));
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
  const digPart = Math.round(((turnover * digitalReceiptPct) / 100) * 0.06);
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
  { id: 'BELATED_REVISED', label: 'Belated / Revised Return', sectionRef: '263', baseHint: 'Relevant Tax Year Date' },
  { id: 'ITR_U', label: 'Updated Return (ITR-U · 48m)', sectionRef: '263', baseHint: 'Relevant Tax Year Date' },
  { id: 'REOPENING_NOTICE', label: 'Notice u/s 280 (Escaped Income)', sectionRef: '282', baseHint: 'Relevant Tax Year Date' },
  { id: 'SHOW_CAUSE_281', label: 'Show-Cause Notice u/s 281', sectionRef: '282', baseHint: 'Relevant Tax Year Date' },
  { id: 'SCRUTINY_ORDER', label: 'Assessment Order u/s 270(10)/271', sectionRef: '286', baseHint: 'Relevant Tax Year Date' },
  { id: 'RECTIFICATION_ORDER', label: 'Rectification Order (4 Years)', sectionRef: '287', baseHint: 'Order Date' },
  { id: 'CITA_APPEAL', label: 'CIT(A) / JCIT(A) First Appeal (30d)', sectionRef: '358', baseHint: 'Order Service Date' },
  { id: 'ITAT_APPEAL', label: 'ITAT Second Appeal (60d)', sectionRef: '362', baseHint: 'Order Receipt Date' }
];

function addMonthsUTC(date, months) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const origDay = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < origDay) d.setUTCDate(0);
  return d;
}

export function computeLimitationDate({
  actionId = 'BELATED_REVISED',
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
  if (actionId === 'BELATED_REVISED') {
    due = new Date(Date.UTC(fyEndYear, 11, 31));
    extraDetail = 'Sec 263(4)/(5): 9 months from end of relevant tax year (31 Dec).';
  } else if (actionId === 'ITR_U') {
    due = addMonthsUTC(succeedingFyEnd, 48);
    const monthsDiff = (asOf.getUTCFullYear() - succeedingFyEnd.getUTCFullYear()) * 12 + (asOf.getUTCMonth() - succeedingFyEnd.getUTCMonth());
    const tier = monthsDiff <= 12 ? '25% Additional Tax (≤ 12m u/s 267)'
      : monthsDiff <= 24 ? '50% Additional Tax (12–24m u/s 267)'
      : monthsDiff <= 36 ? '60% Additional Tax (24–36m u/s 267)'
      : monthsDiff <= 48 ? '70% Additional Tax (36–48m u/s 267)'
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
    due = new Date(refDate.getTime() + 60 * 86_400_000);
    extraDetail = 'Sec 362(3): Within 60 days from date on which the CIT(A)/order is communicated.';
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
  { id: 'CASH_VDA_PARTNER', label: 'Partner, Cash & VDA' }
];

export const SEC_393_TDS_ENTRIES = [
  { id: 'PROF_6_III_B', title: 'Professional Services / Royalty', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(iii)(b)', act1961Ref: '194J(b)', ratePct: 10, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,000 / tax year', formNumber: 'Form 26Q', searchTags: 'legal ca doctor audit consultant architect professional royalty 194j' },
  { id: 'TECH_6_III_A', title: 'Technical Fees / Call Centre / Film', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(iii)(a)', act1961Ref: '194J(a)', ratePct: 2, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,000 / tax year', formNumber: 'Form 26Q', searchTags: 'fts software it technical services call centre cinematographic 194j' },
  { id: 'DIRECTOR_6_III_C', title: 'Director Sitting Fees / Non-Salary', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(iii)(c)', act1961Ref: '194J(ba)', ratePct: 10, noPanRatePct: 20, thresholdRupees: 0, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Nil (from ₹1)', formNumber: 'Form 26Q', searchTags: 'director sitting fees remuneration board 194j' },
  { id: 'CONTRACTOR_IND_6_I_A', title: 'Contractor (Individual / HUF)', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(i)(a)', act1961Ref: '194C', ratePct: 1, noPanRatePct: 20, thresholdRupees: 30_000, aggregateThresholdRupees: 100_000, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹30,000 single / ₹1,00,000 agg.', formNumber: 'Form 26Q', searchTags: 'work labour job contract advertising catering transport 194c' },
  { id: 'CONTRACTOR_OTH_6_I_B', title: 'Contractor (Company / Firm)', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(i)(b)', act1961Ref: '194C', ratePct: 2, noPanRatePct: 20, thresholdRupees: 30_000, aggregateThresholdRupees: 100_000, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹30,000 single / ₹1,00,000 agg.', formNumber: 'Form 26Q', searchTags: 'work labour contract company firm llp 194c' },
  { id: 'COMM_1_II', title: 'Commission or Brokerage', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 1(ii)', act1961Ref: '194H', ratePct: 2, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 / tax year', formNumber: 'Form 26Q', searchTags: 'broker agent sales commission 194h' },
  { id: 'INS_COMM_1_I', title: 'Insurance Commission', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 1(i)', act1961Ref: '194D', ratePct: 2, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 (Rates in force: 2% Ind)', formNumber: 'Form 26Q', searchTags: 'insurance agent renewal commission 194d' },
  { id: 'GOODS_8_II', title: 'Purchase of Goods (> ₹50L)', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 8(ii)', act1961Ref: '194Q', ratePct: 0.1, noPanRatePct: 5, thresholdRupees: 5_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'EXCESS_ONLY', thresholdLabel: 'Excess over ₹50,00,000', formNumber: 'Form 26Q', searchTags: 'goods buyer purchase material 194q' },
  { id: 'BENEFIT_8_IV', title: 'Business Benefit or Perquisite', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 8(iv)', act1961Ref: '194R', ratePct: 10, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 / tax year', formNumber: 'Form 26Q', searchTags: 'gift trip car dealer incentive benefit perquisite 194r' },
  { id: 'ECOMM_8_V', title: 'E-Commerce Operator Payout', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 8(v)', act1961Ref: '194O', ratePct: 0.1, noPanRatePct: 5, thresholdRupees: 500_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹5,00,000 (Ind/HUF w/ PAN)', formNumber: 'Form 26Q', searchTags: 'marketplace amazon flipkart digital platform seller 194o' },
  { id: 'IND_PERSONAL_6_II', title: 'Ind/HUF Personal Contract / Prof.', category: 'BUSINESS_PROF', act2025Clause: '393(1) Sl. 6(ii)', act1961Ref: '194M', ratePct: 2, noPanRatePct: 20, thresholdRupees: 5_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,00,000 / tax year', formNumber: 'Form 26QD', searchTags: 'individual huf personal wedding renovation contractor 194m' },
  { id: 'RENT_BLDG_2_II_B', title: 'Rent · Land / Building / Furniture', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 2(ii)(b)', act1961Ref: '194I(b)', ratePct: 10, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'MONTHLY_RENT', thresholdLabel: '₹50,000 / month or part', formNumber: 'Form 26Q', searchTags: 'office shop warehouse factory lease building rent 194i' },
  { id: 'RENT_PLANT_2_II_A', title: 'Rent · Plant / Machinery / Equip.', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 2(ii)(a)', act1961Ref: '194I(a)', ratePct: 2, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'MONTHLY_RENT', thresholdLabel: '₹50,000 / month or part', formNumber: 'Form 26Q', searchTags: 'equipment crane server vehicle machinery hire rent 194i' },
  { id: 'RENT_IND_2_I', title: 'Rent by Non-Audit Ind / HUF', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 2(i)', act1961Ref: '194IB', ratePct: 2, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'MONTHLY_RENT', thresholdLabel: '₹50,000 / month (last mo/tenancy)', formNumber: 'Form 26QC', searchTags: 'house rent residential tenant salaried 194ib' },
  { id: 'PROP_TRANSFER_3_I', title: 'Purchase of Immovable Property', category: 'RENT_PROPERTY', act2025Clause: '393(1) Sl. 3(i)', act1961Ref: '194IA', ratePct: 1, noPanRatePct: 20, thresholdRupees: 5_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: true, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '≥ ₹50,00,000 (price or SDV)', formNumber: 'Form 26QB', searchTags: 'flat house plot real estate stamp duty 194ia' },
  { id: 'BANK_INT_GEN_5_II', title: 'Bank / Post Interest (General)', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 5(ii)', act1961Ref: '194A', ratePct: 10, noPanRatePct: 20, thresholdRupees: 50_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹50,000 / bank / tax year', formNumber: 'Form 26Q', searchTags: 'fd fixed deposit bank post office interest 194a' },
  { id: 'BANK_INT_SR_5_II', title: 'Bank Interest (Senior Citizen)', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 5(ii)', act1961Ref: '194A', ratePct: 10, noPanRatePct: 20, thresholdRupees: 100_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹1,00,000 / bank (Senior Citizen)', formNumber: 'Form 26Q', searchTags: 'senior citizen fd interest pensioner 194a' },
  { id: 'OTHER_INT_5_III', title: 'Interest Other Than Bank / Sec.', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 5(iii)', act1961Ref: '194A', ratePct: 10, noPanRatePct: 20, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 / tax year', formNumber: 'Form 26Q', searchTags: 'unsecured loan nbfc inter corporate deposit interest 194a' },
  { id: 'DIVIDEND_7', title: 'Dividend (Domestic Company)', category: 'INTEREST_CAP', act2025Clause: '393(1) Sl. 7', act1961Ref: '194', ratePct: 10, noPanRatePct: 20, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 non-cash (§ 393(4) Sl. 10)', formNumber: 'Form 26Q', searchTags: 'dividend equity preference shares 194' },
  { id: 'PARTNER_3_7', title: 'Partner Salary / Bonus / Interest', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 7', act1961Ref: '194T', ratePct: 10, noPanRatePct: 20, thresholdRupees: 20_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹20,000 / tax year (by Firm)', formNumber: 'Form 26Q', searchTags: 'partner remuneration salary bonus commission interest firm llp 194t' },
  { id: 'VDA_8_VI', title: 'Virtual Digital Asset (Crypto)', category: 'CASH_VDA_PARTNER', act2025Clause: '393(1) Sl. 8(vi)', act1961Ref: '194S', ratePct: 1, noPanRatePct: 20, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 (₹50,000 specified person)', formNumber: 'Form 26QE', searchTags: 'crypto bitcoin nft virtual digital asset vda 194s' },
  { id: 'CASH_WITHDRAW_3_5', title: 'Cash Withdrawal from Bank', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 5', act1961Ref: '194N', ratePct: 2, noPanRatePct: 20, thresholdRupees: 10_000_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'EXCESS_ONLY', thresholdLabel: 'Excess over ₹1 Cr (₹3 Cr Co-op)', formNumber: 'Form 26Q', searchTags: 'cash withdrawal bank post office cooperative 194n' },
  { id: 'LOTTERY_3_1', title: 'Lottery / Crossword / Horse Race', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 1 & 3', act1961Ref: '194B / 194BB', ratePct: 30, noPanRatePct: 30, thresholdRupees: 10_000, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: '₹10,000 single transaction', formNumber: 'Form 26Q', searchTags: 'lottery betting horse race puzzle winnings 194b 194bb' },
  { id: 'ONLINE_GAME_3_2', title: 'Online Game Net Winnings', category: 'CASH_VDA_PARTNER', act2025Clause: '393(3) Sl. 2', act1961Ref: '194BA', ratePct: 30, noPanRatePct: 30, thresholdRupees: 0, aggregateThresholdRupees: 0, inclusiveThreshold: false, thresholdMode: 'FULL_ONCE_EXCEEDED', thresholdLabel: 'Nil (on net winnings)', formNumber: 'Form 26Q', searchTags: 'online gaming fantasy poker esports 194ba' }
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
    crossed = entry.thresholdRupees === 0
      ? pay > 0
      : entry.inclusiveThreshold
        ? total >= entry.thresholdRupees
        : entry.aggregateThresholdRupees > 0
          ? (pay > entry.thresholdRupees || total > entry.aggregateThresholdRupees)
          : total > entry.thresholdRupees;
    taxableBase = crossed ? pay : 0;
  }

  const tdsAmount = Math.round((taxableBase * effRate) / 100);
  const complianceNote = pay === 0
    ? 'Enter invoice or remittance amount to compute TDS.'
    : !crossed
      ? `Below ${entry.thresholdLabel} threshold — verify annual aggregate before skipping TDS.`
      : noPan
        ? `Sec 397(2)(b) No-PAN higher rate (${entry.noPanRatePct}%) applied.`
        : entry.thresholdMode === 'EXCESS_ONLY'
          ? `Deducted on ${formatInr(taxableBase)} exceeding ${formatInr(entry.thresholdRupees)} threshold.`
          : `Threshold crossed (${entry.thresholdLabel}); TDS applies on full ${formatInr(pay)} u/s ${entry.act2025Clause}.`;

  return {
    entry,
    paymentAmount: pay,
    priorAnnualPayments: prior,
    effectiveRatePct: effRate,
    taxableBase,
    tdsAmount,
    netPayable: Math.max(0, pay - tdsAmount),
    thresholdCrossed: crossed,
    complianceNote
  };
}
