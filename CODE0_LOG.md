# AI Development Experience – Code0

This log records how [Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0)
(Frigga Cloud's AI engineering context tool, installed as the **CodeZero** extension) was used
while building PulseCheck. Each entry links to the full Code0 conversation in
[`docs/code0/`](docs/code0/) and a screenshot in [`docs/screenshots/`](docs/screenshots/).

**How verification was done:** every claim Code0 made was checked against the code and by
running the tests, with Claude Code (the terminal coding assistant used for the rest of the
build) running the checks. Each `docs/code0/taskN-*.md` file has a verification table with the
exact command behind each check, so any of them can be re-run.

| #   | Task                                                                               | Status |
| --- | ---------------------------------------------------------------------------------- | ------ |
| 1   | Explain the codebase structure                                                     | Done   |
| 2   | Uptime % calculation helper (`server/src/services/stats.service.js`)               | Done   |
| 3   | Incident acknowledge and notes UI (`client/src/components/IncidentActions.jsx`)    | Done   |
| 4   | Tests for the monitor validation rules (`server/tests/monitor.validation.test.js`) | Done   |
| 5   | Debug or refactor an issue found during testing                                    | Done   |

---

## Entry 1 – Explain the codebase structure

- **Task:** Get an independent explanation of the whole finished codebase: every folder and
  important file, four end-to-end flows with file:line references, and its main risks. Then
  compare it with the project's own `ARCHITECTURE.md`. This was done last on purpose, so the
  explanation covers the finished code.
- **Prompt given to Code0:** "Explain the structure of this repository (PulseCheck, a MERN uptime
  and incident monitor) from the source code only. Do not read ARCHITECTURE.md, README.md,
  CODE0_LOG.md or anything under docs/; I will compare your explanation against them. Cover
  server/src, server/tests, client/src and scripts: for each folder and each important file, say
  what it does and which files it depends on. Then trace these flows end to end, citing a file
  path and line number for every claim: (1) POST /api/auth/login through the rate limiter,
  validator, validate middleware, controller, service, model and error handler; (2) creating a
  monitor and how ownership is enforced; (3) the background checker: scheduler tick, httpProbe,
  checker.service, how an incident opens after 3 consecutive failures and how it resolves or is
  closed; (4) how the React client attaches the JWT and handles a 401. Finish with up to five
  risks or weaknesses you see."
  ([full explanation](docs/code0/task1-codebase-explanation.md))
- **How it helped:**
  - Code0 read the source directly. The repo wasn't in its index, so it printed the files with
    line numbers.
  - It produced a file-by-file map with dependencies and traced all four flows with about 130
    file:line references.
  - It went past the documentation in five places:
    - the SSRF guard could be bypassed through a redirect
    - per-process guarantees break with two API replicas
    - skipped scheduler ticks were silent
    - sessions can't be revoked
    - paused-monitor and delete-race edge cases
  - It also caught a stale code comment.
- **What I verified independently:**
  - A script checked all 132 citations against the code Code0 read: 131 matched exactly, and one
    was a line off (the stale comment is at `format.js:40`, not `:41`).
  - The redirect bypass was confirmed with a real local server redirecting to
    `169.254.169.254`.
  - Each risk was checked against the code; all five are accurate.
  - Compared with `ARCHITECTURE.md`: no contradictions on structure or flows, and Code0 added the
    five weaknesses the document lacked.
- **Final outcome:**
  - Code0's explanation is kept as a second, independently derived walkthrough of the codebase.
  - Three of its findings were fixed right away: every redirect hop is now checked against the
    block list (with a real-HTTP test), skipped ticks are logged, and two misleading comments
    were corrected.
  - The rest were added to the known limitations in the README and `ARCHITECTURE.md`.

---

## Entry 2 – Uptime % calculation helper

- **Task:** Implement `calculateUptimePercent({ up, total })` in
  `server/src/services/stats.service.js`. It turns 24h/7d check counts into the uptime
  percentage shown on the dashboard and monitor pages, returning `null` when there are no checks.
  Then replace the placeholder tests in `server/tests/stats.test.js`.
- **Prompt given to Code0:** "In server/src/services/stats.service.js, implement
  calculateUptimePercent(counts) exactly as its JSDoc describes: input { up, total }, return the
  percentage 0-100 rounded to 2 decimals, return null when total is 0. Decide and document what
  happens with invalid input (negative numbers, up > total, non-numbers). Then in
  server/tests/stats.test.js replace the three test.todo entries in the "calculateUptimePercent"
  block with real Jest tests, and add tests for your invalid-input behaviour. Show the full final
  code for both changes and explain each decision."
  ([full conversation](docs/code0/task2-uptime-helper.md))
- **How it helped:**
  - Before editing, Code0 found that the helper's only caller is `toUptime`, which is fed by
    MongoDB `$sum` counts. It used that to choose to throw on invalid input instead of returning
    `null`, so an upstream bug can't hide behind a "no data" dash.
  - It used two error types: `TypeError` for wrong kinds of value, `RangeError` for impossible
    counts.
  - It chose integer-first rounding, `Math.round((up * 10000) / total) / 100`, to avoid
    floating-point half-rounding errors.
  - It wrote 22 new test cases (rounding examples, edge cases, invalid input) and ran the stats
    tests, the full suite, ESLint and Prettier itself.
  - It flagged a limitation without being asked: at 20,000+ checks a single failure rounds to 100%.
- **What I verified independently:**
  - The code on disk matches the reply, the only caller is `stats.service.js:79-80`, and the
    `TODO(code0)` note is gone.
  - Stats tests: 31 pass. Full server suite: 103 pass. ESLint and Prettier are clean.
  - All five rounding examples return the values Code0 stated.
  - The rounding claim was checked against exact BigInt arithmetic for 2,001,000 inputs (every
    `up` from 0 to `total`, for every `total` up to 2,000). Code0's formula had 0 mismatches; the
    common `Math.round(ratio*100*100)/100` had 88.
  - On the seeded demo database, every count reaching the helper is an integer and the results
    are plausible: 5 failed checks out of 2,016 gives 99.75%.
  - One claim was slightly wrong. A single failure already rounds to 100% at exactly 20,000
    checks, not only "more than" 20,000. This has no practical effect, because the 7-day window
    holds at most 10,080 checks.
- **Final outcome:** Accepted unchanged and committed. Uptime percentages now appear on the
  dashboard and monitor detail pages. The optional 99.99% cap Code0 offered was not adopted,
  because it goes beyond the agreed contract.

---

## Entry 3 – Incident acknowledge and notes UI

- **Task:** Build the "Response" panel on the incident detail page
  (`client/src/components/IncidentActions.jsx`). It has an Acknowledge button for open,
  unacknowledged incidents, the list of notes, and a validated form to add one. Each change goes
  to the page through `onChange`, so the timeline updates without a reload. Then write its
  Vitest + React Testing Library test.
- **Prompt given to Code0:** "Implement client/src/components/IncidentActions.jsx following the
  requirements in its TODO(code0) comment: an Acknowledge button shown only while the incident is
  open and not yet acknowledged (acknowledgeIncident from client/src/api/incidents.js), the list
  of existing notes (text, author, time), and a textarea with an Add note button
  (addIncidentNote), with client-side validation (required, max 1000 characters). After a
  successful call, pass the returned incident to onChange. Disable buttons while a request runs
  and show API errors with the existing ErrorMessage component. Reuse existing CSS classes from
  client/src/styles/index.css. Also write a Vitest + React Testing Library test at
  client/src/components/**tests**/IncidentActions.test.jsx. Show the full final code."
  ([full conversation](docs/code0/task3-incident-actions.md))
- **How it helped:**
  - Before writing UI code, Code0 read the server controllers and validators, so the component
    matches the real `{ incident }` response shape and the server's note rules.
  - It put a `validateNote` rule in the client's shared validators, mirroring the server's
    messages. It disclosed this as a change to a file the prompt didn't name.
  - It handled the in-flight states properly: busy buttons, read-only text while sending, draft
    kept on failure.
  - It wrote 14 tests, including deferred-promise tests that check the UI mid-request. It then
    caught and fixed two of its own assertions that would have passed too early.
  - It said plainly that it had not tried the component against a real server.
- **What I verified independently:**
  - Both endpoints return `{ incident }` (`incident.controller.js:16,21`).
  - The client note rule and messages match `incident.validators.js:13-24`.
  - 30/30 client tests pass, including the 14 new ones, and the build succeeds.
  - All 13 CSS classes used exist in `index.css`.
  - No `TODO(code0)` remains, and only the three disclosed files changed.
  - Code0 said "lint is clean". That was true for ESLint, but `prettier --check` failed on one line
    over 100 characters, which would have failed CI.
  - Closed the gap Code0 flagged with a live Playwright run against the real API and MongoDB:
    17/17 checks passed. Acknowledge, add note, the timeline update, no request for an empty note,
    data still there after a reload, no console errors, and the server's 409 on a second
    acknowledge.
- **Final outcome:** Accepted, with one formatting-only change (Prettier re-wrapped line 46).
  Incident responders can now acknowledge incidents and keep notes in the app. A screenshot of the
  live result is in `docs/code0/task3-live-check.png`.

---

## Entry 4 – Tests for the monitor validation rules

- **Task:** Replace the 12 placeholder tests in `server/tests/monitor.validation.test.js` with
  real Jest + Supertest tests for every monitor rule in
  `server/src/validators/monitor.validators.js`, including boundary values, on both create
  (POST) and update (PATCH). Then list any rule that looks wrong or missing.
- **Prompt given to Code0:** "Replace every test.todo in server/tests/monitor.validation.test.js
  with real Jest + Supertest tests for the rules in server/src/validators/monitor.validators.js.
  Use registerUser and authHeader from server/tests/helpers.js, send requests to POST
  /api/monitors and PATCH /api/monitors/:id, and assert on the 400 status and the error.details
  field names and messages. Include boundary values (80 vs 81 character name, timeoutMs
  999/1000/30000/30001, expectedStatus 99/100/599/600, intervals 1/5/15 vs 2). Show the full
  final test file and list any rule you think is wrong or missing."
  ([full conversation](docs/code0/task4-monitor-validation-tests.md))
- **How it helped:**
  - Code0 read the validators, model, routes, middleware and test setup first.
  - It delegated the first draft to its Test Writer helper agent. When the helper's output came
    back cut off, it finished the file itself.
  - It produced 74 tests that assert exact error bodies and stored values, covering every
    requested boundary plus wrong types, an over-long URL, all-fields-invalid and a rejected PATCH
    leaving data untouched.
  - It went beyond the prompt with six rule gaps, checked against the validator library:
    - internal addresses accepted (SSRF)
    - status codes that redirects make unreachable
    - name length counted differently by validator and model
    - credentials allowed inside URLs
    - numbers accepted as text
    - inconsistent `null` messages
- **What I verified independently:**
  - 0 `test.todo` left; 74/74 tests pass; the full suite is 177/177 in 8 files.
  - Mutation testing shows the tests bite: breaking one rule at a time was caught every time
    (7 of 7: timeout max, status min, name max, strict booleans, method uppercasing, TLD rule,
    name trimming).
  - All six rule gaps reproduce through the real API. The emoji case is worse than described: the
    client receives Mongoose's raw "Path \`name\` … is longer than the maximum allowed length"
    message.
  - Code0 said the file was lint-clean. ESLint was clean, but `prettier --check` failed on one
    line over 100 characters, which would have failed CI.
- **Final outcome:** Accepted, with one formatting-only change (Prettier re-wrapped line 294). The
  monitor rules now have full request-level test coverage. The six rule gaps are recorded for
  triage in the Docker/CI/testing phase rather than fixed here, since this task was to test the
  current rules.
  **Follow-up:** four of the six gaps were then fixed in Phase 7 (commit
  `fix(server): harden monitor URL and name validation`):
  - credentials in URLs are rejected
  - link-local and cloud metadata hosts are blocked
  - name length is counted the same way as the database
  - redirects are not followed when a 3xx is expected

  Private and localhost targets stay allowed on purpose for self-hosting. Numbers-as-text and the
  `null` message difference are documented in the README's known limitations. Three assertions
  in this test file were updated to the new URL error message.

---

## Entry 5 – Debugging / refactoring an issue found during testing

- **Task:** Fix a real bug found in Phase 7 end-to-end testing. Pausing a monitor while it had an
  open incident left that incident open forever, because paused monitors are never checked. Its
  "Ongoing for" kept growing, and the dashboard reported `down: 0, paused: 1, openIncidents: 1`. A
  related case: changing a monitor's URL left the old URL's incident open, to be "Recovered" by
  the first good check on the new URL. The bug was reproduced on the real running stack before it
  was handed to Code0.
- **Prompt given to Code0:** "Bug found during end-to-end testing of PulseCheck. Steps to
  reproduce: create a monitor, make it fail 3 checks in a row so an incident opens, then pause
  the monitor (PATCH /api/monitors/:id with { "isActive": false }). Expected: the incident should
  not stay "open" while nobody is monitoring. Actual: the incident stays open forever (paused
  monitors are never checked, so nothing resolves it), its "Ongoing for" duration keeps growing,
  and GET /api/dashboard/summary reports down: 0, paused: 1, openIncidents: 1. A related case:
  changing a monitor's URL resets consecutiveFailures and lastStatus but leaves the old URL's
  incident open, and the next successful check on the new URL "resolves" it with a misleading
  "Recovered" message. Find the root cause with file and line references (start with
  server/src/services/monitor.service.js, server/src/services/incident.service.js and
  server/src/jobs/scheduler.js), explain the possible fixes and pick one, implement it in the
  service layer with a clear timeline event, and add regression tests in the server test suite
  for both cases. Then run npm test and npm run lint in server/ and npx prettier --check . at the
  repo root, and show the final code."
  ([full conversation](docs/code0/task5-pause-closes-incident.md))
- **How it helped:**
  - Code0 traced the root cause across three files with exact line references:
    - closing an incident is purely check-driven (`incident.service.js:51-74`, line 71)
    - the scheduler skips paused monitors (`scheduler.js:24`)
    - `updateMonitor` never touched incidents (`monitor.service.js:27-46`)
  - It weighed four fixes. It chose closing the incident in the service layer, with a "Closed
    without recovery: …" timeline entry, and wrote this up as a plan, which was approved in the
    Code0 panel before any code changed.
  - Along the way it found a second real bug: the edit form re-sends every field, so even a rename
    reset the failure count. It also found a latent one: two 2048-character URLs in a timeline
    message would break later saves.
  - It added 7 regression tests and proved them by switching the fix off (6 of 7 failed).
  - It correctly reported that the only Prettier failures were in two files it hadn't touched.
- **What I verified independently:**
  - Every cited line matches the code before the fix (`git show HEAD:…`).
  - 184/184 tests pass and lint is clean. Code0's three files pass Prettier; the two failing files
    were unfinished Phase 7 scripts and were formatted afterwards.
  - The mutation check reproduces: 6 of 7 new tests fail with the fix disabled, and the file was
    restored byte-for-byte.
  - No circular import was introduced.
  - The original reproduction was re-run on the real stack (live API, MongoDB, demo target):
    - Pause now closes the incident, and the dashboard shows `openIncidents: 0`.
    - A URL change closes it naming both URLs, and the next good check returns `incident: null`.
    - An edit that re-sends the same URL keeps the incident open, with failures preserved.
- **Final outcome:** Accepted unchanged and committed. Incidents can no longer be orphaned by
  pausing or re-pointing a monitor, and renames no longer wipe failure history. Two edge cases
  Code0 listed are tracked as follow-ups: "Check now" on a paused monitor, and a check in flight
  during a URL change.
