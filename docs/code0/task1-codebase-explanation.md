# Code0 Task 1 – Explaining the codebase structure

- **Date:** 2026-12-21, done last, so it covers the finished codebase (`main` at commit `9c0d3c9`)
- **Tool:** Code0 (CodeZero extension v2.3.5) in Kiro
- **Files changed by Code0:** none (read-only task)
- **Screenshot:** `docs/screenshots/code0-task1.png`

## Prompt given to Code0

> Explain the structure of this repository (PulseCheck, a MERN uptime and incident monitor) from
> the source code only. Do not read ARCHITECTURE.md, README.md, CODE0_LOG.md or anything under
> docs/; I will compare your explanation against them. Cover server/src, server/tests, client/src
> and scripts: for each folder and each important file, say what it does and which files it
> depends on. Then trace these flows end to end, citing a file path and line number for every
> claim: (1) POST /api/auth/login through the rate limiter, validator, validate middleware,
> controller, service, model and error handler; (2) creating a monitor and how ownership is
> enforced; (3) the background checker: scheduler tick, httpProbe, checker.service, how an
> incident opens after 3 consecutive failures and how it resolves or is closed; (4) how the React
> client attaches the JWT and handles a 401. Finish with up to five risks or weaknesses you see.

The prompt told Code0 not to read the project's own docs, so its explanation is independent and
can be compared with `ARCHITECTURE.md` (see the comparison at the end).

## Code0's reply

> _(tried the CodeZero repository index: "not an indexed repository"; listed tracked files with
> line counts excluding docs; printed the server core, services, scheduler and validators with
> line numbers; printed the client API, auth context, hooks and routing; skimmed the remaining
> client files; printed the test infrastructure, seed script, tooling scripts, package manifests,
> compose file and proxy settings)_
>
> **PulseCheck: structure and flows, explained from the source code**
>
> I read only the source code. ARCHITECTURE.md, README.md, CODE0_LOG.md and docs/ were not
> opened. The repo isn't in the CodeZero index, so everything below comes from the local working
> tree on main, which is clean. Paths are relative to the repo root.

### 1. Layout

> The root package.json only wraps the three sub-packages. server/ is an Express 5 + Mongoose
> API, client/ is a React + Vite single-page app, and scripts/ holds Playwright dev tooling.
> docker-compose.yml runs MongoDB on its own by default. With `--profile full` it also runs the
> API (with `TRUST_PROXY: 'true'`, line 36) and an nginx container that serves the client and
> proxies `/api/` to `server:4000` (`client/nginx.conf:15-22`).

#### server/src

> Requests pass through these layers in order: routes → middleware (auth / validate / rate
> limit) → controller → service → model, with one error handler at the end.

| File                                               | What it does                                                                                                                                                                                    | Depends on                                                               |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `server.js`                                        | Entry point. Connects to MongoDB, starts listening, starts the scheduler, and shuts down cleanly on SIGINT/SIGTERM (lines 8-29).                                                                | app, config/env, config/db, jobs/scheduler, utils/logger                 |
| `app.js`                                           | Builds the Express app without starting it, so tests can import it. Adds helmet, CORS, a 10kb JSON body limit, morgan, mounts `/api`, then the 404 handler and the error handler (lines 18-28). | config/env, routes, middleware/notFound, middleware/errorHandler         |
| `config/env.js`                                    | Reads and checks environment variables once, and returns a frozen config. Requires JWT_SECRET, and in production requires it to be at least 32 characters (lines 32-35).                        | dotenv                                                                   |
| `config/db.js`                                     | connectDB, disconnectDB, isDBConnected.                                                                                                                                                         | mongoose, utils/logger                                                   |
| `routes/index.js`                                  | Mounts /health, /auth, /monitors, /incidents and /dashboard.                                                                                                                                    | the four route files, health.controller                                  |
| `routes/auth.routes.js`                            | register and login (rate limiter + validator), and /me (authenticated).                                                                                                                         | auth.controller, middleware/auth, validate, rateLimiter, auth.validators |
| `routes/monitor.routes.js`                         | Authenticates every route (line 14), then CRUD, /:id/check, /:id/stats and /:id/checks.                                                                                                         | monitor.controller, stats.controller, auth, validate, monitor.validators |
| `routes/incident.routes.js`, `dashboard.routes.js` | Authenticated incident list/detail/acknowledge/notes, and the dashboard summary.                                                                                                                | the matching controllers and validators                                  |
| `middleware/auth.js`                               | Checks the Bearer JWT, loads the user, sets req.user.                                                                                                                                           | auth.service.verifyToken, models/User, ApiError                          |
| `middleware/validate.js`                           | Runs express-validator rules. Returns 400 with per-field details on failure. On success, sets `req.validated = matchedData(req)`, which blocks mass assignment.                                 | express-validator, ApiError                                              |
| `middleware/rateLimiter.js`                        | authLimiter: 20 requests per IP per 15 minutes, skipped in tests.                                                                                                                               | express-rate-limit, config, ApiError                                     |
| `middleware/errorHandler.js`, `notFound.js`        | Turns any error into `{success:false, error:{code,message,details}}`.                                                                                                                           | ApiError, mongoose, logger                                               |
| `controllers/*.js`                                 | Thin layer: read req.validated/req.params, call a service, call sendSuccess. monitor.controller also calls scheduler.checkSoon and checker.runCheck.                                            | services, utils/response                                                 |
| `services/auth.service.js`                         | bcrypt hashing, HS256 JWT sign/verify, register, login.                                                                                                                                         | bcryptjs, jsonwebtoken, config, User, ApiError                           |
| `services/monitor.service.js`                      | Ownership-scoped CRUD. Closes an open incident when a monitor is paused or its URL changes. Deletes a monitor's checks and incidents with it.                                                   | Monitor, Check, Incident, incident.service                               |
| `services/httpProbe.js`                            | Sends one HTTP request with axios and never throws. Returns `{statusCode, responseTimeMs, error}`.                                                                                              | axios                                                                    |
| `services/checker.service.js`                      | One check: probe → store a Check → update the monitor → hand the result to the incident service. Keeps a per-process inFlight set.                                                              | httpProbe, incident.service, Check, Monitor                              |
| `services/incident.service.js`                     | Incident lifecycle (open/resolve/close), plus acknowledge and notes scoped to the owner.                                                                                                        | Check, Incident, ApiError                                                |
| `services/stats.service.js`                        | Uptime %, bucketed response-time history and the dashboard summary, all via aggregations.                                                                                                       | Check, Monitor, Incident, monitor.service.getOwnedMonitor                |
| `jobs/scheduler.js`                                | A node-cron job runs every minute and runs due checks with a concurrency limit.                                                                                                                 | node-cron, config, Monitor, checker.service, utils/concurrency           |
| `models/User.js`                                   | Unique email. passwordHash has select:false and is removed in toJSON.                                                                                                                           | mongoose                                                                 |
| `models/Monitor.js`                                | Monitor settings, cached last-check state, consecutiveFailures, nextCheckAt, and the indexes.                                                                                                   | mongoose                                                                 |
| `models/Check.js`                                  | One probe result. A TTL index deletes it after 7 days.                                                                                                                                          | mongoose                                                                 |
| `models/Incident.js`                               | Status, timeline, notes, a durationMs virtual, and a partial unique index allowing one open incident per monitor.                                                                               | mongoose                                                                 |
| `validators/*.js`                                  | express-validator rule sets. The monitor rules use urlSafety.                                                                                                                                   | models/Monitor constants, utils/urlSafety                                |
| `utils/ApiError.js`                                | Error class with HTTP status and code, plus static helpers (badRequest, unauthorized, …).                                                                                                       | none                                                                     |
| `utils/response.js`                                | sendSuccess → `{success:true, data}`.                                                                                                                                                           | none                                                                     |
| `utils/urlSafety.js`                               | isBlockedHost: blocks link-local and cloud-metadata hosts.                                                                                                                                      | none                                                                     |
| `utils/concurrency.js`                             | runWithConcurrency: a worker pool where one failure doesn't stop the others.                                                                                                                    | none                                                                     |
| `utils/logger.js`                                  | Console wrapper, silent in tests.                                                                                                                                                               | none                                                                     |
| `scripts/seed.js`                                  | Creates a demo user with 7 days of generated checks and incidents.                                                                                                                              | config, db, all models, bcryptjs                                         |

#### server/tests (Jest + Supertest + mongodb-memory-server)

> **Setup files:** jest.config.js wires up the files below. `npm test` adds
> `--experimental-vm-modules` (`server/package.json:17`). env.js sets the test environment
> variables, including fast bcrypt. globalSetup.js / globalTeardown.js start and stop one
> in-memory MongoDB for the whole run. setup.js gives each worker its own database, waits for
> indexes, and empties collections after each test.
>
> **Helpers:** helpers.js registers users through the real API and exports authHeader.
> factories.js creates users and monitors directly in the database and provides UP/DOWN probe
> results.
>
> **Suites:** auth.test.js (register, login, /me, health, 404, bad JSON, security headers);
> monitor.test.js (CRUD and ownership); monitor.validation.test.js (the validation rule matrix);
> monitor.hardening.test.js (URLs with credentials, name length, isBlockedHost, redirect
> handling); incident.service.test.js (checker and incident lifecycle with the probe mocked,
> including the unique index); incident.lifecycle.test.js (closing an incident on pause or URL
> change); incident.test.js (the check-now and incident endpoints, plus ownership);
> scheduler.test.js (runDueChecks); httpProbe.test.js (probe behaviour); stats.test.js (counts,
> history, dashboard, calculateUptimePercent).

#### client/src

| File                                                                                                                                         | What it does                                                                                                                         | Depends on                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `main.jsx`                                                                                                                                   | BrowserRouter → AuthProvider → App.                                                                                                  | context/AuthContext, App, the CSS file                   |
| `App.jsx`                                                                                                                                    | Route tree: public-only (login/register) and protected (inside Layout). Lazy-loads MonitorDetailPage because it pulls in Recharts.   | pages, Layout, ProtectedRoute, Spinner                   |
| `api/client.js`                                                                                                                              | The single axios instance. Adds the JWT, unwraps `{data}`, turns every failure into one ApiError shape, and broadcasts a 401 event.  | axios                                                    |
| `api/auth.js`, `monitors.js`, `incidents.js`, `dashboard.js`                                                                                 | One function per endpoint.                                                                                                           | api/client                                               |
| `context/AuthContext.jsx` + `auth-context.js`                                                                                                | Session state (loading/authenticated/anonymous), login/register/logout, and the expired-session listener.                            | api/auth, api/client                                     |
| `hooks/useAsync.js`                                                                                                                          | Tracks `{data, error, loading}`, with reload and optional refreshMs polling. Every page uses it.                                     | React                                                    |
| `hooks/useAuth.js`, `useDocumentTitle.js`                                                                                                    | Reads the auth context; sets the page title.                                                                                         | auth-context                                             |
| `components/ProtectedRoute.jsx`                                                                                                              | Gates routes on auth status. PublicOnlyRoute sends logged-in users away from login/register.                                         | useAuth, Spinner                                         |
| `components/MonitorForm.jsx`, `IncidentActions.jsx`                                                                                          | Forms with client-side validation that also show server field errors.                                                                | utils/validators, api/incidents, FormField, ErrorMessage |
| `components/ResponseTimeChart.jsx`                                                                                                           | Recharts chart; buckets with failures get a red marker.                                                                              | recharts, utils/format                                   |
| Other components (Navbar, Layout, IncidentList, IncidentTimeline, StatusBadge, StatCard, Spinner, EmptyState, ErrorMessage, FormField, Logo) | Display pieces.                                                                                                                      | useAuth (Navbar), utils/format                           |
| `pages/*.jsx`                                                                                                                                | Dashboard, monitors list, detail, form, incidents list, incident detail, login, register, 404. They poll with useAsync({refreshMs}). | api/\*, hooks, components                                |
| `utils/validators.js`                                                                                                                        | Client copies of the server's rules.                                                                                                 | none                                                     |
| `utils/format.js`, `utils/monitor.js`                                                                                                        | Formatting helpers; the badge shows "paused" for inactive monitors.                                                                  | none                                                     |
| Tests                                                                                                                                        | `components/__tests__/*`, `pages/__tests__/LoginPage.test.jsx`, `utils/validators.test.js` (Vitest + jsdom, `vite.config.js:17-22`). |                                                          |

> `vite.config.js:6-16` proxies /api to :4000 in dev and preview, so the browser sees the same
> origin.

#### scripts (dev tooling only, not used at runtime)

> lib/stack.js starts Mongo with docker compose, seeds, builds the client, then starts the demo
> target, the API and vite preview, and waits for each to be ready (lines 57-87). demo-target.js
> is a fake service on :4100 with /health (200 or 503), POST /toggle and /slow. screenshots.js
> and record-demo.js drive the UI with Playwright on top of lib/stack; record-demo.js also uses
> ffmpeg to produce the MP4/GIF. render-test-results.js runs both test suites and renders their
> output to PNGs.

### 2. Flows

#### (1) POST /api/auth/login

> 1. **Body parsing.** `express.json({limit:'10kb'})` reads the body (`server/src/app.js:22`).
>    The router is mounted at /api (`app.js:25`) and /auth (`routes/index.js:12`).
> 2. **Route.** `router.post('/login', authLimiter, validate(loginRules), authController.login)`
>    (`routes/auth.routes.js:11`).
> 3. **Rate limiter.** Allows 20 requests per 15 minutes per IP
>    (`middleware/rateLimiter.js:9-13`) and is skipped in tests (`:14`). Over the limit, it calls
>    `next(ApiError.tooManyRequests(...))` (`:15-17`), which becomes a 429 RATE_LIMITED
>    (`utils/ApiError.js:35-37`). `req.ip` is only the real client IP when trust proxy is set
>    (`app.js:18`).
> 4. **Validator.** loginRules (`validators/auth.validators.js:37-45`): email is trimmed,
>    required, isEmail, at most 254 characters, and lowercased (`:3-14`); password must be
>    present and a string (`:39-44`).
> 5. **validate middleware.** Runs each rule (`middleware/validate.js:14-16`). On failure it
>    throws `ApiError.badRequest('Validation failed', details)` (`:19-24`). Express 5 forwards
>    errors thrown in async middleware; the codebase relies on this, as noted at
>    `middleware/auth.js:9`. On success, `req.validated = matchedData(req)` keeps only the fields
>    that have rules (`validate.js:26`).
> 6. **Controller.** `authService.login(req.validated)`, then `sendSuccess(res, result)`
>    (`controllers/auth.controller.js:13-16`), which sends `{success:true, data}` with status 200
>    (`utils/response.js:2-4`).
> 7. **Service.** Looks the user up with `User.findOne({email}).select('+passwordHash')`
>    (`services/auth.service.js:42`). Always runs `bcrypt.compare`. If the user doesn't exist it
>    compares against a dummy hash, so an unknown email takes as long as a wrong password (`:43`,
>    dummy hash at `:9-15`). Missing user or wrong password both throw the same
>    `ApiError.unauthorized('Invalid email or password','INVALID_CREDENTIALS')` (`:46-48`).
>    Otherwise it returns `{user, token: signToken(user.id)}` (`:50`). The token is HS256 with
>    sub set to the user id and expiresIn taken from config (`:17-23`, `config/env.js:43-46`).
> 8. **Model.** passwordHash is select:false (`models/User.js:15`), so it only appears because of
>    the explicit +passwordHash. toJSON removes it again before the user is serialized
>    (`User.js:24`) and renames \_id to id (`:22-23`). Email is stored lowercased, and the unique
>    index is at `User.js:6-13`.
> 9. **Error handler.** normalizeError passes an ApiError through unchanged
>    (`middleware/errorHandler.js:9`). Mongoose validation and cast errors, duplicate-key 11000,
>    bad JSON and oversized bodies are mapped at `:11-32`; anything else becomes a 500 (`:34`)
>    and is logged with its stack (`:41-44`). The response is
>    `{success:false, error:{code,message,details?}}` (`:46-49`). The handler is registered last
>    (`app.js:28`).

#### (2) Creating a monitor, and how ownership is enforced

> 1. `router.use(authenticate)` protects every monitor route (`routes/monitor.routes.js:14`).
>    POST / runs `validate(createMonitorRules)` and then monitorController.create (`:17`).
> 2. **authenticate** (`middleware/auth.js:11-35`): the header must be `Bearer <token>`,
>    otherwise 401 (`:12-15`). verifyToken pins HS256 (`services/auth.service.js:25-28`). An
>    expired token gives TOKEN_EXPIRED; any other failure gives INVALID_TOKEN (`auth.js:20-25`).
>    The user is reloaded from the database, so a deleted account gets a 401 (`:28-31`). Then
>    `req.user = user` (`:33`).
> 3. **Validation** (`validators/monitor.validators.js:12-91`). On create, name and url are
>    required (`:14-17`). URLs must be http(s), at most 2048 characters, and have no user:pass@
>    (`:33-50`). Hosts that isBlockedHost rejects are refused (`:52-53`,
>    `utils/urlSafety.js:11-17`). method, intervalMinutes, expectedStatus, timeoutMs and isActive
>    are optional and constrained (`:55-89`). Because only these fields survive matchedData
>    (`validate.js:26`), a client can't set user, consecutiveFailures and so on.
> 4. **Controller.** `monitorService.createMonitor(req.user.id, req.validated)`, then
>    `scheduler.checkSoon(monitor)`, then 201 (`controllers/monitor.controller.js:11-15`).
> 5. **Service.** `Monitor.create({...data, user: userId, nextCheckAt: new Date()})`
>    (`services/monitor.service.js:29-31`). user is spread after data, so the owner is always the
>    authenticated user.
> 6. **Model.** user is a required ObjectId (`models/Monitor.js:9`), with defaults at `:12-25`
>    and the index `{user:1, createdAt:-1}` at `:41`.
> 7. **First check.** checkSoon calls checker.runCheck without waiting for it, and only when the
>    scheduler is enabled (`jobs/scheduler.js:64-69`).
>
> **How ownership is enforced on every later access:**
>
> - **Monitors.** getOwnedMonitor checks that the id is a valid ObjectId, then queries
>   `{_id, user: userId}`. A missing monitor and someone else's monitor both get a 404
>   (`services/monitor.service.js:12-18`). It is used by get, update and delete
>   (`monitor.controller.js:18,23,28`, `monitor.service.js:34,73`), by check-now
>   (`monitor.controller.js:34`) and by stats and history (`services/stats.service.js:89,106`).
>   The list is filtered by `{user: userId}` (`monitor.service.js:25-27`), and so is the
>   dashboard (`stats.service.js:139`).
> - **Incidents.** Each incident copies the monitor's user when it opens
>   (`services/incident.service.js:34`, `models/Incident.js:27-28`). getOwnedIncident queries
>   `{_id, user}` (`incident.service.js:85-93`), and acknowledge and notes go through it
>   (`:107,123`). listIncidents always starts its filter with `{user: userId}` (`:96`), so
>   `?monitorId=` pointing at another user's monitor returns nothing.

#### (3) The background checker

> **Start and tick.** `server.js:14` calls startScheduler(). If the scheduler is disabled,
> nothing happens (`jobs/scheduler.js:47-50`); it is off by default in tests
> (`config/env.js:55`). Otherwise `cron.schedule('* * * * *', tick)` runs every minute, and
> tick() also runs once straight away to catch up (`scheduler.js:51-53`). tick calls
> runDueChecks and logs any failure (`:42-44`).
>
> **runDueChecks** (`scheduler.js:18-40`): if the previous tick is still running, it skips
> (`:20-21`, reset in finally at `:37-38`). It finds `{isActive:true, nextCheckAt:{$lte:now}}`,
> sorted by nextCheckAt, capped at 500 (`:24-26`); this query uses the index at
> `models/Monitor.js:43`. It drops monitors that already have a check running (`:28`). It runs
> checker.runCheck with at most CHECK_CONCURRENCY at once (`:29-34`, `config/env.js:57`). The
> pool is `utils/concurrency.js:5-18`; a failed item goes to onError and doesn't stop the others
> (`:12-14`).
>
> **checker.runCheck** (`services/checker.service.js:20-74`):
>
> - If the per-process inFlight set already has this monitor, it throws a 409 conflict (`:14`,
>   `:21-25`).
> - It calls httpProbe.probe (`:28-33`): axios.request with timeout plus an
>   AbortSignal.timeout hard cap (`services/httpProbe.js:27-31`); redirects are not followed when
>   the monitor expects a 3xx, otherwise up to 5 (`:24,32`); every status counts as a result
>   (`:33`); `responseType: 'stream'` and destroy() avoid downloading the body (`:34,39`);
>   network errors come back as `{statusCode:null, error}` with a readable message (`:42-47`,
>   describeError at `:10-20`).
> - A check is "up" only when there is no error and the status equals expectedStatus; otherwise
>   it records a message such as "Expected HTTP 200, got 503" (`checker.service.js:35-38`).
> - It creates a Check (`:41-48`). The TTL index removes checks after 7 days
>   (`models/Check.js:30`).
> - It updates the monitor with findByIdAndUpdate: on up it sets the last-check state and resets
>   consecutiveFailures to 0; on down it increments it with `$inc: {consecutiveFailures: 1}`; in
>   both cases nextCheckAt becomes now plus the interval (`:50-63`).
> - If the monitor was deleted in the meantime, it stops (`:64-67`).
> - It calls `incidentService.handleCheckResult(updated, check)` (`:69`), and the finally block
>   removes the monitor from inFlight (`:71-73`).
>
> **Opening an incident** (`services/incident.service.js`): `FAILURE_THRESHOLD = 3` (`:14`).
> handleCheckResult: an up check calls resolveIncident; when `consecutiveFailures >= 3` it calls
> openIncident (`:77-81`), so the third failure in a row opens it. openIncident returns the
> existing open incident if there is one, so a continuing outage keeps a single incident
> (`:27-28`). Otherwise it sets startedAt to the time of the first failed check in the streak,
> using findStreakStart (`:17-24`, `:30`), and creates the incident with an opened timeline entry
> and `cause = check.error` (`:32-45`). If two checks race, the database refuses the second open
> incident through the partial unique index `{monitor:1}` where `status:'open'`
> (`models/Incident.js:65-72`); the 11000 error is caught and the existing incident is returned
> (`incident.service.js:46-49`).
>
> **Resolving or closing an incident.**
>
> - **Recovery.** The first up check calls closeOpenIncident, which atomically does
>   `findOneAndUpdate({monitor, status:'open'})`, sets `status:'resolved'` and resolvedAt, and
>   pushes a resolved timeline entry "Recovered: HTTP … in … ms" (`:57-74`).
> - **Closed without recovery** (`services/monitor.service.js:33-69`): if the URL changed
>   (compared by value, `:43`), it resets the failure count and status (`:50-51`) and, after the
>   save, closes the incident with a message naming both URLs, each shortened to 300 characters
>   (`:57-61`, `:21-23`). If the monitor was paused, it closes the incident with a "monitoring was
>   paused" message (`:62-66`). Resuming resets consecutiveFailures and makes the monitor due now
>   (`:46-50`).
> - **Delete.** Deleting a monitor removes its checks and incidents (`:72-80`).
>
> Acknowledge and notes only add acknowledgedAt, notes and timeline entries; they never change
> the status (`incident.service.js:106-129`).

#### (4) How the React client attaches the JWT and handles a 401

> - **Storage.** The token lives in localStorage under `pulsecheck.token`
>   (`client/src/api/client.js:11,24-28`). AuthContext.startSession stores it after login or
>   register (`context/AuthContext.jsx:50-55`). LoginPage calls login() and then navigates to
>   `location.state.from` or `/` (`pages/LoginPage.jsx:32-33`).
> - **Attaching it.** One axios instance with base URL `VITE_API_URL || '/api'`
>   (`api/client.js:30-33`). Its request interceptor adds `Authorization: Bearer <token>`
>   whenever a token exists (`:35-39`).
> - **Responses.** Success is unwrapped to response.data.data (`:60-61`). Errors become a
>   client-side ApiError built from the server's error body; timeouts and network failures get
>   their own codes (`:41-58`).
> - **On a 401.** Unless the request set skipAuthRedirect, the interceptor clears the token and
>   fires `pulsecheck:auth-expired` with the server's message (`:65-68`). Only login and register
>   set that flag, because for them a 401 means a wrong password (`api/auth.js:3-8`).
>   AuthProvider listens for the event and sets user=null, status='anonymous' and a notice
>   (`AuthContext.jsx:40-48`). ProtectedRoute then redirects to /login and remembers the page the
>   user was on (`components/ProtectedRoute.jsx:11-13`). LoginPage shows the notice
>   (`pages/LoginPage.jsx:43`).
> - **On page load.** If a token exists, the status starts as 'loading' (`AuthContext.jsx:15`)
>   and me() is called. A failure clears the token and sets the status to anonymous (`:19-37`).
>   Since me() doesn't skip the redirect, a stale token also fires the expired-session event and
>   shows its notice.
> - **Logout** only happens on the client: it clears the token and resets state (`:67-71`,
>   `components/Navbar.jsx:9-12`).

### 3. Risks and weaknesses (Code0's list)

> 1. **The SSRF guard only checks the hostname as typed.** isBlockedHost looks at the literal
>    hostname (`utils/urlSafety.js:11-17`), but the probe follows up to 5 redirects
>    (`httpProbe.js:32`) and resolves DNS itself. A public URL that redirects to
>    169.254.169.254, or a domain that resolves to it, gets past the check. Private networks are
>    allowed on purpose (`urlSafety.js:6-7`), and check-now returns the exact error ("Connection
>    refused" vs "Timed out") to the caller (`monitor.controller.js:33-37`). With open
>    registration and no rate limit on /:id/check, any account can use the server as an internal
>    port scanner.
> 2. **Several guarantees only hold within one process.** The inFlight set
>    (`checker.service.js:14`), the ticking flag (`scheduler.js:16`) and the rate limiter's
>    default in-memory store (`rateLimiter.js:9`) are all per process. The scheduler reads due
>    monitors and then probes them without claiming them first (`scheduler.js:24-32`). Two API
>    replicas would probe each monitor twice and increment consecutiveFailures twice per real
>    failure, so incidents would open after about 1.5 real failures. The comment at
>    `checker.service.js:56` says the $inc keeps the count correct with several processes; the
>    increment is atomic, but the count still ends up wrong.
> 3. **Ticks fall behind under load and the backlog is invisible.** Each tick handles at most
>    500 monitors (`scheduler.js:13`), with a concurrency of 10 and timeouts of up to 30s
>    (`models/Monitor.js:15`). A slow tick causes later ticks to be skipped silently
>    (`scheduler.js:20`). With many slow or down targets, monitors are checked well after their
>    interval, and nothing logs or reports it.
> 4. **Sessions can't be revoked.** The JWT sits in localStorage, where any XSS can read it
>    (`client.js:25`). It is valid for 1 day by default (`config/env.js:45`). Logout only happens
>    in the browser (`AuthContext.jsx:67-71`). The server only checks that the user still exists
>    (`middleware/auth.js:28`), so a leaked token works until it expires.
> 5. **Incident state edge cases.** Check-now runs even on a paused monitor
>    (`monitor.controller.js:32`). Pausing doesn't reset consecutiveFailures; only resume and URL
>    change do (`monitor.service.js:50`). So a few manual failed checks on a paused monitor can
>    open an incident that nothing closes until it is resumed and recovers; the scheduler skips
>    paused monitors (`scheduler.js:24`). runCheck writes the Check before it confirms the monitor
>    still exists (`checker.service.js:41` vs `:64`). A delete that lands during a probe leaves
>    orphan checks until the 7-day TTL removes them.
>
> Minor: the comment at `client/src/utils/format.js:41` says the uptime helper is "not
> implemented", but it is (`stats.service.js:26-45`).

## Verification against the real code

### File and line citations

Every file:line citation was checked by a script. Each citation was paired with a pattern that
must appear within the cited lines (for example `services/auth.service.js:42` must contain
`select('+passwordHash')`). The script ran against the commit Code0 read (`9c0d3c9`).

| Result            | Count                                                                                                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Citations checked | 132                                                                                                                                                                                          |
| Matched exactly   | 131                                                                                                                                                                                          |
| Off               | 1: the stale comment Code0 flagged is at `client/src/utils/format.js:40`, not `:41`, and reads "until the uptime helper is implemented" (paraphrased by Code0). The point itself was correct |

### Code0's risks checked against the code

| #   | Risk                                                                                                                | Assessment                                                                                           | What was done                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | SSRF guard checks only the typed hostname; redirects and DNS get past it; check-now could be used as a port scanner | ✅ **Correct and important.** Confirmed with a real local server that redirects to `169.254.169.254` | **Fixed (redirects):** every redirect hop is now checked (`beforeRedirect` in `httpProbe.js`), with a real-HTTP test (`httpProbe.redirect.test.js`). DNS resolution and private-network probing are documented as known limitations |
| 2   | Per-process guarantees; two replicas double-count failures; misleading comment at `checker.service.js:56`           | ✅ Correct. The comment did overstate what `$inc` guarantees                                         | Comment reworded; "run one scheduler per database" documented in the README                                                                                                                                                         |
| 3   | Skipped ticks are silent                                                                                            | ✅ Correct (`scheduler.js:20` returned without logging)                                              | A warning is now logged when a tick is skipped                                                                                                                                                                                      |
| 4   | JWT in localStorage, no server-side revocation                                                                      | ✅ Correct; a known trade-off already listed in ARCHITECTURE.md                                      | Documented (httpOnly cookie / token denylist as future work)                                                                                                                                                                        |
| 5   | Check-now on paused monitors can open an incident; orphan checks if a delete races a probe                          | ✅ Correct; edge cases                                                                               | Documented as known limitations                                                                                                                                                                                                     |
| –   | Stale comment in `format.js`                                                                                        | ✅ Correct (line 40)                                                                                 | Comment updated                                                                                                                                                                                                                     |

Fixes are in commit `fix(server): check redirect targets against the SSRF block list`.

### Comparison with ARCHITECTURE.md

| Topic                                                              | ARCHITECTURE.md                                              | Code0 (from source only)                                                                                                                                                                                  |
| ------------------------------------------------------------------ | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layering (route → middleware → controller → service → model)       | ✅                                                           | ✅ Same                                                                                                                                                                                                   |
| Login flow incl. timing-safe compare, `req.validated`, error shape | ✅                                                           | ✅ Same, with 20+ line references                                                                                                                                                                         |
| Ownership (404 not 403, `{_id, user}` queries)                     | ✅                                                           | ✅ Same, and also showed that `?monitorId=` for someone else's monitor returns nothing                                                                                                                    |
| Scheduler, `nextCheckAt`, overlap guard, concurrency, TTL          | ✅                                                           | ✅ Same                                                                                                                                                                                                   |
| Incident open/resolve/close and the partial unique index           | ✅                                                           | ✅ Same, including the 11000 race handling                                                                                                                                                                |
| Client JWT and 401 handling                                        | ✅                                                           | ✅ Same, and also noted that a stale token on page load shows the expiry notice                                                                                                                           |
| Known limitations                                                  | Scheduler in-process, localStorage JWT, private targets, DNS | **Added:** redirect bypass of the SSRF guard (now fixed), invisible tick backlog (now logged), misleading `$inc` comment (now fixed), orphan checks during a delete race, check-now as a port-scan vector |
| Mistakes                                                           | –                                                            | None found in the structure or flows. One citation off by one line                                                                                                                                        |

## Outcome

Code0's explanation matches the architecture document on every flow and adds five weaknesses the
document had not covered. Three were fixed straight away; the rest are documented in the README's
known limitations.
