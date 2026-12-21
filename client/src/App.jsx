import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute, { PublicOnlyRoute } from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import MonitorsPage from './pages/MonitorsPage';
import MonitorFormPage from './pages/MonitorFormPage';
import IncidentsPage from './pages/IncidentsPage';
import IncidentDetailPage from './pages/IncidentDetailPage';
import NotFoundPage from './pages/NotFoundPage';
import Spinner from './components/Spinner';

// The detail page pulls in the charting library (Recharts); load it only when needed.
const MonitorDetailPage = lazy(() => import('./pages/MonitorDetailPage'));

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="monitors" element={<MonitorsPage />} />
          <Route path="monitors/new" element={<MonitorFormPage />} />
          <Route
            path="monitors/:id"
            element={
              <Suspense fallback={<Spinner label="Loading monitor…" />}>
                <MonitorDetailPage />
              </Suspense>
            }
          />
          <Route path="monitors/:id/edit" element={<MonitorFormPage />} />
          <Route path="incidents" element={<IncidentsPage />} />
          <Route path="incidents/:id" element={<IncidentDetailPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
