const { body, query } = require('express-validator');
const { HTTP_METHODS, CHECK_INTERVALS } = require('../models/Monitor');

/**
 * Rules for creating (partial = false) and updating (partial = true) a monitor.
 * On update every field is optional, but any field that is sent must still be valid.
 *
 * TODO(code0): task 4. The tests for these rules are written with Code0 in
 * tests/monitor.validation.test.js.
 */
function monitorRules({ partial }) {
  // On create, a missing field fails here. On update, a missing field is skipped.
  const field = (name, label) =>
    partial
      ? body(name).optional()
      : body(name).exists({ values: 'null' }).withMessage(`${label} is required`).bail();

  return [
    field('name', 'Name')
      .isString()
      .withMessage('Name must be text')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('Name is required')
      .bail()
      .isLength({ max: 80 })
      .withMessage('Name must be at most 80 characters'),

    field('url', 'URL')
      .isString()
      .withMessage('URL must be text')
      .bail()
      .trim()
      .notEmpty()
      .withMessage('URL is required')
      .bail()
      .isLength({ max: 2048 })
      .withMessage('URL is too long')
      .bail()
      .isURL({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
      .withMessage('Enter a full http:// or https:// URL'),

    body('method')
      .optional()
      .isString()
      .withMessage('Method must be text')
      .bail()
      .toUpperCase()
      .isIn(HTTP_METHODS)
      .withMessage(`Method must be one of ${HTTP_METHODS.join(', ')}`),

    body('intervalMinutes')
      .optional()
      .isInt()
      .withMessage('Interval must be a whole number of minutes')
      .bail()
      .isIn(CHECK_INTERVALS)
      .withMessage(`Interval must be one of ${CHECK_INTERVALS.join(', ')} minutes`)
      .toInt(),

    body('expectedStatus')
      .optional()
      .isInt({ min: 100, max: 599 })
      .withMessage('Expected status must be an HTTP status code between 100 and 599')
      .toInt(),

    body('timeoutMs')
      .optional()
      .isInt({ min: 1000, max: 30000 })
      .withMessage('Timeout must be between 1000 and 30000 milliseconds')
      .toInt(),

    body('isActive')
      .optional()
      .isBoolean({ strict: true })
      .withMessage('isActive must be true or false')
      .toBoolean(true),
  ];
}

const createMonitorRules = monitorRules({ partial: false });
const updateMonitorRules = monitorRules({ partial: true });

const historyRules = [
  query('range')
    .optional()
    .isIn(['1h', '24h', '7d'])
    .withMessage('Range must be one of 1h, 24h, 7d'),
];

module.exports = { createMonitorRules, updateMonitorRules, historyRules };
