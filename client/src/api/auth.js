import api from './client';

// skipAuthRedirect: a 401 here means "wrong password", not "session expired".
export const login = (credentials) =>
  api.post('/auth/login', credentials, { skipAuthRedirect: true });

export const register = (details) =>
  api.post('/auth/register', details, { skipAuthRedirect: true });

export const me = () => api.get('/auth/me');
