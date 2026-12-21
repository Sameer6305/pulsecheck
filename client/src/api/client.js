/**
 * The single axios instance every API call goes through.
 *
 * - Request interceptor: attaches the JWT from localStorage.
 * - Response interceptor: unwraps { success, data } so callers get `data` directly, and turns
 *   every failure (HTTP error, timeout, no network) into one ApiError shape for the UI.
 * - On 401 for an authenticated call, clears the token and tells AuthContext the session ended.
 */
import axios from 'axios';

export const TOKEN_KEY = 'pulsecheck.token';
export const AUTH_EXPIRED_EVENT = 'pulsecheck:auth-expired';

export class ApiError extends Error {
  constructor({ message, status = 0, code = 'ERROR', details = [] }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const tokenStorage = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function toApiError(error) {
  const status = error.response?.status ?? 0;
  const body = error.response?.data?.error;

  if (body) {
    return new ApiError({ status, code: body.code, message: body.message, details: body.details });
  }
  if (error.code === 'ECONNABORTED') {
    return new ApiError({ code: 'TIMEOUT', message: 'The server took too long to respond.' });
  }
  if (!error.response) {
    return new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Cannot reach the server. Check your connection and try again.',
    });
  }
  return new ApiError({ status, code: 'UNEXPECTED', message: 'Something went wrong. Try again.' });
}

api.interceptors.response.use(
  (response) => response.data.data,
  (error) => {
    const apiError = toApiError(error);
    // Login and register expect 401s for wrong passwords; everything else means "session over".
    if (apiError.status === 401 && !error.config?.skipAuthRedirect) {
      tokenStorage.clear();
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: apiError.message }));
    }
    return Promise.reject(apiError);
  },
);

/** Turns the server's [{ field, message }] details into { field: message } for forms. */
export function fieldErrorsFrom(error) {
  if (!error?.details?.length) return {};
  return Object.fromEntries(error.details.map((d) => [d.field, d.message]));
}

export default api;
