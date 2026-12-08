/**
 * API Routes Definition
 */

const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const fundController = require('../controllers/fundController');
const sipController = require('../controllers/sipController');

// Resolve true visitor IP behind Cloudflare + Render reverse proxies
const getClientIp = (req) => {
  const cfIp = req.headers['cf-connecting-ip'] || req.headers['true-client-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
};

// Rate limiter for manual refresh (max 15 requests per 15 minutes per visitor)
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: getClientIp,
  validate: false,
  message: {
    success: false,
    error: 'Too many manual refresh requests. Please try again later.'
  }
});

// Health check route - unthrottled for monitoring & keepalive (UptimeRobot, AWS ALB)
router.get('/health', fundController.getHealth);

// General API rate limiter (generous ceiling per visitor IP with structured JSON response)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: getClientIp,
  validate: false,
  message: {
    success: false,
    error: 'Too many requests in a short window. Please wait a moment and try again.'
  }
});

router.use(apiLimiter);

router.get('/funds', fundController.getFunds);
router.post('/funds/batch', fundController.getBatchFunds);
router.get('/funds/:id', fundController.getFundById);
router.get('/categories', fundController.getCategories);
router.post('/refresh', refreshLimiter, fundController.refreshData);

// SIP Calculator Routes
router.post('/sip/calculate', sipController.calculateSip);
router.get('/sip/nav-history/:id', sipController.getNavHistoryForFund);

// Official NSE Benchmark Indices Routes
const nseController = require('../controllers/nseController');
router.get('/nse/indices', nseController.getIndices);
router.get('/nse/indices/:id', nseController.getIndexById);
router.get('/nse/data', nseController.getIndices);
router.post('/nse/refresh', refreshLimiter, nseController.refreshData);

module.exports = router;
