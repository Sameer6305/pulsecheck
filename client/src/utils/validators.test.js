import { validateLogin, validateMonitor, validateRegister } from './validators';

const monitor = {
  name: 'API',
  url: 'https://api.example.com',
  method: 'GET',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutMs: 10000,
};

describe('validators', () => {
  it('accepts a valid login', () => {
    expect(validateLogin({ email: 'a@b.co', password: 'x' })).toEqual({});
  });

  it('requires matching passwords of 8-72 characters on registration', () => {
    const base = { name: 'Ada', email: 'a@b.co' };
    expect(
      validateRegister({ ...base, password: 'short', confirmPassword: 'short' }).password,
    ).toBe('Password must be between 8 and 72 characters');
    expect(
      validateRegister({ ...base, password: 'password123', confirmPassword: 'password124' })
        .confirmPassword,
    ).toBe('Passwords do not match');
  });

  it('accepts a valid monitor, including localhost URLs', () => {
    expect(validateMonitor(monitor)).toEqual({});
    expect(validateMonitor({ ...monitor, url: 'http://localhost:4100/health' })).toEqual({});
  });

  it('rejects unsupported methods and intervals', () => {
    const errors = validateMonitor({ ...monitor, method: 'DELETE', intervalMinutes: 7 });
    expect(Object.keys(errors).sort()).toEqual(['intervalMinutes', 'method']);
  });

  it('rejects credentials in the URL and link-local / metadata hosts, like the server', () => {
    expect(validateMonitor({ ...monitor, url: 'http://user:pw@example.com' }).url).toBe(
      'Enter a full http:// or https:// URL without a username or password',
    );
    expect(validateMonitor({ ...monitor, url: 'http://169.254.169.254/latest' }).url).toBe(
      'Link-local and cloud metadata addresses cannot be monitored',
    );
    expect(validateMonitor({ ...monitor, url: 'http://10.0.0.5' })).toEqual({});
  });
});
