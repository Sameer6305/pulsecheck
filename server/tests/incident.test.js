/** Incident and "Check now" HTTP routes, including ownership. */
jest.mock('../src/services/httpProbe');
const httpProbe = require('../src/services/httpProbe');
const Monitor = require('../src/models/Monitor');
const Incident = require('../src/models/Incident');
const { app, request, registerUser, authHeader } = require('./helpers');
const { UP, DOWN } = require('./factories');

async function setup() {
  const owner = await registerUser({ name: 'Owner' });
  const res = await request(app)
    .post('/api/monitors')
    .set(authHeader(owner.token))
    .send({ name: 'API', url: 'https://api.example.com' });
  const monitor = await Monitor.findById(res.body.data.monitor.id);
  const openIncident = await Incident.create({
    monitor: monitor._id,
    user: monitor.user,
    cause: 'Connection refused',
    timeline: [{ type: 'opened', message: 'Opened' }],
  });
  const resolvedIncident = await Incident.create({
    monitor: monitor._id,
    user: monitor.user,
    status: 'resolved',
    startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    resolvedAt: new Date(Date.now() - 60 * 60 * 1000),
  });
  return { owner, monitor, openIncident, resolvedIncident };
}

afterEach(() => jest.resetAllMocks());

describe('POST /api/monitors/:id/check', () => {
  it('runs a check immediately and returns the result', async () => {
    const { owner, monitor } = await setup();
    httpProbe.probe.mockResolvedValue(UP);

    const res = await request(app)
      .post(`/api/monitors/${monitor.id}/check`)
      .set(authHeader(owner.token));

    expect(res.status).toBe(200);
    expect(res.body.data.check).toMatchObject({ status: 'up', statusCode: 200 });
    expect(res.body.data.monitor).toMatchObject({ lastStatus: 'up', consecutiveFailures: 0 });
  });

  it('returns the incident when the check resolves one', async () => {
    const { owner, monitor } = await setup();
    httpProbe.probe.mockResolvedValue(UP);

    const res = await request(app)
      .post(`/api/monitors/${monitor.id}/check`)
      .set(authHeader(owner.token));

    expect(res.body.data.incident).toMatchObject({ status: 'resolved' });
  });

  it("does not let another user check someone else's monitor", async () => {
    const { monitor } = await setup();
    const stranger = await registerUser();
    httpProbe.probe.mockResolvedValue(DOWN);

    const res = await request(app)
      .post(`/api/monitors/${monitor.id}/check`)
      .set(authHeader(stranger.token));

    expect(res.status).toBe(404);
    expect(httpProbe.probe).not.toHaveBeenCalled();
  });
});

describe('GET /api/incidents', () => {
  it('lists my incidents, newest first, with the monitor name', async () => {
    const { owner } = await setup();

    const res = await request(app).get('/api/incidents').set(authHeader(owner.token));

    expect(res.status).toBe(200);
    expect(res.body.data.incidents.map((i) => i.status)).toEqual(['open', 'resolved']);
    expect(res.body.data.incidents[0].monitor).toMatchObject({ name: 'API' });
    expect(res.body.data.incidents[0].durationMs).toEqual(expect.any(Number));
  });

  it.each(['open', 'resolved'])('filters by status=%s', async (status) => {
    const { owner } = await setup();

    const res = await request(app)
      .get(`/api/incidents?status=${status}`)
      .set(authHeader(owner.token));

    expect(res.body.data.incidents).toHaveLength(1);
    expect(res.body.data.incidents[0].status).toBe(status);
  });

  it('rejects an unknown status filter', async () => {
    const { owner } = await setup();

    const res = await request(app).get('/api/incidents?status=broken').set(authHeader(owner.token));

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('status');
  });

  it("never shows another user's incidents", async () => {
    await setup();
    const stranger = await registerUser();

    const res = await request(app).get('/api/incidents').set(authHeader(stranger.token));

    expect(res.body.data.incidents).toEqual([]);
  });
});

describe('incident detail, acknowledge and notes', () => {
  it('returns one incident with its timeline', async () => {
    const { owner, openIncident } = await setup();

    const res = await request(app)
      .get(`/api/incidents/${openIncident.id}`)
      .set(authHeader(owner.token));

    expect(res.status).toBe(200);
    expect(res.body.data.incident).toMatchObject({ id: openIncident.id, status: 'open' });
    expect(res.body.data.incident.timeline).toHaveLength(1);
  });

  it('acknowledges an open incident once', async () => {
    const { owner, openIncident } = await setup();
    const url = `/api/incidents/${openIncident.id}/acknowledge`;

    const first = await request(app).post(url).set(authHeader(owner.token));
    const second = await request(app).post(url).set(authHeader(owner.token));

    expect(first.status).toBe(200);
    expect(first.body.data.incident.acknowledgedAt).toEqual(expect.any(String));
    expect(first.body.data.incident.timeline.map((e) => e.type)).toEqual([
      'opened',
      'acknowledged',
    ]);
    expect(first.body.data.incident.timeline[1].message).toBe('Acknowledged by Owner');
    expect(second.status).toBe(409);
  });

  it('cannot acknowledge a resolved incident', async () => {
    const { owner, resolvedIncident } = await setup();

    const res = await request(app)
      .post(`/api/incidents/${resolvedIncident.id}/acknowledge`)
      .set(authHeader(owner.token));

    expect(res.status).toBe(409);
  });

  it('adds a note with the author and logs it in the timeline', async () => {
    const { owner, openIncident } = await setup();

    const res = await request(app)
      .post(`/api/incidents/${openIncident.id}/notes`)
      .set(authHeader(owner.token))
      .send({ text: '  Restarted the API pod  ' });

    expect(res.status).toBe(201);
    expect(res.body.data.incident.notes).toEqual([
      {
        id: expect.any(String),
        text: 'Restarted the API pod',
        author: 'Owner',
        createdAt: expect.any(String),
      },
    ]);
    expect(res.body.data.incident.timeline.at(-1)).toMatchObject({ type: 'note' });
  });

  it('rejects an empty note', async () => {
    const { owner, openIncident } = await setup();

    const res = await request(app)
      .post(`/api/incidents/${openIncident.id}/notes`)
      .set(authHeader(owner.token))
      .send({ text: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.error.details[0]).toEqual({ field: 'text', message: 'Note text is required' });
  });

  it("does not let another user read, acknowledge or annotate someone else's incident", async () => {
    const { openIncident } = await setup();
    const stranger = await registerUser();
    const auth = authHeader(stranger.token);

    const read = await request(app).get(`/api/incidents/${openIncident.id}`).set(auth);
    const ack = await request(app).post(`/api/incidents/${openIncident.id}/acknowledge`).set(auth);
    const note = await request(app)
      .post(`/api/incidents/${openIncident.id}/notes`)
      .set(auth)
      .send({ text: 'hi' });

    expect([read.status, ack.status, note.status]).toEqual([404, 404, 404]);
    const stored = await Incident.findById(openIncident.id);
    expect(stored.acknowledgedAt).toBeNull();
    expect(stored.notes).toHaveLength(0);
  });
});
