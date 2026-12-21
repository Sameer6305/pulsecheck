import { Link, useParams } from 'react-router-dom';
import { getIncident } from '../api/incidents';
import { useAsync } from '../hooks/useAsync';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import Spinner from '../components/Spinner';
import ErrorMessage from '../components/ErrorMessage';
import StatusBadge from '../components/StatusBadge';
import IncidentTimeline from '../components/IncidentTimeline';
import IncidentActions from '../components/IncidentActions';
import { formatDateTime, formatDuration } from '../utils/format';

export default function IncidentDetailPage() {
  const { id } = useParams();
  const { data, error, loading, reload, setData } = useAsync(() => getIncident(id), [id], {
    refreshMs: 30000,
  });
  const incident = data?.incident;
  useDocumentTitle(incident ? `Incident: ${incident.monitor?.name ?? 'monitor'}` : 'Incident');

  if (loading) return <Spinner label="Loading incident…" />;
  if (!incident) return <ErrorMessage error={error} onRetry={reload} />;

  return (
    <div className="page">
      <Link to="/incidents" className="back-link">
        ← All incidents
      </Link>

      <div className="page__header">
        <div>
          <div className="title-row">
            <h1>{incident.monitor?.name || 'Deleted monitor'}</h1>
            <StatusBadge status={incident.status} />
            {incident.acknowledgedAt && incident.status === 'open' && (
              <StatusBadge status="acknowledged" />
            )}
          </div>
          {incident.monitor && (
            <p className="text-muted mono">
              {incident.monitor.method} {incident.monitor.url}
            </p>
          )}
        </div>
        {incident.monitor && (
          <Link to={`/monitors/${incident.monitor.id}`} className="btn btn--secondary">
            View monitor
          </Link>
        )}
      </div>

      <section className="card">
        <dl className="details">
          <div>
            <dt>Cause</dt>
            <dd>{incident.cause || '—'}</dd>
          </div>
          <div>
            <dt>Started</dt>
            <dd>{formatDateTime(incident.startedAt)}</dd>
          </div>
          <div>
            <dt>Resolved</dt>
            <dd>{incident.resolvedAt ? formatDateTime(incident.resolvedAt) : 'Ongoing'}</dd>
          </div>
          <div>
            <dt>{incident.status === 'open' ? 'Ongoing for' : 'Duration'}</dt>
            <dd>{formatDuration(incident.durationMs)}</dd>
          </div>
        </dl>
      </section>

      <div className="dashboard-grid">
        <section className="card">
          <h2 className="card__title">Timeline</h2>
          <IncidentTimeline events={incident.timeline} />
        </section>
        <IncidentActions
          incident={incident}
          onChange={(updated) => setData({ incident: updated })}
        />
      </div>
    </div>
  );
}
