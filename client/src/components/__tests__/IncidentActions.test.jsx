import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import IncidentActions from '../IncidentActions';
import { ApiError } from '../../api/client';
import { acknowledgeIncident, addIncidentNote } from '../../api/incidents';

vi.mock('../../api/incidents', () => ({
  acknowledgeIncident: vi.fn(),
  addIncidentNote: vi.fn(),
}));

const baseIncident = {
  id: 'inc-1',
  status: 'open',
  acknowledgedAt: null,
  notes: [],
  timeline: [],
};

function renderActions(incident = {}) {
  const onChange = vi.fn();
  render(<IncidentActions incident={{ ...baseIncident, ...incident }} onChange={onChange} />);
  return { onChange, user: userEvent.setup() };
}

/** A promise the test resolves or rejects by hand, to look at the UI while a request runs. */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const acknowledgeButton = () => screen.queryByRole('button', { name: /acknowledg/i });
const addNoteButton = () => screen.getByRole('button', { name: /add(ing)? note|adding/i });
const noteField = () => screen.getByLabelText('Add a note');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('IncidentActions', () => {
  describe('Acknowledge button', () => {
    it('is shown while the incident is open and not acknowledged', () => {
      renderActions();
      expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeInTheDocument();
    });

    it('is hidden once the incident is acknowledged', () => {
      renderActions({ acknowledgedAt: '2026-12-20T10:00:00.000Z' });
      expect(acknowledgeButton()).not.toBeInTheDocument();
    });

    it('is hidden when the incident is resolved', () => {
      renderActions({ status: 'resolved', resolvedAt: '2026-12-20T11:00:00.000Z' });
      expect(acknowledgeButton()).not.toBeInTheDocument();
    });

    it('acknowledges the incident and passes the updated incident to onChange', async () => {
      const updated = { ...baseIncident, acknowledgedAt: '2026-12-21T09:00:00.000Z' };
      const request = deferred();
      acknowledgeIncident.mockReturnValue(request.promise);
      const { onChange, user } = renderActions();

      await user.click(screen.getByRole('button', { name: 'Acknowledge' }));

      expect(acknowledgeIncident).toHaveBeenCalledWith('inc-1');
      expect(screen.getByRole('button', { name: 'Acknowledging…' })).toBeDisabled();
      expect(addNoteButton()).toBeDisabled();

      request.resolve({ incident: updated });

      // onChange is a mock, so the prop stays unacknowledged and the label switches back.
      expect(await screen.findByRole('button', { name: 'Acknowledge' })).toBeEnabled();
      expect(addNoteButton()).toBeEnabled();
      expect(onChange).toHaveBeenCalledWith(updated);
    });

    it('shows the API error and keeps the incident unchanged when acknowledging fails', async () => {
      acknowledgeIncident.mockRejectedValue(
        new ApiError({
          status: 409,
          code: 'CONFLICT',
          message: 'This incident is already acknowledged',
        }),
      );
      const { onChange, user } = renderActions();

      await user.click(screen.getByRole('button', { name: 'Acknowledge' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Could not acknowledge the incident');
      expect(alert).toHaveTextContent('This incident is already acknowledged');
      expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeEnabled();
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('notes list', () => {
    it('says so when there are no notes', () => {
      renderActions();
      expect(screen.getByText('No notes yet.')).toBeInTheDocument();
    });

    it('lists each note with its text, author and time, newest last', () => {
      renderActions({
        notes: [
          {
            id: 'n1',
            text: 'Database is refusing connections',
            author: 'Ada',
            createdAt: '2026-12-20T10:05:00.000Z',
          },
          {
            id: 'n2',
            text: 'Restarted the primary, watching it',
            author: 'Grace',
            createdAt: '2026-12-20T10:20:00.000Z',
          },
        ],
      });

      const items = within(screen.getByRole('list', { name: 'Notes' })).getAllByRole('listitem');
      expect(items).toHaveLength(2);

      expect(items[0]).toHaveTextContent('Database is refusing connections');
      expect(items[0]).toHaveTextContent('Ada');
      expect(items[0].querySelector('time')).toHaveAttribute(
        'datetime',
        '2026-12-20T10:05:00.000Z',
      );

      expect(items[1]).toHaveTextContent('Restarted the primary, watching it');
      expect(items[1]).toHaveTextContent('Grace');
      expect(items[1].querySelector('time')).toHaveAttribute(
        'datetime',
        '2026-12-20T10:20:00.000Z',
      );
    });
  });

  describe('adding a note', () => {
    it('requires text and sends no request when it is empty or only spaces', async () => {
      const { onChange, user } = renderActions();

      await user.click(screen.getByRole('button', { name: 'Add note' }));
      expect(screen.getByText('Note text is required')).toBeInTheDocument();
      expect(noteField()).toHaveAttribute('aria-invalid', 'true');

      await user.type(noteField(), '   ');
      await user.click(screen.getByRole('button', { name: 'Add note' }));
      expect(screen.getByText('Note text is required')).toBeInTheDocument();

      expect(addIncidentNote).not.toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
    });

    it('rejects a note longer than 1000 characters', async () => {
      const { user } = renderActions();

      await user.click(noteField());
      await user.paste('x'.repeat(1001));
      await user.click(screen.getByRole('button', { name: 'Add note' }));

      expect(screen.getByText('Note must be at most 1000 characters')).toBeInTheDocument();
      expect(addIncidentNote).not.toHaveBeenCalled();
    });

    it('accepts a note of exactly 1000 characters', async () => {
      addIncidentNote.mockResolvedValue({ incident: baseIncident });
      const { user } = renderActions();

      await user.click(noteField());
      await user.paste('x'.repeat(1000));
      await user.click(screen.getByRole('button', { name: 'Add note' }));

      expect(addIncidentNote).toHaveBeenCalledWith('inc-1', 'x'.repeat(1000));
    });

    it('clears the validation error as soon as the user types', async () => {
      const { user } = renderActions();

      await user.click(screen.getByRole('button', { name: 'Add note' }));
      expect(screen.getByText('Note text is required')).toBeInTheDocument();

      await user.type(noteField(), 'a');
      expect(screen.queryByText('Note text is required')).not.toBeInTheDocument();
    });

    it('sends the trimmed text, disables buttons meanwhile, then reports and clears', async () => {
      const updated = {
        ...baseIncident,
        notes: [
          { id: 'n1', text: 'Rolled back', author: 'Ada', createdAt: '2026-12-21T09:00:00.000Z' },
        ],
      };
      const request = deferred();
      addIncidentNote.mockReturnValue(request.promise);
      const { onChange, user } = renderActions();

      await user.type(noteField(), '  Rolled back  ');
      await user.click(screen.getByRole('button', { name: 'Add note' }));

      expect(addIncidentNote).toHaveBeenCalledWith('inc-1', 'Rolled back');
      expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeDisabled();

      request.resolve({ incident: updated });

      expect(await screen.findByRole('button', { name: 'Add note' })).toBeEnabled();
      expect(onChange).toHaveBeenCalledWith(updated);
      expect(noteField()).toHaveValue('');
    });

    it('shows the API error and keeps the draft when adding fails', async () => {
      addIncidentNote.mockRejectedValue(
        new ApiError({ code: 'NETWORK_ERROR', message: 'Cannot reach the server.' }),
      );
      const { onChange, user } = renderActions();

      await user.type(noteField(), 'Still down');
      await user.click(screen.getByRole('button', { name: 'Add note' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Could not add the note');
      expect(alert).toHaveTextContent('Cannot reach the server.');
      expect(noteField()).toHaveValue('Still down');
      expect(screen.getByRole('button', { name: 'Add note' })).toBeEnabled();
      expect(onChange).not.toHaveBeenCalled();
    });

    it('clears an earlier API error when the next request succeeds', async () => {
      addIncidentNote
        .mockRejectedValueOnce(new ApiError({ message: 'Cannot reach the server.' }))
        .mockResolvedValueOnce({ incident: baseIncident });
      const { user } = renderActions();

      await user.type(noteField(), 'Retry me');
      await user.click(screen.getByRole('button', { name: 'Add note' }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Add note' }));
      await waitFor(() => expect(noteField()).toHaveValue(''));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(addIncidentNote).toHaveBeenCalledTimes(2);
    });
  });
});
