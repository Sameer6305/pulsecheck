/**
 * Run through `npm test`, not bare `npx jest`: the script adds --experimental-vm-modules.
 * MongoDB driver 7.6+ loads Node's `os` module with a dynamic import(), which fails silently
 * inside Jest's sandbox without that flag. The connection handshake then goes out incomplete,
 * the server rejects it ("Missing required sub-document 'driver'"), and every test times out.
 */
module.exports = {
  testEnvironment: 'node',
  globalSetup: '<rootDir>/tests/globalSetup.js',
  globalTeardown: '<rootDir>/tests/globalTeardown.js',
  setupFiles: ['<rootDir>/tests/env.js'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  collectCoverageFrom: ['src/**/*.js', '!src/server.js'],
  // The first run downloads a MongoDB binary for mongodb-memory-server.
  testTimeout: 30000,
};
