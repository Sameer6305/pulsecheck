import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge';
import { formatDateTime, formatDuration } from '../utils/format';

export default function IncidentList({ incidents, showMonitor = true }) {
  return (
    <ul className="incident-list">
      {incidents.map((incident) => (
        <li key={incident.id} className="incident-list__item">
          <Link to={`/incidents/${incident.id}`} className="incident-list__link">
            <div className="incident-list__main">
              <StatusBadge status={incident.status} />
              {incident.status === 'open' && incident.acknowledgedAt && (
                <StatusBadge status="acknowledged" />
              )}
              {showMonitor && (
                <span className="incident-list__monitor">
                  {incident.monitor?.name || 'Deleted monitor'}
                </span>
              )}
            </div>
            <p className="incident-list__cause">{incident.cause || 'No error message recorded'}</p>
            <div className="incident-list__meta">
              <span>Started {formatDateTime(incident.startedAt)}</span>
              <span>
                {incident.status === 'open' ? 'Ongoing for ' : 'Lasted '}
                {formatDuration(incident.durationMs)}
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
