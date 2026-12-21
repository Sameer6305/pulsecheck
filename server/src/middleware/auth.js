const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const User = require('../models/User');
const { verifyToken } = require('../services/auth.service');

/**
 * Protects a route: expects `Authorization: Bearer <jwt>`.
 * Verifies the token, loads the user it belongs to and attaches it as req.user.
 * Express 5 forwards errors thrown in async middleware to the error handler automatically.
 */
async function authenticate(req, _res, next) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw ApiError.unauthorized('Authentication required');
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Your session has expired, please log in again', 'TOKEN_EXPIRED');
    }
    throw ApiError.unauthorized('Invalid authentication token', 'INVALID_TOKEN');
  }

  // The account may have been deleted after the token was issued.
  const user = mongoose.isValidObjectId(payload.sub) ? await User.findById(payload.sub) : null;
  if (!user) {
    throw ApiError.unauthorized('Invalid authentication token', 'INVALID_TOKEN');
  }

  req.user = user;
  next();
}

module.exports = authenticate;
