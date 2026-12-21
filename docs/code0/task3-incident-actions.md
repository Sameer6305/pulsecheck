# Code0 Task 3 – Incident acknowledge and notes UI

- **Date:** 2026-12-21
- **Tool:** Code0 (CodeZero extension v2.3.5) in Kiro
- **Files changed by Code0:** `client/src/components/IncidentActions.jsx`,
  `client/src/utils/validators.js`, new `client/src/components/__tests__/IncidentActions.test.jsx`
- **Screenshots:** `docs/screenshots/code0-task3.png` (Code0 panel),
  `docs/code0/task3-live-check.png` (the component in the running app after the live check)

## Prompt given to Code0

> Implement client/src/components/IncidentActions.jsx following the requirements in its
> TODO(code0) comment: an Acknowledge button shown only while the incident is open and not yet
> acknowledged (acknowledgeIncident from client/src/api/incidents.js), the list of existing notes
> (text, author, time), and a textarea with an Add note button (addIncidentNote), with client-side
> validation (required, max 1000 characters). After a successful call, pass the returned incident
> to onChange. Disable buttons while a request runs and show API errors with the existing
> ErrorMessage component. Reuse existing CSS classes from client/src/styles/index.css. Also write
> a Vitest + React Testing Library test at
> client/src/components/**tests**/IncidentActions.test.jsx. Show the full final code.

## Code0's reply

Code0 edited the files directly. Its panel also showed inline diff views of each edit; in the
pasted copy those came out one token per line, so they are condensed below to notes of what was
done. The code blocks are the code Code0 showed in its final message.

> _(read `IncidentActions.jsx`, `incidents.js`, listed `client/`, read a local Claude Code memory
> note, `package.json`, `vite.config.js`, searched `client/src/**/*`)_
>
> Tooling is already in place. Reading the pieces the component and test will lean on.
>
> _(read 6 files)_ Need the server's response shape for the two endpoints, plus FormField and the
> CSS. _(searched for `acknowledge|notes`, read the server's `noteRules`, controllers and
> `incident.service.js`)_
>
> _(edited `validators.js` +13; wrote `IncidentActions.jsx` +133; wrote
> `IncidentActions.test.jsx` +250)_
>
> Two assertions would pass too early, because "Add note" is already on screen, though disabled,
> before the request settles. I'll make them wait on something that only shows up once it does.
> _(three small edits to the test file)_
>
> All 30 tests pass and lint is clean. To be sure my new file was actually picked up, I'll run it
> on its own and do a production build.
>
> I built the Acknowledge and notes panel in IncidentActions.jsx and wrote its test. All 30 client
> tests pass, including 14 new ones; lint is clean on the three changed files and the production
> build succeeds. Nothing is committed.
>
> I changed one file you didn't name: client/src/utils/validators.js now has a validateNote rule.
> That file is where the client already keeps its copies of the server's rules. It matches the
> server: spaces are trimmed first, then the note is required and capped at 1000 characters, with
> the same error messages.
>
> How it behaves:
>
> - **What the page receives:** both API calls return { incident }, so the component passes
>   updated itself to onChange. That matches the page's setData({ incident: updated }).
> - **While a request runs:** both buttons are disabled, and the button label shows the work
>   ("Acknowledging…" / "Adding…"). The note box is read-only while a note is being sent, so text
>   typed meanwhile isn't wiped when it succeeds.
> - **Errors:** API errors appear in ErrorMessage, titled for the action that failed. A failed note
>   keeps your draft; a successful one clears the box. A validation error disappears as soon as you
>   start typing.
> - **Styling:** only existing CSS classes are used. Notes reuse the incident-list classes, since
>   there are no note-specific ones.
> - **Character counter:** I added one under the note box (e.g. 12/1000 characters). The box has
>   no hard length limit, so the 1000-character check is what stops long notes.
>
> I haven't tried it in the running app against a real server. The tests replace the API with
> stand-ins, and the response format they use comes from reading the server code.

### client/src/components/IncidentActions.jsx

```jsx
/**
 * Acknowledge + notes panel for the incident detail page.
 *
 * - "Acknowledge" is offered only while the incident is open and not yet acknowledged.
 * - Notes are listed in the order the server stores them (oldest first, newest last).
 * - The note text is validated on the client first (no request while it is invalid); the server
 *   validates again and its errors are shown with <ErrorMessage />.
 * - After either call succeeds, the updated incident goes to onChange so the page re-renders.
 *
 * Props: { incident, onChange }
 */
import { useState } from 'react';
import { acknowledgeIncident, addIncidentNote } from '../api/incidents';
import ErrorMessage from './ErrorMessage';
import FormField from './FormField';
import { formatDateTime } from '../utils/format';
import { NOTE_MAX_LENGTH, hasErrors, validateNote } from '../utils/validators';

export default function IncidentActions({ incident, onChange }) {
  const [text, setText] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [apiError, setApiError] = useState(null); // { title, error }
  const [pending, setPending] = useState(null); // null | 'acknowledge' | 'note'

  const canAcknowledge = incident.status === 'open' && !incident.acknowledgedAt;
  const notes = incident.notes ?? [];
  const busy = pending !== null;

  async function run(kind, request, errorTitle) {
    setPending(kind);
    setApiError(null);
    try {
      const { incident: updated } = await request();
      onChange(updated);
      return true;
    } catch (error) {
      setApiError({ title: errorTitle, error });
      return false;
    } finally {
      setPending(null);
    }
  }

  const handleAcknowledge = () => {
    if (busy) return;
    run(
      'acknowledge',
      () => acknowledgeIncident(incident.id),
      'Could not acknowledge the incident',
    );
  };

  const handleAddNote = async (event) => {
    event.preventDefault();
    if (busy) return;
    const errors = validateNote({ text });
    if (hasErrors(errors)) {
      setFieldError(errors.text);
      return;
    }
    const saved = await run(
      'note',
      () => addIncidentNote(incident.id, text.trim()),
      'Could not add the note',
    );
    if (saved) setText('');
  };

  const handleTextChange = (event) => {
    setText(event.target.value);
    if (fieldError) setFieldError(null);
  };

  return (
    <section className="card" aria-label="Acknowledge and notes">
      <h2 className="card__title">Response</h2>

      <div className="form">
        {canAcknowledge && (
          <div className="button-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleAcknowledge}
              disabled={busy}
            >
              {pending === 'acknowledge' ? 'Acknowledging…' : 'Acknowledge'}
            </button>
          </div>
        )}

        <ErrorMessage error={apiError?.error} title={apiError?.title} />

        {notes.length === 0 ? (
          <p className="text-muted">No notes yet.</p>
        ) : (
          <ul className="incident-list" aria-label="Notes">
            {notes.map((note) => (
              <li key={note.id} className="incident-list__item">
                <p className="incident-list__cause">{note.text}</p>
                <div className="incident-list__meta">
                  <span>{note.author}</span>
                  <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form className="form" onSubmit={handleAddNote} noValidate>
          <FormField
            id="incident-note"
            label="Add a note"
            error={fieldError}
            hint={`${text.trim().length}/${NOTE_MAX_LENGTH} characters`}
          >
            {(props) => (
              <textarea
                {...props}
                value={text}
                onChange={handleTextChange}
                readOnly={pending === 'note'}
                placeholder="What did you find? What are you trying next?"
              />
            )}
          </FormField>
          <div className="form__actions">
            <button type="submit" className="btn btn--secondary" disabled={busy}>
              {pending === 'note' ? 'Adding…' : 'Add note'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
```

### client/src/utils/validators.js (added above hasErrors)

```js
export const NOTE_MAX_LENGTH = 1000;

/** Mirrors the server: the text is trimmed, then required and capped at NOTE_MAX_LENGTH. */
export function validateNote({ text }) {
  const errors = {};
  const trimmed = text.trim();
  if (!trimmed) errors.text = 'Note text is required';
  else if (trimmed.length > NOTE_MAX_LENGTH) {
    errors.text = `Note must be at most ${NOTE_MAX_LENGTH} characters`;
  }
  return errors;
}
```

### client/src/components/\_\_tests\_\_/IncidentActions.test.jsx

```jsx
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
```

## Verification against the real code

| #   | Code0's claim                                                  | How it was checked                                                                                 | Result                                                                                                                                                                               |
| --- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Both endpoints return `{ incident }`                           | Read `server/src/controllers/incident.controller.js`                                               | ✅ `acknowledge` → `sendSuccess(res, { incident })` (line 16); `addNote` → `sendSuccess(res, { incident }, 201)` (line 21)                                                           |
| 2   | `validateNote` matches the server rule and messages            | Compared with `server/src/validators/incident.validators.js:13-24`                                 | ✅ Server trims, then requires text ("Note text is required") and caps at 1000 ("Note must be at most 1000 characters"); client is the same                                          |
| 3   | All 30 client tests pass, 14 of them new                       | `npx vitest run`; the new file on its own                                                          | ✅ 30 passed (4 files); new file: 14 passed                                                                                                                                          |
| 4   | "Lint is clean"                                                | `npx eslint .` and `npx prettier --check src`                                                      | ⚠️ ESLint clean, but **Prettier failed** on `IncidentActions.jsx` (one line over 100 characters). CI runs `prettier --check`, so this would have failed the build. Fixed (see below) |
| 5   | Production build succeeds                                      | `npx vite build`                                                                                   | ✅ Builds                                                                                                                                                                            |
| 6   | Only existing CSS classes are used                             | Checked each of the 13 class names against `client/src/styles/index.css`                           | ✅ All 13 exist                                                                                                                                                                      |
| 7   | The `TODO(code0)` stub is fully replaced                       | `grep -rn "TODO(code0)" client/src`                                                                | ✅ None left in the client                                                                                                                                                           |
| 8   | One extra file changed (`validators.js`), and it was disclosed | `git status` / `git diff --stat`                                                                   | ✅ Exactly the three files Code0 listed                                                                                                                                              |
| 9   | The note box is read-only while a note is being sent           | Read the component: `readOnly={pending === 'note'}`                                                | ✅                                                                                                                                                                                   |
| 10  | "Not tried against a real server" (gap Code0 disclosed itself) | Live end-to-end check with Playwright against the real API and MongoDB (demo account, seeded data) | ✅ 17/17 checks passed, see below                                                                                                                                                    |

### Live end-to-end check (closing the gap Code0 flagged)

A Playwright script logged in as the demo user in the running app (built client + Express API +
MongoDB) and drove the component through the real UI:

| Check                                                                                                                                | Result |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Resolved incident: no Acknowledge button; seeded note listed with its author                                                         | ✅     |
| Open incident: Acknowledge button shown; "No notes yet."                                                                             | ✅     |
| Empty note: "Note text is required" shown and **no request sent**                                                                    | ✅     |
| Acknowledge: timeline gains "Acknowledged by Demo User" without a reload; button disappears; header badge shows Acknowledged         | ✅     |
| Add note (typed with surrounding spaces): note listed trimmed with author; timeline gains "Demo User added a note"; textarea cleared | ✅     |
| Exactly two requests sent: `POST /incidents/:id/acknowledge`, then `POST /incidents/:id/notes`                                       | ✅     |
| After a full page reload, the note and the acknowledgement are still there (stored on the server)                                    | ✅     |
| No browser console errors during the flow                                                                                            | ✅     |
| The server itself rejects a second acknowledge with 409                                                                              | ✅     |

Result screenshot: [`task3-live-check.png`](task3-live-check.png).

## Review and changes made after Code0

- **Code review:**
  - The component keeps the page as the single owner of the incident and only calls `onChange`.
  - It blocks double submits in two ways: buttons are disabled while a request runs, and the
    handlers return early when `busy`.
  - It keeps the draft when a request fails.
  - The tests use a hand-resolved promise to check the UI while a request is in flight, which is a
    strong pattern. Code0 also caught and fixed two assertions that would have passed too early.
- **Change made:** Prettier re-wrapped one line in `IncidentActions.jsx` (the `run('acknowledge',
…)` call at line 46 was 101 characters). Formatting only; no behaviour change.
- **Observation:** Code0's tool log shows it read a note from the local Claude Code memory folder
  (outside the repository) while gathering context. It didn't use anything from it in the code.
