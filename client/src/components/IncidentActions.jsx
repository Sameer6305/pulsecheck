/**
 * Acknowledge + notes panel for the incident detail page.
 *
 * - "Acknowledge" is offered only while the incident is open and not yet acknowledged.
 * - Notes are listed in the order the server stores them (oldest first, newest last).
 * - The note text is validated on the client first (no request while it is invalid); the server
 *   validates again and its errors are shown with <ErrorMessage />.
 * - After either call succeeds, the updated incident goes to onChange so the page re-renders.
 *
 * Props: { incident, onChange }
 */
import { useState } from 'react';
import { acknowledgeIncident, addIncidentNote } from '../api/incidents';
import ErrorMessage from './ErrorMessage';
import FormField from './FormField';
import { formatDateTime } from '../utils/format';
import { NOTE_MAX_LENGTH, hasErrors, validateNote } from '../utils/validators';

export default function IncidentActions({ incident, onChange }) {
  const [text, setText] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [apiError, setApiError] = useState(null); // { title, error }
  const [pending, setPending] = useState(null); // null | 'acknowledge' | 'note'

  const canAcknowledge = incident.status === 'open' && !incident.acknowledgedAt;
  const notes = incident.notes ?? [];
  const busy = pending !== null;

  async function run(kind, request, errorTitle) {
    setPending(kind);
    setApiError(null);
    try {
      const { incident: updated } = await request();
      onChange(updated);
      return true;
    } catch (error) {
      setApiError({ title: errorTitle, error });
      return false;
    } finally {
      setPending(null);
    }
  }

  const handleAcknowledge = () => {
    if (busy) return;
    run(
      'acknowledge',
      () => acknowledgeIncident(incident.id),
      'Could not acknowledge the incident',
    );
  };

  const handleAddNote = async (event) => {
    event.preventDefault();
    if (busy) return;
    const errors = validateNote({ text });
    if (hasErrors(errors)) {
      setFieldError(errors.text);
      return;
    }
    const saved = await run(
      'note',
      () => addIncidentNote(incident.id, text.trim()),
      'Could not add the note',
    );
    if (saved) setText('');
  };

  const handleTextChange = (event) => {
    setText(event.target.value);
    if (fieldError) setFieldError(null);
  };

  return (
    <section className="card" aria-label="Acknowledge and notes">
      <h2 className="card__title">Response</h2>

      <div className="form">
        {canAcknowledge && (
          <div className="button-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleAcknowledge}
              disabled={busy}
            >
              {pending === 'acknowledge' ? 'Acknowledging…' : 'Acknowledge'}
            </button>
          </div>
        )}

        <ErrorMessage error={apiError?.error} title={apiError?.title} />

        {notes.length === 0 ? (
          <p className="text-muted">No notes yet.</p>
        ) : (
          <ul className="incident-list" aria-label="Notes">
            {notes.map((note) => (
              <li key={note.id} className="incident-list__item">
                <p className="incident-list__cause">{note.text}</p>
                <div className="incident-list__meta">
                  <span>{note.author}</span>
                  <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form className="form" onSubmit={handleAddNote} noValidate>
          <FormField
            id="incident-note"
            label="Add a note"
            error={fieldError}
            hint={`${text.trim().length}/${NOTE_MAX_LENGTH} characters`}
          >
            {(props) => (
              <textarea
                {...props}
                value={text}
                onChange={handleTextChange}
                readOnly={pending === 'note'}
                placeholder="What did you find? What are you trying next?"
              />
            )}
          </FormField>
          <div className="form__actions">
            <button type="submit" className="btn btn--secondary" disabled={busy}>
              {pending === 'note' ? 'Adding…' : 'Add note'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
