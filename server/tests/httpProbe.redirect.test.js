/**
 * Real HTTP (no mocks): a redirect must not be able to lead the checker to a link-local or
 * cloud metadata address, even though the monitor's own URL passed validation.
 */
const http = require('http');
const { probe } = require('../src/services/httpProbe');

let server;
let base;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/to-metadata') {
      res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
      return res.end();
    }
    if (req.url === '/to-ok') {
      res.writeHead(302, { Location: '/ok' });
      return res.end();
    }
    res.writeHead(200);
    return res.end('ok');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

it('refuses to follow a redirect to the cloud metadata address', async () => {
  const result = await probe({ url: `${base}/to-metadata`, timeoutMs: 3000 });

  expect(result).toEqual({
    statusCode: null,
    responseTimeMs: null,
    error: 'Redirected to a blocked address',
  });
});

it('still follows ordinary redirects', async () => {
  const result = await probe({ url: `${base}/to-ok`, timeoutMs: 3000 });

  expect(result.statusCode).toBe(200);
  expect(result.error).toBeNull();
});
