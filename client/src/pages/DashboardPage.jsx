import { Link } from 'react-router-dom';
import { getDashboardSummary } from '../api/dashboard';
import { useAsync } from '../hooks/useAsync';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import Spinner from '../components/Spinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { monitorBadgeStatus } from '../utils/monitor';
import IncidentList from '../components/IncidentList';
import { formatMs, formatPercent, formatRelative } from '../utils/format';

const REFRESH_MS = 30000;

export default function DashboardPage() {
  useDocumentTitle('Dashboard');
  const { data, error, loading, reload } = useAsync(getDashboardSummary, [], {
    refreshMs: REFRESH_MS,
  });

  if (loading) return <Spinner label="Loading dashboard…" />;
  if (!data) return <ErrorMessage error={error} onRetry={reload} />;

  const { totals, monitors, recentIncidents } = data;

  return (
    <div className="page">
      <div className="page__header">
        <div>
          <h1>Dashboard</h1>
          <p className="text-muted">Refreshes every 30 seconds.</p>
        </div>
        <Link to="/monitors/new" className="btn btn--primary">
          Add monitor
        </Link>
      </div>

      {error && <ErrorMessage error={error} title="Could not refresh" onRetry={reload} />}

      <section className="stat-grid" aria-label="Overall status">
        <StatCard label="Monitors" value={totals.total} />
        <StatCard label="Up" value={totals.up} tone="up" />
        <StatCard label="Down" value={totals.down} tone={totals.down ? 'down' : 'neutral'} />
        <StatCard label="Paused" value={totals.paused} tone="muted" />
        <StatCard
          label="Open incidents"
          value={totals.openIncidents}
          tone={totals.openIncidents ? 'down' : 'neutral'}
        />
      </section>

      {monitors.length === 0 ? (
        <EmptyState
          title="No monitors yet"
          message="Add the URL of an API or website and PulseCheck will start checking it."
          action={
            <Link to="/monitors/new" className="btn btn--primary">
              Add your first monitor
            </Link>
          }
        />
      ) : (
        <>
          <section className="card">
            <h2 className="card__title">Monitors</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Uptime 24h</th>
                    <th>Uptime 7d</th>
                    <th>Avg response</th>
                    <th>Last check</th>
                  </tr>
                </thead>
                <tbody>
                  {monitors.map((monitor) => (
                    <tr key={monitor.id}>
                      <td>
                        <Link to={`/monitors/${monitor.id}`} className="table__primary">
                          {monitor.name}
                        </Link>
                        <span className="table__secondary">{monitor.url}</span>
                      </td>
                      <td>
                        <StatusBadge status={monitorBadgeStatus(monitor)} />
                      </td>
                      <td>{formatPercent(monitor.uptime24h)}</td>
                      <td>{formatPercent(monitor.uptime7d)}</td>
                      <td>{formatMs(monitor.avgResponseTimeMs24h)}</td>
                      <td>{formatRelative(monitor.lastCheckedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="card__header">
              <h2 className="card__title">Recent incidents</h2>
              <Link to="/incidents">View all</Link>
            </div>
            {recentIncidents.length === 0 ? (
              <p className="text-muted">No incidents. Everything has been healthy.</p>
            ) : (
              <IncidentList incidents={recentIncidents} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
