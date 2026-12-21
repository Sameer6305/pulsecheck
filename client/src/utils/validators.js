/**
 * Client-side validation. It mirrors the server rules so users get instant feedback,
 * but the server stays the source of truth and validates everything again.
 * Each function returns { fieldName: 'message' }; an empty object means valid.
 */
export const HTTP_METHODS = ['GET', 'HEAD', 'POST'];
export const CHECK_INTERVALS = [1, 5, 15];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogin({ email, password }) {
  const errors = {};
  if (!email.trim()) errors.email = 'Email is required';
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address';
  if (!password) errors.password = 'Password is required';
  return errors;
}

export function validateRegister({ name, email, password, confirmPassword }) {
  const errors = validateLogin({ email, password });
  if (!name.trim()) errors.name = 'Name is required';
  else if (name.trim().length > 60) errors.name = 'Name must be at most 60 characters';
  if (password && (password.length < 8 || password.length > 72)) {
    errors.password = 'Password must be between 8 and 72 characters';
  }
  if (!errors.password && confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match';
  }
  return errors;
}

function parseHttpUrl(value) {
  try {
    const url = new URL(value);
    const ok = (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
    return ok ? url : null;
  } catch {
    return null;
  }
}

/** Same list as the server (server/src/utils/urlSafety.js): link-local and cloud metadata. */
function isBlockedHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    /^169\.254\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^fe[89ab][0-9a-f]:/.test(host)
  );
}

export function validateMonitor(values) {
  const errors = {};
  const name = values.name.trim();
  const url = values.url.trim();

  if (!name) errors.name = 'Name is required';
  else if (name.length > 80) errors.name = 'Name must be at most 80 characters';

  const parsed = url ? parseHttpUrl(url) : null;
  if (!url) errors.url = 'URL is required';
  else if (!parsed || parsed.username || parsed.password) {
    errors.url = 'Enter a full http:// or https:// URL without a username or password';
  } else if (isBlockedHost(parsed.hostname)) {
    errors.url = 'Link-local and cloud metadata addresses cannot be monitored';
  }

  if (!HTTP_METHODS.includes(values.method)) errors.method = 'Choose GET, HEAD or POST';

  if (!CHECK_INTERVALS.includes(Number(values.intervalMinutes))) {
    errors.intervalMinutes = 'Choose 1, 5 or 15 minutes';
  }

  const status = Number(values.expectedStatus);
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    errors.expectedStatus = 'Enter a status code between 100 and 599';
  }

  const timeout = Number(values.timeoutMs);
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 30000) {
    errors.timeoutMs = 'Enter a timeout between 1000 and 30000 ms';
  }

  return errors;
}

export const NOTE_MAX_LENGTH = 1000;

/** Mirrors the server: the text is trimmed, then required and capped at NOTE_MAX_LENGTH. */
export function validateNote({ text }) {
  const errors = {};
  const trimmed = text.trim();
  if (!trimmed) errors.text = 'Note text is required';
  else if (trimmed.length > NOTE_MAX_LENGTH) {
    errors.text = `Note must be at most ${NOTE_MAX_LENGTH} characters`;
  }
  return errors;
}

export const hasErrors = (errors) => Object.keys(errors).length > 0;
