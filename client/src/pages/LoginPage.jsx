import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { fieldErrorsFrom } from '../api/client';
import { hasErrors, validateLogin } from '../utils/validators';
import FormField from '../components/FormField';
import AuthLayout from './AuthLayout';

export default function LoginPage() {
  useDocumentTitle('Log in');
  const { login, notice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) =>
    setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const found = validateLogin(values);
    setErrors(found);
    if (hasErrors(found)) return;

    setSubmitting(true);
    try {
      await login({ email: values.email.trim(), password: values.password });
      navigate(location.state?.from || '/', { replace: true });
    } catch (error) {
      setErrors(fieldErrorsFrom(error));
      setFormError(error.message);
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to see how your services are doing.">
      {notice && !formError && <div className="alert alert--info">{notice}</div>}
      {formError && (
        <div className="alert alert--error" role="alert">
          {formError}
        </div>
      )}
      <form className="form" onSubmit={handleSubmit} noValidate>
        <FormField id="login-email" label="Email" error={errors.email}>
          {(props) => (
            <input
              {...props}
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={update('email')}
            />
          )}
        </FormField>
        <FormField id="login-password" label="Password" error={errors.password}>
          {(props) => (
            <input
              {...props}
              type="password"
              autoComplete="current-password"
              value={values.password}
              onChange={update('password')}
            />
          )}
        </FormField>
        <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="auth__switch">
        New to PulseCheck? <Link to="/register">Create an account</Link>
      </p>
    </AuthLayout>
  );
}
