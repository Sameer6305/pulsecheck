/**
 * Builds the Express app without starting it, so tests can import it and call it with
 * Supertest. server.js is what actually connects to MongoDB and listens on a port.
 */
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const config = require('./config/env');
const routes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Behind a reverse proxy (nginx, a load balancer) this makes req.ip the real client IP,
// which the rate limiter depends on.
if (config.trustProxy) app.set('trust proxy', 1);

app.use(helmet()); // security headers
app.use(cors({ origin: config.clientOrigins })); // only our front end may call the API
app.use(express.json({ limit: '10kb' })); // small limit: no endpoint needs large bodies
if (!config.isTest) app.use(morgan(config.isProd ? 'combined' : 'dev'));

app.use('/api', routes);

app.use(notFound); // nothing matched
app.use(errorHandler); // must be last

module.exports = app;
