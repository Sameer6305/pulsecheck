# PulseCheck architecture

A plain-English walkthrough of how PulseCheck is put together. Part 1 is the big picture,
Part 2 follows four real requests end to end, Part 3 goes through every file, and Part 4 lists the
design decisions worth being able to defend.

---

## Part 1 – The big picture

PulseCheck has three running pieces and one background job:

```
 Browser (React SPA)  ──HTTP /api──▶  Express API  ──Mongoose──▶  MongoDB
                                         │
                                         └─ node-cron, every minute ──▶  HTTP probe to each due monitor
```

- **Client** (`client/`): a React single-page app built with Vite. It never talks to MongoDB. It
  calls the REST API through one axios instance that adds the login token to every request.
- **Server** (`server/`): an Express 5 API. Every request goes through the same layers:

  ```
  route → middleware (auth, validate) → controller → service → model → MongoDB
  ```

  - **Routes** only map URLs to handlers.
  - **Controllers** are thin: read the validated input, call a service, send the response.
  - **Services** hold the business rules ("open an incident after 3 failures").
  - **Models** describe the data and its indexes.

- **Scheduler** (`server/src/jobs/scheduler.js`): runs inside the API process. Every minute it
  finds the monitors that are due and checks them.
- **MongoDB**: four collections: `users`, `monitors`, `checks` and `incidents`.

Every response has the same shape, so the client handles them all the same way:

```json
{ "success": true, "data": { ... } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [ ... ] } }
```

### Data model

| Collection  | Key fields                                                                                                                                                                      | Indexes (and why)                                                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`     | name, email, passwordHash (`select: false`)                                                                                                                                     | `email` unique: one account per email                                                                                                                                                 |
| `monitors`  | user, name, url, method, intervalMinutes (1/5/15), expectedStatus, timeoutMs, isActive; cached: lastStatus, lastCheckedAt, lastResponseTimeMs, consecutiveFailures, nextCheckAt | `{user, createdAt}` for "my monitors"; `{isActive, nextCheckAt}` for "which monitors are due?"                                                                                        |
| `checks`    | monitor, status (up/down), statusCode, responseTimeMs, error, checkedAt                                                                                                         | `{monitor, checkedAt}` for charts and uptime; **TTL** on `checkedAt` (7 days): MongoDB deletes old checks by itself                                                                   |
| `incidents` | monitor, user, status (open/resolved), cause, startedAt, resolvedAt, acknowledgedAt, notes[], timeline[]                                                                        | `{user, status, startedAt}` for the incident list filter; **partial unique** `{monitor}` where `status: 'open'`: the database itself guarantees at most one open incident per monitor |

---

## Part 2 – Four requests, end to end

### Flow 1: Logging in

1. **Browser:** the user fills in `LoginPage.jsx`. `validateLogin` (`client/src/utils/validators.js`)
   checks the form first; if it's invalid, no request is sent.
2. `AuthContext.login()` calls `api/auth.js → login()`, which sends `POST /api/auth/login` through
   the axios instance in `api/client.js`. The `skipAuthRedirect` flag tells the interceptor that a
   401 here means "wrong password", not "session expired".
3. **Server:** `app.js` runs the request through:
   - `helmet` (security headers)
   - `cors` (only our front end may call the API)
   - `express.json` (10 kB body limit)
   - `morgan` (request log)
4. `routes/index.js` → `routes/auth.routes.js`:
   - `authLimiter` allows 20 attempts per IP per 15 minutes.
   - `validate(loginRules)` checks the body with express-validator. On success it puts **only the
     validated fields** on `req.validated`, which blocks mass assignment.
5. `auth.controller.login` → `auth.service.login`:
   - Find the user by email, including `passwordHash` (normally hidden).
   - `bcrypt.compare` the password. If the email is unknown, it compares against a dummy hash, so
     the response time doesn't reveal which emails exist.
   - Return the same "Invalid email or password" message for both failure cases.
   - On success, sign a JWT (`HS256`, subject = user id, expires in 1 day).
6. The response is `{ success: true, data: { user, token } }`. The client stores the token in
   `localStorage`, `AuthContext` sets the user, and React Router navigates to the dashboard.
7. **Every later request:** the axios request interceptor adds `Authorization: Bearer <token>`.
   On the server, `middleware/auth.js` verifies the token (algorithm pinned to HS256), loads the
   user, and sets `req.user`.
   - If the token has expired, the server returns 401 `TOKEN_EXPIRED`.
   - The axios response interceptor then clears the token and fires an event.
   - `AuthContext` logs the user out and the login page explains why.

### Flow 2: Creating a monitor

1. `MonitorFormPage.jsx` renders `MonitorForm.jsx`; `validateMonitor` mirrors the server rules
   for instant feedback.
2. The client sends `POST /api/monitors`. On the server, `monitor.routes.js` runs:
   - `authenticate`, then
   - `validate(createMonitorRules)`, which requires an http(s) URL without credentials, blocks
     link-local and metadata hosts, allows method GET/HEAD/POST, interval 1/5/15, status 100-599
     and timeout 1000-30000 ms.
3. `monitor.controller.create` → `monitor.service.createMonitor`:
   - The service saves the monitor with `user: req.user.id`. The owner comes from the token, never
     from the request body.
   - It sets `nextCheckAt: now`, so the monitor is due straight away.
4. The controller calls `scheduler.checkSoon(monitor)` so the first result appears within seconds,
   then responds 201.
5. **Ownership** applies to every later read or change: services use
   `getOwnedMonitor(userId, id)`, which queries `{ _id, user }`. Someone else's monitor returns
   **404, not 403**, so a user can't even confirm another user's monitor exists.

### Flow 3: The background check (cron)

1. `server.js` starts the scheduler after the API starts listening. `scheduler.js` registers one
   node-cron job: `'* * * * *'`, every minute.
2. **Each tick** (`runDueChecks`):
   - If the previous tick is still running, skip this one (overlap guard).
   - Query `Monitor.find({ isActive: true, nextCheckAt: { $lte: now } })`, which the
     `{isActive, nextCheckAt}` index serves.
   - Check them with at most 10 running at once (`utils/concurrency.js`). One failure doesn't stop
     the rest.
3. `checker.service.runCheck(monitor)`:
   - Refuse if this monitor is already being checked. The `inFlight` set stops "Check now" and the
     scheduler from double-counting.
   - Call `httpProbe.probe()`. It makes one axios request with a hard timeout, accepts any HTTP
     status as a result, and closes the body stream after the headers. Network errors become
     readable messages ("Connection refused", "Timed out after 5000 ms").
   - Decide up or down: up means no error and status equals `expectedStatus`.
   - Save a `Check` document. The TTL index deletes it after 7 days.
   - Update the monitor atomically: `$set` the cached state and the new `nextCheckAt`, plus
     `$inc consecutiveFailures` on failure or reset it to 0 on success.
   - Hand the updated monitor and the check to the incident service.

### Flow 4: An incident opens, gets handled, and resolves

1. `incident.service.handleCheckResult(monitor, check)`:
   - **Down, and `consecutiveFailures >= 3`:** `openIncident`. If an incident is already open, it
     is reused. Otherwise a new one is created:
     - `startedAt` is the time of the **first** failed check in the streak (`findStreakStart`).
     - Its timeline starts with an `opened` event.
     - If two checks race, the partial unique index rejects the second insert (error 11000), and
       the code returns the existing incident.
   - **Up:** `resolveIncident` → `closeOpenIncident` atomically sets `status: resolved` and
     `resolvedAt`, and pushes "Recovered: HTTP 200 in 52 ms" to the timeline.
2. **People respond:** on the incident detail page, `IncidentActions.jsx` lets a user acknowledge
   the incident and add notes:
   - `POST /api/incidents/:id/acknowledge` sets `acknowledgedAt` and logs "Acknowledged by …". It
     returns 409 if the incident is already acknowledged or resolved.
   - `POST /api/incidents/:id/notes` adds a validated note with its author, and logs it.
3. **Pausing a monitor or changing its URL** also closes its open incident
   (`monitor.service.updateMonitor`), with "Closed without recovery: …". Otherwise nothing would
   ever close it, because paused monitors are never checked. This bug was found in testing and
   fixed in Code0 task 5.
4. **The dashboard** (`GET /api/dashboard/summary`, `stats.service.getDashboardSummary`):
   - Counts monitors as up, down, paused or pending.
   - Counts open incidents.
   - Computes 24h/7d uptime for every monitor in **one** aggregation (`getCheckCounts`), turned
     into percentages by `calculateUptimePercent`.
   - The page refreshes itself every 30 seconds (`useAsync` with `refreshMs`).

---

## Part 3 – Every file

### Root

| File                                          | What it is                                                                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                                | Convenience scripts that run both packages: `install:all`, `dev:server`, `dev:client`, `seed`, `lint`, `test`, `format:check` |
| `docker-compose.yml`                          | MongoDB by default; `--profile full` adds the API and the nginx-served client on port 8080                                    |
| `.env.example`                                | `JWT_SECRET` for the full Docker stack (copy to `.env`, which git ignores)                                                    |
| `.github/workflows/ci.yml`                    | CI: Prettier; server lint + Jest and client lint + Vitest + build on Node 20 and 22; Docker image builds                      |
| `.prettierrc.json`, `.editorconfig`, `.nvmrc` | Shared formatting rules and the Node version                                                                                  |
| `CODE0_LOG.md`, `docs/code0/`                 | How Code0 was used, with the full conversations and verification                                                              |
| `.code0/`                                     | A task note Code0 wrote when its Task 5 plan was approved                                                                     |

### Server: `server/src`

**Entry points**

| File        | What it does                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `server.js` | Connects to MongoDB, starts listening, starts the scheduler; on SIGINT/SIGTERM stops the scheduler, finishes in-flight requests and disconnects        |
| `app.js`    | Builds the Express app (security headers, CORS, JSON body limit, logging, `/api` routes, 404, error handler) without listening, so tests can import it |

**`config/`**

| File     | What it does                                                                                                                                                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `env.js` | Reads and validates environment variables once. Fails fast if `JWT_SECRET` is missing, or shorter than 32 characters in production. Every other file imports `config` instead of `process.env` |
| `db.js`  | `connectDB`, `disconnectDB`, `isDBConnected`                                                                                                                                                   |

**`routes/`** – URL → middleware → controller, nothing else

| File                  | Routes                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `index.js`            | `GET /health`, and mounts `/auth`, `/monitors`, `/incidents`, `/dashboard`                        |
| `auth.routes.js`      | `POST /register`, `POST /login` (rate limited), `GET /me` (authenticated)                         |
| `monitor.routes.js`   | CRUD, `POST /:id/check`, `GET /:id/stats`, `GET /:id/checks?range=1h\|24h\|7d`, all authenticated |
| `incident.routes.js`  | `GET /` (filters `status`, `monitorId`), `GET /:id`, `POST /:id/acknowledge`, `POST /:id/notes`   |
| `dashboard.routes.js` | `GET /summary`                                                                                    |

**`middleware/`**

| File              | What it does                                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.js`         | Verifies the Bearer JWT, loads the user, sets `req.user`; distinguishes expired from invalid tokens                                                                                                     |
| `validate.js`     | Runs express-validator rules, returns 400 with one message per field, puts only validated fields on `req.validated`                                                                                     |
| `rateLimiter.js`  | 20 auth requests per IP per 15 minutes (off in tests)                                                                                                                                                   |
| `errorHandler.js` | The single place errors become responses: `ApiError` as-is; Mongoose validation → 400; duplicate key → 409; bad JSON → 400; anything else → 500 with a generic message (details only in the server log) |
| `notFound.js`     | Unknown routes → 404 in the standard shape                                                                                                                                                              |

**`validators/`** – the input rules

| File                     | Rules                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `auth.validators.js`     | Name, email (normalised to lowercase), password 8-72 characters (bcrypt ignores bytes after 72)        |
| `monitor.validators.js`  | Create (required) and update (optional) rules from one function; URL safety; `range` for chart history |
| `incident.validators.js` | Incident list filters; note text (trimmed, required, at most 1000 characters)                          |

**`controllers/`** – thin glue

| File                     | Handlers                                                                       |
| ------------------------ | ------------------------------------------------------------------------------ |
| `auth.controller.js`     | `register`, `login`, `me`                                                      |
| `monitor.controller.js`  | CRUD, plus `checkNow` (runs a check immediately, even for a paused monitor)    |
| `incident.controller.js` | `list`, `getOne`, `acknowledge`, `addNote`                                     |
| `stats.controller.js`    | `monitorStats`, `monitorChecks`, `dashboardSummary`                            |
| `health.controller.js`   | 200 when MongoDB is connected, 503 otherwise (used by the Docker health check) |

**`services/`** – the business rules

| File                  | What it does                                                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.service.js`     | Hash and compare passwords, sign and verify JWTs, timing-safe login                                                                                                              |
| `monitor.service.js`  | Owner-scoped CRUD. Deleting a monitor deletes its checks and incidents. `updateMonitor` reschedules on resume or URL change, and closes the open incident on pause or URL change |
| `httpProbe.js`        | One HTTP request with timeouts; follows redirects unless a 3xx is expected; never throws                                                                                         |
| `checker.service.js`  | One check: probe → save Check → atomic monitor update → incident rules                                                                                                           |
| `incident.service.js` | Open, resolve and close incidents; acknowledge; add notes; owner-scoped reads                                                                                                    |
| `stats.service.js`    | `calculateUptimePercent` (Code0 task 2), check counts aggregation, chart history buckets (`$dateTrunc`), dashboard summary                                                       |

**Everything else**

| File                   | What it does                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `jobs/scheduler.js`    | The cron tick, due-monitor query, overlap guard, `checkSoon` for new monitors                                 |
| `models/User.js`       | User schema, unique email, password hash hidden from queries and JSON                                         |
| `models/Monitor.js`    | Monitor schema and its two indexes                                                                            |
| `models/Check.js`      | Check schema, the chart index, and the 7-day TTL index                                                        |
| `models/Incident.js`   | Incident schema with notes and timeline, `durationMs` virtual, three indexes including the partial unique one |
| `utils/ApiError.js`    | Error class with HTTP status, machine code and optional field details                                         |
| `utils/response.js`    | `sendSuccess(res, data, status)`                                                                              |
| `utils/logger.js`      | Small logger; silent in tests                                                                                 |
| `utils/concurrency.js` | Run async work with a concurrency limit                                                                       |
| `utils/urlSafety.js`   | `isBlockedHost`: link-local and cloud metadata addresses                                                      |
| `scripts/seed.js`      | `npm run seed`: demo account and 7 days of generated history (refuses to run in production)                   |

### Server tests: `server/tests`

| File                                                        | What it covers                                                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `globalSetup.js`, `globalTeardown.js`, `setup.js`, `env.js` | One in-memory MongoDB per run (mongodb-memory-server), a database per Jest worker, collections emptied after each test |
| `helpers.js`                                                | Register users through the API                                                                                         |
| `factories.js`                                              | Create users and monitors directly in the database                                                                     |
| `auth.test.js`                                              | Register, login, `me`, token edge cases, 404/400 shapes, security headers                                              |
| `monitor.test.js`                                           | CRUD and **ownership**: user B can't read, update, delete or list user A's monitors                                    |
| `monitor.validation.test.js`                                | Every validation rule and boundary (Code0 task 4)                                                                      |
| `monitor.hardening.test.js`                                 | Credential and metadata URL rules, name length, redirect handling                                                      |
| `httpProbe.test.js`                                         | Error mapping with axios mocked                                                                                        |
| `incident.service.test.js`                                  | Open after 3 failures, one open incident, resolve, races, TTL index (HTTP mocked)                                      |
| `incident.lifecycle.test.js`                                | Pause or URL change closes the open incident (Code0 task 5)                                                            |
| `incident.test.js`                                          | Incident and "Check now" routes, acknowledge, notes, ownership                                                         |
| `scheduler.test.js`                                         | Due-monitor selection, rescheduling, overlap guard                                                                     |
| `stats.test.js`                                             | Counts aggregation, chart buckets, dashboard summary, uptime helper                                                    |

### Client: `client/src`

**Entry and app shell**

| File       | What it does                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| `main.jsx` | Mounts React with the router and `AuthProvider`                                                                     |
| `App.jsx`  | Route table: public-only pages (login, register) and protected pages inside `Layout`; the chart page is lazy-loaded |

**`api/`**

| File                                                     | What it does                                                                                                                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client.js`                                              | The axios instance: token interceptor; unwraps `data`; turns every failure into `ApiError`; on a 401 clears the session; `fieldErrorsFrom` for forms |
| `auth.js`, `monitors.js`, `incidents.js`, `dashboard.js` | One small function per endpoint                                                                                                                      |

**`context/` and `hooks/`**

| File                        | What it does                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `context/AuthContext.jsx`   | Session state (`loading`, `authenticated` or `anonymous`), restores it from a stored token, reacts to expiry |
| `context/auth-context.js`   | The context object, kept in its own file for fast refresh                                                    |
| `hooks/useAuth.js`          | Reads the auth context                                                                                       |
| `hooks/useAsync.js`         | Loading, error and data state for any API call, with `reload` and optional auto-refresh                      |
| `hooks/useDocumentTitle.js` | Sets the browser tab title                                                                                   |

**`pages/`**

| File                                | What it shows                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| `LoginPage.jsx`, `RegisterPage.jsx` | Login and sign-up forms, using `AuthLayout.jsx`                                |
| `DashboardPage.jsx`                 | Status cards, monitors with uptime, recent incidents                           |
| `MonitorsPage.jsx`                  | Monitor list with Check now, Pause/Resume, Edit, Delete                        |
| `MonitorFormPage.jsx`               | Create and edit monitors                                                       |
| `MonitorDetailPage.jsx`             | Stats, response-time chart (1h/24h/7d), recent checks, the monitor's incidents |
| `IncidentsPage.jsx`                 | Incidents with an All/Open/Resolved filter, kept in the URL                    |
| `IncidentDetailPage.jsx`            | Incident details, timeline, and `IncidentActions`                              |
| `NotFoundPage.jsx`                  | The 404 page                                                                   |

**`components/`**

| File                                                                                   | What it does                                                                                           |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `Layout.jsx`, `Navbar.jsx`, `Logo.jsx`                                                 | The page frame and navigation                                                                          |
| `ProtectedRoute.jsx`                                                                   | Redirects anonymous users to login; `PublicOnlyRoute` keeps logged-in users off the login page         |
| `MonitorForm.jsx`, `FormField.jsx`                                                     | The validated monitor form, and an accessible label + input + error                                    |
| `ResponseTimeChart.jsx`                                                                | Recharts line of average response time, with red markers on the baseline for buckets that had failures |
| `IncidentList.jsx`, `IncidentTimeline.jsx`                                             | Incident rows and the timeline                                                                         |
| `IncidentActions.jsx`                                                                  | Acknowledge and notes (Code0 task 3)                                                                   |
| `StatusBadge.jsx`, `StatCard.jsx`, `Spinner.jsx`, `EmptyState.jsx`, `ErrorMessage.jsx` | Small building blocks used for the loading, empty and error states on every page                       |

**`utils/` and tests**

| File                  | What it does                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `utils/validators.js` | Client copies of the server rules                                                              |
| `utils/format.js`     | Dates, durations, milliseconds, percentages                                                    |
| `utils/monitor.js`    | A paused monitor shows "Paused"                                                                |
| `styles/index.css`    | All styling: plain CSS with design tokens in custom properties                                 |
| Tests                 | `LoginPage.test.jsx`, `MonitorForm.test.jsx`, `IncidentActions.test.jsx`, `validators.test.js` |

### Tooling: `scripts/`

| File                     | What it does                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `demo-target.js`         | A fake service: `/health` returns 200 or 503 on demand (`POST /toggle?state=down`), so outages can be shown live         |
| `lib/stack.js`           | Starts MongoDB, seeds, builds the client, and runs the API, the client preview and the demo target for the scripts below |
| `screenshots.js`         | Playwright: logs in through the real UI and saves README screenshots                                                     |
| `render-test-results.js` | Runs both test suites; saves text and PNG versions to `docs/test-results/`                                               |
| `record-demo.js`         | Playwright video of the full outage walkthrough → MP4 and GIF in `docs/demo/`                                            |

---

## Part 4 – Decisions worth defending

1. **One cron job, not one per monitor.** Each monitor stores `nextCheckAt`; a single tick per
   minute picks the due ones with an indexed query. Adding or removing monitors never touches the
   scheduler, and nothing is lost on restart.
2. **Three failures before an incident.** One timeout is usually noise. Three in a row is a real
   outage. The threshold is a constant (`FAILURE_THRESHOLD`) in `incident.service.js`.
3. **The database enforces the invariants:**
   - the partial unique index for one open incident per monitor
   - `$inc` for failure counts
   - atomic `findOneAndUpdate` for state changes

   Code alone can't prevent races between "Check now" and the scheduler.

4. **TTL index for retention.** MongoDB deletes checks older than 7 days itself; there is no
   cleanup job to forget about.
5. **Aggregations for numbers.** Uptime and chart buckets are computed in MongoDB, so a 7-day
   chart sends at most about 84 points, not 10,080 raw checks.
6. **404 for other users' resources** instead of 403, so ids can't be probed.
7. **Validated fields only** (`req.validated`), so clients can't set `user`, `lastStatus` or
   `passwordHash`.
8. **The service layer holds the rules.** Controllers stay trivial, and services can be tested
   with HTTP mocked (see `incident.service.test.js`).

### Known limitations (also in the README)

- **One scheduler per database.** The scheduler runs inside the API process, and its overlap guard
  and `inFlight` set are per process. Two API replicas would both check each monitor and count
  each real failure twice. The database invariants still prevent duplicate incidents. The next
  step is a separate worker or a distributed lock. The login rate limiter's memory store is also
  per process.
- **Private targets are allowed on purpose.** localhost and private networks can be monitored,
  for self-hosting. Link-local and cloud metadata hosts are blocked, both as typed and on every
  redirect hop (`httpProbe.js` `beforeRedirect`). Not covered: a DNS name that _resolves_ to a
  private or metadata address, and using "Check now" to probe internal ports. A multi-tenant
  deployment should block private ranges and rate-limit checks.
- **Sessions can't be revoked.** The JWT is stored in `localStorage` (simple, but readable by
  injected scripts) and stays valid until it expires (1 day). Logout is client-side only. An
  httpOnly cookie plus a server-side denylist would fix both.
- **Edge cases:**
  - "Check now" also works on a paused monitor, so three manual failed checks can open an incident
    that stays open until the monitor is resumed and recovers.
  - A monitor deleted while its check is running can leave that one check behind until the 7-day
    TTL removes it.
- **No notifications yet** (email, Slack, webhooks): incidents are visible only in the app.
