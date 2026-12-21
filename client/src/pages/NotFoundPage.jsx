import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import EmptyState from '../components/EmptyState';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <div className="page page--narrow">
      <EmptyState
        title="Page not found"
        message="The page you are looking for does not exist or has moved."
        action={
          <Link to="/" className="btn btn--primary">
            Go to dashboard
          </Link>
        }
      />
    </div>
  );
}
