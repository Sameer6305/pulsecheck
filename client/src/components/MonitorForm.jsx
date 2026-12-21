/**
 * Create / edit form for a monitor. Validates on the client first (no request is sent while
 * anything is invalid), then shows any field errors the server returns via `serverErrors`.
 */
import { useState } from 'react';
import FormField from './FormField';
import { CHECK_INTERVALS, HTTP_METHODS, hasErrors, validateMonitor } from '../utils/validators';

const DEFAULTS = {
  name: '',
  url: '',
  method: 'GET',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutMs: 10000,
};

function toFormValues(monitor) {
  if (!monitor) return DEFAULTS;
  return Object.fromEntries(
    Object.keys(DEFAULTS).map((key) => [key, monitor[key] ?? DEFAULTS[key]]),
  );
}

export default function MonitorForm({
  initialValues,
  onSubmit,
  onCancel,
  submitLabel = 'Save',
  serverErrors = {},
}) {
  const [values, setValues] = useState(() => toFormValues(initialValues));
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const allErrors = { ...serverErrors, ...errors };

  const update = (field) => (event) => {
    setValues((prev) => ({ ...prev, [field]: event.target.value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateMonitor(values);
    setErrors(found);
    if (hasErrors(found)) return;

    setSubmitting(true);
    try {
      await onSubmit({
        name: values.name.trim(),
        url: values.url.trim(),
        method: values.method,
        intervalMinutes: Number(values.intervalMinutes),
        expectedStatus: Number(values.expectedStatus),
        timeoutMs: Number(values.timeoutMs),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <FormField id="monitor-name" label="Name" error={allErrors.name}>
        {(props) => (
          <input
            {...props}
            value={values.name}
            onChange={update('name')}
            placeholder="Public API"
          />
        )}
      </FormField>

      <FormField
        id="monitor-url"
        label="URL"
        error={allErrors.url}
        hint="The full address to check, including http:// or https://"
      >
        {(props) => (
          <input
            {...props}
            type="url"
            value={values.url}
            onChange={update('url')}
            placeholder="https://api.example.com/health"
          />
        )}
      </FormField>

      <div className="form__row">
        <FormField id="monitor-method" label="HTTP method" error={allErrors.method}>
          {(props) => (
            <select {...props} value={values.method} onChange={update('method')}>
              {HTTP_METHODS.map((method) => (
                <option key={method}>{method}</option>
              ))}
            </select>
          )}
        </FormField>

        <FormField id="monitor-interval" label="Check every" error={allErrors.intervalMinutes}>
          {(props) => (
            <select {...props} value={values.intervalMinutes} onChange={update('intervalMinutes')}>
              {CHECK_INTERVALS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes === 1 ? '1 minute' : `${minutes} minutes`}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>

      <div className="form__row">
        <FormField
          id="monitor-status"
          label="Expected status code"
          error={allErrors.expectedStatus}
        >
          {(props) => (
            <input
              {...props}
              type="number"
              min="100"
              max="599"
              value={values.expectedStatus}
              onChange={update('expectedStatus')}
            />
          )}
        </FormField>

        <FormField id="monitor-timeout" label="Timeout (ms)" error={allErrors.timeoutMs}>
          {(props) => (
            <input
              {...props}
              type="number"
              min="1000"
              max="30000"
              step="500"
              value={values.timeoutMs}
              onChange={update('timeoutMs')}
            />
          )}
        </FormField>
      </div>

      <div className="form__actions">
        {onCancel && (
          <button type="button" className="btn btn--secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
