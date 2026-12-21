/**
 * Runs one check for one monitor: probe the URL, store a Check, update the monitor's cached
 * state, then let the incident service decide whether to open or resolve an incident.
 * Used by the scheduler (every minute) and by the "Check now" button.
 */
const ApiError = require('../utils/ApiError');
const Check = require('../models/Check');
const Monitor = require('../models/Monitor');
const httpProbe = require('./httpProbe');
const incidentService = require('./incident.service');

// Monitors with a check in progress. Stops "Check now" and the scheduler from probing the
// same monitor at the same time, which would double-count failures. (Per process only.)
const inFlight = new Set();

function isCheckRunning(monitorId) {
  return inFlight.has(String(monitorId));
}

async function runCheck(monitor) {
  const key = String(monitor._id);
  if (inFlight.has(key)) {
    throw ApiError.conflict('A check for this monitor is already running');
  }
  inFlight.add(key);

  try {
    const result = await httpProbe.probe({
      url: monitor.url,
      method: monitor.method,
      timeoutMs: monitor.timeoutMs,
      expectedStatus: monitor.expectedStatus,
    });

    const isUp = result.error === null && result.statusCode === monitor.expectedStatus;
    const error =
      result.error ||
      (isUp ? null : `Expected HTTP ${monitor.expectedStatus}, got ${result.statusCode}`);
    const checkedAt = new Date();

    const check = await Check.create({
      monitor: monitor._id,
      status: isUp ? 'up' : 'down',
      statusCode: result.statusCode,
      responseTimeMs: result.responseTimeMs,
      error,
      checkedAt,
    });

    const state = {
      lastStatus: check.status,
      lastCheckedAt: checkedAt,
      lastResponseTimeMs: result.responseTimeMs,
      nextCheckAt: new Date(checkedAt.getTime() + monitor.intervalMinutes * 60 * 1000),
    };
    // $inc makes each increment atomic. It does not stop two API processes from checking the same
    // monitor at the same tick (see README "Known limitations"): run one scheduler per database.
    const update = isUp
      ? { $set: { ...state, consecutiveFailures: 0 } }
      : { $set: state, $inc: { consecutiveFailures: 1 } };

    const updated = await Monitor.findByIdAndUpdate(monitor._id, update, {
      returnDocument: 'after',
    });
    if (!updated) {
      // The monitor was deleted while its check was running; nothing more to do.
      return { check, monitor: null, incident: null };
    }

    const incident = await incidentService.handleCheckResult(updated, check);
    return { check, monitor: updated, incident };
  } finally {
    inFlight.delete(key);
  }
}

module.exports = { runCheck, isCheckRunning };
