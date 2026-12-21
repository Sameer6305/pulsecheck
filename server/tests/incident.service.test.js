/**
 * Incident open/resolve logic, driven through the real checker with HTTP mocked out.
 */
jest.mock('../src/services/httpProbe');
const httpProbe = require('../src/services/httpProbe');
const checker = require('../src/services/checker.service');
const Monitor = require('../src/models/Monitor');
const Check = require('../src/models/Check');
const Incident = require('../src/models/Incident');
const { makeUser, makeMonitor, UP, DOWN } = require('./factories');

async function checkTimes(monitor, n) {
  for (let i = 0; i < n; i += 1) {
    await checker.runCheck(await Monitor.findById(monitor._id));
  }
}

describe('checker + incident lifecycle', () => {
  let monitor;

  beforeEach(async () => {
    const user = await makeUser();
    monitor = await makeMonitor(user);
  });

  afterEach(() => jest.resetAllMocks());

  it('records an up check and resets the failure count', async () => {
    await Monitor.updateOne({ _id: monitor._id }, { consecutiveFailures: 2 });
    httpProbe.probe.mockResolvedValue(UP);

    const {
      check,
      monitor: updated,
      incident,
    } = await checker.runCheck(await Monitor.findById(monitor._id));

    expect(check).toMatchObject({
      status: 'up',
      statusCode: 200,
      responseTimeMs: 120,
      error: null,
    });
    expect(updated).toMatchObject({ lastStatus: 'up', consecutiveFailures: 0 });
    expect(updated.nextCheckAt.getTime()).toBe(check.checkedAt.getTime() + 60 * 1000);
    expect(incident).toBeNull();
  });

  it('counts an unexpected status code as down, with a clear message', async () => {
    httpProbe.probe.mockResolvedValue({ statusCode: 500, responseTimeMs: 80, error: null });

    const { check } = await checker.runCheck(monitor);

    expect(check.status).toBe('down');
    expect(check.error).toBe('Expected HTTP 200, got 500');
  });

  it('does not open an incident after only two failures', async () => {
    httpProbe.probe.mockResolvedValue(DOWN);

    await checkTimes(monitor, 2);

    expect(await Incident.countDocuments()).toBe(0);
    expect((await Monitor.findById(monitor._id)).consecutiveFailures).toBe(2);
  });

  it('opens exactly one incident on the third consecutive failure', async () => {
    httpProbe.probe.mockResolvedValue(DOWN);

    await checkTimes(monitor, 3);

    const incidents = await Incident.find();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({ status: 'open', cause: 'Connection refused' });
    expect(incidents[0].timeline.map((e) => e.type)).toEqual(['opened']);

    // The outage started at the FIRST failed check, not when the incident was opened.
    const firstFailure = await Check.findOne().sort({ checkedAt: 1 });
    expect(incidents[0].startedAt.getTime()).toBe(firstFailure.checkedAt.getTime());
  });

  it('keeps a single open incident while the monitor stays down', async () => {
    httpProbe.probe.mockResolvedValue(DOWN);

    await checkTimes(monitor, 6);

    expect(await Incident.countDocuments()).toBe(1);
  });

  it('resolves the open incident on the first successful check', async () => {
    httpProbe.probe.mockResolvedValue(DOWN);
    await checkTimes(monitor, 3);
    httpProbe.probe.mockResolvedValue(UP);

    const { incident } = await checker.runCheck(await Monitor.findById(monitor._id));

    expect(incident).toMatchObject({ status: 'resolved' });
    expect(incident.resolvedAt).toBeInstanceOf(Date);
    expect(incident.timeline.map((e) => e.type)).toEqual(['opened', 'resolved']);
    expect(incident.timeline[1].message).toBe('Recovered: HTTP 200 in 120 ms');
    expect(incident.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('opens a new incident if the monitor goes down again after recovering', async () => {
    httpProbe.probe.mockResolvedValue(DOWN);
    await checkTimes(monitor, 3);
    httpProbe.probe.mockResolvedValue(UP);
    await checkTimes(monitor, 1);
    httpProbe.probe.mockResolvedValue(DOWN);
    await checkTimes(monitor, 3);

    expect(await Incident.countDocuments()).toBe(2);
    expect(await Incident.countDocuments({ status: 'open' })).toBe(1);
  });

  it('a success that interrupts the streak starts the count again', async () => {
    httpProbe.probe.mockResolvedValue(DOWN);
    await checkTimes(monitor, 2);
    httpProbe.probe.mockResolvedValue(UP);
    await checkTimes(monitor, 1);
    httpProbe.probe.mockResolvedValue(DOWN);
    await checkTimes(monitor, 2);

    expect(await Incident.countDocuments()).toBe(0);
  });

  it('refuses a second check of the same monitor while one is running', async () => {
    let finish;
    httpProbe.probe.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(UP);
      }),
    );

    const first = checker.runCheck(monitor);
    await expect(checker.runCheck(monitor)).rejects.toMatchObject({ statusCode: 409 });
    finish();
    await first;
  });

  it('handles a monitor deleted while its check was running', async () => {
    httpProbe.probe.mockImplementation(async () => {
      await Monitor.deleteOne({ _id: monitor._id });
      return DOWN;
    });

    const result = await checker.runCheck(monitor);

    expect(result.monitor).toBeNull();
    expect(result.incident).toBeNull();
  });

  it('the database itself refuses a second open incident for one monitor', async () => {
    await Incident.create({ monitor: monitor._id, user: monitor.user, status: 'open' });

    await expect(
      Incident.create({ monitor: monitor._id, user: monitor.user, status: 'open' }),
    ).rejects.toMatchObject({ code: 11000 });
    // ...while any number of resolved ones is fine.
    await Incident.create({ monitor: monitor._id, user: monitor.user, status: 'resolved' });
    await Incident.create({ monitor: monitor._id, user: monitor.user, status: 'resolved' });
  });
});

describe('Check model', () => {
  it('has a TTL index that expires checks after 7 days', async () => {
    const indexes = await Check.collection.indexes();
    const ttl = indexes.find((index) => index.expireAfterSeconds !== undefined);

    expect(ttl.key).toEqual({ checkedAt: 1 });
    expect(ttl.expireAfterSeconds).toBe(7 * 24 * 60 * 60);
  });
});
