# AI Development Experience – Code0

This log records how [Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0)
(Frigga Cloud's AI engineering context tool, installed as the **CodeZero** extension) was used
while building PulseCheck. Each entry links to the full Code0 conversation in
[`docs/code0/`](docs/code0/) and a screenshot in [`docs/screenshots/`](docs/screenshots/).

**How verification was done:** every claim Code0 made was checked against the code and by
running the tests, with Claude Code (the terminal coding assistant used for the rest of the
build) running the checks. Each `docs/code0/taskN-*.md` file has a verification table with the
exact command behind each check, so any of them can be re-run.

| #   | Task                                                                               | Status  |
| --- | ---------------------------------------------------------------------------------- | ------- |
| 1   | Explain the codebase structure                                                     | Pending |
| 2   | Uptime % calculation helper (`server/src/services/stats.service.js`)               | Done    |
| 3   | Incident acknowledge and notes UI (`client/src/components/IncidentActions.jsx`)    | Done    |
| 4   | Tests for the monitor validation rules (`server/tests/monitor.validation.test.js`) | Pending |
| 5   | Debug or refactor an issue found during testing                                    | Pending |

---

## Entry 1 – Explain the codebase structure

- **Task:**
- **Prompt given to Code0:**
- **How it helped:**
- **What I verified independently:**
- **Final outcome:**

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

- **Task:**
- **Prompt given to Code0:**
- **How it helped:**
- **What I verified independently:**
- **Final outcome:**

---

## Entry 5 – Debugging / refactoring an issue found during testing

- **Task:**
- **Prompt given to Code0:**
- **How it helped:**
- **What I verified independently:**
- **Final outcome:**
