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
            validationError([
              {
                field: 'url',
                message: 'Enter a full http:// or https:// URL without a username or password',
              },
            ]),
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
          {
            field: 'url',
            message: 'Enter a full http:// or https:// URL without a username or password',
          },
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
        [
          { url: 'ftp://example.com' },
          'url',
          'Enter a full http:// or https:// URL without a username or password',
        ],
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
