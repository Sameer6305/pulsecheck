# Code0 Task 4 – Tests for the monitor validation rules

- **Date:** 2026-12-21
- **Tool:** Code0 (CodeZero extension v2.3.5) in Kiro. Code0 handed the first draft to its
  built-in "Test Writer" helper agent and finished the file itself.
- **File changed by Code0:** `server/tests/monitor.validation.test.js` (12 `test.todo` → 74 tests)
- **Screenshot:** `docs/screenshots/code0-task4.png`

## Prompt given to Code0

> Replace every test.todo in server/tests/monitor.validation.test.js with real Jest + Supertest
> tests for the rules in server/src/validators/monitor.validators.js. Use registerUser and
> authHeader from server/tests/helpers.js, send requests to POST /api/monitors and PATCH
> /api/monitors/:id, and assert on the 400 status and the error.details field names and
> messages. Include boundary values (80 vs 81 character name, timeoutMs 999/1000/30000/30001,
> expectedStatus 99/100/599/600, intervals 1/5/15 vs 2). Show the full final test file and list
> any rule you think is wrong or missing.

## Code0's reply

Code0 wrote the file directly. Its panel also showed an inline diff view; in the pasted copy that
came out one token per line, so it is condensed below to a note. The test file is the code Code0
showed in its final message.

> I'll read the test file, validators, helpers and the route wiring first.
>
> _(read the test file, validators, helpers, model, routes, middleware, existing monitor tests,
> test setup, controller, probe, scheduler, test env; checked the scheduler flag in test config)_
>
> Context gathered. Writing tests is the test-writer's job, so I'm handing the draft to them and
> will check and run it myself afterwards.
>
> _(brought in a specialist: Test Writer)_
>
> While the test-writer drafts, I'll check a couple of suspected rule gaps directly against the
> libraries. _(checked validator length counting and URL acceptance)_
>
> The test-writer's report was cut off partway through the interval tests, so I'll finish the file
> myself in the same style. _(wrote `monitor.validation.test.js` +397)_
>
> All 74 pass. Lint fails on one line: an expect inside beforeEach. I'll swap it for a thrown
> error, the same pattern helpers.js uses. _(1-line edit; re-ran lint and the full suite)_
>
> I replaced all 12 test.todo entries in server/tests/monitor.validation.test.js with 74 real
> tests, and all of them pass. The full server suite passes too (177 tests in 8 files), and the
> file is lint-clean.
>
> Each failing case checks for a 400 and the exact error body, including every { field, message }
> in error.details. Each passing case checks the value that comes back: trimmed, uppercased or
> converted to a number. All the boundary values you listed are covered. On top of those, the
> file checks: whitespace-only and null name/url; values of the wrong type; a URL over 2048
> characters; one request with every field invalid at once; that a rejected PATCH leaves the
> stored monitor unchanged.

### server/tests/monitor.validation.test.js (as Code0 wrote it)

```js
/**
 * Request-level tests for the monitor rules in src/validators/monitor.validators.js.
 * Every request goes through the real app (auth -> validate -> controller -> MongoDB), so these
 * check what a client actually sees: the 400 body on bad input, and the trimmed/converted
 * values that get stored on good input.
 */
const { app, request, registerUser, authHeader } = require('./helpers');

const validMonitor = {
  name: 'Public API',
  url: 'https://api.example.com/health',
  method: 'GET',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutMs: 5000,
};

const INTERVAL_ERROR = 'Interval must be one of 1, 5, 15 minutes';
const INTERVAL_TYPE_ERROR = 'Interval must be a whole number of minutes';
const STATUS_ERROR = 'Expected status must be an HTTP status code between 100 and 599';
const TIMEOUT_ERROR = 'Timeout must be between 1000 and 30000 milliseconds';
const IS_ACTIVE_ERROR = 'isActive must be true or false';

/** The exact 400 body that validate() + errorHandler produce for the given field errors. */
const validationError = (details) => ({
  success: false,
  error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details },
});

describe('monitor validation rules', () => {
  let token;

  beforeEach(async () => {
    ({ token } = await registerUser());
  });

  const postMonitor = (body) =>
    request(app).post('/api/monitors').set(authHeader(token)).send(body);

  const patchMonitor = (id, body) =>
    request(app).patch(`/api/monitors/${id}`).set(authHeader(token)).send(body);

  const getMonitor = (id) => request(app).get(`/api/monitors/${id}`).set(authHeader(token));

  describe('create (POST /api/monitors)', () => {
    describe('requires name and url', () => {
      test('an empty body reports both name and url as required', async () => {
        const res = await postMonitor({});

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([
            { field: 'name', message: 'Name is required' },
            { field: 'url', message: 'URL is required' },
          ]),
        );
      });

      test('a whitespace-only name counts as missing', async () => {
        const res = await postMonitor({ ...validMonitor, name: '   ' });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(validationError([{ field: 'name', message: 'Name is required' }]));
      });

      test('a whitespace-only url counts as missing', async () => {
        const res = await postMonitor({ ...validMonitor, url: '   ' });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(validationError([{ field: 'url', message: 'URL is required' }]));
      });

      test('null name and url count as missing', async () => {
        const res = await postMonitor({ ...validMonitor, name: null, url: null });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([
            { field: 'name', message: 'Name is required' },
            { field: 'url', message: 'URL is required' },
          ]),
        );
      });

      test('a non-string name or url is rejected as not text', async () => {
        const res = await postMonitor({ ...validMonitor, name: 123, url: ['https://example.com'] });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([
            { field: 'name', message: 'Name must be text' },
            { field: 'url', message: 'URL must be text' },
          ]),
        );
      });
    });

    describe('rejects a name longer than 80 characters', () => {
      test('accepts a name of exactly 80 characters', async () => {
        const name = 'a'.repeat(80);
        const res = await postMonitor({ ...validMonitor, name });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor.name).toBe(name);
      });

      test('rejects a name of 81 characters', async () => {
        const res = await postMonitor({ ...validMonitor, name: 'a'.repeat(81) });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([{ field: 'name', message: 'Name must be at most 80 characters' }]),
        );
      });
    });

    describe('trims whitespace around name and url', () => {
      test('stores name and url without surrounding whitespace', async () => {
        const res = await postMonitor({
          ...validMonitor,
          name: '  Homepage  ',
          url: '  https://example.com  ',
        });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor).toMatchObject({
          name: 'Homepage',
          url: 'https://example.com',
        });
      });

      test('checks the name length after trimming', async () => {
        const padded = `  ${'a'.repeat(80)}  `; // 84 characters raw, 80 once trimmed
        const res = await postMonitor({ ...validMonitor, name: padded });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor.name).toBe('a'.repeat(80));
      });
    });

    describe('rejects URLs without http:// or https://', () => {
      test.each(['example.com', 'ftp://example.com', 'not a url', '//example.com'])(
        'rejects %p',
        async (url) => {
          const res = await postMonitor({ ...validMonitor, url });

          expect(res.status).toBe(400);
          expect(res.body).toEqual(
            validationError([{ field: 'url', message: 'Enter a full http:// or https:// URL' }]),
          );
        },
      );

      test.each(['http://example.com', 'https://example.com/health?x=1'])(
        'accepts %p',
        async (url) => {
          const res = await postMonitor({ ...validMonitor, url });

          expect(res.status).toBe(201);
          expect(res.body.data.monitor.url).toBe(url);
        },
      );

      test('rejects a url longer than 2048 characters', async () => {
        const url = `https://example.com/${'a'.repeat(2048)}`;
        const res = await postMonitor({ ...validMonitor, url });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(validationError([{ field: 'url', message: 'URL is too long' }]));
      });
    });

    describe('accepts localhost URLs (no top-level domain required)', () => {
      test.each(['http://localhost:3000/health', 'http://127.0.0.1:8080'])(
        'accepts %p',
        async (url) => {
          const res = await postMonitor({ ...validMonitor, url });

          expect(res.status).toBe(201);
          expect(res.body.data.monitor.url).toBe(url);
        },
      );
    });

    describe('accepts GET, HEAD and POST in any letter case, rejects other methods', () => {
      test.each([
        ['get', 'GET'],
        ['Head', 'HEAD'],
        ['POST', 'POST'],
      ])('accepts %p and stores it as %p', async (method, stored) => {
        const res = await postMonitor({ ...validMonitor, method });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor.method).toBe(stored);
      });

      test.each(['PUT', 'DELETE', 'patch'])('rejects %p', async (method) => {
        const res = await postMonitor({ ...validMonitor, method });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([{ field: 'method', message: 'Method must be one of GET, HEAD, POST' }]),
        );
      });

      test('rejects a method that is not text', async () => {
        const res = await postMonitor({ ...validMonitor, method: 123 });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([{ field: 'method', message: 'Method must be text' }]),
        );
      });
    });

    describe('accepts only 1, 5 or 15 as intervalMinutes', () => {
      test.each([
        [1, 1],
        [5, 5],
        [15, 15],
        ['15', 15],
      ])('accepts %p and stores %p', async (intervalMinutes, stored) => {
        const res = await postMonitor({ ...validMonitor, intervalMinutes });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor.intervalMinutes).toBe(stored);
      });

      test.each([2, 0, 30])('rejects the whole number %p', async (intervalMinutes) => {
        const res = await postMonitor({ ...validMonitor, intervalMinutes });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([{ field: 'intervalMinutes', message: INTERVAL_ERROR }]),
        );
      });

      test.each([5.5, 'abc', true])('rejects the non-integer %p', async (intervalMinutes) => {
        const res = await postMonitor({ ...validMonitor, intervalMinutes });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([{ field: 'intervalMinutes', message: INTERVAL_TYPE_ERROR }]),
        );
      });
    });

    describe('rejects expectedStatus outside 100-599', () => {
      test.each([100, 599, '204'])('accepts %p', async (expectedStatus) => {
        const res = await postMonitor({ ...validMonitor, expectedStatus });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor.expectedStatus).toBe(Number(expectedStatus));
      });

      test.each([99, 600, 200.5, 'ok'])('rejects %p', async (expectedStatus) => {
        const res = await postMonitor({ ...validMonitor, expectedStatus });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([{ field: 'expectedStatus', message: STATUS_ERROR }]),
        );
      });
    });

    describe('rejects timeoutMs outside 1000-30000', () => {
      test.each([1000, 30000])('accepts %p', async (timeoutMs) => {
        const res = await postMonitor({ ...validMonitor, timeoutMs });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor.timeoutMs).toBe(timeoutMs);
      });

      test.each([999, 30001, 1500.5])('rejects %p', async (timeoutMs) => {
        const res = await postMonitor({ ...validMonitor, timeoutMs });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(validationError([{ field: 'timeoutMs', message: TIMEOUT_ERROR }]));
      });
    });

    describe('accepts only real booleans for isActive', () => {
      test.each([true, false])('accepts %p', async (isActive) => {
        const res = await postMonitor({ ...validMonitor, isActive });

        expect(res.status).toBe(201);
        expect(res.body.data.monitor.isActive).toBe(isActive);
      });

      test.each(['true', 'false', 1, 0, 'yes', null])('rejects %p', async (isActive) => {
        const res = await postMonitor({ ...validMonitor, isActive });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          validationError([{ field: 'isActive', message: IS_ACTIVE_ERROR }]),
        );
      });
    });

    test('reports every invalid field at once, one message per field', async () => {
      const res = await postMonitor({
        name: 'a'.repeat(81),
        url: 'ftp://example.com',
        method: 'PUT',
        intervalMinutes: 2,
        expectedStatus: 600,
        timeoutMs: 999,
        isActive: 'yes',
      });

      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        validationError([
          { field: 'name', message: 'Name must be at most 80 characters' },
          { field: 'url', message: 'Enter a full http:// or https:// URL' },
          { field: 'method', message: 'Method must be one of GET, HEAD, POST' },
          { field: 'intervalMinutes', message: INTERVAL_ERROR },
          { field: 'expectedStatus', message: STATUS_ERROR },
          { field: 'timeoutMs', message: TIMEOUT_ERROR },
          { field: 'isActive', message: IS_ACTIVE_ERROR },
        ]),
      );
    });
  });

  describe('update (PATCH /api/monitors/:id)', () => {
    let monitor;

    beforeEach(async () => {
      const res = await postMonitor(validMonitor);
      if (res.status !== 201) throw new Error(`setup failed: ${res.status} ${res.text}`);
      monitor = res.body.data.monitor;
    });

    describe('allows sending a single field', () => {
      test('changes only the field that was sent', async () => {
        const res = await patchMonitor(monitor.id, { name: '  Renamed  ' });

        expect(res.status).toBe(200);
        expect(res.body.data.monitor).toMatchObject({
          ...validMonitor,
          name: 'Renamed',
          id: monitor.id,
        });
      });

      test.each([
        ['method', 'head', 'HEAD'],
        ['intervalMinutes', 15, 15],
        ['expectedStatus', 599, 599],
        ['timeoutMs', 30000, 30000],
        ['isActive', false, false],
      ])('accepts %p on its own', async (field, value, stored) => {
        const res = await patchMonitor(monitor.id, { [field]: value });

        expect(res.status).toBe(200);
        expect(res.body.data.monitor[field]).toBe(stored);
      });

      test('accepts an empty body and changes nothing', async () => {
        const res = await patchMonitor(monitor.id, {});

        expect(res.status).toBe(200);
        expect(res.body.data.monitor).toMatchObject(validMonitor);
      });
    });

    describe('still validates any field that is sent', () => {
      test.each([
        [{ name: '' }, 'name', 'Name is required'],
        [{ name: '   ' }, 'name', 'Name is required'],
        [{ name: 'a'.repeat(81) }, 'name', 'Name must be at most 80 characters'],
        [{ name: null }, 'name', 'Name must be text'],
        [{ url: 'ftp://example.com' }, 'url', 'Enter a full http:// or https:// URL'],
        [{ method: 'DELETE' }, 'method', 'Method must be one of GET, HEAD, POST'],
        [{ intervalMinutes: 2 }, 'intervalMinutes', INTERVAL_ERROR],
        [{ expectedStatus: 99 }, 'expectedStatus', STATUS_ERROR],
        [{ timeoutMs: 30001 }, 'timeoutMs', TIMEOUT_ERROR],
        [{ isActive: 'false' }, 'isActive', IS_ACTIVE_ERROR],
      ])('rejects %p', async (body, field, message) => {
        const res = await patchMonitor(monitor.id, body);

        expect(res.status).toBe(400);
        expect(res.body).toEqual(validationError([{ field, message }]));
      });

      test('a rejected update leaves the stored monitor unchanged', async () => {
        const res = await patchMonitor(monitor.id, { name: 'Renamed', timeoutMs: 30001 });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(validationError([{ field: 'timeoutMs', message: TIMEOUT_ERROR }]));

        const after = await getMonitor(monitor.id);
        expect(after.body.data.monitor).toMatchObject(validMonitor);
      });
    });
  });
});
```

### Rules Code0 thinks are wrong or missing (as written)

> The tests only lock in what the validators do today; none of them test for the problems below.
>
> 1. **Internal addresses are accepted as monitor URLs.** URLs without a domain ending are allowed
>    so that localhost works, but that also lets through http://169.254.169.254/... (the cloud
>    server-info address), private addresses like http://10.0.0.5, and http://[::1]. On a server
>    shared by many users, any logged-in user can make it send requests to internal services
>    (SSRF). Neither the validator nor httpProbe.js blocks private addresses. This matters most of
>    the four.
> 2. **expectedStatus allows values that can never come back.** httpProbe.js follows up to 5
>    redirects (maxRedirects: 5), so a monitor expecting 301 or 302 will normally see the final
>    page's status instead. Codes 100–199 are never returned as a final status either. A safer
>    range is 200–599, or stop following redirects when a 3xx is expected.
> 3. **Name length is measured differently in two places.** The validator counts an emoji as 1
>    character, but the database model counts it as 2. So 80 emoji pass validation and then fail
>    the model's 80-character limit, which returns a different error message.
> 4. **Usernames and passwords inside a URL are allowed.** http://user:pass@example.com passes and
>    would be stored as plain text and shown in the dashboard. Adding disallow_auth: true to the
>    URL check would block it.
> 5. **Number fields also accept text.** expectedStatus, timeoutMs and intervalMinutes accept
>    "204", "+200" and "0200" and convert them to numbers. Two tests ('15' and '204') record this
>    current behaviour.
> 6. **Error messages for null differ between create and update.** A null name gives "Name is
>    required" on POST but "Name must be text" on PATCH.
>
> Next step is up to you: commit the test file, or fix some of these rules first (#1 and #2
> first). If you fix any, the matching tests will need updating.

## Verification against the real code

| #   | Code0's claim                                                | How it was checked                                                                                          | Result                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | All 12 `test.todo` replaced                                  | `grep -c test.todo`                                                                                         | ✅ 0 left                                                                                                                                                                                                                         |
| 2   | 74 tests in the file, all pass                               | `npm test -- tests/monitor.validation.test.js`                                                              | ✅ 74 passed                                                                                                                                                                                                                      |
| 3   | Full server suite: 177 tests in 8 files pass                 | `npm test`                                                                                                  | ✅ 177 passed, 8 suites (103 before + 74 new)                                                                                                                                                                                     |
| 4   | File is lint-clean                                           | `npm run lint`; `prettier --check tests`                                                                    | ⚠️ ESLint clean, but **Prettier failed** on one line over 100 characters (line 294), which CI would reject. Fixed (see below)                                                                                                     |
| 5   | Tests assert the exact error body and stored values          | Read the file: each case uses `toEqual(validationError([...]))` or checks the returned field                | ✅                                                                                                                                                                                                                                |
| 6   | The tests actually catch broken rules                        | **Mutation testing:** changed one rule at a time in `monitor.validators.js`, ran the file, then restored it | ✅ 7 of 7 mutations caught: timeout max 30000→30001 (3 failures), status min 100→99 (2), name max 80→81 (3), loose booleans (5), no method uppercasing (3), TLD required (1), no name trim (3). Validators restored byte-for-byte |
| 7   | Rule gap 1: internal addresses accepted                      | `POST /api/monitors` with each URL through the real app                                                     | ✅ Reproduced: `169.254.169.254`, `10.0.0.5`, `[::1]:8080` → 201                                                                                                                                                                  |
| 8   | Rule gap 2: unreachable status codes allowed                 | `expectedStatus: 101` → 201; `httpProbe.js:30` has `maxRedirects: 5`                                        | ✅ Reproduced                                                                                                                                                                                                                     |
| 9   | Rule gap 3: emoji name passes the validator, fails the model | 80 × 😀 (JS length 160) → model rejects                                                                     | ✅ Reproduced, and worse than described: the client gets Mongoose's raw text, "Path \`name\` (…, length 160) is longer than the maximum allowed length (80)."                                                                     |
| 10  | Rule gap 4: credentials allowed in URLs                      | `http://user:pass@example.com` → 201                                                                        | ✅ Reproduced; stored and returned as typed                                                                                                                                                                                       |
| 11  | Rule gap 5: numbers as text accepted                         | `"+200"` and `"0200"` → 201, stored as `200`                                                                | ✅ Reproduced                                                                                                                                                                                                                     |
| 12  | Rule gap 6: null messages differ                             | `null` name: POST → "Name is required"; PATCH → "Name must be text"                                         | ✅ Reproduced                                                                                                                                                                                                                     |

## Review and changes made after Code0

- **Code review:**
  - The file follows the existing test style and uses the shared helpers.
  - It asserts complete response bodies rather than only status codes.
  - It covers every boundary in the prompt plus useful extras: wrong types, a URL over 2048
    characters, all fields invalid at once, and a rejected PATCH leaving data untouched.
  - When Code0's helper agent's draft came back cut off, Code0 noticed and finished the file in
    the same style instead of committing a partial file.
- **Change made:** Prettier re-wrapped one line (line 294). Formatting only; all 74 tests still
  pass.
- **Follow-ups (not fixed in this task):** the six rule gaps are real (rows 7–12). This task was to
  write tests for the current rules, so they are recorded here for triage in the next phase
  (Docker, CI and end-to-end testing) instead of being changed now.
