import Logo from '../components/Logo';

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="auth">
      <div className="auth__panel">
        <div className="auth__brand">
          <Logo size={34} />
          <span>PulseCheck</span>
        </div>
        <h1>{title}</h1>
        <p className="text-muted">{subtitle}</p>
        {children}
      </div>
      <aside className="auth__aside" aria-hidden="true">
        <h2>Know when your APIs go down. Before your users do.</h2>
        <ul>
          <li>Checks every 1, 5 or 15 minutes</li>
          <li>Incidents open automatically after 3 failed checks</li>
          <li>Response-time history and uptime at a glance</li>
        </ul>
      </aside>
    </div>
  );
}
