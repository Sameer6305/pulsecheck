const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const Monitor = require('../models/Monitor');
const Check = require('../models/Check');
const Incident = require('../models/Incident');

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

function listMonitors(userId) {
  return Monitor.find({ user: userId }).sort({ createdAt: -1 });
}

function createMonitor(userId, data) {
  return Monitor.create({ ...data, user: userId, nextCheckAt: new Date() });
}

async function updateMonitor(userId, monitorId, changes) {
  const monitor = await getOwnedMonitor(userId, monitorId);
  const wasActive = monitor.isActive;

  monitor.set(changes);

  // Resuming a paused monitor, or changing its URL or interval, gets a fresh check at the next tick.
  const resumed = !wasActive && monitor.isActive;
  if (resumed || 'url' in changes || 'intervalMinutes' in changes) {
    monitor.nextCheckAt = new Date();
  }
  // Results from a different URL say nothing about the new one.
  if ('url' in changes) {
    monitor.consecutiveFailures = 0;
    monitor.lastStatus = 'unknown';
  }

  await monitor.save();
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
