/**
 * Read-only numbers for the dashboard and monitor detail page: uptime, response-time series,
 * status counts. Heavy lifting happens in MongoDB aggregations; only small results reach Node.
 */
const Check = require('../models/Check');
const Monitor = require('../models/Monitor');
const Incident = require('../models/Incident');
const { getOwnedMonitor } = require('./monitor.service');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Turns check counts into an uptime percentage.
 *
 * @param {{ up: number, total: number }} counts  up = successful checks, total = all checks
 * @returns {number|null}  percentage from 0 to 100, rounded to 2 decimals (e.g. 99.31),
 *                         or null when there are no checks yet (the UI shows "—").
 *
 * Invalid input throws instead of returning a number or null. Both values are counts from a
 * MongoDB $sum, so bad input means a bug upstream; null would hide it behind a "no data" dash.
 * @throws {TypeError}  counts is not an object, or up/total is not a whole number
 *                      (strings, NaN, Infinity and fractions are rejected; nothing is coerced).
 * @throws {RangeError} up or total is negative, or up > total.
 */
function calculateUptimePercent(counts) {
  if (counts === null || typeof counts !== 'object') {
    throw new TypeError('calculateUptimePercent: counts must be an object { up, total }');
  }
  const { up, total } = counts;
  if (!Number.isInteger(up) || !Number.isInteger(total)) {
    throw new TypeError(
      `calculateUptimePercent: up and total must be whole numbers (got up=${up}, total=${total})`,
    );
  }
  if (up < 0 || total < 0 || up > total) {
    throw new RangeError(
      `calculateUptimePercent: expected 0 <= up <= total (got up=${up}, total=${total})`,
    );
  }
  if (total === 0) return null;

  // up * 10000 is an exact integer, so there is a single rounding step: the division.
  return Math.round((up * 10000) / total) / 100;
}

/**
 * Up/total check counts for the last 24h and 7d, per monitor, in ONE aggregation.
 * Returns a Map: monitorId (string) -> { up24h, total24h, up7d, total7d, avgResponseTimeMs24h }.
 */
async function getCheckCounts(monitorIds, now = new Date()) {
  const since24h = new Date(now.getTime() - DAY_MS);
  const since7d = new Date(now.getTime() - 7 * DAY_MS);
  const isUp = { $eq: ['$status', 'up'] };
  const inLast24h = { $gte: ['$checkedAt', since24h] };

  const rows = await Check.aggregate([
    { $match: { monitor: { $in: monitorIds }, checkedAt: { $gte: since7d } } },
    {
      $group: {
        _id: '$monitor',
        up7d: { $sum: { $cond: [isUp, 1, 0] } },
        total7d: { $sum: 1 },
        up24h: { $sum: { $cond: [{ $and: [isUp, inLast24h] }, 1, 0] } },
        total24h: { $sum: { $cond: [inLast24h, 1, 0] } },
        // $avg skips nulls, so failed checks without a response do not drag the average down.
        avgResponseTimeMs24h: { $avg: { $cond: [inLast24h, '$responseTimeMs', null] } },
      },
    },
  ]);

  return new Map(rows.map((row) => [String(row._id), row]));
}

const EMPTY_COUNTS = { up24h: 0, total24h: 0, up7d: 0, total7d: 0, avgResponseTimeMs24h: null };

function toUptime(counts = EMPTY_COUNTS) {
  return {
    uptime24h: calculateUptimePercent({ up: counts.up24h, total: counts.total24h }),
    uptime7d: calculateUptimePercent({ up: counts.up7d, total: counts.total7d }),
    avgResponseTimeMs24h:
      counts.avgResponseTimeMs24h === null ? null : Math.round(counts.avgResponseTimeMs24h),
    checks24h: counts.total24h,
    checks7d: counts.total7d,
  };
}

async function getMonitorStats(userId, monitorId) {
  const monitor = await getOwnedMonitor(userId, monitorId);
  const counts = await getCheckCounts([monitor._id]);
  const openIncident = await Incident.findOne({ monitor: monitor._id, status: 'open' }).select(
    '_id startedAt cause',
  );
  return { ...toUptime(counts.get(String(monitor._id))), openIncident };
}

// Bucket sizes keep every chart under ~100 points, whatever the check interval.
const RANGES = {
  '1h': { ms: HOUR_MS, unit: 'minute', binSize: 1 },
  '24h': { ms: DAY_MS, unit: 'minute', binSize: 15 },
  '7d': { ms: 7 * DAY_MS, unit: 'hour', binSize: 2 },
};

/** Response-time chart data plus the most recent raw checks for one monitor. */
async function getCheckHistory(userId, monitorId, range = '24h') {
  const monitor = await getOwnedMonitor(userId, monitorId);
  const { ms, unit, binSize } = RANGES[range];
  const since = new Date(Date.now() - ms);

  const [points, recent] = await Promise.all([
    Check.aggregate([
      { $match: { monitor: monitor._id, checkedAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateTrunc: { date: '$checkedAt', unit, binSize } },
          avgResponseTimeMs: { $avg: '$responseTimeMs' },
          up: { $sum: { $cond: [{ $eq: ['$status', 'up'] }, 1, 0] } },
          down: { $sum: { $cond: [{ $eq: ['$status', 'down'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          timestamp: '$_id',
          avgResponseTimeMs: { $round: ['$avgResponseTimeMs', 0] },
          up: 1,
          down: 1,
        },
      },
    ]),
    Check.find({ monitor: monitor._id }).sort({ checkedAt: -1 }).limit(20),
  ]);

  return { range, points, recent };
}

async function getDashboardSummary(userId) {
  const monitors = await Monitor.find({ user: userId }).sort({ createdAt: -1 });
  const [counts, openIncidents, recentIncidents] = await Promise.all([
    getCheckCounts(monitors.map((m) => m._id)),
    Incident.countDocuments({ user: userId, status: 'open' }),
    Incident.find({ user: userId })
      .sort({ startedAt: -1 })
      .limit(5)
      .select('-notes -timeline')
      .populate('monitor', 'name'),
  ]);

  const totals = { total: monitors.length, up: 0, down: 0, paused: 0, pending: 0 };
  for (const monitor of monitors) {
    if (!monitor.isActive) totals.paused += 1;
    else if (monitor.lastStatus === 'up') totals.up += 1;
    else if (monitor.lastStatus === 'down') totals.down += 1;
    else totals.pending += 1; // active but not checked yet
  }

  return {
    totals: { ...totals, openIncidents },
    monitors: monitors.map((monitor) => ({
      ...monitor.toJSON(),
      ...toUptime(counts.get(String(monitor._id))),
    })),
    recentIncidents,
  };
}

module.exports = {
  calculateUptimePercent,
  getCheckCounts,
  getMonitorStats,
  getCheckHistory,
  getDashboardSummary,
  RANGES,
};
