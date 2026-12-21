const Monitor = require('../src/models/Monitor');
const Check = require('../src/models/Check');
const Incident = require('../src/models/Incident');
const { app, request, registerUser, authHeader } = require('./helpers');

const validMonitor = {
  name: 'Public API',
  url: 'https://api.example.com/health',
  method: 'GET',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutMs: 5000,
};

async function createMonitor(token, overrides = {}) {
  const res = await request(app)
    .post('/api/monitors')
    .set(authHeader(token))
    .send({ ...validMonitor, ...overrides });
  expect(res.status).toBe(201);
  return res.body.data.monitor;
}

describe('monitor CRUD', () => {
  let token;
  beforeEach(async () => {
    ({ token } = await registerUser());
  });

  it('creates a monitor with defaults for omitted fields', async () => {
    const res = await request(app)
      .post('/api/monitors')
      .set(authHeader(token))
      .send({ name: 'Homepage', url: 'https://example.com' });

    expect(res.status).toBe(201);
    expect(res.body.data.monitor).toMatchObject({
      name: 'Homepage',
      url: 'https://example.com',
      method: 'GET',
      intervalMinutes: 5,
      expectedStatus: 200,
      timeoutMs: 10000,
      isActive: true,
      lastStatus: 'unknown',
      consecutiveFailures: 0,
    });
    expect(res.body.data.monitor.id).toEqual(expect.any(String));
  });

  it('lists only my monitors, newest first', async () => {
    await createMonitor(token, { name: 'First' });
    await createMonitor(token, { name: 'Second' });
    const other = await registerUser();
    await createMonitor(other.token, { name: 'Not mine' });

    const res = await request(app).get('/api/monitors').set(authHeader(token));

    expect(res.status).toBe(200);
    expect(res.body.data.monitors.map((m) => m.name)).toEqual(['Second', 'First']);
  });

  it('returns one monitor by id', async () => {
    const created = await createMonitor(token);
    const res = await request(app).get(`/api/monitors/${created.id}`).set(authHeader(token));

    expect(res.status).toBe(200);
    expect(res.body.data.monitor).toMatchObject({ id: created.id, name: validMonitor.name });
  });

  it('updates only the fields that were sent', async () => {
    const created = await createMonitor(token);
    const res = await request(app)
      .patch(`/api/monitors/${created.id}`)
      .set(authHeader(token))
      .send({ name: 'Renamed', intervalMinutes: 15 });

    expect(res.status).toBe(200);
    expect(res.body.data.monitor).toMatchObject({
      name: 'Renamed',
      intervalMinutes: 15,
      url: validMonitor.url,
    });
  });

  it('pauses and resumes a monitor, scheduling a fresh check on resume', async () => {
    const created = await createMonitor(token);
    await request(app)
      .patch(`/api/monitors/${created.id}`)
      .set(authHeader(token))
      .send({ isActive: false })
      .expect(200);

    const farFuture = new Date(Date.now() + 60 * 60 * 1000);
    await Monitor.updateOne({ _id: created.id }, { nextCheckAt: farFuture });

    const res = await request(app)
      .patch(`/api/monitors/${created.id}`)
      .set(authHeader(token))
      .send({ isActive: true });

    expect(res.body.data.monitor.isActive).toBe(true);
    expect(new Date(res.body.data.monitor.nextCheckAt).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('resets failure state when the URL changes', async () => {
    const created = await createMonitor(token);
    await Monitor.updateOne({ _id: created.id }, { consecutiveFailures: 2, lastStatus: 'down' });

    const res = await request(app)
      .patch(`/api/monitors/${created.id}`)
      .set(authHeader(token))
      .send({ url: 'https://new.example.com' });

    expect(res.body.data.monitor).toMatchObject({ consecutiveFailures: 0, lastStatus: 'unknown' });
  });

  it('deletes a monitor together with its checks and incidents', async () => {
    const created = await createMonitor(token);
    const monitor = await Monitor.findById(created.id);
    await Check.create({ monitor: monitor._id, status: 'down', error: 'boom' });
    await Incident.create({ monitor: monitor._id, user: monitor.user, cause: 'boom' });

    const res = await request(app).delete(`/api/monitors/${created.id}`).set(authHeader(token));

    expect(res.status).toBe(200);
    expect(await Monitor.countDocuments()).toBe(0);
    expect(await Check.countDocuments()).toBe(0);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('ignores attempts to set server-owned fields', async () => {
    const other = await registerUser();
    const res = await request(app)
      .post('/api/monitors')
      .set(authHeader(token))
      .send({ ...validMonitor, user: other.user.id, lastStatus: 'up', consecutiveFailures: 99 });

    expect(res.status).toBe(201);
    const stored = await Monitor.findById(res.body.data.monitor.id);
    expect(String(stored.user)).not.toBe(other.user.id);
    expect(stored.lastStatus).toBe('unknown');
    expect(stored.consecutiveFailures).toBe(0);
  });

  it('returns 404 for an id that does not exist or is malformed', async () => {
    const missing = await request(app)
      .get('/api/monitors/507f1f77bcf86cd799439011')
      .set(authHeader(token));
    const malformed = await request(app).get('/api/monitors/not-an-id').set(authHeader(token));

    expect(missing.status).toBe(404);
    expect(malformed.status).toBe(404);
  });

  it('returns 400 with field details for an invalid monitor', async () => {
    const res = await request(app)
      .post('/api/monitors')
      .set(authHeader(token))
      .send({ name: '', url: 'ftp://example.com', intervalMinutes: 7 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const fields = res.body.error.details.map((d) => d.field).sort();
    expect(fields).toEqual(['intervalMinutes', 'name', 'url']);
  });

  it('requires authentication for every monitor route', async () => {
    const routes = [
      ['get', '/api/monitors'],
      ['post', '/api/monitors'],
      ['get', '/api/monitors/507f1f77bcf86cd799439011'],
      ['patch', '/api/monitors/507f1f77bcf86cd799439011'],
      ['delete', '/api/monitors/507f1f77bcf86cd799439011'],
    ];
    for (const [method, url] of routes) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
    }
  });
});

describe('monitor ownership', () => {
  let alice;
  let bob;
  let alicesMonitor;

  beforeEach(async () => {
    alice = await registerUser({ name: 'Alice' });
    bob = await registerUser({ name: 'Bob' });
    alicesMonitor = await createMonitor(alice.token, { name: "Alice's API" });
  });

  it("does not let Bob read Alice's monitor", async () => {
    const res = await request(app)
      .get(`/api/monitors/${alicesMonitor.id}`)
      .set(authHeader(bob.token));

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it("does not let Bob update Alice's monitor", async () => {
    const res = await request(app)
      .patch(`/api/monitors/${alicesMonitor.id}`)
      .set(authHeader(bob.token))
      .send({ name: 'Hijacked' });

    expect(res.status).toBe(404);
    const stored = await Monitor.findById(alicesMonitor.id);
    expect(stored.name).toBe("Alice's API");
  });

  it("does not let Bob delete Alice's monitor", async () => {
    const res = await request(app)
      .delete(`/api/monitors/${alicesMonitor.id}`)
      .set(authHeader(bob.token));

    expect(res.status).toBe(404);
    expect(await Monitor.exists({ _id: alicesMonitor.id })).toBeTruthy();
  });

  it("does not show Alice's monitor in Bob's list", async () => {
    const res = await request(app).get('/api/monitors').set(authHeader(bob.token));

    expect(res.body.data.monitors).toEqual([]);
  });
});
