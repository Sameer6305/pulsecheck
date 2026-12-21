jest.mock('axios');
const axios = require('axios');
const { probe } = require('../src/services/httpProbe');

describe('httpProbe.probe', () => {
  afterEach(() => jest.resetAllMocks());

  it('returns the status code and response time, and closes the body stream', async () => {
    const destroy = jest.fn();
    axios.request.mockResolvedValue({ status: 204, data: { destroy } });

    const result = await probe({ url: 'https://example.com', method: 'HEAD', timeoutMs: 3000 });

    expect(result).toEqual({ statusCode: 204, responseTimeMs: expect.any(Number), error: null });
    expect(destroy).toHaveBeenCalled();
    expect(axios.request).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://example.com', method: 'HEAD', timeout: 3000 }),
    );
  });

  it('treats 4xx/5xx as a result, not an exception', async () => {
    axios.request.mockResolvedValue({ status: 503, data: null });
    const options = axios.request.mock.calls;

    const result = await probe({ url: 'https://example.com' });

    expect(result.statusCode).toBe(503);
    expect(options[0][0].validateStatus(500)).toBe(true);
  });

  it.each([
    ['ECONNABORTED', 'Timed out after 2000 ms'],
    ['ERR_CANCELED', 'Timed out after 2000 ms'],
    ['ENOTFOUND', 'DNS lookup failed: host not found'],
    ['ECONNREFUSED', 'Connection refused'],
    ['ECONNRESET', 'Connection reset by the server'],
  ])('maps network error %s to a readable message', async (code, message) => {
    axios.request.mockRejectedValue(Object.assign(new Error('low-level'), { code }));

    const result = await probe({ url: 'https://example.com', timeoutMs: 2000 });

    expect(result).toEqual({ statusCode: null, responseTimeMs: null, error: message });
  });

  it('reports TLS certificate problems', async () => {
    axios.request.mockRejectedValue(
      Object.assign(new Error('certificate has expired'), { code: 'CERT_HAS_EXPIRED' }),
    );

    const result = await probe({ url: 'https://expired.example.com' });

    expect(result.error).toBe('TLS error: certificate has expired');
  });
});
