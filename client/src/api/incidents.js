import api from './client';

/** @param {{ status?: 'open'|'resolved', monitorId?: string }} filters */
export const listIncidents = (filters = {}) => api.get('/incidents', { params: filters });
export const getIncident = (id) => api.get(`/incidents/${id}`);
export const acknowledgeIncident = (id) => api.post(`/incidents/${id}/acknowledge`);
export const addIncidentNote = (id, text) => api.post(`/incidents/${id}/notes`, { text });
