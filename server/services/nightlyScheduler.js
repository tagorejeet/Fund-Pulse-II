/**
 * Automated Nightly Refresh Scheduler for FundPulse
 * 
 * Automatically refreshes AMFI mutual fund data, NAV history, and NSE indices
 * every night between 12:00 AM and 04:00 AM IST (Indian Standard Time, UTC+5:30)
 * so that morning users always find fully updated, pre-warmed cache memory.
 */

const amfiService = require('./amfiService');
const nseService = require('./nseService');
const logger = require('../utils/logger');

class NightlyScheduler {
  constructor() {
    this.intervalId = null;
    this.isRefreshing = false;
    this.lastRefreshedDate = null; // Tracks last refreshed YYYY-MM-DD in IST
    this.lastSuccessfulNavDate = null; // Tracks latest AMFI report date verified
  }

  /**
   * Returns current Indian Standard Time (IST) details
   */
  getISTDetails() {
    const now = new Date();
    const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    const istDate = new Date(istString);
    const year = istDate.getFullYear();
    const month = String(istDate.getMonth() + 1).padStart(2, '0');
    const day = String(istDate.getDate()).padStart(2, '0');
    const hours = istDate.getHours();
    const minutes = istDate.getMinutes();

    return {
      now,
      istDate,
      hours,
      minutes,
      dateKey: `${year}-${month}-${day}` // Today's date in IST
    };
  }

  /**
   * Starts the scheduler loop. Checks every 15 minutes.
   */
  start() {
    if (this.intervalId) return;

    logger.info('Starting Automated Nightly Scheduler (Active window: 12:00 AM - 04:00 AM IST)...');

    // Run a check 30 seconds after server boot
    setTimeout(() => {
      this.checkAndTrigger();
    }, 30000);

    // Then check every 15 minutes
    this.intervalId = setInterval(() => {
      this.checkAndTrigger();
    }, 15 * 60 * 1000);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      logger.info('Automated Nightly Scheduler stopped.');
    }
  }

  /**
   * Evaluates whether a nightly refresh should be executed
   */
  async checkAndTrigger() {
    if (this.isRefreshing) return;

    const { hours, minutes, dateKey } = this.getISTDetails();

    // Nightly refresh window: Between 12:00 AM (00:00) and 04:00 AM (04:00) IST
    const isNightWindow = hours >= 0 && hours < 4;

    if (!isNightWindow) {
      return;
    }

    // Between 12:00 AM and 02:00 AM, AMCs progressively upload new NAVs.
    // At 02:30 AM+, all AMCs have published final daily NAVs.
    // Avoid re-running once fully refreshed for this date after 02:00 AM IST.
    if (this.lastRefreshedDate === dateKey && hours >= 2) {
      return;
    }

    logger.info(`[Nightly Scheduler] Current IST time is ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} (${dateKey}). Triggering automated AMFI & NSE data refresh...`);
    
    await this.runRefresh(dateKey);
  }

  /**
   * Executes the full automated background refresh pipeline
   */
  async runRefresh(dateKey = null) {
    if (this.isRefreshing) return;
    this.isRefreshing = true;

    try {
      logger.info('[Nightly Scheduler] Step 1/5: Fetching fresh live NAVAll.txt and AUM from AMFI...');
      amfiService.isInitialized = false;
      amfiService.inFlightInitPromise = null;
      amfiService.computedCache.clear();
      amfiService.clearRecentHistoricalAumCache(5);

      // Force live registry refresh and fetch fresh NAVAll.txt
      await amfiService.initializeMasterRegistry(true);

      logger.info('[Nightly Scheduler] Step 2/5: Resolving latest market NAV date...');
      const latestNavDate = await amfiService.resolveLatestNavDate(true);
      if (latestNavDate && (!amfiService.reportDate || amfiService.parseNavDate(latestNavDate).getTime() > amfiService.parseNavDate(amfiService.reportDate).getTime())) {
        amfiService.reportDate = latestNavDate;
        logger.info(`[Nightly Scheduler] Advanced master report date to: ${latestNavDate}`);
      }

      logger.info('[Nightly Scheduler] Step 3/5: Priming complete historical NAVs for Suggestion Sheet schemes...');
      if (typeof amfiService.primeSuggestionSchemes === 'function') {
        amfiService.primeSuggestionSchemes();
      }

      logger.info('[Nightly Scheduler] Step 4/5: Refreshing official NSE benchmark indices...');
      try {
        await nseService.getNSEIndexData(true);
        logger.info('[Nightly Scheduler] Official NSE benchmark indices refreshed.');
      } catch (nseErr) {
        logger.warn(`[Nightly Scheduler] NSE indices refresh note: ${nseErr.message}`);
      }

      logger.info('[Nightly Scheduler] Step 5/5: Pre-warming Suggestion Sheet and primary categories...');
      try {
        // Pre-warm Suggestion Sheet (batch)
        const suggestionIds = amfiService.masterSchemes.slice(0, 34).map(s => s.id);
        await amfiService.getBatchFunds({ ids: suggestionIds, plan: 'regular' });
        // Pre-warm Large Cap & All
        await amfiService.getFunds({ category: 'Large Cap', plan: 'regular', page: 1, limit: 35 });
        logger.info('[Nightly Scheduler] Cache memory pre-warmed successfully.');
      } catch (warmErr) {
        logger.warn(`[Nightly Scheduler] Cache pre-warming note: ${warmErr.message}`);
      }

      this.lastRefreshedDate = dateKey || this.getISTDetails().dateKey;
      this.lastSuccessfulNavDate = amfiService.reportDate;
      amfiService.lastUpdated = new Date().toISOString();

      logger.info(`[Nightly Scheduler] === AUTOMATED NIGHTLY REFRESH COMPLETE! === Effective AMFI Date: ${amfiService.reportDate}, Schemes: ${amfiService.masterSchemes.length}`);
    } catch (err) {
      logger.error('[Nightly Scheduler] Error during automated nightly refresh:', err);
    } finally {
      this.isRefreshing = false;
    }
  }
}

const nightlyScheduler = new NightlyScheduler();
module.exports = nightlyScheduler;
