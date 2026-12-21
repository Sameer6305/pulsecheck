/**
 * Sends ONE HTTP request to a monitored URL and reports what happened. It never throws:
 * network failures come back as { statusCode: null, error: '...' } so the checker can store them.
 */
const axios = require('axios');
const { isBlockedHost } = require('../utils/urlSafety');

const USER_AGENT = 'PulseCheck/1.0 (uptime monitor)';
const MAX_ERROR_LENGTH = 500;

/** Errors raised while following a redirect arrive wrapped (axios → follow-redirects → ours). */
function causeCodes(err) {
  const codes = [];
  for (let e = err, depth = 0; e && depth < 5; e = e.cause, depth += 1) {
    if (e.code) codes.push(e.code);
  }
  return codes;
}

function describeError(err, timeoutMs) {
  const codes = causeCodes(err);
  if (codes.includes('ERR_BLOCKED_REDIRECT')) return 'Redirected to a blocked address';
  const code = codes[0];
  if (['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(code)) {
    return `Timed out after ${timeoutMs} ms`;
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'DNS lookup failed: host not found';
  if (code === 'ECONNREFUSED') return 'Connection refused';
  if (code === 'ECONNRESET') return 'Connection reset by the server';
  if (typeof code === 'string' && /CERT|SSL|TLS/.test(code)) return `TLS error: ${err.message}`;
  return (err && err.message) || 'Request failed';
}

async function probe({ url, method = 'GET', timeoutMs = 10000, expectedStatus = 200 }) {
  // A monitor that expects a redirect (3xx) must see the redirect itself, not the page it leads to.
  const expectsRedirect = expectedStatus >= 300 && expectedStatus < 400;
  const startedAt = performance.now();
  try {
    const response = await axios.request({
      url,
      method,
      timeout: timeoutMs, // time allowed to receive a response
      signal: AbortSignal.timeout(timeoutMs), // hard cap, also covers slow DNS and TCP connect
      maxRedirects: expectsRedirect ? 0 : 5,
      // The URL was checked when the monitor was saved, but a redirect could still lead to a
      // link-local or cloud metadata address. Check every hop too.
      beforeRedirect: (options) => {
        if (isBlockedHost(options.hostname || '')) {
          throw Object.assign(new Error('Redirected to a blocked address'), {
            code: 'ERR_BLOCKED_REDIRECT',
          });
        }
      },
      validateStatus: () => true, // any status is a result to record; never throw on 4xx/5xx
      responseType: 'stream', // resolve on headers; we do not need the body
      headers: { 'User-Agent': USER_AGENT },
    });
    const responseTimeMs = Math.round(performance.now() - startedAt);
    // Close the connection instead of downloading a body nobody reads.
    if (response.data && typeof response.data.destroy === 'function') response.data.destroy();

    return { statusCode: response.status, responseTimeMs, error: null };
  } catch (err) {
    return {
      statusCode: null,
      responseTimeMs: null,
      error: describeError(err, timeoutMs).slice(0, MAX_ERROR_LENGTH),
    };
  }
}

module.exports = { probe, describeError };
