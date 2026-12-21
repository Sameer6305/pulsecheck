/**
 * Regression tests: an open incident must not outlive the monitoring it came from.
 * Pausing a monitor, or pointing it at a different URL, closes its open incident with a
 * timeline entry that says why, instead of leaving it open forever or letting a check on
 * the new URL "recover" it.
 */
jest.mock('../src/services/httpProbe');
const httpProbe = require('../src/services/httpProbe');
const checker = require('../src/services/checker.service');
const Monitor = require('../src/models/Monitor');
const Incident = require('../src/models/Incident');
const { app, request, registerUser, authHeader } = require('./helpers');
const { UP, DOWN } = require('./factories');

const OLD_URL = 'https://old.example.com/health';
const NEW_URL = 'https://new.example.com/health';

async function createMonitor(token) {
  const res = await request(app)
    .post('/api/monitors')
    .set(authHeader(token))
    .send({ name: 'Checkout API', url: OLD_URL, intervalMinutes: 1 });
  if (res.status !== 201) throw new Error(`createMonitor failed: ${res.status}`);
  return res.body.data.monitor;
}

async function checkTimes(monitorId, n) {
  let result;
  for (let i = 0; i < n; i += 1) {
    result = await checker.runCheck(await Monitor.findById(monitorId));
  }
  return result;
}

function patchMonitor(token, id, changes) {
  return request(app).patch(`/api/monitors/${id}`).set(authHeader(token)).send(changes);
}

describe('open incident when the monitor is paused or its URL changes', () => {
  let token;
  let monitor;
  let incident;

  beforeEach(async () => {
    ({ token } = await registerUser());
    monitor = await createMonitor(token);
    httpProbe.probe.mockResolvedValue(DOWN);
    ({ incident } = await checkTimes(monitor.id, 3));
    if (incident?.status !== 'open') throw new Error('setup: expected an open incident');
  });

  afterEach(() => jest.resetAllMocks());

  describe('pausing the monitor', () => {
    it('closes the open incident with a "paused" timeline entry', async () => {
      const res = await patchMonitor(token, monitor.id, { isActive: false });
      expect(res.status).toBe(200);

      const closed = await Incident.findById(incident._id);
      expect(closed.status).toBe('resolved');
      expect(closed.resolvedAt).toBeInstanceOf(Date);
      expect(closed.timeline.map((e) => e.type)).toEqual(['opened', 'resolved']);
      expect(closed.timeline[1].message).toBe(
        'Closed without recovery: monitoring was paused, so the outage can no longer be tracked',
      );
      // The duration is frozen at the pause instead of growing forever.
      expect(closed.durationMs).toBe(closed.resolvedAt.getTime() - closed.startedAt.getTime());
    });

    it('no longer reports an open incident on the dashboard', async () => {
      await patchMonitor(token, monitor.id, { isActive: false }).expect(200);

      const res = await request(app).get('/api/dashboard/summary').set(authHeader(token));

      expect(res.status).toBe(200);
      expect(res.body.data.totals).toMatchObject({ down: 0, paused: 1, openIncidents: 0 });
    });

    it('needs three fresh failures after resuming before opening a new incident', async () => {
      await patchMonitor(token, monitor.id, { isActive: false }).expect(200);
      const res = await patchMonitor(token, monitor.id, { isActive: true });
      expect(res.body.data.monitor.consecutiveFailures).toBe(0);

      await checkTimes(monitor.id, 2);
      expect(await Incident.countDocuments({ status: 'open' })).toBe(0);

      const { incident: reopened } = await checkTimes(monitor.id, 1);
      expect(reopened.status).toBe('open');
      expect(String(reopened._id)).not.toBe(String(incident._id));
    });
  });

  describe('changing the monitor URL', () => {
    it('closes the old URL incident with a timeline entry naming both URLs', async () => {
      const res = await patchMonitor(token, monitor.id, { url: NEW_URL });
      expect(res.status).toBe(200);
      expect(res.body.data.monitor).toMatchObject({
        consecutiveFailures: 0,
        lastStatus: 'unknown',
      });

      const closed = await Incident.findById(incident._id);
      expect(closed.status).toBe('resolved');
      expect(closed.timeline.map((e) => e.type)).toEqual(['opened', 'resolved']);
      expect(closed.timeline[1].message).toBe(
        `Closed without recovery: monitor URL changed from ${OLD_URL} to ${NEW_URL}, so later checks no longer apply to this incident`,
      );
    });

    it('does not let the first successful check on the new URL "recover" the old incident', async () => {
      await patchMonitor(token, monitor.id, { url: NEW_URL }).expect(200);
      httpProbe.probe.mockResolvedValue(UP);

      const { incident: resolvedByCheck } = await checkTimes(monitor.id, 1);

      expect(resolvedByCheck).toBeNull();
      const closed = await Incident.findById(incident._id);
      expect(closed.timeline.map((e) => e.message)).not.toContainEqual(
        expect.stringMatching(/^Recovered/),
      );
    });

    it('keeps the timeline message within its length limit for very long URLs', async () => {
      const longUrl = `https://new.example.com/${'a'.repeat(1500)}`;
      await patchMonitor(token, monitor.id, { url: longUrl }).expect(200);

      const closed = await Incident.findById(incident._id);
      expect(closed.status).toBe('resolved');
      expect(closed.timeline[1].message.length).toBeLessThanOrEqual(1000);
      // The incident must still save, e.g. when someone adds a note to it later.
      await expect(closed.validate()).resolves.toBeUndefined();
    });

    it('leaves the incident open when an edit re-sends the same URL', async () => {
      // The edit form sends every field, so an unchanged URL arrives alongside a rename.
      const res = await patchMonitor(token, monitor.id, { name: 'Renamed', url: OLD_URL });
      expect(res.status).toBe(200);
      expect(res.body.data.monitor).toMatchObject({ consecutiveFailures: 3, lastStatus: 'down' });

      const stillOpen = await Incident.findById(incident._id);
      expect(stillOpen.status).toBe('open');
      expect(stillOpen.timeline.map((e) => e.type)).toEqual(['opened']);
    });
  });
});
