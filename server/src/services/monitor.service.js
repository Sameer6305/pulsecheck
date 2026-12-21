const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const Monitor = require('../models/Monitor');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const incidentService = require('./incident.service');

/**
 * Loads a monitor only if it belongs to the user. A missing monitor and someone else's monitor
 * both return 404, so a user cannot even learn that another user's monitor id exists.
 */
async function getOwnedMonitor(userId, monitorId) {
  if (!mongoose.isValidObjectId(monitorId)) throw ApiError.notFound('Monitor not found');

  const monitor = await Monitor.findOne({ _id: monitorId, user: userId });
  if (!monitor) throw ApiError.notFound('Monitor not found');
  return monitor;
}

// URLs may be 2048 chars but a timeline message is capped at 1000: quote at most this much of each.
const MAX_URL_IN_MESSAGE = 300;
const shorten = (url) =>
  url.length > MAX_URL_IN_MESSAGE ? `${url.slice(0, MAX_URL_IN_MESSAGE - 1)}…` : url;

function listMonitors(userId) {
  return Monitor.find({ user: userId }).sort({ createdAt: -1 });
}

function createMonitor(userId, data) {
  return Monitor.create({ ...data, user: userId, nextCheckAt: new Date() });
}

async function updateMonitor(userId, monitorId, changes) {
  const monitor = await getOwnedMonitor(userId, monitorId);
  const wasActive = monitor.isActive;
  const oldUrl = monitor.url;

  monitor.set(changes);

  const resumed = !wasActive && monitor.isActive;
  const paused = wasActive && !monitor.isActive;
  // Compare values: the edit form re-sends every field, so an unchanged URL is not a change.
  const urlChanged = monitor.url !== oldUrl;

  // Resuming, or changing the URL or interval, gets a fresh check at the next tick.
  if (resumed || urlChanged || 'intervalMinutes' in changes) {
    monitor.nextCheckAt = new Date();
  }
  // Failures from before a pause, or from a different URL, say nothing about now.
  if (resumed || urlChanged) monitor.consecutiveFailures = 0;
  if (urlChanged) monitor.lastStatus = 'unknown';

  await monitor.save();

  // No check will ever settle an open incident once nobody is watching the URL it was about,
  // so close it now (only after the save succeeded) and say why on its timeline.
  if (urlChanged) {
    await incidentService.closeOpenIncident(
      monitor,
      `Closed without recovery: monitor URL changed from ${shorten(oldUrl)} to ${shorten(monitor.url)}, so later checks no longer apply to this incident`,
    );
  } else if (paused) {
    await incidentService.closeOpenIncident(
      monitor,
      'Closed without recovery: monitoring was paused, so the outage can no longer be tracked',
    );
  }

  return monitor;
}

async function deleteMonitor(userId, monitorId) {
  const monitor = await getOwnedMonitor(userId, monitorId);
  // No orphaned history: a deleted monitor takes its checks and incidents with it.
  await Promise.all([
    Check.deleteMany({ monitor: monitor._id }),
    Incident.deleteMany({ monitor: monitor._id }),
  ]);
  await monitor.deleteOne();
}

module.exports = { getOwnedMonitor, listMonitors, createMonitor, updateMonitor, deleteMonitor };
