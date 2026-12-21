/**
 * Fixes for rule gaps that Code0 reported while writing the validation tests (task 4):
 * credentials in URLs, link-local / cloud-metadata targets, name length counted the same way as
 * the database, and 3xx expectations that redirect-following made impossible to meet.
 */
jest.mock('axios');
const axios = require('axios');
const { probe } = require('../src/services/httpProbe');
const { isBlockedHost } = require('../src/utils/urlSafety');
const { app, request, registerUser, authHeader } = require('./helpers');

describe('monitor URL and name hardening', () => {
  let token;
  beforeEach(async () => {
    ({ token } = await registerUser());
  });
  const post = (body) =>
    request(app)
      .post('/api/monitors')
      .set(authHeader(token))
      .send({ name: 'API', url: 'https://example.com', ...body });

  it('rejects a username or password inside the URL', async () => {
    const res = await post({ url: 'http://user:secret@example.com/health' });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      {
        field: 'url',
        message: 'Enter a full http:// or https:// URL without a username or password',
      },
    ]);
  });

  it.each([
    'http://169.254.169.254/latest/meta-data/',
    'http://169.254.10.1:8080',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://[fe80::1]/',
  ])('refuses the link-local / metadata address %s', async (url) => {
    const res = await post({ url });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: 'url', message: 'Link-local and cloud metadata addresses cannot be monitored' },
    ]);
  });

  it.each([
    'http://localhost:4100/health',
    'http://127.0.0.1:8080',
    'http://10.0.0.5',
    'http://192.168.1.20',
  ])('still allows local and private-network targets for self-hosting: %s', async (url) => {
    const res = await post({ url });
    expect(res.status).toBe(201);
  });

  it('counts name length like the database, with a friendly message instead of a raw one', async () => {
    const res = await post({ name: '😀'.repeat(41) }); // 82 UTF-16 units

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: 'name', message: 'Name must be at most 80 characters' },
    ]);
  });

  it('accepts an emoji name that fits the database limit', async () => {
    const res = await post({ name: '😀'.repeat(40) }); // 80 UTF-16 units

    expect(res.status).toBe(201);
  });
});

describe('isBlockedHost', () => {
  it.each([
    ['169.254.169.254', true],
    ['[FE80::1]', true],
    ['METADATA.GOOGLE.INTERNAL', true],
    ['example.com', false],
    ['169.254.example.com', false],
    ['10.0.0.1', false],
  ])('%s -> %s', (host, blocked) => {
    expect(isBlockedHost(host)).toBe(blocked);
  });
});

describe('httpProbe redirect handling', () => {
  afterEach(() => jest.resetAllMocks());

  it('does not follow redirects when the monitor expects a 3xx status', async () => {
    axios.request.mockResolvedValue({ status: 301, data: null });

    const result = await probe({ url: 'http://example.com/old', expectedStatus: 301 });

    expect(axios.request).toHaveBeenCalledWith(expect.objectContaining({ maxRedirects: 0 }));
    expect(result.statusCode).toBe(301);
  });

  it('follows up to 5 redirects for any other expected status', async () => {
    axios.request.mockResolvedValue({ status: 200, data: null });

    await probe({ url: 'http://example.com', expectedStatus: 200 });

    expect(axios.request).toHaveBeenCalledWith(expect.objectContaining({ maxRedirects: 5 }));
  });
});
