const { isDBConnected } = require('../config/db');
const { sendSuccess } = require('../utils/response');
const ApiError = require('../utils/ApiError');

/** Used by Docker health checks and uptime probes: 200 when the API can reach MongoDB. */
function health(_req, res) {
  if (!isDBConnected()) {
    throw new ApiError(503, 'Database unavailable', 'DB_UNAVAILABLE');
  }
  sendSuccess(res, { status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
}

module.exports = { health };
