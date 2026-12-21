const LABELS = {
  up: 'Up',
  down: 'Down',
  unknown: 'Pending',
  paused: 'Paused',
  open: 'Open',
  resolved: 'Resolved',
  acknowledged: 'Acknowledged',
};

/** Coloured pill for monitor states (up/down/unknown/paused) and incident states. */
export default function StatusBadge({ status }) {
  return (
    <span className={`badge badge--${status}`}>
      <span className="badge__dot" aria-hidden="true" />
      {LABELS[status] || status}
    </span>
  );
}
