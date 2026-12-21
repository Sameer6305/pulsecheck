const { rateLimit } = require('express-rate-limit');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');

/**
 * Slows down password guessing: at most 20 auth requests per IP every 15 minutes.
 * Disabled in tests so suites can register many users quickly.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: (_req, _res, next) => {
    next(ApiError.tooManyRequests('Too many attempts, please try again in a few minutes'));
  },
});

module.exports = { authLimiter };
