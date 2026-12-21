/** Creates database records directly (no HTTP) for service-level tests. */
const User = require('../src/models/User');
const Monitor = require('../src/models/Monitor');

let counter = 0;

async function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    name: `Factory User ${counter}`,
    email: `factory${counter}@example.com`,
    passwordHash: 'not-a-real-hash',
    ...overrides,
  });
}

async function makeMonitor(user, overrides = {}) {
  return Monitor.create({
    user: user._id,
    name: 'Factory monitor',
    url: 'https://service.example.com/health',
    intervalMinutes: 1,
    expectedStatus: 200,
    timeoutMs: 5000,
    ...overrides,
  });
}

const UP = { statusCode: 200, responseTimeMs: 120, error: null };
const DOWN = { statusCode: null, responseTimeMs: null, error: 'Connection refused' };

module.exports = { makeUser, makeMonitor, UP, DOWN };
