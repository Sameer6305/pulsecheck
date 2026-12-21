/**
 * Loads and validates environment variables once, at startup.
 * Every other file imports `config` from here instead of reading process.env directly,
 * so a missing or unsafe setting fails fast with a clear message.
 */
const path = require('path');
const dotenv = require('dotenv');

const NODE_ENV = process.env.NODE_ENV || 'development';

// Tests set their own variables (see tests/env.js); never let a developer's .env leak into them.
if (NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
}

const isProd = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';

function read(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

function required(name, fallback) {
  const value = read(name, fallback);
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const jwtSecret = required('JWT_SECRET', isTest ? 'test-only-secret-not-for-real-use' : undefined);
if (isProd && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

const config = Object.freeze({
  env: NODE_ENV,
  isProd,
  isTest,
  port: Number(read('PORT', 4000)),
  mongoUri: required('MONGODB_URI', isProd ? undefined : 'mongodb://localhost:27017/pulsecheck'),
  jwt: Object.freeze({
    secret: jwtSecret,
    expiresIn: read('JWT_EXPIRES_IN', '1d'),
  }),
  bcryptRounds: Number(read('BCRYPT_ROUNDS', 10)),
  clientOrigins: read('CLIENT_ORIGIN', 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  trustProxy: read('TRUST_PROXY', 'false') === 'true',
  scheduler: Object.freeze({
    // Off in tests so no real HTTP requests or timers run during the suite.
    enabled: read('ENABLE_SCHEDULER', isTest ? 'false' : 'true') === 'true',
    // How many monitors may be checked at the same time in one tick.
    concurrency: Number(read('CHECK_CONCURRENCY', 10)),
  }),
});

module.exports = config;
