/**
 * TODO(code0): task 3 — build this component with Code0.
 *
 * Acknowledge + notes UI for the incident detail page. Requirements:
 *   - "Acknowledge" button, shown only while the incident is open and not yet acknowledged;
 *     calls acknowledgeIncident(incident.id) from src/api/incidents.js
 *   - list of existing notes (incident.notes: [{ id, text, author, createdAt }]), newest last
 *   - textarea + "Add note" button; client-side validation (required, max 1000 characters);
 *     calls addIncidentNote(incident.id, text)
 *   - after either call succeeds, pass the returned incident to onChange(updatedIncident)
 *     so the page (and its timeline) re-renders
 *   - disable buttons while a request is running; show API errors with <ErrorMessage />
 *
 * Props: { incident, onChange }
 */
export default function IncidentActions() {
  return (
    <section className="card card--muted" aria-label="Acknowledge and notes">
      <h2 className="card__title">Response</h2>
      <p className="text-muted">Acknowledging incidents and adding notes is coming soon.</p>
    </section>
  );
}
