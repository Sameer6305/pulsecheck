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
| 3   | Incident acknowledge and notes UI (`client/src/components/IncidentActions.jsx`)    | Pending |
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

- **Task:**
- **Prompt given to Code0:**
- **How it helped:**
- **What I verified independently:**
- **Final outcome:**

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
