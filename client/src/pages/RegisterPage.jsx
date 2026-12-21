import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { fieldErrorsFrom } from '../api/client';
import { hasErrors, validateRegister } from '../utils/validators';
import FormField from '../components/FormField';
import AuthLayout from './AuthLayout';

export default function RegisterPage() {
  useDocumentTitle('Create account');
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) =>
    setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const found = validateRegister(values);
    setErrors(found);
    if (hasErrors(found)) return;

    setSubmitting(true);
    try {
      await register({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      navigate('/', { replace: true });
    } catch (error) {
      setErrors(fieldErrorsFrom(error));
      setFormError(error.message);
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="Start monitoring your APIs in a minute.">
      {formError && (
        <div className="alert alert--error" role="alert">
          {formError}
        </div>
      )}
      <form className="form" onSubmit={handleSubmit} noValidate>
        <FormField id="register-name" label="Name" error={errors.name}>
          {(props) => (
            <input {...props} autoComplete="name" value={values.name} onChange={update('name')} />
          )}
        </FormField>
        <FormField id="register-email" label="Email" error={errors.email}>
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
        <FormField
          id="register-password"
          label="Password"
          error={errors.password}
          hint="8 to 72 characters"
        >
          {(props) => (
            <input
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.password}
              onChange={update('password')}
            />
          )}
        </FormField>
        <FormField id="register-confirm" label="Confirm password" error={errors.confirmPassword}>
          {(props) => (
            <input
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.confirmPassword}
              onChange={update('confirmPassword')}
            />
          )}
        </FormField>
        <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="auth__switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
