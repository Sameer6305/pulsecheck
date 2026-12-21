const request = require('supertest');
const app = require('../src/app');

let counter = 0;

/** Registers a fresh user through the real API and returns its token and profile. */
async function registerUser(overrides = {}) {
  counter += 1;
  const payload = {
    name: `User ${counter}`,
    email: `user${counter}@example.com`,
    password: 'password123',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/register').send(payload);
  if (res.status !== 201) {
    throw new Error(`registerUser failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { token: res.body.data.token, user: res.body.data.user, password: payload.password };
}

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

module.exports = { app, request, registerUser, authHeader };
