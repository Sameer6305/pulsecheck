/**
 * Hosts a monitor may never point at. These are link-local and cloud metadata addresses
 * (e.g. http://169.254.169.254/ hands out cloud credentials), which are never a legitimate
 * uptime target but are a classic SSRF prize.
 *
 * localhost and private networks (10.x, 192.168.x, ...) stay ALLOWED on purpose: PulseCheck is
 * self-hosted and often monitors services on the same network. See README "Known limitations".
 */
const BLOCKED_HOSTNAMES = new Set(['metadata.google.internal', 'metadata']);

function isBlockedHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, ''); // strip IPv6 brackets
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) return true; // IPv4 link-local
  if (/^fe[89ab][0-9a-f]:/.test(host)) return true; // IPv6 link-local fe80::/10
  return false;
}

module.exports = { isBlockedHost };
