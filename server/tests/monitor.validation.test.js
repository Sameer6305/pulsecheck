/**
 * TODO(code0): task 4 — write these tests with Code0.
 *
 * The rules under test live in src/validators/monitor.validators.js. Each `test.todo` below
 * names a behaviour to cover; replace it with a real test that sends a request to
 * POST /api/monitors (or PATCH /api/monitors/:id) and asserts on the 400 response's
 * error.details. Use the helpers in tests/helpers.js (registerUser, authHeader).
 */

describe('monitor validation rules', () => {
  describe('create (POST /api/monitors)', () => {
    test.todo('requires name and url');
    test.todo('rejects a name longer than 80 characters');
    test.todo('trims whitespace around name and url');
    test.todo('rejects URLs without http:// or https://');
    test.todo('accepts localhost URLs (no top-level domain required)');
    test.todo('accepts GET, HEAD and POST in any letter case, rejects other methods');
    test.todo('accepts only 1, 5 or 15 as intervalMinutes');
    test.todo('rejects expectedStatus outside 100-599');
    test.todo('rejects timeoutMs outside 1000-30000');
    test.todo('accepts only real booleans for isActive');
  });

  describe('update (PATCH /api/monitors/:id)', () => {
    test.todo('allows sending a single field');
    test.todo('still validates any field that is sent');
  });
});
