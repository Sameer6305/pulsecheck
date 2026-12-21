/**
 * Incident lifecycle:
 *   - OPEN    after FAILURE_THRESHOLD failed checks in a row (one open incident per monitor)
 *   - RESOLVE on the first successful check while an incident is open
 *   - CLOSE without recovery when the monitor is paused or its URL changes, since no check
 *     will ever settle the outage after that (see monitor.service updateMonitor)
 *   - users can ACKNOWLEDGE an open incident and add NOTES; each step is logged in `timeline`
 */
const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const Check = require('../models/Check');
const Incident = require('../models/Incident');

const FAILURE_THRESHOLD = 3;

/** When did this outage really start? At the first failed check of the current streak. */
async function findStreakStart(monitor, fallback) {
  const streak = await Check.find({ monitor: monitor._id })
    .sort({ checkedAt: -1 })
    .limit(monitor.consecutiveFailures)
    .select('checkedAt')
    .lean();
  return streak.length ? streak[streak.length - 1].checkedAt : fallback;
}

async function openIncident(monitor, check) {
  const existing = await Incident.findOne({ monitor: monitor._id, status: 'open' });
  if (existing) return existing; // still down: keep the one incident, do not open another

  const startedAt = await findStreakStart(monitor, check.checkedAt);
  try {
    return await Incident.create({
      monitor: monitor._id,
      user: monitor.user,
      status: 'open',
      cause: check.error,
      startedAt,
      timeline: [
        {
          type: 'opened',
          message: `Opened after ${monitor.consecutiveFailures} consecutive failed checks: ${check.error}`,
          at: check.checkedAt,
        },
      ],
    });
  } catch (err) {
    // Two checks raced and the partial unique index rejected the second incident: use the first.
    if (err.code === 11000) return Incident.findOne({ monitor: monitor._id, status: 'open' });
    throw err;
  }
}

/**
 * Closes the monitor's open incident, if it has one, logging `message` as the reason.
 * Returns null when there was no open incident, which is the normal case for a healthy monitor.
 */
function closeOpenIncident(monitor, message, at = new Date()) {
  return Incident.findOneAndUpdate(
    { monitor: monitor._id, status: 'open' },
    {
      $set: { status: 'resolved', resolvedAt: at },
      $push: { timeline: { type: 'resolved', message, at } },
    },
    { returnDocument: 'after' },
  );
}

function resolveIncident(monitor, check) {
  return closeOpenIncident(
    monitor,
    `Recovered: HTTP ${check.statusCode} in ${check.responseTimeMs} ms`,
    check.checkedAt,
  );
}

/** Called by the checker after every check. */
async function handleCheckResult(monitor, check) {
  if (check.status === 'up') return resolveIncident(monitor, check);
  if (monitor.consecutiveFailures >= FAILURE_THRESHOLD) return openIncident(monitor, check);
  return null;
}

// ---- User-facing operations (always scoped to the incident's owner) ----

async function getOwnedIncident(userId, incidentId) {
  if (!mongoose.isValidObjectId(incidentId)) throw ApiError.notFound('Incident not found');
  const incident = await Incident.findOne({ _id: incidentId, user: userId }).populate(
    'monitor',
    'name url method',
  );
  if (!incident) throw ApiError.notFound('Incident not found');
  return incident;
}

function listIncidents(userId, { status, monitorId } = {}) {
  const filter = { user: userId };
  if (status) filter.status = status;
  if (monitorId) filter.monitor = monitorId;
  return Incident.find(filter)
    .sort({ startedAt: -1 })
    .limit(200)
    .select('-notes') // the list does not show notes; keep the payload small
    .populate('monitor', 'name url');
}

async function acknowledgeIncident(user, incidentId) {
  const incident = await getOwnedIncident(user.id, incidentId);
  if (incident.status === 'resolved') throw ApiError.conflict('This incident is already resolved');
  if (incident.acknowledgedAt) throw ApiError.conflict('This incident is already acknowledged');

  const now = new Date();
  incident.acknowledgedAt = now;
  incident.timeline.push({
    type: 'acknowledged',
    message: `Acknowledged by ${user.name}`,
    at: now,
  });
  await incident.save();
  return incident;
}

async function addNote(user, incidentId, text) {
  const incident = await getOwnedIncident(user.id, incidentId);
  const now = new Date();
  incident.notes.push({ text, author: user.name, createdAt: now });
  incident.timeline.push({ type: 'note', message: `${user.name} added a note`, at: now });
  await incident.save();
  return incident;
}

module.exports = {
  FAILURE_THRESHOLD,
  handleCheckResult,
  closeOpenIncident,
  getOwnedIncident,
  listIncidents,
  acknowledgeIncident,
  addNote,
};
