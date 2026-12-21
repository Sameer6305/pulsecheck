import { useState } from 'react';
import { Link } from 'react-router-dom';
import { checkNow, deleteMonitor, listMonitors, updateMonitor } from '../api/monitors';
import { useAsync } from '../hooks/useAsync';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import Spinner from '../components/Spinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { monitorBadgeStatus } from '../utils/monitor';
import { formatInterval, formatMs, formatRelative } from '../utils/format';

export default function MonitorsPage() {
  useDocumentTitle('Monitors');
  const { data, error, loading, reload, setData } = useAsync(listMonitors, []);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);

  const replaceMonitor = (updated) =>
    setData({ monitors: data.monitors.map((m) => (m.id === updated.id ? updated : m)) });

  const runAction = async (monitorId, action) => {
    setBusyId(monitorId);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  };

  const handleCheck = (monitor) =>
    runAction(monitor.id, async () => replaceMonitor((await checkNow(monitor.id)).monitor));

  const handleToggle = (monitor) =>
    runAction(monitor.id, async () =>
      replaceMonitor((await updateMonitor(monitor.id, { isActive: !monitor.isActive })).monitor),
    );

  const handleDelete = (monitor) => {
    if (!window.confirm(`Delete "${monitor.name}" and all of its history?`)) return;
    runAction(monitor.id, async () => {
      await deleteMonitor(monitor.id);
      setData({ monitors: data.monitors.filter((m) => m.id !== monitor.id) });
    });
  };

  if (loading) return <Spinner label="Loading monitors…" />;
  if (!data) return <ErrorMessage error={error} onRetry={reload} />;

  return (
    <div className="page">
      <div className="page__header">
        <h1>Monitors</h1>
        <Link to="/monitors/new" className="btn btn--primary">
          Add monitor
        </Link>
      </div>

      <ErrorMessage error={actionError} title="That action failed" />

      {data.monitors.length === 0 ? (
        <EmptyState
          title="No monitors yet"
          message="A monitor checks one URL on a schedule and records whether it responded as expected."
          action={
            <Link to="/monitors/new" className="btn btn--primary">
              Add your first monitor
            </Link>
          }
        />
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Schedule</th>
                  <th>Last response</th>
                  <th>Last check</th>
                  <th className="table__actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.monitors.map((monitor) => {
                  const busy = busyId === monitor.id;
                  return (
                    <tr key={monitor.id}>
                      <td>
                        <Link to={`/monitors/${monitor.id}`} className="table__primary">
                          {monitor.name}
                        </Link>
                        <span className="table__secondary">
                          {monitor.method} {monitor.url}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={monitorBadgeStatus(monitor)} />
                      </td>
                      <td>{formatInterval(monitor.intervalMinutes)}</td>
                      <td>{formatMs(monitor.lastResponseTimeMs)}</td>
                      <td>{formatRelative(monitor.lastCheckedAt)}</td>
                      <td>
                        <div className="table__actions">
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={busy}
                            onClick={() => handleCheck(monitor)}
                          >
                            {busy ? 'Working…' : 'Check now'}
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            disabled={busy}
                            onClick={() => handleToggle(monitor)}
                          >
                            {monitor.isActive ? 'Pause' : 'Resume'}
                          </button>
                          <Link
                            to={`/monitors/${monitor.id}/edit`}
                            className="btn btn--ghost btn--sm"
                          >
                            Edit
                          </Link>
                          <button
                            type="button"
                            className="btn btn--danger-ghost btn--sm"
                            disabled={busy}
                            onClick={() => handleDelete(monitor)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
