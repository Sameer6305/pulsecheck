# Code0 Task 5 – Debugging a bug found during testing

- **Date:** 2026-12-21
- **Tool:** Code0 (CodeZero extension v2.3.5) in Kiro. Code0 wrote a plan, which was approved in
  the Code0 panel, then ran it as two tasks.
- **Files changed by Code0:** `server/src/services/incident.service.js`,
  `server/src/services/monitor.service.js`, new `server/tests/incident.lifecycle.test.js`.
  Code0 also wrote the task note `.code0/tasks/6b29114d18b0984e771508ad.md`.
- **Screenshot:** `docs/screenshots/code0-task5.png`

## How the bug was found

The bug turned up in Phase 7 end-to-end testing, while reviewing the dashboard screenshots.
A paused demo monitor made us ask what happens to a monitor's open incident when it is paused.
We reproduced it on the real running stack (Express API, MongoDB in Docker, local demo target):

1. Create a monitor; make it fail 3 checks in a row, and an incident opens.
2. Pause the monitor (`PATCH /api/monitors/:id { "isActive": false }`); the service recovers.
3. The incident stays `open` forever, with timeline `[opened]` only.
4. `GET /api/dashboard/summary` returns `down: 0, paused: 1, openIncidents: 1`.

## Prompt given to Code0

> Bug found during end-to-end testing of PulseCheck. Steps to reproduce: create a monitor, make
> it fail 3 checks in a row so an incident opens, then pause the monitor (PATCH
> /api/monitors/:id with { "isActive": false }). Expected: the incident should not stay "open"
> while nobody is monitoring. Actual: the incident stays open forever (paused monitors are never
> checked, so nothing resolves it), its "Ongoing for" duration keeps growing, and GET
> /api/dashboard/summary reports down: 0, paused: 1, openIncidents: 1. A related case: changing a
> monitor's URL resets consecutiveFailures and lastStatus but leaves the old URL's incident open,
> and the next successful check on the new URL "resolves" it with a misleading "Recovered"
> message. Find the root cause with file and line references (start with
> server/src/services/monitor.service.js, server/src/services/incident.service.js and
> server/src/jobs/scheduler.js), explain the possible fixes and pick one, implement it in the
> service layer with a clear timeline event, and add regression tests in the server test suite
> for both cases. Then run npm test and npm run lint in server/ and npx prettier --check . at the
> repo root, and show the final code.

## Code0's reply (condensed)

The full reply was long: tool logs, the plan shown twice, inline diffs that pasted one token per
line, and a final summary. Below, the plan and the summary are kept in Code0's words; tool steps
are condensed to notes.

### 1. Investigation and plan (before any code was changed)

_(read the three services, the Incident model, the checker, scheduler, stats service, client edit
page, timeline component and the existing tests)_

> **Root cause**
>
> - `server/src/services/incident.service.js:51-74`: the only way an incident ever leaves `open`
>   is `resolveIncident`, and it is only called from `handleCheckResult` (line 71) on an up check.
>   Closing an incident is purely check-driven.
> - `server/src/jobs/scheduler.js:24`: the scheduler only selects `isActive: true` monitors, so a
>   paused monitor never gets another check, so `resolveIncident` is never reached.
> - `server/src/services/monitor.service.js:27-46`: `updateMonitor` handles the resume edge
>   (line 34) and the URL change (lines 39-42: resets consecutiveFailures/lastStatus) but never
>   touches the monitor's open incident on pause or URL change. It also treats `'url' in changes`
>   as a URL change even when the value is identical — and the edit form
>   (`client/src/pages/MonitorFormPage.jsx:26`) sends every field, so today any edit (e.g. a
>   rename) resets the failure state.
> - Symptoms: `Incident.durationMs` (`server/src/models/Incident.js:55-58`) uses "now" while
>   `resolvedAt` is null, so "Ongoing for" grows forever; `getDashboardSummary`
>   (`server/src/services/stats.service.js:142,152`) counts every open incident but buckets the
>   monitor as paused before down, giving `down: 0, paused: 1, openIncidents: 1`.
>
> **Possible fixes**
>
> 1. **Close the open incident in the service layer when the monitor is paused or its URL
>    actually changes**, with a timeline entry saying why. _(chosen)_
> 2. Keep the incident open but add a "suspended" state: schema, client and resume-rule changes;
>    much larger for little gain.
> 3. Refuse to pause / change the URL while an incident is open (409): blocks exactly what a
>    user does during an outage.
> 4. Patch the read side only (filter paused monitors out of openIncidents, cap duration): hides
>    the dashboard symptom, but the incident stays open and the misleading "Recovered" remains.

Code0 submitted the plan to its panel; it was approved there and run as two tasks ("Close open
incident on pause or real URL change", "Regression tests for pause and URL change").

### 2. Implementation, test and verification notes

_(edited `incident.service.js` and `monitor.service.js`; ran the existing suite; wrote
`incident.lifecycle.test.js`; ran the suite, 184 passed)_

> All 184 pass. To prove the new tests actually catch the bug, I'll temporarily switch off the
> incident-closing calls and re-run, then put them back. _(ran)_ With the fix switched off, 6 of
> the 7 new tests fail. The seventh, the "same URL re-sent" test, is a guard that should pass
> either way.

_(re-wrapped one long test line and shortened two long comments; ran tests, lint and prettier
again)_

### 3. Final summary

> Pausing a monitor or changing its URL now closes that monitor's open incident, with a timeline
> entry saying why. Tests and lint pass. `npx prettier --check .` still fails, but only on two
> files I didn't touch (`scripts/record-demo.js`, `scripts/render-test-results.js`; both were
> already uncommitted in the working tree before this work). Every file I changed or added
> passes.
>
> **What changed beyond the two reported cases**
>
> - **Same URL re-sent:** the code now compares the old and new URL, so a rename from the edit
>   form no longer resets the failure count (and does not close the incident).
> - **Long URLs (added during the work, not in the plan):** URLs can be 2048 characters but a
>   timeline message is capped at 1000 (`Incident.js:17`). Quoting two long URLs would have made
>   the incident fail validation the next time someone acknowledged it or added a note, so each
>   URL in the message is cut to 300 characters. One test covers this.
> - **Resume:** resuming a monitor resets its failure count, so a monitor paused mid-outage needs
>   3 fresh failures to open a new incident.
>
> **Still open:** "Check now" still works on a paused monitor (`monitor.controller.js:32`), so 3
> manual failed checks can open an incident on it; a check already running when the URL changes
> can still record a result for the old URL.

### Final code (identical to the files on disk)

`server/src/services/incident.service.js` (new helper; `resolveIncident` rebuilt on it; also
exported):

```js
/**
 * Closes the monitor's open incident, if it has one, logging `message` as the reason.
 * Returns null when there was no open incident, which is the normal case for a healthy monitor.
 */
function closeOpenIncident(monitor, message, at = new Date()) {
  return Incident.findOneAndUpdate(
    { monitor: monitor._id, status: 'open' },
    {
      $set: { status: 'resolved', resolvedAt: at },
      $push: { timeline: { type: 'resolved', message, at } },
    },
    { returnDocument: 'after' },
  );
}

function resolveIncident(monitor, check) {
  return closeOpenIncident(
    monitor,
    `Recovered: HTTP ${check.statusCode} in ${check.responseTimeMs} ms`,
    check.checkedAt,
  );
}
```

`server/src/services/monitor.service.js`:

```js
// URLs may be 2048 chars but a timeline message is capped at 1000: quote at most this much of each.
const MAX_URL_IN_MESSAGE = 300;
const shorten = (url) =>
  url.length > MAX_URL_IN_MESSAGE ? `${url.slice(0, MAX_URL_IN_MESSAGE - 1)}…` : url;

async function updateMonitor(userId, monitorId, changes) {
  const monitor = await getOwnedMonitor(userId, monitorId);
  const wasActive = monitor.isActive;
  const oldUrl = monitor.url;

  monitor.set(changes);

  const resumed = !wasActive && monitor.isActive;
  const paused = wasActive && !monitor.isActive;
  // Compare values: the edit form re-sends every field, so an unchanged URL is not a change.
  const urlChanged = monitor.url !== oldUrl;

  // Resuming, or changing the URL or interval, gets a fresh check at the next tick.
  if (resumed || urlChanged || 'intervalMinutes' in changes) {
    monitor.nextCheckAt = new Date();
  }
  // Failures from before a pause, or from a different URL, say nothing about now.
  if (resumed || urlChanged) monitor.consecutiveFailures = 0;
  if (urlChanged) monitor.lastStatus = 'unknown';

  await monitor.save();

  // No check will ever settle an open incident once nobody is watching the URL it was about,
  // so close it now (only after the save succeeded) and say why on its timeline.
  if (urlChanged) {
    await incidentService.closeOpenIncident(
      monitor,
      `Closed without recovery: monitor URL changed from ${shorten(oldUrl)} to ${shorten(monitor.url)}, so later checks no longer apply to this incident`,
    );
  } else if (paused) {
    await incidentService.closeOpenIncident(
      monitor,
      'Closed without recovery: monitoring was paused, so the outage can no longer be tracked',
    );
  }

  return monitor;
}
```

`server/tests/incident.lifecycle.test.js`:

```js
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
```

## Verification against the real code

| #   | Code0's claim                                                                      | How it was checked                                                                                    | Result                                                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Closing is purely check-driven (`incident.service.js:51-74`, called from line 71)  | Read the original file at the pre-fix commit                                                          | ✅                                                                                                                                                                                                                                                                                        |
| 2   | Paused monitors are never scheduled (`scheduler.js:24`)                            | `grep`                                                                                                | ✅ `Monitor.find({ isActive: true, nextCheckAt: … })`                                                                                                                                                                                                                                     |
| 3   | `updateMonitor` never touched incidents; `'url' in changes` counted unchanged URLs | Read the original `monitor.service.js:27-46`                                                          | ✅                                                                                                                                                                                                                                                                                        |
| 4   | The edit form sends every field, including an unchanged URL                        | `client/src/pages/MonitorFormPage.jsx:26` passes the whole form to `updateMonitor`                    | ✅ So before this fix, renaming a monitor also reset its failure count, a second real bug that Code0 found                                                                                                                                                                                |
| 5   | Full suite: 184 pass (177 + 7 new)                                                 | `npm --prefix server test`                                                                            | ✅ 184 passed, 9 suites                                                                                                                                                                                                                                                                   |
| 6   | Lint clean                                                                         | `npm --prefix server run lint`                                                                        | ✅                                                                                                                                                                                                                                                                                        |
| 7   | Prettier fails only on two `scripts/` files Code0 didn't touch                     | `npx prettier --check .` and a check of Code0's three files on their own                              | ✅ Correct: those were unfinished Phase 7 scripts. Code0's files pass. The scripts were formatted afterwards                                                                                                                                                                              |
| 8   | With the fix switched off, 6 of 7 new tests fail                                   | Replaced both `closeOpenIncident` calls with a no-op, ran the file, then restored it (byte-identical) | ✅ 6 failed, 1 passed (the "same URL" guard)                                                                                                                                                                                                                                              |
| 9   | No circular import introduced                                                      | `incident.service.js` requires only models and utils                                                  | ✅                                                                                                                                                                                                                                                                                        |
| 10  | **The original bug is gone on the real stack**                                     | Re-ran the reproduction against the live API and MongoDB with the demo target                         | ✅ Pause: incident `resolved`, "Closed without recovery: monitoring was paused…", dashboard `openIncidents: 0`. URL change: closed naming both URLs; the next good check on the new URL returns `incident: null`. Edit re-sending the same URL: incident stays `open`, failures kept at 3 |

## Review and changes made after Code0

- **Code review:**
  - The fix sits in the service layer and reuses one atomic `findOneAndUpdate`, so the "one open
    incident per monitor" index and the existing recovery path are untouched.
  - The incident is closed only after the monitor save succeeds.
  - Code0 caught two extra real problems: renames resetting failure state, and long URLs that
    would have broken later saves. It added tests for both.
- **Changes made to Code0's code:** none.
- **Observations, not changed:**
  - "Closed without recovery" uses the existing `resolved` timeline type, so the UI shows the same
    green marker as a real recovery. The message wording makes the difference clear.
  - If the database failed between the monitor save and the incident close, the incident would
    stay open. This is unlikely and recoverable.
- **Follow-ups Code0 listed:** "Check now" on a paused monitor; a check in flight during a URL
  change. These are triaged with the rest of Phase 7.
