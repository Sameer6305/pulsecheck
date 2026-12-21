import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  checkNow,
  deleteMonitor,
  getMonitor,
  getMonitorChecks,
  getMonitorStats,
  updateMonitor,
} from '../api/monitors';
import { listIncidents } from '../api/incidents';
import { useAsync } from '../hooks/useAsync';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import Spinner from '../components/Spinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { monitorBadgeStatus } from '../utils/monitor';
import ResponseTimeChart from '../components/ResponseTimeChart';
import IncidentList from '../components/IncidentList';
import {
  formatDateTime,
  formatInterval,
  formatMs,
  formatPercent,
  formatRelative,
} from '../utils/format';

const RANGES = [
  { value: '1h', label: '1 hour' },
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
];
const REFRESH_MS = 30000;

export default function MonitorDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [range, setRange] = useState('24h');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);

  const monitorReq = useAsync(() => getMonitor(id), [id], { refreshMs: REFRESH_MS });
  const statsReq = useAsync(() => getMonitorStats(id), [id], { refreshMs: REFRESH_MS });
  const checksReq = useAsync(() => getMonitorChecks(id, range), [id, range], {
    refreshMs: REFRESH_MS,
  });
  const incidentsReq = useAsync(() => listIncidents({ monitorId: id }), [id], {
    refreshMs: REFRESH_MS,
  });

  const monitor = monitorReq.data?.monitor;
  useDocumentTitle(monitor?.name || 'Monitor');

  const refreshAll = () => {
    monitorReq.reload();
    statsReq.reload();
    checksReq.reload();
    incidentsReq.reload();
  };

  const run = async (action) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleCheckNow = () =>
    run(async () => {
      await checkNow(id);
      refreshAll();
    });

  const handleToggle = () =>
    run(async () => {
      const { monitor: updated } = await updateMonitor(id, { isActive: !monitor.isActive });
      monitorReq.setData({ monitor: updated });
    });

  const handleDelete = () => {
    if (!window.confirm(`Delete "${monitor.name}" and all of its history?`)) return;
    run(async () => {
      await deleteMonitor(id);
      navigate('/monitors', { replace: true });
    });
  };

  if (monitorReq.loading) return <Spinner label="Loading monitor…" />;
  if (!monitor) return <ErrorMessage error={monitorReq.error} onRetry={monitorReq.reload} />;

  const stats = statsReq.data?.stats;
  const points = checksReq.data?.points || [];
  const recent = (checksReq.data?.recent || []).slice(0, 10);
  const incidents = incidentsReq.data?.incidents || [];

  return (
    <div className="page">
      <Link to="/monitors" className="back-link">
        ← All monitors
      </Link>

      <div className="page__header">
        <div>
          <div className="title-row">
            <h1>{monitor.name}</h1>
            <StatusBadge status={monitorBadgeStatus(monitor)} />
          </div>
          <p className="text-muted monitor-meta">
            <span className="mono">
              {monitor.method} {monitor.url}
            </span>
            <span>{formatInterval(monitor.intervalMinutes)}</span>
            <span>expects HTTP {monitor.expectedStatus}</span>
            <span>timeout {monitor.timeoutMs} ms</span>
          </p>
        </div>
        <div className="button-row">
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={handleCheckNow}
          >
            {busy ? 'Checking…' : 'Check now'}
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={busy}
            onClick={handleToggle}
          >
            {monitor.isActive ? 'Pause' : 'Resume'}
          </button>
          <Link to={`/monitors/${id}/edit`} className="btn btn--secondary">
            Edit
          </Link>
          <button
            type="button"
            className="btn btn--danger-ghost"
            disabled={busy}
            onClick={handleDelete}
          >
            Delete
          </button>
        </div>
      </div>

      <ErrorMessage error={actionError} title="That action failed" />

      {stats?.openIncident && (
        <div className="alert alert--error" role="status">
          <div>
            <strong>Ongoing incident</strong>
            <p>
              {stats.openIncident.cause} · since {formatDateTime(stats.openIncident.startedAt)}
            </p>
          </div>
          <Link to={`/incidents/${stats.openIncident.id}`} className="btn btn--secondary btn--sm">
            View incident
          </Link>
        </div>
      )}

      <section className="stat-grid" aria-label="Monitor statistics">
        <StatCard label="Uptime 24h" value={formatPercent(stats?.uptime24h)} />
        <StatCard label="Uptime 7d" value={formatPercent(stats?.uptime7d)} />
        <StatCard label="Avg response 24h" value={formatMs(stats?.avgResponseTimeMs24h)} />
        <StatCard
          label="Last check"
          value={formatRelative(monitor.lastCheckedAt)}
          hint={formatMs(monitor.lastResponseTimeMs)}
        />
      </section>

      <section className="card">
        <div className="card__header">
          <h2 className="card__title">Response time</h2>
          <div className="segmented" role="group" aria-label="Chart range">
            {RANGES.map((option) => (
              <button
                key={option.value}
                type="button"
                className={range === option.value ? 'is-active' : ''}
                aria-pressed={range === option.value}
                onClick={() => setRange(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        {checksReq.error && !checksReq.data && (
          <ErrorMessage error={checksReq.error} onRetry={checksReq.reload} />
        )}
        {checksReq.loading ? (
          <Spinner label="Loading chart…" />
        ) : points.length === 0 ? (
          <EmptyState
            title="No checks in this range yet"
            message="Run a check now or wait for the next scheduled one."
          />
        ) : (
          <ResponseTimeChart points={points} range={range} />
        )}
      </section>

      <div className="dashboard-grid">
        <section className="card">
          <h2 className="card__title">Recent checks</h2>
          {recent.length === 0 ? (
            <p className="text-muted">No checks yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Result</th>
                    <th>Status code</th>
                    <th>Response</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((check) => (
                    <tr key={check.id}>
                      <td>{formatDateTime(check.checkedAt)}</td>
                      <td>
                        <StatusBadge status={check.status} />
                      </td>
                      <td>{check.statusCode ?? '—'}</td>
                      <td>{formatMs(check.responseTimeMs)}</td>
                      <td className="table__error">{check.error || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="card__title">Incidents</h2>
          {incidents.length === 0 ? (
            <p className="text-muted">No incidents for this monitor.</p>
          ) : (
            <IncidentList incidents={incidents} showMonitor={false} />
          )}
        </section>
      </div>
    </div>
  );
}
