# Code0 Task 2 – Uptime % calculation helper

- **Date:** 2026-12-21
- **Tool:** Code0 (CodeZero extension v2.3.5) in Kiro
- **Files changed by Code0:** `server/src/services/stats.service.js`, `server/tests/stats.test.js`
- **Screenshot:** `docs/screenshots/code0-task2.png`

## Prompt given to Code0

> In server/src/services/stats.service.js, implement calculateUptimePercent(counts) exactly as
> its JSDoc describes: input { up, total }, return the percentage 0-100 rounded to 2 decimals,
> return null when total is 0. Decide and document what happens with invalid input (negative
> numbers, up > total, non-numbers). Then in server/tests/stats.test.js replace the three
> test.todo entries in the "calculateUptimePercent" block with real Jest tests, and add tests for
> your invalid-input behaviour. Show the full final code for both changes and explain each
> decision.

## Code0's reply

Code0 edited both files directly in the workspace. Its panel also showed inline diff views of each
edit; in the pasted copy those came out one token per line, so they are condensed below to a
note of which file was edited. Everything else is reproduced as Code0 wrote it.

> I'll read the two files first.
>
> _(read `stats.service.js`, read `stats.test.js`, searched for uses of `calculateUptimePercent`)_
>
> Only caller is toUptime in the same file, fed by MongoDB $sum counts. Let me check how tests run
> before editing.
>
> _(edited `stats.service.js`: +31 −14)_
>
> Now the tests, replacing the three test.todo entries and adding invalid-input cases.
>
> _(edited `stats.test.js`: +50 −11; ran stats tests, lint and prettier check)_
>
> Stats tests, eslint and prettier all pass. I'll also run the full suite, because the endpoints
> now return real numbers where they used to return null.
>
> _(ran the full server test suite)_
>
> I implemented calculateUptimePercent and replaced the three test.todo entries with real tests,
> plus tests for invalid input. The stats tests pass (31), the full server suite passes (103), and
> eslint and prettier are clean. The 12 todos still in the suite are in other test files; I didn't
> touch them.

### server/src/services/stats.service.js

```js
/**
 * Turns check counts into an uptime percentage.
 *
 * @param {{ up: number, total: number }} counts  up = successful checks, total = all checks
 * @returns {number|null}  percentage from 0 to 100, rounded to 2 decimals (e.g. 99.31),
 *                         or null when there are no checks yet (the UI shows "—").
 *
 * Invalid input throws instead of returning a number or null. Both values are counts from a
 * MongoDB $sum, so bad input means a bug upstream; null would hide it behind a "no data" dash.
 * @throws {TypeError}  counts is not an object, or up/total is not a whole number
 *                      (strings, NaN, Infinity and fractions are rejected; nothing is coerced).
 * @throws {RangeError} up or total is negative, or up > total.
 */
function calculateUptimePercent(counts) {
  if (counts === null || typeof counts !== 'object') {
    throw new TypeError('calculateUptimePercent: counts must be an object { up, total }');
  }
  const { up, total } = counts;
  if (!Number.isInteger(up) || !Number.isInteger(total)) {
    throw new TypeError(
      `calculateUptimePercent: up and total must be whole numbers (got up=${up}, total=${total})`,
    );
  }
  if (up < 0 || total < 0 || up > total) {
    throw new RangeError(
      `calculateUptimePercent: expected 0 <= up <= total (got up=${up}, total=${total})`,
    );
  }
  if (total === 0) return null;

  // up * 10000 is an exact integer, so there is a single rounding step: the division.
  return Math.round((up * 10000) / total) / 100;
}
```

> I also removed the TODO(code0) note and the eslint-disable-next-line no-unused-vars line, since
> counts is now used.

### server/tests/stats.test.js (the calculateUptimePercent block)

```js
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
```

### Code0's explanation of its decisions

> **Invalid input throws instead of returning null.** The function is only called from toUptime in
> the same file, with counts from a MongoDB $sum, so normal use can't produce bad input. If it ever
> arrives, something upstream is broken. Returning null would show it on the dashboard as "—" ("no
> checks yet"), which is wrong and hides the bug. A thrown error reaches the error handler and the
> logs. The downside: one bad record would fail that whole request (a 500) rather than show a dash
> for one monitor.
>
> **Two error types.** TypeError is for the wrong kind of value: not an object, a missing field, a
> string, NaN, Infinity or a fraction. RangeError is for numbers that are the right kind but
> impossible: negative, or up > total. Tests and callers can tell the two apart.
>
> **No type conversion; whole numbers only.** Number.isInteger rejects '3', NaN, Infinity and 1.5
> in one check. Check counts are always whole numbers, so accepting '3' or 1.5 would only hide a
> bug.
>
> **Validate before the total === 0 shortcut.** Otherwise { up: 1, total: 0 } would return null
> when it is actually impossible. A test covers this case.
>
> **Rounding as Math.round((up * 10000) / total) / 100.** up * 10000 is an exact integer, so the
> only rounding happens in the division. That avoids the usual x.xx5 floating-point errors you get
> from Math.round(ratio * 100 * 100) / 100. Halves round up (1/32 → 3.13, tested). The result is
> the same number as the literal 66.67, so toBe works without toBeCloseTo.
>
> **Test choices.** The three todos are covered directly, using the JSDoc's 2/3 → 66.67 example. I
> added rounding-down, half-up and a realistic one-failure-per-day case (99.93), and kept the
> existing "is exported" test.
>
> **One thing to know:** rounding to 2 decimals means that once there are more than 20,000 checks,
> a single failure rounds to 100. A monitor checked every minute has 10,080 checks over 7 days, so
> today's ranges don't reach that. If you'd rather never show 100% while any check has failed, I
> can cap the result at 99.99 in that case. That would go beyond the JSDoc, so I didn't do it.
>
> Nothing is committed; both changes are uncommitted in the working tree.

## Verification against the real code

| #   | Code0's claim                                                                                 | How it was checked                                                                                                                        | Result                                                                                                                                                                        |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The only caller is `toUptime` in the same file                                                | `grep -rn calculateUptimePercent server/src client/src`                                                                                   | ✅ Calls only at `stats.service.js:79-80`, plus the export at line 169                                                                                                        |
| 2   | Code on disk is what the reply shows                                                          | Read `stats.service.js:26-45` and `git diff`                                                                                              | ✅ Identical                                                                                                                                                                  |
| 3   | `TODO(code0)` note and `eslint-disable` line removed                                          | `grep` for both in `stats.service.js`                                                                                                     | ✅ Neither remains                                                                                                                                                            |
| 4   | Stats tests: 31 pass                                                                          | `npm test -- tests/stats.test.js`                                                                                                         | ✅ 31 passed                                                                                                                                                                  |
| 5   | Full server suite: 103 pass                                                                   | `npm test`                                                                                                                                | ✅ 103 passed, 8 suites                                                                                                                                                       |
| 6   | 12 todos remain, all in other files                                                           | Jest summary; `grep test.todo tests/*.js`                                                                                                 | ✅ 12 todos, all in `monitor.validation.test.js` (Code0 task 4)                                                                                                               |
| 7   | ESLint and Prettier are clean                                                                 | `npm run lint`; `prettier --check src tests`                                                                                              | ✅ Both clean                                                                                                                                                                 |
| 8   | Rounding examples (2/3 → 66.67, 1/3 → 33.33, 1/32 → 3.13, 999/1000 → 99.9, 1439/1440 → 99.93) | Called the function in Node                                                                                                               | ✅ All match                                                                                                                                                                  |
| 9   | Integer-first rounding avoids the x.xx5 errors of `Math.round(ratio*100*100)/100`             | Compared both against exact integer arithmetic (BigInt round-half-up) for every `total` 1–2000 and every `up` 0–`total` (2,001,000 cases) | ✅ Code0's version: 0 mismatches. The naive version: 88 mismatches                                                                                                            |
| 10  | Counts reach the helper as whole numbers from a MongoDB `$sum`                                | Ran `getCheckCounts` on the seeded demo database and checked `Number.isInteger`                                                           | ✅ All integers; uptime values are plausible (Public API 7d: 5 failed of 2016 → 99.75%)                                                                                       |
| 11  | "Once there are **more than** 20,000 checks, a single failure rounds to 100"                  | `calculateUptimePercent({ up: 19999, total: 20000 })`                                                                                     | ⚠️ Slightly off: it already returns 100 at **exactly** 20,000 checks (19,998/19,999 → 99.99). The practical conclusion still holds, since 7 days of 1-minute checks is 10,080 |
| 12  | A monitor checked every minute has 10,080 checks in 7 days                                    | 7 × 24 × 60                                                                                                                               | ✅ 10,080                                                                                                                                                                     |

## Review and changes made after Code0

- **Code review:** the validation order is right: impossible input like `{ up: 1, total: 0 }` is
  rejected before the "no checks" shortcut. Errors carry the bad values, which helps debugging.
  The trade-off Code0 names is acceptable: a thrown error would turn the dashboard request into a
  500, but the only inputs come from an aggregation that always produces non-negative integers.
- **Changes made:** none. The code and tests were committed as Code0 wrote them.
- **Not adopted:** Code0's optional 99.99% cap. It goes beyond the agreed contract, and the ranges
  in use stay below 20,000 checks.
