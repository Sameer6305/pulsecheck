const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

/**
 * Converts known library errors into ApiErrors so clients always get a predictable response.
 */
function normalizeError(err) {
  if (err instanceof ApiError) return err;

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return ApiError.badRequest('Validation failed', details);
  }

  if (err instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for ${err.path}`);
  }

  // Duplicate key from a unique index (e.g. two sign-ups racing with the same email).
  if (err && err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return ApiError.conflict(`A record with this ${field} already exists`);
  }

  // Errors raised by express.json() while reading the request body.
  if (err && err.type === 'entity.parse.failed') {
    return ApiError.badRequest('Request body is not valid JSON');
  }
  if (err && err.type === 'entity.too.large') {
    return new ApiError(413, 'Request body is too large', 'PAYLOAD_TOO_LARGE');
  }

  return new ApiError(500, 'Something went wrong on our side', 'INTERNAL_ERROR');
}

// Express recognises an error handler by its four arguments, so `_next` must stay.
function errorHandler(err, req, res, _next) {
  const apiError = normalizeError(err);

  if (apiError.statusCode >= 500) {
    // Log the original error with its stack; never send internals to the client.
    logger.error(`${req.method} ${req.originalUrl}`, err);
  }

  const body = { code: apiError.code, message: apiError.message };
  if (apiError.details) body.details = apiError.details;

  res.status(apiError.statusCode).json({ success: false, error: body });
}

module.exports = errorHandler;
