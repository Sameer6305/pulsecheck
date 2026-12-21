/* eslint-disable no-console */
/**
 * Tiny logger so the rest of the code never calls console directly.
 * Silent during tests to keep Jest output readable; swap for pino/winston later if needed.
 */
const silent = process.env.NODE_ENV === 'test';

const logger = {
  info: (...args) => !silent && console.log('[info]', ...args),
  warn: (...args) => !silent && console.warn('[warn]', ...args),
  error: (...args) => !silent && console.error('[error]', ...args),
};

module.exports = logger;
