import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import MonitorForm from '../MonitorForm';

function renderForm(props = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(<MonitorForm onSubmit={onSubmit} submitLabel="Create monitor" {...props} />);
  return { onSubmit, user: userEvent.setup() };
}

describe('MonitorForm', () => {
  it('starts with sensible defaults', () => {
    renderForm();

    expect(screen.getByLabelText('HTTP method')).toHaveValue('GET');
    expect(screen.getByLabelText('Check every')).toHaveValue('5');
    expect(screen.getByLabelText('Expected status code')).toHaveValue(200);
    expect(screen.getByLabelText('Timeout (ms)')).toHaveValue(10000);
  });

  it('blocks submission and explains what is missing', async () => {
    const { onSubmit, user } = renderForm();

    await user.click(screen.getByRole('button', { name: 'Create monitor' }));

    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('URL is required')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a URL without http:// or https://', async () => {
    const { onSubmit, user } = renderForm();

    await user.type(screen.getByLabelText('Name'), 'API');
    await user.type(screen.getByLabelText('URL'), 'ftp://example.com');
    await user.click(screen.getByRole('button', { name: 'Create monitor' }));

    expect(
      screen.getByText('Enter a full http:// or https:// URL without a username or password'),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects an out-of-range timeout and status code', async () => {
    const { onSubmit, user } = renderForm();

    await user.type(screen.getByLabelText('Name'), 'API');
    await user.type(screen.getByLabelText('URL'), 'https://api.example.com');
    await user.clear(screen.getByLabelText('Timeout (ms)'));
    await user.type(screen.getByLabelText('Timeout (ms)'), '500');
    await user.clear(screen.getByLabelText('Expected status code'));
    await user.type(screen.getByLabelText('Expected status code'), '700');
    await user.click(screen.getByRole('button', { name: 'Create monitor' }));

    expect(screen.getByText('Enter a timeout between 1000 and 30000 ms')).toBeInTheDocument();
    expect(screen.getByText('Enter a status code between 100 and 599')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits trimmed values with numbers converted', async () => {
    const { onSubmit, user } = renderForm();

    await user.type(screen.getByLabelText('Name'), '  Public API ');
    await user.type(screen.getByLabelText('URL'), 'https://api.example.com/health');
    await user.selectOptions(screen.getByLabelText('HTTP method'), 'HEAD');
    await user.selectOptions(screen.getByLabelText('Check every'), '1');
    await user.click(screen.getByRole('button', { name: 'Create monitor' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Public API',
      url: 'https://api.example.com/health',
      method: 'HEAD',
      intervalMinutes: 1,
      expectedStatus: 200,
      timeoutMs: 10000,
    });
  });

  it('pre-fills the form when editing', () => {
    renderForm({
      initialValues: {
        name: 'Docs',
        url: 'https://docs.example.com',
        method: 'POST',
        intervalMinutes: 15,
        expectedStatus: 204,
        timeoutMs: 3000,
      },
    });

    expect(screen.getByLabelText('Name')).toHaveValue('Docs');
    expect(screen.getByLabelText('HTTP method')).toHaveValue('POST');
    expect(screen.getByLabelText('Check every')).toHaveValue('15');
    expect(screen.getByLabelText('Expected status code')).toHaveValue(204);
  });

  it('shows field errors returned by the server', () => {
    renderForm({ serverErrors: { url: 'URL is too long' } });

    expect(screen.getByText('URL is too long')).toBeInTheDocument();
  });
});
