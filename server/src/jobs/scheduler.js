/**
 * The background checker. ONE cron job ticks every minute and checks every active monitor
 * whose nextCheckAt has passed. Each monitor's interval (1, 5 or 15 min) is handled by
 * nextCheckAt, not by separate cron jobs, so adding a monitor never touches the scheduler.
 */
const cron = require('node-cron');
const config = require('../config/env');
const logger = require('../utils/logger');
const Monitor = require('../models/Monitor');
const checker = require('../services/checker.service');
const { runWithConcurrency } = require('../utils/concurrency');

const MAX_MONITORS_PER_TICK = 500;

let task = null;
let ticking = false;

async function runDueChecks(now = new Date()) {
  // If the previous tick is still running (many slow URLs), skip this one instead of piling up.
  if (ticking) {
    logger.warn('Previous check tick still running; skipping this one (checks are falling behind)');
    return { skipped: true, checked: 0 };
  }
  ticking = true;

  try {
    const due = await Monitor.find({ isActive: true, nextCheckAt: { $lte: now } })
      .sort({ nextCheckAt: 1 })
      .limit(MAX_MONITORS_PER_TICK);

    const toCheck = due.filter((monitor) => !checker.isCheckRunning(monitor._id));
    await runWithConcurrency(
      toCheck,
      config.scheduler.concurrency,
      (monitor) => checker.runCheck(monitor),
      (err, monitor) => logger.error(`Check failed for monitor ${monitor._id}:`, err.message),
    );

    return { skipped: false, checked: toCheck.length };
  } finally {
    ticking = false;
  }
}

function tick() {
  runDueChecks().catch((err) => logger.error('Scheduler tick failed:', err.message));
}

function startScheduler() {
  if (!config.scheduler.enabled) {
    logger.info('Scheduler disabled (ENABLE_SCHEDULER=false)');
    return;
  }
  task = cron.schedule('* * * * *', tick, { name: 'pulsecheck-checks' });
  logger.info('Scheduler started: checking due monitors every minute');
  tick(); // catch up straight away on monitors that became due while the server was down
}

function stopScheduler() {
  if (task) {
    task.stop();
    task = null;
  }
}

/** Checks a newly created monitor right away instead of waiting for the next tick. */
function checkSoon(monitor) {
  if (!config.scheduler.enabled) return;
  checker
    .runCheck(monitor)
    .catch((err) => logger.error(`First check failed for ${monitor._id}:`, err.message));
}

module.exports = { startScheduler, stopScheduler, runDueChecks, checkSoon };
