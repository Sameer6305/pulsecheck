const ApiError = require('../utils/ApiError');

/** Runs only when no route matched; hands a 404 to the central error handler. */
function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

module.exports = notFound;
