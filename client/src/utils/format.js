const dateTime = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const timeOnly = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const dayAndHour = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit' });

export const formatDateTime = (value) => (value ? dateTime.format(new Date(value)) : '—');

/** Axis labels: time of day for short ranges, weekday + hour for the 7-day chart. */
export const formatChartTick = (value, range) =>
  (range === '7d' ? dayAndHour : timeOnly).format(new Date(value));

export function formatRelative(value, now = Date.now()) {
  if (!value) return 'never';
  const seconds = Math.round((now - new Date(value).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function formatDuration(ms) {
  if (ms === null || ms === undefined) return '—';
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export const formatMs = (ms) => (ms === null || ms === undefined ? '—' : `${ms} ms`);

/** Uptime is null until there are checks (and until the uptime helper is implemented). */
export const formatPercent = (value) =>
  value === null || value === undefined ? '—' : `${Number(value).toFixed(2)}%`;

export const formatInterval = (minutes) =>
  minutes === 1 ? 'every minute' : `every ${minutes} min`;
