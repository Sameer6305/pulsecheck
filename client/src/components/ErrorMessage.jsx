export default function ErrorMessage({ error, onRetry, title = 'Something went wrong' }) {
  if (!error) return null;
  return (
    <div className="alert alert--error" role="alert">
      <div>
        <strong>{title}</strong>
        <p>{error.message || String(error)}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
