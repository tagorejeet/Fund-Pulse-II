/**
 * Shared Category & Subcategory grouping helpers for Excel exports.
 * Splits categories that have subcategories (e.g. Hybrid, Debt / Liquid) into
 * distinct sorted blocks so each subcategory renders as its own table section.
 */

export const CATEGORY_ORDER = {
  'Large Cap': 1,
  'Mid Cap': 2,
  'Large & Mid Cap': 3,
  'Small Cap': 4,
  'Multi Cap': 5,
  'Value': 6,
  'Flexi Cap': 7,
  'Sectoral / Thematic': 8,
  'ELSS': 9,
  'Contra': 10,
  'Dividend Yield': 11,
  'Focused': 12,
  'Index Funds': 13,
  'Hybrid': 14,
  'Debt / Liquid': 15,
  'Other': 16
};

export const SUBCATEGORY_ORDER = {
  // Hybrid subcategories (AMFI official order)
  'Aggressive Hybrid': 1,
  'Conservative Hybrid': 2,
  'Equity Savings': 3,
  'Arbitrage': 4,
  'Multi Asset Allocation': 5,
  'Dynamic Asset Allocation or Balanced Advantage': 6,
  'Balanced Hybrid': 7,
  'Other Hybrid': 8,
  // Debt subcategories (AMFI official order)
  'Overnight': 1,
  'Liquid': 2,
  'Ultra Short Term Fund': 3,
  'Ultra Short to Short Term': 4,
  'Money Market': 5,
  'Short Term': 6,
  'Medium Term': 7,
  'Medium to Long Term': 8,
  'Long Term': 9,
  'Dynamic Bond': 10,
  'Corporate Bond': 11,
  'Credit Risk': 12,
  'Banking & PSU': 13,
  'Gilt': 14,
  '10 Year Gilt': 15,
  'Floater': 16,
  'Other Debt': 17
};

function inferHybridSubCategory(nameStr) {
  const n = (nameStr || '').toLowerCase();
  if (n.includes('aggressive hybrid') || n.includes('hybrid equity')) return 'Aggressive Hybrid';
  if (n.includes('conservative hybrid') || n.includes('regular savings') || n.includes('debt hybrid')) return 'Conservative Hybrid';
  if (n.includes('dynamic asset') || n.includes('balanced advantage')) return 'Dynamic Asset Allocation or Balanced Advantage';
  if (n.includes('multi asset')) return 'Multi Asset Allocation';
  if (n.includes('arbitrage')) return 'Arbitrage';
  if (n.includes('equity savings')) return 'Equity Savings';
  if (n.includes('balanced hybrid')) return 'Balanced Hybrid';
  if (n.includes('balanced fund') || n.includes('balanced')) return 'Dynamic Asset Allocation or Balanced Advantage';
  return 'Other Hybrid';
}

function inferDebtSubCategory(nameStr) {
  const n = (nameStr || '').toLowerCase();
  if ((n.includes('10 year') && n.includes('gilt')) || n.includes('10-year constant maturity')) return '10 Year Gilt';
  if (n.includes('overnight')) return 'Overnight';
  if (n.includes('liquid fund') || n.includes(' liquid ')) return 'Liquid';
  if (n.includes('money market')) return 'Money Market';
  if (n.includes('low duration') || n.includes('ultra short to short')) return 'Ultra Short to Short Term';
  if (n.includes('ultra short term') || n.includes('ultra short duration') || n.includes('ultra short fund')) return 'Ultra Short Term Fund';
  if (n.includes('short duration') || n.includes('short term')) return 'Short Term';
  if (n.includes('medium to long')) return 'Medium to Long Term';
  if (n.includes('medium duration') || n.includes('medium term')) return 'Medium Term';
  if (n.includes('long duration') || n.includes('long term')) return 'Long Term';
  if (n.includes('corporate bond')) return 'Corporate Bond';
  if (n.includes('credit risk')) return 'Credit Risk';
  if (n.includes('banking & psu') || n.includes('banking and psu')) return 'Banking & PSU';
  if (n.includes('floating rate') || n.includes('floating interest') || n.includes('floater')) return 'Floater';
  if (n.includes('dynamic bond') || n.includes('dynamic term')) return 'Dynamic Bond';
  if (n.includes('gilt')) return 'Gilt';
  return 'Other Debt';
}

/**
 * Resolves the official AMFI subCategoryName for a scheme, falling back to name-based
 * classification for Hybrid and Debt / Liquid schemes if subCategoryName is missing.
 */
export function resolveFundSubCategory(fund) {
  if (!fund) return '';
  if (fund.subCategoryName && String(fund.subCategoryName).trim() !== '') {
    return String(fund.subCategoryName).trim();
  }
  const cat = (fund.category || '').trim();
  const schemeName = fund.displayName || fund.schemeName || fund.amfiSchemeName || '';
  if (cat === 'Hybrid') return inferHybridSubCategory(schemeName);
  if (cat === 'Debt / Liquid') return inferDebtSubCategory(schemeName);
  return '';
}

/**
 * Formats the Category / Subcategory cell label for Excel tables.
 */
export function formatCategoryGroupLabel(category, subCategory) {
  const cat = category || 'Other';
  if (subCategory) {
    const catPrefix = cat === 'Debt / Liquid' ? 'Debt' : cat;
    return `${catPrefix} - ${subCategory}`;
  }
  return cat.endsWith('Fund') ? cat : `${cat} Fund`;
}

/**
 * Groups funds by (category, subCategory) so categories with subcategories
 * produce separate table blocks in Excel, sorted by CATEGORY_ORDER then SUBCATEGORY_ORDER.
 */
export function groupFundsForExcel(funds = []) {
  const groupMap = new Map();

  funds.forEach(f => {
    const category = f.category || 'Other';
    const subCategory = resolveFundSubCategory(f);
    const key = subCategory ? `${category}::${subCategory}` : category;

    if (!groupMap.has(key)) {
      groupMap.set(key, {
        key,
        category,
        subCategory,
        displayLabel: formatCategoryGroupLabel(category, subCategory),
        funds: []
      });
    }
    groupMap.get(key).funds.push(f);
  });

  return Array.from(groupMap.values()).sort((a, b) => {
    const ordA = CATEGORY_ORDER[a.category] || 99;
    const ordB = CATEGORY_ORDER[b.category] || 99;
    if (ordA !== ordB) return ordA - ordB;

    if (a.subCategory || b.subCategory) {
      const subOrdA = SUBCATEGORY_ORDER[a.subCategory] || 99;
      const subOrdB = SUBCATEGORY_ORDER[b.subCategory] || 99;
      if (subOrdA !== subOrdB) return subOrdA - subOrdB;
      return (a.subCategory || '').localeCompare(b.subCategory || '');
    }
    return 0;
  });
}

/**
 * Computes minimum per-row height so wrapped Category labels never clip vertically
 * when a subcategory block contains only 1 or 2 funds.
 */
export function computeBlockRowHeight(displayLabel, fundCount, colWidth = 32.75) {
  if (!displayLabel || !fundCount) return 20;
  const charsPerLine = Math.max(14, Math.floor(colWidth * 0.8));
  const estimatedLines = Math.ceil(String(displayLabel).length / charsPerLine);
  const minBlockHeight = estimatedLines * 16 + 6;
  return Math.max(20, Math.ceil(minBlockHeight / fundCount));
}
