const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const User = require('../models/User');

const JWT_ALGORITHM = 'HS256';

// Compared against when the email is unknown, so a login for a missing account takes as long
// as one with a wrong password. Otherwise response time would reveal which emails are registered.
let dummyHash;
function getDummyHash() {
  if (!dummyHash) dummyHash = bcrypt.hashSync('pulsecheck-timing-guard', config.bcryptRounds);
  return dummyHash;
}

function signToken(userId) {
  return jwt.sign({}, config.jwt.secret, {
    subject: String(userId),
    expiresIn: config.jwt.expiresIn,
    algorithm: JWT_ALGORITHM,
  });
}

function verifyToken(token) {
  // Pinning the algorithm stops a forged token from choosing a weaker one.
  return jwt.verify(token, config.jwt.secret, { algorithms: [JWT_ALGORITHM] });
}

async function register({ name, email, password }) {
  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  const user = await User.create({ name, email, passwordHash });

  return { user, token: signToken(user.id) };
}

async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const passwordMatches = await bcrypt.compare(password, user ? user.passwordHash : getDummyHash());

  // Same message for both cases, so attackers cannot tell which part was wrong.
  if (!user || !passwordMatches) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  return { user, token: signToken(user.id) };
}

module.exports = { register, login, signToken, verifyToken };
