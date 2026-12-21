const { validationResult, matchedData } = require('express-validator');
const ApiError = require('../utils/ApiError');

/**
 * Wraps a list of express-validator rules into one middleware.
 *
 * On failure: responds 400 with one message per invalid field.
 * On success: puts ONLY the fields that have rules on req.validated, already trimmed and
 * converted. Controllers read req.validated, never req.body, so a client cannot sneak in
 * extra fields such as `user` or `passwordHash` (mass assignment).
 */
function validate(rules) {
  return async (req, _res, next) => {
    for (const rule of rules) {
      await rule.run(req);
    }

    const result = validationResult(req);
    if (!result.isEmpty()) {
      const details = result
        .array({ onlyFirstError: true })
        .map((e) => ({ field: e.path, message: e.msg }));
      throw ApiError.badRequest('Validation failed', details);
    }

    req.validated = matchedData(req);
    next();
  };
}

module.exports = validate;
