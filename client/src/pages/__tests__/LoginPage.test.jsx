import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import LoginPage from '../LoginPage';
import { ApiError } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';

vi.mock('../../hooks/useAuth', () => ({ useAuth: vi.fn() }));

function renderLogin({ login = vi.fn().mockResolvedValue(undefined), notice = null } = {}) {
  useAuth.mockReturnValue({ login, notice });
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<p>Dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { login, user: userEvent.setup() };
}

describe('LoginPage', () => {
  it('shows required-field errors and sends no request when the form is empty', async () => {
    const { login, user } = renderLogin();

    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(login).not.toHaveBeenCalled();
  });

  it('rejects an invalid email address before calling the API', async () => {
    const { login, user } = renderLogin();

    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('logs in with trimmed credentials and goes to the dashboard', async () => {
    const { login, user } = renderLogin();

    await user.type(screen.getByLabelText('Email'), '  ada@example.com ');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(login).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'password123' });
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('shows the server error when the credentials are wrong', async () => {
    const login = vi.fn().mockRejectedValue(
      new ApiError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      }),
    );
    const { user } = renderLogin({ login });

    await user.type(screen.getByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  it('explains why the user was logged out', () => {
    renderLogin({ notice: 'Your session has expired, please log in again' });

    expect(screen.getByText('Your session has expired, please log in again')).toBeInTheDocument();
  });
});
