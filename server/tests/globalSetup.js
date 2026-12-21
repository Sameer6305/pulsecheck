/**
 * Starts ONE in-memory MongoDB for the whole test run (instead of one per test file).
 * Workers inherit MONGO_TEST_URI and each uses its own database, so files never collide.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');

module.exports = async function globalSetup() {
  const mongod = await MongoMemoryServer.create();
  globalThis.__MONGOD__ = mongod;
  process.env.MONGO_TEST_URI = mongod.getUri();
};
