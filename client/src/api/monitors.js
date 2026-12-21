import api from './client';

export const listMonitors = () => api.get('/monitors');
export const getMonitor = (id) => api.get(`/monitors/${id}`);
export const createMonitor = (data) => api.post('/monitors', data);
export const updateMonitor = (id, changes) => api.patch(`/monitors/${id}`, changes);
export const deleteMonitor = (id) => api.delete(`/monitors/${id}`);
export const checkNow = (id) => api.post(`/monitors/${id}/check`);
export const getMonitorStats = (id) => api.get(`/monitors/${id}/stats`);
export const getMonitorChecks = (id, range = '24h') =>
  api.get(`/monitors/${id}/checks`, { params: { range } });
