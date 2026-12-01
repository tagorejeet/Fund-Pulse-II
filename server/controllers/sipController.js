/**
 * SIP Controller for FundPulse API
 */

const amfiService = require('../services/amfiService');
const nseService = require('../services/nseService');
const { NSE_INDICES } = require('../config/nseConfig');
const sipEngine = require('../utils/sipEngine');
const logger = require('../utils/logger');
const { MASTER_ALLOWLIST } = require('../config/masterList');

/**
 * POST /api/sip/calculate
 * Calculate SIP returns for one or more funds across 1Y, 2Y, 3Y, 5Y, 10Y
 */
const calculateSip = async (req, res) => {
  try {
    const {
      ids = [],
      monthlySip = 100000,
      calculationDate = null,
      sipDay = 25,
      plan = 'regular'
    } = req.body;

    await amfiService.initializeMasterRegistry();

    const numericSip = Math.max(100, Number(monthlySip) || 100000);
    const numericSipDay = Math.min(31, Math.max(1, parseInt(sipDay, 10) || 25));
    const isBoth = String(plan).toLowerCase() === 'both';
    const isDirect = String(plan).toLowerCase() === 'direct';
    const planModes = isBoth ? ['regular', 'direct'] : [isDirect ? 'direct' : 'regular'];

    // Parse calculation date or default to amfiService.reportDate
    let resolvedCalcDate = calculationDate;
    if (!resolvedCalcDate) {
      resolvedCalcDate = amfiService.reportDate || new Date().toISOString().split('T')[0];
    }
    if (resolvedCalcDate && amfiService.reportDate) {
      const targetTime = amfiService.parseNavDate(resolvedCalcDate).getTime();
      const reportTime = amfiService.parseNavDate(amfiService.reportDate).getTime();
      if (targetTime >= reportTime) {
        resolvedCalcDate = amfiService.reportDate;
      }
    }

    if (!ids || ids.length === 0) {
      return res.json({
        success: true,
        data: {
          results: [],
          monthlySip: numericSip,
          calculationDate: resolvedCalcDate,
          sipDay: numericSipDay,
          plan: isBoth ? 'both' : isDirect ? 'direct' : 'regular'
        }
      });
    }

    // Resolve matching schemes (including official NSE Benchmark Indices)
    const matchedSchemes = ids
      .map(id => {
        const cleanId = String(id).replace(/-reg$/, '').replace(/-dir$/, '');
        
        // 1. Check if it's an official NSE benchmark index
        const nseMatch = NSE_INDICES.find(i => 
          i.id.toLowerCase() === String(cleanId).toLowerCase() ||
          i.id.toLowerCase().replace(/[^a-z0-9]/g, '-') === String(cleanId).toLowerCase().replace(/[^a-z0-9]/g, '-') ||
          i.displayName.toLowerCase() === String(cleanId).toLowerCase() ||
          i.officialName.toLowerCase() === String(cleanId).toLowerCase()
        );
        if (nseMatch) {
          return {
            id: nseMatch.id,
            displayName: nseMatch.displayName,
            amfiSchemeName: nseMatch.officialName,
            category: nseMatch.category || 'NSE Benchmark',
            amcName: 'NSE Indices Limited',
            isNseIndex: true
          };
        }

        // 2. Check AMFI schemes
        let scheme = amfiService.schemeMap.get(cleanId);
        if (!scheme) {
          scheme = amfiService.masterSchemes.find(s => 
            s.id === cleanId || 
            s.id.replace(/-fund-/g, '-') === cleanId.replace(/-fund-/g, '-') ||
            (s.displayName && s.displayName.toLowerCase().replace(/[^a-z0-9]/g, '') === String(cleanId).toLowerCase().replace(/[^a-z0-9]/g, ''))
          );
        }
        if (!scheme) {
          const allowMatch = MASTER_ALLOWLIST.find(a => 
            a.id === cleanId || 
            a.id.replace(/-fund-/g, '-') === cleanId.replace(/-fund-/g, '-') ||
            (a.displayName && a.displayName.toLowerCase().replace(/[^a-z0-9]/g, '') === String(cleanId).toLowerCase().replace(/[^a-z0-9]/g, ''))
          );
          if (allowMatch) {
            scheme = {
              id: allowMatch.id,
              displayName: allowMatch.displayName,
              amfiSchemeName: allowMatch.amfiSchemeName,
              category: allowMatch.category,
              amcName: allowMatch.amcName,
              regularSchemeCode: allowMatch.regularSchemeCode,
              directSchemeCode: allowMatch.directSchemeCode,
              dailyAUMRaw: allowMatch.seedAUM || null,
              dailyAUMFormatted: amfiService.formatAUM(allowMatch.seedAUM || null)
            };
          }
        }
        return scheme;
      })
      .filter(Boolean);

    // Deduplicate matched schemes by scheme.id
    const uniqueSchemes = Array.from(new Map(matchedSchemes.map(s => [s.id, s])).values());

    if (uniqueSchemes.length === 0) {
      return res.json({
        success: true,
        data: {
          results: ids.map(id => ({
            fundId: id,
            displayName: id,
            plan: isDirect ? 'Direct' : 'Regular',
            dailyAUMRaw: null,
            dailyAUMFormatted: 'N/A',
            aum: null,
            aumFormatted: 'N/A',
            error: 'Scheme not found in registry',
            returns: { return1Yr: null, return2Yr: null, return3Yr: null, return5Yr: null, return10Yr: null }
          })),
          total: ids.length,
          monthlySip: numericSip,
          calculationDate: resolvedCalcDate,
          sipDay: numericSipDay,
          plan: isBoth ? 'both' : isDirect ? 'direct' : 'regular',
          reportDate: amfiService.reportDate
        }
      });
    }

    // Resolve historical/live AUM for mutual fund schemes as of the calculation date
    // Safeguard: AUM resolution must never delay or fail SIP returns calculation
    const mfSchemes = uniqueSchemes.filter(s => !s.isNseIndex);
    let histAumMap = null;
    try {
      const aumPromise = amfiService.resolveHistoricalAumForSchemes(resolvedCalcDate, mfSchemes);
      const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(null), 3000));
      const histAumRes = await Promise.race([aumPromise, timeoutPromise]);
      histAumMap = histAumRes?.map;
    } catch (aumErr) {
      logger.warn(`Failed to resolve historical AUM for SIP schemes: ${aumErr.message}`);
    }

    const resolveAumForScheme = (sch) => {
      if (sch.isNseIndex) {
        return { dailyAUMRaw: null, dailyAUMFormatted: 'N/A' };
      }
      const histMatch = histAumMap ? histAumMap.get(sch.id) : null;
      const m = histMatch || sch.amfiMatch;
      const dailyAUMRaw = (m && m.dailyAUM !== null && m.dailyAUM !== undefined)
        ? m.dailyAUM
        : (sch.dailyAUMRaw !== null && sch.dailyAUMRaw !== undefined ? sch.dailyAUMRaw : null);
      const dailyAUMFormatted = (m && m.dailyAUM !== null && m.dailyAUM !== undefined)
        ? amfiService.formatAUM(m.dailyAUM)
        : (sch.dailyAUMFormatted && sch.dailyAUMFormatted !== 'N/A'
            ? sch.dailyAUMFormatted
            : (dailyAUMRaw ? amfiService.formatAUM(dailyAUMRaw) : 'N/A'));
      return { dailyAUMRaw, dailyAUMFormatted };
    };

    // Compute SIP returns for each scheme and plan mode
    const nestedResults = await Promise.all(
      uniqueSchemes.map(async (scheme) => {
        const { dailyAUMRaw, dailyAUMFormatted } = resolveAumForScheme(scheme);

        // Handle NSE Indices (Benchmark - not split into Regular/Direct)
        if (scheme.isNseIndex) {
          try {
            const nseData = nseService.getHistoricalRecordsForIndex(scheme.id);
            if (!nseData || !nseData.records || nseData.records.length === 0) {
              return [{
                fundId: scheme.id,
                displayName: `${scheme.displayName} (NSE Index)`,
                category: scheme.category || 'NSE Benchmark',
                amcName: scheme.amcName || 'NSE Indices Limited',
                plan: 'Benchmark',
                dailyAUMRaw: null,
                dailyAUMFormatted: 'N/A',
                aum: null,
                aumFormatted: 'N/A',
                error: 'NSE historical index values temporarily unavailable',
                returns: { return1Yr: null, return2Yr: null, return3Yr: null, return5Yr: null, return10Yr: null }
              }];
            }

            const fundSipResult = sipEngine.calculateFullFundSip({
              fund: scheme,
              rawNavList: nseData.records,
              monthlySipAmount: numericSip,
              calculationDate: resolvedCalcDate,
              preferredSipDay: numericSipDay,
              plan: 'Benchmark'
            });

            fundSipResult.fundId = scheme.id;
            fundSipResult.displayName = `${scheme.displayName} (NSE Benchmark)`;
            fundSipResult.isNseIndex = true;
            fundSipResult.dailyAUMRaw = null;
            fundSipResult.dailyAUMFormatted = 'N/A';
            fundSipResult.aum = null;
            fundSipResult.aumFormatted = 'N/A';
            return [fundSipResult];
          } catch (err) {
            logger.error(`Error calculating SIP for NSE index ${scheme.id}:`, err);
            return [{
              fundId: scheme.id,
              displayName: `${scheme.displayName} (NSE Benchmark)`,
              category: scheme.category || 'NSE Benchmark',
              amcName: scheme.amcName || 'NSE Indices Limited',
              plan: 'Benchmark',
              dailyAUMRaw: null,
              dailyAUMFormatted: 'N/A',
              aum: null,
              aumFormatted: 'N/A',
              error: err.message,
              returns: { return1Yr: null, return2Yr: null, return3Yr: null, return5Yr: null, return10Yr: null }
            }];
          }
        }

        return Promise.all(
          planModes.map(async (pMode) => {
            const isDir = pMode === 'direct';
            try {
              const schemeCode = (isDir ? scheme.directSchemeCode : scheme.regularSchemeCode) || scheme.regularSchemeCode || scheme.directSchemeCode;
              
              if (!schemeCode) {
                return {
                  fundId: isBoth ? `${scheme.id}-${isDir ? 'dir' : 'reg'}` : scheme.id,
                  displayName: isBoth ? `${scheme.displayName} (${isDir ? 'Direct' : 'Regular'})` : scheme.displayName,
                  amfiSchemeName: scheme.amfiSchemeName,
                  category: scheme.category,
                  subCategoryName: scheme.subCategoryName || '',
                  amcName: scheme.amcName,
                  plan: isDir ? 'Direct' : 'Regular',
                  dailyAUMRaw,
                  dailyAUMFormatted,
                  aum: dailyAUMRaw,
                  aumFormatted: dailyAUMFormatted,
                  error: 'Scheme code not available for chosen plan',
                  returns: { return1Yr: null, return2Yr: null, return3Yr: null, return5Yr: null, return10Yr: null }
                };
              }

              const rawNavList = await amfiService.getNavHistory(schemeCode, null, { requireContinuous: true });

              if (!rawNavList || rawNavList.length === 0) {
                return {
                  fundId: isBoth ? `${scheme.id}-${isDir ? 'dir' : 'reg'}` : scheme.id,
                  displayName: isBoth ? `${scheme.displayName} (${isDir ? 'Direct' : 'Regular'})` : scheme.displayName,
                  amfiSchemeName: scheme.amfiSchemeName,
                  category: scheme.category,
                  subCategoryName: scheme.subCategoryName || '',
                  amcName: scheme.amcName,
                  plan: isDir ? 'Direct' : 'Regular',
                  dailyAUMRaw,
                  dailyAUMFormatted,
                  aum: dailyAUMRaw,
                  aumFormatted: dailyAUMFormatted,
                  error: 'Historical NAV records temporarily unavailable for calculation',
                  returns: { return1Yr: null, return2Yr: null, return3Yr: null, return5Yr: null, return10Yr: null }
                };
              }

              let fundSipResult = sipEngine.calculateFullFundSip({
                fund: scheme,
                rawNavList,
                monthlySipAmount: numericSip,
                calculationDate: resolvedCalcDate,
                preferredSipDay: numericSipDay,
                plan: isDir ? 'Direct' : 'Regular'
              });

              // Safeguard: Check if any period failed due to missing installment dates
              const hasMissingInstallments = [1, 2, 3, 5, 10].some(yr => {
                const p = fundSipResult.periods?.[`${yr}Y`];
                return p && !p.hasSufficientData && p.error && p.error.includes('Could not retrieve NAV for scheduled date');
              });

              if (hasMissingInstallments) {
                logger.info(`Missing installment dates detected in SIP for scheme ${schemeCode} (${scheme.displayName}). Forcing direct MFAPI complete history ingestion...`);
                const fullNavList = await amfiService.fetchMfapiNavHistory(schemeCode);
                if (fullNavList && fullNavList.length > (rawNavList?.length || 0)) {
                  fundSipResult = sipEngine.calculateFullFundSip({
                    fund: scheme,
                    rawNavList: fullNavList,
                    monthlySipAmount: numericSip,
                    calculationDate: resolvedCalcDate,
                    preferredSipDay: numericSipDay,
                    plan: isDir ? 'Direct' : 'Regular'
                  });
                }
              }

              fundSipResult.dailyAUMRaw = dailyAUMRaw;
              fundSipResult.dailyAUMFormatted = dailyAUMFormatted;
              fundSipResult.aum = dailyAUMRaw;
              fundSipResult.aumFormatted = dailyAUMFormatted;

              if (isBoth) {
                fundSipResult.fundId = `${scheme.id}-${isDir ? 'dir' : 'reg'}`;
                fundSipResult.displayName = `${scheme.displayName} (${isDir ? 'Direct' : 'Regular'})`;
              }

              return fundSipResult;
            } catch (err) {
              logger.error(`Error calculating SIP for scheme ${scheme.id}:`, err);
              return {
                fundId: isBoth ? `${scheme.id}-${isDir ? 'dir' : 'reg'}` : scheme.id,
                displayName: isBoth ? `${scheme.displayName} (${isDir ? 'Direct' : 'Regular'})` : scheme.displayName,
                amfiSchemeName: scheme.amfiSchemeName,
                category: scheme.category,
                subCategoryName: scheme.subCategoryName || '',
                amcName: scheme.amcName,
                plan: isDir ? 'Direct' : 'Regular',
                dailyAUMRaw,
                dailyAUMFormatted,
                aum: dailyAUMRaw,
                aumFormatted: dailyAUMFormatted,
                error: err.message,
                returns: { return1Yr: null, return2Yr: null, return3Yr: null, return5Yr: null, return10Yr: null }
              };
            }
          })
        );
      })
    );

    const results = nestedResults.flat();

    res.json({
      success: true,
      data: {
        results,
        total: results.length,
        monthlySip: numericSip,
        calculationDate: resolvedCalcDate,
        sipDay: numericSipDay,
        plan: isBoth ? 'both' : isDirect ? 'direct' : 'regular',
        reportDate: amfiService.reportDate
      }
    });
  } catch (error) {
    logger.error('Error calculating SIP in controller:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to calculate SIP returns.',
      message: error.message
    });
  }
};

/**
 * GET /api/sip/nav-history/:id
 * Retrieve historical NAV series for client-side calculation caching
 */
const getNavHistoryForFund = async (req, res) => {
  try {
    const { id } = req.params;
    const { plan = 'regular' } = req.query;

    // Check if it's an NSE Index
    const nseData = nseService.getHistoricalRecordsForIndex(id);
    if (nseData) {
      return res.json({
        success: true,
        data: {
          fundId: nseData.index.id,
          schemeCode: nseData.index.id,
          plan: 'Benchmark',
          isNseIndex: true,
          dataCount: nseData.records.length,
          navHistory: nseData.records
        }
      });
    }

    await amfiService.initializeMasterRegistry();
    const scheme = amfiService.schemeMap.get(id);

    if (!scheme) {
      return res.status(404).json({
        success: false,
        error: 'Scheme not found.'
      });
    }

    const isDirect = String(plan).toLowerCase() === 'direct';
    const schemeCode = (isDirect ? scheme.directSchemeCode : scheme.regularSchemeCode) || scheme.regularSchemeCode || scheme.directSchemeCode;

    if (!schemeCode) {
      return res.status(404).json({
        success: false,
        error: 'Scheme code not available for this plan.'
      });
    }

    const navList = await amfiService.getNavHistory(schemeCode, null, { requireContinuous: true });

    res.json({
      success: true,
      data: {
        fundId: scheme.id,
        schemeCode,
        plan: isDirect ? 'Direct' : 'Regular',
        dataCount: navList.length,
        navHistory: navList
      }
    });
  } catch (error) {
    logger.error(`Error fetching NAV history for ${req.params.id}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve NAV history.',
      message: error.message
    });
  }
};

module.exports = {
  calculateSip,
  getNavHistoryForFund
};
