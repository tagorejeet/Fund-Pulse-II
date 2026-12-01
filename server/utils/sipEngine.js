/**
 * FundPulse - Mutual Fund SIP Return Calculation Engine
 * 
 * Features:
 * 1. Independent modular calculation engine
 * 2. High-precision monthly units calculation: Units = SIP / NAV
 * 3. Sum of all monthly units: Total Units = sum(Units)
 * 4. Valuation at calculation date: Final Value = Total Units * Current NAV
 * 5. Robust XIRR solver using Newton-Raphson method with Bisection fallback
 * 6. Multi-period annualized SIP returns (1Y, 2Y, 3Y, 5Y, 10Y)
 * 7. Weekend / non-trading day NAV resolution according to standard MF convention
 * 8. Validation of historical NAV depth with 'Insufficient NAV history' detection
 */

// Parse date strings in DD-MM-YYYY, YYYY-MM-DD, or DD-MMM-YYYY format
function parseDate(dateStr) {
  if (!dateStr) return new Date(0);
  if (dateStr instanceof Date) return dateStr;
  
  const str = String(dateStr).trim();
  const parts = str.split('-');
  
  if (parts.length === 3) {
    // ISO YYYY-MM-DD
    if (parts[0].length === 4) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      return new Date(year, month, day);
    }

    // DD-MM-YYYY or DD-MMM-YYYY
    const day = parseInt(parts[0], 10);
    const monthStr = parts[1];
    const year = parseInt(parts[2], 10);

    let month = parseInt(monthStr, 10) - 1;
    if (isNaN(month)) {
      const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
      month = months.indexOf(monthStr.toLowerCase());
      if (month === -1) month = 0;
    }
    return new Date(year, month, day);
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function formatDate(dateObj) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = months[dateObj.getMonth()];
  const year = dateObj.getFullYear();
  return `${day}-${month}-${year}`;
}

function toIsoDate(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * XIRR calculation using Newton-Raphson with Bisection fallback
 * @param {Array<{date: Date, amount: number}>} cashFlows 
 * @param {number} guess 
 * @returns {number|null} Annualized rate of return (e.g. 0.1425 for 14.25%)
 */
function calculateXIRR(cashFlows, guess = 0.1) {
  if (!cashFlows || cashFlows.length < 2) return null;

  // Validate that there is at least one positive and one negative cash flow
  const hasPositive = cashFlows.some(c => c.amount > 0);
  const hasNegative = cashFlows.some(c => c.amount < 0);
  if (!hasPositive || !hasNegative) return null;

  const d0 = cashFlows[0].date.getTime();
  const cfs = cashFlows.map(cf => ({
    years: (cf.date.getTime() - d0) / (365 * 24 * 3600 * 1000),
    amount: cf.amount
  }));

  function npv(r) {
    if (r <= -1) return Infinity;
    let sum = 0;
    for (let i = 0; i < cfs.length; i++) {
      sum += cfs[i].amount / Math.pow(1 + r, cfs[i].years);
    }
    return sum;
  }

  function npvPrime(r) {
    if (r <= -1) return Infinity;
    let sum = 0;
    for (let i = 0; i < cfs.length; i++) {
      sum -= cfs[i].years * cfs[i].amount / Math.pow(1 + r, cfs[i].years + 1);
    }
    return sum;
  }

  // 1. Newton-Raphson iteration
  let r = guess;
  for (let i = 0; i < 100; i++) {
    const val = npv(r);
    const deriv = npvPrime(r);
    if (Math.abs(deriv) < 1e-12) break;
    const nextR = r - val / deriv;
    if (Math.abs(nextR - r) < 1e-7) {
      return nextR;
    }
    r = nextR;
    if (r <= -0.999 || r > 20) break; // Divergence safeguard
  }

  // 2. Bisection fallback for complex or volatile cash flow patterns
  let low = -0.99;
  let high = 15.0;
  let npvLow = npv(low);
  let npvHigh = npv(high);

  if (npvLow * npvHigh > 0) {
    // Try wider range
    high = 50.0;
    npvHigh = npv(high);
    if (npvLow * npvHigh > 0) return null;
  }

  for (let i = 0; i < 120; i++) {
    const mid = (low + high) / 2;
    const midVal = npv(mid);
    if (Math.abs(midVal) < 1e-6 || (high - low) / 2 < 1e-7) {
      return mid;
    }
    if (npvLow * midVal < 0) {
      high = mid;
      npvHigh = midVal;
    } else {
      low = mid;
      npvLow = midVal;
    }
  }

  return null;
}

/**
 * Find nearest applicable NAV for a target date
 * Rule:
 * 1. Exact match on targetDate
 * 2. If targetDate is a weekend or holiday, retrace back to the previous working date (latest business day <= targetDate)
 * 3. Fallback to earliest inception NAV if targetDate is just before fund inception
 * 
 * @param {Array<{date: string, nav: string|number, dateObj: Date}>} navRecords Sorted descending by date (newest first)
 * @param {Date} targetDate 
 * @param {Date} maxAllowedDate 
 */
function findApplicableNav(navRecords, targetDate, maxAllowedDate) {
  if (!navRecords || navRecords.length === 0) return null;

  const targetDateNormalized = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const targetTime = targetDateNormalized.getTime();
  const maxTime = maxAllowedDate 
    ? new Date(maxAllowedDate.getFullYear(), maxAllowedDate.getMonth(), maxAllowedDate.getDate(), 23, 59, 59, 999).getTime() 
    : Infinity;

  // 1. Exact match on targetDate
  for (let i = 0; i < navRecords.length; i++) {
    const rec = navRecords[i];
    if (rec.dateObj.getFullYear() === targetDate.getFullYear() &&
        rec.dateObj.getMonth() === targetDate.getMonth() &&
        rec.dateObj.getDate() === targetDate.getDate()) {
      return {
        record: rec,
        nav: Number(rec.nav),
        navDate: rec.date,
        navDateObj: rec.dateObj,
        isExact: true
      };
    }
  }

  const maxDiffMs = 15 * 24 * 3600 * 1000; // max 15 days holiday/weekend shift

  // 2. Advance to next upcoming working day (closest business day on or after targetDate)
  // navRecords is sorted descending (latest first). Find record with t >= targetTime with smallest difference
  let nextWorkingRec = null;
  let minForwardDiff = Infinity;

  for (let i = 0; i < navRecords.length; i++) {
    const rec = navRecords[i];
    const t = rec.dateObj.getTime();
    if (t >= targetTime && t <= maxTime) {
      const diff = t - targetTime;
      if (diff < minForwardDiff && diff <= maxDiffMs) {
        minForwardDiff = diff;
        nextWorkingRec = rec;
      }
    }
  }

  if (nextWorkingRec) {
    return {
      record: nextWorkingRec,
      nav: Number(nextWorkingRec.nav),
      navDate: nextWorkingRec.date,
      navDateObj: nextWorkingRec.dateObj,
      isExact: false,
      reason: 'Next upcoming business day'
    };
  }

  // 3. Fallback: If no upcoming business day on or before maxAllowedDate, retrace to previous working date
  for (let i = 0; i < navRecords.length; i++) {
    const rec = navRecords[i];
    const t = rec.dateObj.getTime();
    if (t <= targetTime) {
      if (targetTime - t <= maxDiffMs) {
        return {
          record: rec,
          nav: Number(rec.nav),
          navDate: rec.date,
          navDateObj: rec.dateObj,
          isExact: false,
          reason: 'Preceding business day fallback'
        };
      }
      break;
    }
  }

  // 4. Fallback: if targetDate is before earliest recorded NAV in history by just a few days,
  // pick the earliest available record within maxDiffMs
  const earliest = navRecords[navRecords.length - 1];
  if (earliest && earliest.dateObj.getTime() >= targetTime && (earliest.dateObj.getTime() - targetTime <= maxDiffMs)) {
    return {
      record: earliest,
      nav: Number(earliest.nav),
      navDate: earliest.date,
      navDateObj: earliest.dateObj,
      isExact: false,
      reason: 'Earliest inception business day'
    };
  }

  return null;
}

/**
 * Generate monthly SIP installment dates going backwards from calculation date
 * For T years, generates exactly T * 12 monthly installments
 * 
 * If the scheduled installment day in the calculation month has already occurred on or before calculationDate,
 * the calculation starts with the current month (endMonthOffset = 0).
 * Otherwise, if the day in the current month has not occurred yet, it starts from the previous month (endMonthOffset = -1).
 * 
 * @param {Date} calculationDate 
 * @param {number} years T (1, 2, 3, 5, 10)
 * @param {number} preferredSipDay (1 to 31, or day of calculation date)
 * @returns {Array<Date>} Sorted chronologically (oldest to latest)
 */
function generateMonthlySipDates(calculationDate, years, preferredSipDay = null) {
  const totalMonths = years * 12;
  const dates = [];

  const calcYear = calculationDate.getFullYear();
  const calcMonth = calculationDate.getMonth();
  const calcDay = calculationDate.getDate();

  const sipDay = preferredSipDay ? Math.min(31, Math.max(1, preferredSipDay)) : Math.min(31, calcDay);

  // Check if the SIP installment for the calculation month has already occurred on or before calculationDate
  const maxDaysInCalcMonth = new Date(calcYear, calcMonth + 1, 0).getDate();
  const scheduledDayInCalcMonth = Math.min(sipDay, maxDaysInCalcMonth);
  const scheduledDateInCalcMonth = new Date(calcYear, calcMonth, scheduledDayInCalcMonth);

  // If scheduled installment date in the calculation month is <= calculationDate,
  // the latest installment is in the calculation month (offset = 0).
  // Otherwise, the latest installment is in the previous month (offset = -1).
  const endMonthOffset = (scheduledDateInCalcMonth.getTime() <= calculationDate.getTime()) ? 0 : -1;

  for (let step = totalMonths - 1; step >= 0; step--) {
    const relativeMonth = endMonthOffset - step;
    const d = new Date(calcYear, calcMonth + relativeMonth, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    const maxDays = new Date(y, m + 1, 0).getDate();
    const day = Math.min(sipDay, maxDays);

    dates.push(new Date(y, m, day));
  }

  dates.sort((a, b) => a.getTime() - b.getTime());
  return dates;
}

/**
 * Calculate SIP returns for a single time period (e.g. 1Y, 3Y, 5Y)
 * 
 * @param {Array<{date: string, nav: string|number}>} rawNavList 
 * @param {number} monthlySipAmount 
 * @param {Date} calculationDate 
 * @param {number} years (1, 2, 3, 5, 10)
 * @param {number} preferredSipDay 
 */
function calculateSipForPeriod(rawNavList, monthlySipAmount, calculationDate, years, preferredSipDay = null) {
  if (!rawNavList || rawNavList.length === 0) {
    return {
      years,
      hasSufficientData: false,
      error: 'No NAV data available'
    };
  }

  // Parse and sort NAV records descending (latest first)
  const navRecords = rawNavList
    .map(r => ({
      date: r.date,
      nav: Number(r.nav),
      dateObj: parseDate(r.date)
    }))
    .filter(r => !isNaN(r.nav) && r.nav > 0 && !isNaN(r.dateObj.getTime()))
    .sort((a, b) => b.dateObj.getTime() - a.dateObj.getTime());

  if (navRecords.length === 0) {
    return {
      years,
      hasSufficientData: false,
      error: 'No valid NAV records'
    };
  }

  // Find latest NAV available on or before calculation date (must be within 45 days)
  const latestNavObj = navRecords.find(r => r.dateObj.getTime() <= calculationDate.getTime());
  const maxValuationLagMs = 45 * 24 * 3600 * 1000;

  if (!latestNavObj || (calculationDate.getTime() - latestNavObj.dateObj.getTime()) > maxValuationLagMs) {
    return {
      years,
      hasSufficientData: false,
      insufficientReason: `No recent NAV available near calculation date (latest recorded NAV was ${navRecords[0]?.date || 'N/A'})`
    };
  }
  const currentNav = latestNavObj.nav;
  const valuationDate = latestNavObj.dateObj;

  // Earliest NAV record available in fund history
  const earliestNavObj = navRecords[navRecords.length - 1];
  const fundInceptionDate = earliestNavObj.dateObj;

  // Target start date is calculationDate - years
  const requiredStartDate = new Date(calculationDate);
  requiredStartDate.setFullYear(requiredStartDate.getFullYear() - years);

  // Validate sufficient historical depth (allow up to 45 days leeway for initial inception NAV)
  const leewayDays = 45;
  const leewayMs = leewayDays * 24 * 3600 * 1000;
  if (fundInceptionDate.getTime() > (requiredStartDate.getTime() + leewayMs)) {
    return {
      years,
      hasSufficientData: false,
      insufficientReason: `Fund history only available since ${formatDate(fundInceptionDate)} (${years}Y requires data from ${formatDate(requiredStartDate)})`,
      fundInceptionDate: formatDate(fundInceptionDate),
      requiredStartDate: formatDate(requiredStartDate)
    };
  }

  // Generate monthly SIP installment dates
  const sipDates = generateMonthlySipDates(calculationDate, years, preferredSipDay);
  const installments = [];
  const cashFlows = [];

  let cumulativeUnits = 0;
  let cumulativeInvested = 0;

  for (let i = 0; i < sipDates.length; i++) {
    const scheduledDate = sipDates[i];
    const navMatch = findApplicableNav(navRecords, scheduledDate, calculationDate);

    if (!navMatch) {
      return {
        years,
        hasSufficientData: false,
        error: `Could not retrieve NAV for scheduled date ${formatDate(scheduledDate)}`
      };
    }

    const nav = navMatch.nav;
    // Units Purchased = Monthly SIP Amount / NAV on SIP Date (Full float precision)
    const unitsPurchased = monthlySipAmount / nav;
    cumulativeUnits += unitsPurchased;
    cumulativeInvested += monthlySipAmount;

    installments.push({
      installmentNumber: i + 1,
      scheduledDate: formatDate(scheduledDate),
      scheduledDateIso: toIsoDate(scheduledDate),
      allotmentDate: formatDate(navMatch.navDateObj),
      allotmentDateIso: toIsoDate(navMatch.navDateObj),
      isAdjustedForHoliday: !navMatch.isExact,
      nav: nav,
      sipAmount: monthlySipAmount,
      unitsPurchased: unitsPurchased,
      cumulativeUnits: cumulativeUnits,
      cumulativeInvested: cumulativeInvested
    });

    // Each monthly SIP is a negative cash flow
    cashFlows.push({
      date: navMatch.navDateObj,
      amount: -monthlySipAmount
    });
  }

  // Valuation NAV & Date:
  // When calculating SIP with a specified SIP day of month (preferredSipDay),
  // the portfolio valuation at the end of the horizon must be taken as of that final SIP day's applicable NAV,
  // rather than an arbitrary subsequent date or today's latest recorded NAV.
  const lastInstallment = installments[installments.length - 1];
  const finalValuationNav = lastInstallment ? lastInstallment.nav : currentNav;
  const finalValuationDateObj = (lastInstallment && lastInstallment.allotmentDateIso) ? parseDate(lastInstallment.allotmentDateIso) : valuationDate;
  const finalValuationDateStr = lastInstallment ? lastInstallment.allotmentDate : formatDate(valuationDate);

  // Final Portfolio Value = Total Units * Final Valuation NAV (on the final SIP day)
  const finalPortfolioValue = cumulativeUnits * finalValuationNav;
  const absoluteGain = finalPortfolioValue - cumulativeInvested;
  const absoluteReturnPct = (absoluteGain / cumulativeInvested) * 100;

  // The final portfolio value is a positive cash flow on the final valuation date
  cashFlows.push({
    date: finalValuationDateObj,
    amount: finalPortfolioValue
  });

  // Calculate annualized SIP return using XIRR
  const xirrRate = calculateXIRR(cashFlows);
  const sipXirrPct = xirrRate !== null ? Number((xirrRate * 100).toFixed(2)) : null;

  return {
    years,
    periodLabel: `${years} Year${years > 1 ? 's' : ''}`,
    hasSufficientData: true,
    monthlySipAmount,
    totalInvested: cumulativeInvested,
    totalUnits: cumulativeUnits,
    currentNav: finalValuationNav,
    valuationDate: finalValuationDateStr,
    valuationDateIso: toIsoDate(finalValuationDateObj),
    finalPortfolioValue: Number(finalPortfolioValue.toFixed(2)),
    absoluteGain: Number(absoluteGain.toFixed(2)),
    absoluteReturnPct: Number(absoluteReturnPct.toFixed(2)),
    sipXirr: sipXirrPct,
    installmentsCount: installments.length,
    installments,
    firstInstallmentDate: installments[0]?.scheduledDate,
    lastInstallmentDate: installments[installments.length - 1]?.scheduledDate
  };
}

/**
 * Calculate multi-period SIP returns for a fund (1Y, 2Y, 3Y, 5Y, 10Y)
 * 
 * @param {Object} fundScheme Fund object with id, displayName, category, etc.
 * @param {Array<{date: string, nav: string|number}>} rawNavList Historical NAV series
 * @param {number} monthlySipAmount (Default 10000)
 * @param {string|Date} calculationDate (Default latest date)
 * @param {number} preferredSipDay (Default 25)
 * @param {string} plan 'regular' | 'direct'
 */
function calculateFullFundSip({
  fund,
  rawNavList,
  monthlySipAmount = 100000,
  calculationDate = null,
  preferredSipDay = 25,
  plan = 'regular'
}) {
  const calcDateObj = calculationDate ? parseDate(calculationDate) : new Date();
  const periods = [1, 2, 3, 5, 10];
  const periodResults = {};

  periods.forEach(yr => {
    periodResults[`${yr}Y`] = calculateSipForPeriod(
      rawNavList,
      monthlySipAmount,
      calcDateObj,
      yr,
      preferredSipDay
    );
  });

  // Latest NAV snapshot
  const latest1Y = periodResults['1Y'];
  const currentNav = latest1Y?.hasSufficientData ? latest1Y.currentNav : null;
  const valuationDate = latest1Y?.hasSufficientData ? latest1Y.valuationDate : formatDate(calcDateObj);

  return {
    fundId: fund.id,
    displayName: fund.displayName,
    amfiSchemeName: fund.amfiSchemeName || fund.displayName,
    category: fund.category,
    subCategoryName: fund.subCategoryName || '',
    amcName: fund.amcName,
    plan,
    monthlySipAmount,
    preferredSipDay,
    calculationDate: formatDate(calcDateObj),
    valuationDate,
    currentNav,
    returns: {
      return1Yr: periodResults['1Y']?.hasSufficientData ? periodResults['1Y'].sipXirr : null,
      return2Yr: periodResults['2Y']?.hasSufficientData ? periodResults['2Y'].sipXirr : null,
      return3Yr: periodResults['3Y']?.hasSufficientData ? periodResults['3Y'].sipXirr : null,
      return5Yr: periodResults['5Y']?.hasSufficientData ? periodResults['5Y'].sipXirr : null,
      return10Yr: periodResults['10Y']?.hasSufficientData ? periodResults['10Y'].sipXirr : null,
    },
    periods: periodResults
  };
}

module.exports = {
  parseDate,
  formatDate,
  toIsoDate,
  calculateXIRR,
  findApplicableNav,
  generateMonthlySipDates,
  calculateSipForPeriod,
  calculateFullFundSip
};
