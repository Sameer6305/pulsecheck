import { useSearchParams } from 'react-router-dom';
import { listIncidents } from '../api/incidents';
import { useAsync } from '../hooks/useAsync';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import Spinner from '../components/Spinner';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import IncidentList from '../components/IncidentList';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
];

export default function IncidentsPage() {
  useDocumentTitle('Incidents');
  // The filter lives in the URL (?status=open), so it survives refreshes and can be shared.
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') || '';

  const { data, error, loading, reload } = useAsync(
    () => listIncidents(status ? { status } : {}),
    [status],
    { refreshMs: 30000 },
  );

  const setFilter = (value) => setSearchParams(value ? { status: value } : {});

  return (
    <div className="page">
      <div className="page__header">
        <h1>Incidents</h1>
        <div className="segmented" role="group" aria-label="Filter incidents">
          {FILTERS.map((filter) => (
            <button
              key={filter.value || 'all'}
              type="button"
              className={status === filter.value ? 'is-active' : ''}
              aria-pressed={status === filter.value}
              onClick={() => setFilter(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <Spinner label="Loading incidents…" />
      ) : !data ? (
        <ErrorMessage error={error} onRetry={reload} />
      ) : data.incidents.length === 0 ? (
        <EmptyState
          title={status ? `No ${status} incidents` : 'No incidents yet'}
          message="An incident opens automatically after 3 failed checks in a row and resolves when the monitor recovers."
        />
      ) : (
        <div className="card">
          <IncidentList incidents={data.incidents} />
        </div>
      )}
    </div>
  );
}
