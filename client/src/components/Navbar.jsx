import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Logo from './Logo';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="navbar">
      <div className="navbar__inner">
        <NavLink to="/" className="navbar__brand">
          <Logo /> PulseCheck
        </NavLink>
        <nav className="navbar__links" aria-label="Main">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/monitors">Monitors</NavLink>
          <NavLink to="/incidents">Incidents</NavLink>
        </nav>
        <div className="navbar__user">
          <span className="navbar__name">{user?.name}</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}
