const { body, query } = require('express-validator');

const listIncidentRules = [
  query('status')
    .optional()
    .isIn(['open', 'resolved'])
    .withMessage('Status must be "open" or "resolved"'),
  query('monitorId').optional().isMongoId().withMessage('monitorId must be a valid id'),
];

const noteRules = [
  body('text')
    .exists({ values: 'null' })
    .withMessage('Note text is required')
    .bail()
    .isString()
    .withMessage('Note must be text')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('Note text is required')
    .bail()
    .isLength({ max: 1000 })
    .withMessage('Note must be at most 1000 characters'),
];

module.exports = { listIncidentRules, noteRules };
