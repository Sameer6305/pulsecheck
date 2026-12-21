#!/usr/bin/env node
/**
 * Fills the database with a demo account and 7 days of realistic, GENERATED check history,
 * so the dashboard and charts have something to show straight away.
 *
 *   npm run seed            (from server/)  ->  demo@pulsecheck.dev / demo1234
 *
 * Re-running replaces the previous demo data. Refuses to run with NODE_ENV=production.
 */
const bcrypt = require('bcryptjs');
const config = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Monitor = require('../models/Monitor');
const Check = require('../models/Check');
const Incident = require('../models/Incident');

const DEMO_EMAIL = 'demo@pulsecheck.dev';
const DEMO_PASSWORD = 'demo1234';
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// Deterministic pseudo-random numbers, so every seed run looks the same.
let seed = 42;
function random() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

const MONITORS = [
  {
    name: 'Marketing site',
    url: 'https://example.com',
    method: 'GET',
    intervalMinutes: 5,
    baseMs: 140,
    outages: [],
  },
  {
    name: 'Public API',
    url: 'http://localhost:4100/health', // the local demo target (scripts/demo-target.js)
    method: 'GET',
    intervalMinutes: 5,
    baseMs: 45,
    // A past outage two days ago, 25 minutes long.
    outages: [{ startAgo: 2 * DAY, minutes: 25, error: 'Expected HTTP 200, got 503', code: 503 }],
  },
  {
    name: 'Payments webhook (staging)',
    url: 'https://payments.invalid/webhook', // .invalid never resolves, so it stays down
    method: 'POST',
    intervalMinutes: 5,
    baseMs: 310,
    outages: [
      // Ongoing: started 40 minutes ago and its window runs past "now", so it is still open.
      { startAgo: 40 * MINUTE, minutes: 60, error: 'DNS lookup failed: host not found' },
      { startAgo: 5 * DAY, minutes: 15, error: 'Timed out after 10000 ms' },
    ],
  },
  {
    name: 'Docs portal',
    url: 'https://docs.github.com',
    method: 'HEAD',
    intervalMinutes: 15,
    baseMs: 220,
    paused: true,
    pausedAgo: 2 * DAY, // history stops when it was paused, so it does not look "checked just now"
    outages: [],
  },
];

function inOutage(outages, now, t) {
  return outages.find((o) => {
    const start = now - o.startAgo;
    return t >= start && t < start + o.minutes * MINUTE;
  });
}

function buildChecks(monitor, spec, now) {
  const checks = [];
  const step = spec.intervalMinutes * MINUTE;
  const end = now - (spec.pausedAgo || 0);
  for (let t = now - 7 * DAY + step; t <= end; t += step) {
    const outage = inOutage(spec.outages, now, t);
    // A daily wave plus noise and the odd spike makes the chart look like real traffic.
    const wave = Math.sin((t / DAY) * 2 * Math.PI) * spec.baseMs * 0.25;
    const spike = random() < 0.02 ? spec.baseMs * (1 + random() * 2) : 0;
    const responseTimeMs = Math.max(5, Math.round(spec.baseMs + wave + spike + random() * 40));
    checks.push(
      outage
        ? {
            monitor: monitor._id,
            status: 'down',
            statusCode: outage.code || null,
            responseTimeMs: outage.code ? responseTimeMs : null,
            error: outage.error,
            checkedAt: new Date(t),
          }
        : {
            monitor: monitor._id,
            status: 'up',
            statusCode: 200,
            responseTimeMs,
            error: null,
            checkedAt: new Date(t),
          },
    );
  }
  return checks;
}

async function removeDemoData() {
  const user = await User.findOne({ email: DEMO_EMAIL });
  if (!user) return;
  const monitorIds = (await Monitor.find({ user: user._id }).select('_id')).map((m) => m._id);
  await Check.deleteMany({ monitor: { $in: monitorIds } });
  await Incident.deleteMany({ user: user._id });
  await Monitor.deleteMany({ user: user._id });
  await user.deleteOne();
}

async function seedDemoData() {
  await removeDemoData();
  const now = Date.now();

  const user = await User.create({
    name: 'Demo User',
    email: DEMO_EMAIL,
    passwordHash: await bcrypt.hash(DEMO_PASSWORD, config.bcryptRounds),
  });

  for (const spec of MONITORS) {
    const monitor = await Monitor.create({
      user: user._id,
      name: spec.name,
      url: spec.url,
      method: spec.method,
      intervalMinutes: spec.intervalMinutes,
      isActive: !spec.paused,
    });

    const checks = buildChecks(monitor, spec, now);
    await Check.insertMany(checks, { ordered: false });

    const last = checks[checks.length - 1];
    let failures = 0;
    for (let i = checks.length - 1; i >= 0 && checks[i].status === 'down'; i -= 1) failures += 1;
    await Monitor.updateOne(
      { _id: monitor._id },
      {
        lastStatus: last.status,
        lastCheckedAt: last.checkedAt,
        lastResponseTimeMs: last.responseTimeMs,
        consecutiveFailures: failures,
        nextCheckAt: new Date(now),
      },
    );

    for (const outage of spec.outages) {
      const startedAt = new Date(now - outage.startAgo);
      const ongoing = outage.startAgo <= outage.minutes * MINUTE;
      const resolvedAt = ongoing ? null : new Date(startedAt.getTime() + outage.minutes * MINUTE);
      const opened = new Date(startedAt.getTime() + 2 * spec.intervalMinutes * MINUTE);
      const timeline = [
        {
          type: 'opened',
          message: `Opened after 3 consecutive failed checks: ${outage.error}`,
          at: opened,
        },
      ];
      const notes = [];
      if (!ongoing) {
        const ack = new Date(opened.getTime() + 4 * MINUTE);
        timeline.push({ type: 'acknowledged', message: 'Acknowledged by Demo User', at: ack });
        notes.push({
          text: 'Upstream returned 503 after a bad deploy; rolled back.',
          author: 'Demo User',
          createdAt: new Date(ack.getTime() + 6 * MINUTE),
        });
        timeline.push({
          type: 'note',
          message: 'Demo User added a note',
          at: notes[0].createdAt,
        });
        timeline.push({
          type: 'resolved',
          message: 'Recovered: HTTP 200 in 52 ms',
          at: resolvedAt,
        });
      }
      await Incident.create({
        monitor: monitor._id,
        user: user._id,
        status: ongoing ? 'open' : 'resolved',
        cause: outage.error,
        startedAt,
        resolvedAt,
        acknowledgedAt: ongoing ? null : timeline[1].at,
        notes,
        timeline,
      });
    }
  }

  return { email: DEMO_EMAIL, password: DEMO_PASSWORD, monitors: MONITORS.length };
}

async function main() {
  if (config.isProd && !process.argv.includes('--force')) {
    throw new Error('Refusing to seed a production database (pass --force to override)');
  }
  await connectDB(config.mongoUri);
  const result = await seedDemoData();
  // eslint-disable-next-line no-console
  console.log(`Seeded ${result.monitors} monitors. Log in as ${result.email} / ${result.password}`);
  await disconnectDB();
}

if (require.main === module) {
  main().catch(async (err) => {
    // eslint-disable-next-line no-console
    console.error('Seed failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
}

module.exports = { seedDemoData, removeDemoData, DEMO_EMAIL, DEMO_PASSWORD };
