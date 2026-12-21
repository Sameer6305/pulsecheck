/**
 * Connects each test file to the shared in-memory MongoDB started in globalSetup.js.
 * Every Jest worker gets its own database; collections are emptied after each test.
 */
const mongoose = require('mongoose');

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_TEST_URI, {
    dbName: `pulsecheck_test_${process.env.JEST_WORKER_ID || 0}`,
  });
  // Wait for indexes (unique email, TTL, one-open-incident) so tests behave like production.
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
});

afterEach(async () => {
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
