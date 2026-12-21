import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { createMonitor, getMonitor, updateMonitor } from '../api/monitors';
import { fieldErrorsFrom } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import MonitorForm from '../components/MonitorForm';
import Spinner from '../components/Spinner';
import ErrorMessage from '../components/ErrorMessage';

/** /monitors/new and /monitors/:id/edit share this page. */
export default function MonitorFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  useDocumentTitle(isEdit ? 'Edit monitor' : 'New monitor');
  const navigate = useNavigate();
  const [serverErrors, setServerErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);

  const existing = useAsync(() => (isEdit ? getMonitor(id) : Promise.resolve(null)), [id]);

  const handleSubmit = async (values) => {
    setSubmitError(null);
    setServerErrors({});
    try {
      const { monitor } = isEdit ? await updateMonitor(id, values) : await createMonitor(values);
      navigate(`/monitors/${monitor.id}`);
    } catch (error) {
      setServerErrors(fieldErrorsFrom(error));
      setSubmitError(error);
    }
  };

  if (existing.loading) return <Spinner label="Loading monitor…" />;
  if (isEdit && !existing.data) {
    return <ErrorMessage error={existing.error} onRetry={existing.reload} />;
  }

  return (
    <div className="page page--narrow">
      <Link to={isEdit ? `/monitors/${id}` : '/monitors'} className="back-link">
        ← Back
      </Link>
      <h1>{isEdit ? 'Edit monitor' : 'Add a monitor'}</h1>
      <p className="text-muted">
        PulseCheck sends a request on the schedule you choose. A response with a different status
        code, or no response before the timeout, counts as a failed check.
      </p>
      <ErrorMessage error={submitError} title="Could not save the monitor" />
      <div className="card">
        <MonitorForm
          initialValues={existing.data?.monitor}
          onSubmit={handleSubmit}
          onCancel={() => navigate(-1)}
          submitLabel={isEdit ? 'Save changes' : 'Create monitor'}
          serverErrors={serverErrors}
        />
      </div>
    </div>
  );
}
