const Check = require('../src/models/Check');
const Monitor = require('../src/models/Monitor');
const Incident = require('../src/models/Incident');
const { calculateUptimePercent, getCheckCounts } = require('../src/services/stats.service');
const { app, request, registerUser, authHeader } = require('./helpers');

const MINUTE = 60 * 1000;

async function monitorWithChecks(token, checks) {
  const res = await request(app)
    .post('/api/monitors')
    .set(authHeader(token))
    .send({ name: 'API', url: 'https://api.example.com', intervalMinutes: 1 });
  const monitor = await Monitor.findById(res.body.data.monitor.id);
  const now = Date.now();
  await Check.insertMany(
    checks.map(([minutesAgo, status, responseTimeMs]) => ({
      monitor: monitor._id,
      status,
      statusCode: status === 'up' ? 200 : 503,
      responseTimeMs,
      checkedAt: new Date(now - minutesAgo * MINUTE),
    })),
  );
  return monitor;
}

describe('getCheckCounts', () => {
  it('counts up and total checks for the last 24h and 7d in one pass', async () => {
    const { token } = await registerUser();
    const monitor = await monitorWithChecks(token, [
      [5, 'up', 100],
      [10, 'down', null],
      [15, 'up', 300],
      [3 * 24 * 60, 'up', 50], // 3 days ago: counts for 7d only
      [8 * 24 * 60, 'down', null], // 8 days ago: ignored
    ]);

    const counts = (await getCheckCounts([monitor._id])).get(String(monitor._id));

    expect(counts).toMatchObject({ up24h: 2, total24h: 3, up7d: 3, total7d: 4 });
    expect(counts.avgResponseTimeMs24h).toBe(200); // nulls from failed checks are skipped
  });
});

describe('GET /api/monitors/:id/checks', () => {
  it('returns bucketed response times and the most recent raw checks', async () => {
    const { token } = await registerUser();
    const monitor = await monitorWithChecks(token, [
      [1, 'up', 100],
      [2, 'up', 200],
      [30, 'down', null],
    ]);

    const res = await request(app)
      .get(`/api/monitors/${monitor.id}/checks?range=24h`)
      .set(authHeader(token));

    expect(res.status).toBe(200);
    expect(res.body.data.range).toBe('24h');
    const totals = res.body.data.points.reduce(
      (acc, p) => ({ up: acc.up + p.up, down: acc.down + p.down }),
      { up: 0, down: 0 },
    );
    expect(totals).toEqual({ up: 2, down: 1 });
    expect(res.body.data.points[0]).toEqual(
      expect.objectContaining({ timestamp: expect.any(String), avgResponseTimeMs: null }),
    );
    expect(res.body.data.recent.map((c) => c.status)).toEqual(['up', 'up', 'down']);
  });

  it('uses one-minute buckets for the 1h range', async () => {
    const { token } = await registerUser();
    const monitor = await monitorWithChecks(token, [
      [1, 'up', 100],
      [3, 'up', 100],
      [5, 'up', 100],
      [90, 'up', 100], // outside 1h
    ]);

    const res = await request(app)
      .get(`/api/monitors/${monitor.id}/checks?range=1h`)
      .set(authHeader(token));

    expect(res.body.data.points).toHaveLength(3);
  });

  it('rejects an unknown range', async () => {
    const { token } = await registerUser();
    const monitor = await monitorWithChecks(token, []);

    const res = await request(app)
      .get(`/api/monitors/${monitor.id}/checks?range=30d`)
      .set(authHeader(token));

    expect(res.status).toBe(400);
  });

  it("does not expose another user's check history or stats", async () => {
    const owner = await registerUser();
    const stranger = await registerUser();
    const monitor = await monitorWithChecks(owner.token, [[1, 'up', 100]]);

    const checks = await request(app)
      .get(`/api/monitors/${monitor.id}/checks`)
      .set(authHeader(stranger.token));
    const stats = await request(app)
      .get(`/api/monitors/${monitor.id}/stats`)
      .set(authHeader(stranger.token));

    expect([checks.status, stats.status]).toEqual([404, 404]);
  });
});

describe('GET /api/monitors/:id/stats', () => {
  it('returns check counts, average response time and the open incident', async () => {
    const { token } = await registerUser();
    const monitor = await monitorWithChecks(token, [
      [1, 'down', null],
      [2, 'up', 120],
    ]);
    await Incident.create({ monitor: monitor._id, user: monitor.user, cause: 'boom' });

    const res = await request(app).get(`/api/monitors/${monitor.id}/stats`).set(authHeader(token));

    expect(res.status).toBe(200);
    expect(res.body.data.stats).toMatchObject({
      checks24h: 2,
      checks7d: 2,
      avgResponseTimeMs24h: 120,
      openIncident: expect.objectContaining({ cause: 'boom' }),
    });
    expect(res.body.data.stats).toHaveProperty('uptime24h');
    expect(res.body.data.stats).toHaveProperty('uptime7d');
  });
});

describe('GET /api/dashboard/summary', () => {
  it('counts monitors by state and lists them with uptime fields', async () => {
    const { token } = await registerUser();
    const up = await monitorWithChecks(token, [[1, 'up', 100]]);
    const down = await monitorWithChecks(token, [[1, 'down', null]]);
    const paused = await monitorWithChecks(token, []);
    await monitorWithChecks(token, []); // active, never checked -> pending
    await Monitor.updateOne({ _id: up._id }, { lastStatus: 'up' });
    await Monitor.updateOne({ _id: down._id }, { lastStatus: 'down' });
    await Monitor.updateOne({ _id: paused._id }, { isActive: false });
    await Incident.create({ monitor: down._id, user: down.user, cause: 'boom' });

    const res = await request(app).get('/api/dashboard/summary').set(authHeader(token));

    expect(res.status).toBe(200);
    expect(res.body.data.totals).toEqual({
      total: 4,
      up: 1,
      down: 1,
      paused: 1,
      pending: 1,
      openIncidents: 1,
    });
    expect(res.body.data.monitors).toHaveLength(4);
    expect(res.body.data.monitors[0]).toHaveProperty('id');
    expect(res.body.data.monitors[0]).toHaveProperty('uptime24h');
    expect(res.body.data.monitors[0]).toHaveProperty('uptime7d');
    expect(res.body.data.recentIncidents[0].monitor).toMatchObject({ name: 'API' });
  });

  it('only counts my own monitors and incidents', async () => {
    const owner = await registerUser();
    const stranger = await registerUser();
    await monitorWithChecks(owner.token, [[1, 'up', 100]]);

    const res = await request(app).get('/api/dashboard/summary').set(authHeader(stranger.token));

    expect(res.body.data.totals.total).toBe(0);
    expect(res.body.data.monitors).toEqual([]);
  });
});

describe('calculateUptimePercent', () => {
  it('is exported as a function', () => {
    expect(typeof calculateUptimePercent).toBe('function');
  });

  it('returns null when there are no checks', () => {
    expect(calculateUptimePercent({ up: 0, total: 0 })).toBeNull();
  });

  it('returns 100 when every check is up and 0 when every check is down', () => {
    expect(calculateUptimePercent({ up: 5, total: 5 })).toBe(100);
    expect(calculateUptimePercent({ up: 0, total: 5 })).toBe(0);
  });

  it.each([
    [2, 3, 66.67], // the example from the JSDoc
    [1, 3, 33.33], // rounds down
    [1, 32, 3.13], // 3.125 -> half rounds up
    [999, 1000, 99.9],
    [1439, 1440, 99.93], // one failed check in a day of 1-minute checks
  ])('rounds %i of %i up to %d', (up, total, expected) => {
    expect(calculateUptimePercent({ up, total })).toBe(expected);
  });

  describe('invalid input', () => {
    it.each([undefined, null, 42, 'up'])('throws a TypeError when counts is %p', (counts) => {
      expect(() => calculateUptimePercent(counts)).toThrow(TypeError);
    });

    it.each([
      [{ total: 3 }],
      [{ up: 1 }],
      [{ up: '1', total: 3 }],
      [{ up: 1, total: '3' }],
      [{ up: NaN, total: 3 }],
      [{ up: 1, total: Infinity }],
      [{ up: 1.5, total: 3 }],
    ])('throws a TypeError for non-integer counts %p', (counts) => {
      expect(() => calculateUptimePercent(counts)).toThrow(TypeError);
    });

    it.each([
      [{ up: -1, total: 3 }],
      [{ up: 0, total: -1 }],
      [{ up: 4, total: 3 }],
      [{ up: 1, total: 0 }], // validated before the "no checks" shortcut
    ])('throws a RangeError for out-of-range counts %p', (counts) => {
      expect(() => calculateUptimePercent(counts)).toThrow(RangeError);
    });
  });
});
