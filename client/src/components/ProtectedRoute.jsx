import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Spinner from './Spinner';

/** Renders child routes only for a logged-in user; otherwise sends them to /login and back. */
export default function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Spinner fullPage label="Checking your session…" />;
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

/** Login and register pages: a logged-in user goes straight to the dashboard. */
export function PublicOnlyRoute() {
  const { status } = useAuth();
  if (status === 'loading') return <Spinner fullPage label="Checking your session…" />;
  if (status === 'authenticated') return <Navigate to="/" replace />;
  return <Outlet />;
}
