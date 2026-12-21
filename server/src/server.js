/** Entry point: connect to MongoDB, start listening, shut down cleanly on Ctrl+C or docker stop. */
const app = require('./app');
const config = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { startScheduler, stopScheduler } = require('./jobs/scheduler');
const logger = require('./utils/logger');

async function start() {
  await connectDB(config.mongoUri);

  const server = app.listen(config.port, () => {
    logger.info(`PulseCheck API listening on http://localhost:${config.port} (${config.env})`);
  });
  startScheduler();

  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    stopScheduler(); // no new checks start while we shut down
    // Stop accepting new requests, let in-flight ones finish, then close the DB connection.
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    // Do not hang forever if a connection refuses to close.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error('Failed to start server:', err.message);
  process.exit(1);
});
