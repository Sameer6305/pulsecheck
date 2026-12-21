jest.mock('../src/services/httpProbe');
const httpProbe = require('../src/services/httpProbe');
const { runDueChecks } = require('../src/jobs/scheduler');
const Monitor = require('../src/models/Monitor');
const Check = require('../src/models/Check');
const { makeUser, makeMonitor, UP } = require('./factories');

describe('scheduler.runDueChecks', () => {
  let user;

  beforeEach(async () => {
    user = await makeUser();
    httpProbe.probe.mockResolvedValue(UP);
  });

  afterEach(() => jest.resetAllMocks());

  it('checks active monitors that are due, and skips paused or not-yet-due ones', async () => {
    const past = new Date(Date.now() - 1000);
    const future = new Date(Date.now() + 10 * 60 * 1000);
    const due = await makeMonitor(user, { name: 'due', nextCheckAt: past });
    await makeMonitor(user, { name: 'paused', isActive: false, nextCheckAt: past });
    await makeMonitor(user, { name: 'later', nextCheckAt: future });

    const result = await runDueChecks();

    expect(result).toEqual({ skipped: false, checked: 1 });
    const checks = await Check.find();
    expect(checks).toHaveLength(1);
    expect(String(checks[0].monitor)).toBe(String(due._id));
  });

  it('moves nextCheckAt forward by the monitor interval', async () => {
    const monitor = await makeMonitor(user, {
      intervalMinutes: 15,
      nextCheckAt: new Date(Date.now() - 1000),
    });

    await runDueChecks();

    const updated = await Monitor.findById(monitor._id);
    const expected = updated.lastCheckedAt.getTime() + 15 * 60 * 1000;
    expect(updated.nextCheckAt.getTime()).toBe(expected);

    // Not due any more: a second tick right away does nothing.
    expect(await runDueChecks()).toEqual({ skipped: false, checked: 0 });
  });

  it('skips a tick while the previous one is still running', async () => {
    await makeMonitor(user, { nextCheckAt: new Date(Date.now() - 1000) });
    let finish;
    httpProbe.probe.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(UP);
      }),
    );

    const first = runDueChecks();
    // Let the first tick reach the probe before starting the second.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const second = await runDueChecks();
    finish();
    await first;

    expect(second).toEqual({ skipped: true, checked: 0 });
  });

  it('keeps checking other monitors when one check fails unexpectedly', async () => {
    const past = new Date(Date.now() - 1000);
    await makeMonitor(user, { name: 'a', nextCheckAt: past });
    await makeMonitor(user, { name: 'b', nextCheckAt: past });
    httpProbe.probe.mockRejectedValueOnce(new Error('unexpected bug')).mockResolvedValue(UP);

    await runDueChecks();

    expect(await Check.countDocuments()).toBe(1);
  });
});
