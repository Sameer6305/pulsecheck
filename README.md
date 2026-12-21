# PulseCheck

[![CI](https://github.com/Sameer6305/pulsecheck/actions/workflows/ci.yml/badge.svg)](https://github.com/Sameer6305/pulsecheck/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-20%20%7C%2022-339933?logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

**A self-hosted uptime and incident monitor for small dev teams.** PulseCheck checks your APIs and
websites on a schedule, records how fast they respond, opens an incident when one goes down,
and closes it when the service recovers.

Built with the MERN stack (MongoDB, Express, React, Node.js) as a 72-hour internship assignment
for Frigga Cloud Labs.

![PulseCheck demo: an API goes down, an incident opens, is acknowledged, and resolves](docs/demo/pulsecheck-demo.gif)

<sub>60-second walkthrough, recorded automatically with Playwright
([MP4](docs/demo/pulsecheck-demo.mp4)): register → add a monitor → the API starts failing → the
incident opens → acknowledge and add a note → the API recovers → the incident resolves.</sub>

---

## Contents

- [Problem statement](#problem-statement)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Folder structure](#folder-structure)
- [Setup and installation](#setup-and-installation)
- [How to run](#how-to-run)
- [API endpoints](#api-endpoints)
- [Screenshots](#screenshots)
- [Testing](#testing) (incl. bugs found and fixed)
- [Known limitations](#known-limitations)
- [Future improvements](#future-improvements)
- [AI Development Experience – Code0](#ai-development-experience--code0)

---

## Problem statement

Small teams rarely have a simple, self-hosted way to answer three questions about their services:

1. **Is it up right now?** Teams usually hear about outages from users first.
2. **How slow is it?** Response times creep up unnoticed until something breaks.
3. **What happened during the outage?** When did it start, who looked at it, what was tried,
   and when did it recover?

Hosted monitoring tools solve this, but they cost money, send your endpoints to a third party,
and are often more than a small team needs. PulseCheck is a small, self-hosted alternative that
runs anywhere Docker runs.

## Features

- **Accounts:** register and log in with JWT authentication. Passwords are hashed with bcrypt.
  Every user sees only their own monitors and incidents.
- **Monitors:** create, edit, pause/resume and delete HTTP checks. Each monitor has a name, URL,
  method (GET/HEAD/POST), interval (1, 5 or 15 min), expected status code and timeout.
- **Background checker:** a node-cron job checks every due monitor each minute, with a
  concurrency limit. It stores each result: up/down, status code, response time and error. Old
  checks expire after **7 days** through a MongoDB TTL index.
- **Incidents:**
  - An incident opens automatically after **3 consecutive failed checks**.
  - It resolves on the first successful check, or is closed when the monitor is paused or its URL
    changes.
  - Users can **acknowledge** an incident and add **notes**. Every step is recorded on a
    **timeline**.
- **Dashboard:** status cards (up, down, paused, open incidents), **uptime % over 24h and 7d** per
  monitor, recent incidents, and auto-refresh every 30 seconds.
- **Monitor detail:** a response-time chart (Recharts) over 1h, 24h or 7d with outage markers,
  recent checks, the monitor's incidents, and a **Check now** button.
- **Incident list:** All, Open and Resolved filters, kept in the URL.
- **Good practice throughout:**
  - loading, empty and error states on every page
  - client-side validation that mirrors the server rules
  - one consistent `{ success, data | error }` response shape
- **Security basics:**
  - helmet headers, a CORS allow-list and a 10 kB body limit
  - a rate limit on authentication, and timing-safe login
  - mass-assignment protection
  - SSRF guards against cloud metadata addresses (also checked on every redirect)
  - a non-root Docker image
- **Self-hosted:** `docker compose --profile full up` runs MongoDB, the API and the web app.

## Tech stack

| Layer     | Technology                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Front end | React 19, Vite 8, React Router 7, axios, Recharts 3, plain CSS (design tokens)                                                             |
| Back end  | Node.js 20+, Express 5, Mongoose 9, express-validator, node-cron, helmet, cors, morgan, dotenv, bcryptjs, jsonwebtoken, express-rate-limit |
| Database  | MongoDB 8 (TTL index, partial unique index, aggregation pipelines)                                                                         |
| Testing   | Jest 30, Supertest, mongodb-memory-server (server); Vitest 4, React Testing Library, jsdom (client); Playwright (screenshots and demo)     |
| Tooling   | ESLint, Prettier, GitHub Actions, Docker, docker compose, nginx                                                                            |

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["React SPA<br/>pages · components<br/>AuthContext · axios interceptors"]
    end

    subgraph Server["Express API (Node.js)"]
        direction TB
        R["Routes"] --> MW["Middleware<br/>auth · validate · rate limit"]
        MW --> C["Controllers"]
        C --> S["Services<br/>auth · monitor · checker<br/>incident · stats"]
        S --> M["Mongoose models"]
        EH["Central error handler<br/>ApiError → { success:false, error }"]
        SCH["Scheduler<br/>node-cron · every minute"] --> S
    end

    DB[("MongoDB<br/>users · monitors<br/>checks (TTL 7d) · incidents")]
    T(["Monitored APIs<br/>and websites"])

    UI -- "HTTP /api + Bearer JWT" --> R
    M --> DB
    S -- "HTTP probe (axios)" --> T
```

**How a check becomes an incident:**

```mermaid
sequenceDiagram
    participant Cron as Scheduler (every minute)
    participant Checker as checker.service
    participant Target as Monitored URL
    participant DB as MongoDB
    participant Inc as incident.service

    Cron->>DB: find active monitors where nextCheckAt <= now
    Cron->>Checker: runCheck(monitor), max 10 at a time
    Checker->>Target: HTTP request (timeout, redirects checked)
    Target-->>Checker: status code / error / timeout
    Checker->>DB: save Check, update monitor ($inc failures or reset)
    Checker->>Inc: handleCheckResult(monitor, check)
    alt 3rd consecutive failure
        Inc->>DB: create incident (one open per monitor, enforced by index)
    else success while an incident is open
        Inc->>DB: resolve incident + "Recovered" timeline event
    end
```

The full walkthrough is in **[ARCHITECTURE.md](ARCHITECTURE.md)**. It explains every file, four
request flows end to end (login, create monitor, cron check, incident), and the design decisions
behind them.

## Folder structure

```
pulsecheck/
├── server/                     Express API
│   ├── src/
│   │   ├── app.js              Express app (middleware, routes, error handler)
│   │   ├── server.js           Entry point: DB connect, listen, scheduler, graceful shutdown
│   │   ├── config/             env validation, MongoDB connection
│   │   ├── routes/             URL → middleware → controller
│   │   ├── middleware/         auth (JWT), validate, rateLimiter, errorHandler, notFound
│   │   ├── validators/         express-validator rules (auth, monitor, incident)
│   │   ├── controllers/        thin request handlers
│   │   ├── services/           business rules: auth, monitor, httpProbe, checker, incident, stats
│   │   ├── jobs/scheduler.js   node-cron background checker
│   │   ├── models/             User, Monitor, Check (TTL), Incident
│   │   ├── utils/              ApiError, response, logger, concurrency, urlSafety
│   │   └── scripts/seed.js     demo data
│   ├── tests/                  Jest + Supertest + mongodb-memory-server (205 tests)
│   └── Dockerfile
├── client/                     React + Vite SPA
│   ├── src/
│   │   ├── api/                axios instance + one module per resource
│   │   ├── context/            AuthContext
│   │   ├── hooks/              useAuth, useAsync, useDocumentTitle
│   │   ├── components/         UI building blocks, chart, forms, incident actions
│   │   ├── pages/              Dashboard, Monitors, Monitor detail/form, Incidents, Auth, 404
│   │   ├── utils/              validators, formatting
│   │   └── styles/index.css
│   ├── nginx.conf              production: static files + /api proxy
│   └── Dockerfile
├── scripts/                    Playwright screenshots, test-result images, demo video, demo target
├── docs/
│   ├── screenshots/            README screenshots + Code0 evidence screenshots
│   ├── test-results/           test output as text and PNG
│   ├── demo/                   demo MP4 and GIF
│   └── code0/                  full Code0 conversations with verification tables
├── .github/workflows/ci.yml    lint, test, build, Docker build on Node 20 and 22
├── docker-compose.yml          MongoDB (default) or full stack (--profile full)
├── ARCHITECTURE.md             architecture walkthrough
└── CODE0_LOG.md                AI development log
```

## Setup and installation

**Requirements:** Node.js **20.19 or newer** and Docker Desktop (or Docker Engine with Compose).

```bash
git clone https://github.com/Sameer6305/pulsecheck.git
cd pulsecheck
npm run install:all                     # root, server and client dependencies
cp server/.env.example server/.env      # then set JWT_SECRET (openssl rand -hex 32)
```

`server/.env` settings (all have safe development defaults except `JWT_SECRET`):

| Variable            | Default                                | Purpose                                           |
| ------------------- | -------------------------------------- | ------------------------------------------------- |
| `PORT`              | `4000`                                 | API port                                          |
| `MONGODB_URI`       | `mongodb://localhost:27017/pulsecheck` | Database                                          |
| `JWT_SECRET`        | none (required)                        | Signing key, at least 32 characters in production |
| `JWT_EXPIRES_IN`    | `1d`                                   | Session length                                    |
| `BCRYPT_ROUNDS`     | `10`                                   | Password hashing cost                             |
| `CLIENT_ORIGIN`     | `http://localhost:5173`                | CORS allow-list (comma-separated)                 |
| `TRUST_PROXY`       | `false`                                | Set `true` behind nginx or a load balancer        |
| `ENABLE_SCHEDULER`  | `true`                                 | Turn the background checker on or off             |
| `CHECK_CONCURRENCY` | `10`                                   | Checks run in parallel per tick                   |

## How to run

### Locally (for development)

```bash
npm run db:up          # MongoDB in Docker, bound to 127.0.0.1:27017
npm run seed           # optional: demo account with 7 days of history
npm run dev:server     # API on http://localhost:4000 (auto-restarts on change)
npm run dev:client     # in a second terminal: app on http://localhost:5173
```

Open <http://localhost:5173>. Log in with the demo account **`demo@pulsecheck.dev` /
`demo1234`** (after `npm run seed`), or register a new one.

**Try an outage on cue:** `node scripts/demo-target.js` starts a fake service on port 4100. Add
a monitor for `http://localhost:4100/health` (1-minute interval), then make it fail and recover:

```bash
curl -X POST "http://localhost:4100/toggle?state=down"   # /health now returns 503
curl -X POST "http://localhost:4100/toggle?state=up"
```

Press **Check now** three times while it's down to open an incident, and once after it's back up
to resolve it.

### With Docker (full stack)

```bash
cp .env.example .env                       # set JWT_SECRET (openssl rand -hex 32)
docker compose --profile full up -d --build
```

Open <http://localhost:8080>. nginx serves the app and proxies `/api` to the API container. All
three containers have health checks. Stop the stack with `docker compose --profile full down`.
Inside Docker, `localhost` means the container itself; to monitor a service on your machine, use
`http://host.docker.internal:<port>`.

## API endpoints

Base URL: `/api`. Every response is `{ "success": true, "data": … }` or
`{ "success": false, "error": { "code", "message", "details?" } }`. Routes marked 🔒 need
`Authorization: Bearer <token>` and only ever return the caller's own data; another user's
resource returns **404**.

| Method | Endpoint                                         | Description                                                             |
| ------ | ------------------------------------------------ | ----------------------------------------------------------------------- |
| GET    | `/health`                                        | Liveness: 200 when MongoDB is connected, 503 otherwise                  |
| POST   | `/auth/register`                                 | Create an account → `{ user, token }` (rate limited)                    |
| POST   | `/auth/login`                                    | Log in → `{ user, token }` (rate limited)                               |
| GET    | `/auth/me` 🔒                                    | Current user                                                            |
| GET    | `/monitors` 🔒                                   | List my monitors (newest first)                                         |
| POST   | `/monitors` 🔒                                   | Create a monitor                                                        |
| GET    | `/monitors/:id` 🔒                               | One monitor                                                             |
| PATCH  | `/monitors/:id` 🔒                               | Update any fields; pausing or changing the URL closes an open incident  |
| DELETE | `/monitors/:id` 🔒                               | Delete a monitor with its checks and incidents                          |
| POST   | `/monitors/:id/check` 🔒                         | **Check now**: run a check immediately → `{ check, monitor, incident }` |
| GET    | `/monitors/:id/stats` 🔒                         | Uptime 24h and 7d, average response time, open incident                 |
| GET    | `/monitors/:id/checks?range=1h\|24h\|7d` 🔒      | Bucketed response-time series + 20 latest checks                        |
| GET    | `/incidents?status=open\|resolved&monitorId=` 🔒 | List incidents (filters optional)                                       |
| GET    | `/incidents/:id` 🔒                              | Incident with timeline and notes                                        |
| POST   | `/incidents/:id/acknowledge` 🔒                  | Acknowledge an open incident (409 if already acknowledged or resolved)  |
| POST   | `/incidents/:id/notes` 🔒                        | Add a note `{ text }` (1-1000 characters)                               |
| GET    | `/dashboard/summary` 🔒                          | Totals, monitors with uptime, recent incidents                          |

Validation errors return **400** with one message per field:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      { "field": "intervalMinutes", "message": "Interval must be one of 1, 5, 15 minutes" }
    ]
  }
}
```

## Screenshots

All screenshots are captured automatically from the running app (`npm run screenshots`) using the
seeded demo account.

| Dashboard                                    | Monitor detail (7-day chart)                             |
| -------------------------------------------- | -------------------------------------------------------- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Monitor detail](docs/screenshots/monitor-detail.png)   |
| **Monitors**                                 | **Incident detail (timeline, acknowledge, notes)**       |
| ![Monitors](docs/screenshots/monitors.png)   | ![Incident detail](docs/screenshots/incident-detail.png) |
| **Incidents**                                | **Add a monitor**                                        |
| ![Incidents](docs/screenshots/incidents.png) | ![Monitor form](docs/screenshots/monitor-form.png)       |
| **Log in**                                   | **Register (client-side validation)**                    |
| ![Login](docs/screenshots/login.png)         | ![Register](docs/screenshots/register.png)               |

## Testing

```bash
npm test                   # server (Jest) + client (Vitest)
npm run lint               # ESLint, both packages
npm run format:check       # Prettier
```

- **Server: 205 tests** (Jest + Supertest + mongodb-memory-server; no real database needed):
  - auth and token edge cases
  - monitor CRUD and **ownership** (user A can't read, edit, delete or list user B's monitors)
  - every validation rule and boundary
  - incident open/resolve logic with **mocked HTTP**
  - the scheduler
  - stats aggregations
  - SSRF guards, including a real-HTTP redirect test
- **Client: 31 tests** (Vitest + React Testing Library): login form validation, monitor form,
  incident acknowledge and notes, validators.
- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push and pull
  request:
  - the Prettier check
  - server lint + tests, and client lint + tests + build, each on Node 20 and 22
  - Docker image builds for both packages

Saved output: [server](docs/test-results/server.txt) · [client](docs/test-results/client.txt).
Regenerate with `npm run test-results`.

![Client test results](docs/test-results/client.png)

<details>
<summary>Server test results (205 tests)</summary>

![Server test results](docs/test-results/server.png)

</details>

### Bugs found and fixed

| Bug                                                                                               | How it was found                              | Fix                                                                                                                                    |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Every server test timed out                                                                       | First test run                                | MongoDB driver 7.6+ loads `os` with a dynamic import that fails silently in Jest's sandbox; tests run with `--experimental-vm-modules` |
| Pausing a monitor left its open incident open forever; dashboard showed "0 down, 1 open incident" | End-to-end testing of the paused demo monitor | Pause or URL change closes the incident with a timeline entry (Code0 task 5, `incident.lifecycle.test.js`)                             |
| Renaming a monitor in the edit form reset its failure count                                       | Code0 while fixing the bug above              | A URL only counts as changed when its value differs                                                                                    |
| An 80-emoji monitor name passed validation and then failed in the database with a raw error       | Code0 task 4                                  | The validator counts length the same way as the database                                                                               |
| A public URL redirecting to `169.254.169.254` got past the SSRF block list                        | Code0 task 1                                  | Every redirect hop is checked (`httpProbe.redirect.test.js`)                                                                           |
| Outage markers didn't show for buckets where every check failed                                   | Chart review before the screenshots           | Markers are drawn on the baseline                                                                                                      |
| `npm run db:up` failed on a fresh clone without a root `.env`                                     | Fresh-clone test of this README               | Compose no longer requires `JWT_SECRET` just to start MongoDB                                                                          |

> **Note:** `npm test` in `server/` runs Jest with `--experimental-vm-modules`. MongoDB driver
> 7.6+ loads Node's `os` module with a dynamic `import()`, which fails silently inside Jest's
> sandbox without that flag (the connection handshake then times out). See
> `server/jest.config.js`.

## Known limitations

- **One scheduler per database.** The background checker runs inside the API process. Its overlap
  guard and in-flight set are per process, so running two API replicas would check each monitor
  twice and count failures twice. Database indexes still prevent duplicate incidents. The login
  rate limiter's store is also in memory.
- **Private targets are allowed on purpose.** localhost and private networks can be monitored,
  for self-hosting. Link-local and cloud metadata addresses are blocked, both as typed and on every
  redirect. A DNS name that _resolves_ to a private address is not checked, and "Check now" could
  be used to probe internal ports. Lock these down for a multi-tenant deployment.
- **Sessions can't be revoked.** The JWT lives in `localStorage` and is valid until it expires
  (1 day by default). Logout is client-side only.
- **Small edge cases:**
  - "Check now" also works on a paused monitor, so three manual failures can open an incident on
    it.
  - Number fields accept numeric strings (`"200"`).
  - A `null` field on PATCH gets a type error rather than "required".
- **No notifications yet:** incidents are visible only in the app.
- **Checks stop at the response headers:** PulseCheck doesn't read the response body or match
  keywords.

## Future improvements

- **Notifications:** email, Slack and webhook alerts on incident open and resolve.
- **A separate worker process** with a distributed lock (or a job queue such as BullMQ), so the
  API can scale horizontally.
- **Stronger SSRF protection:** resolve DNS before connecting and block private ranges per
  deployment; rate-limit "Check now".
- **httpOnly cookie sessions** with refresh tokens and server-side revocation.
- **Teams and roles:** shared monitors, an on-call owner per incident.
- **Richer checks:** keyword or JSON assertions, custom headers and request bodies, SSL
  certificate expiry, TCP and ping checks.
- **Public status pages** and longer retention through hourly roll-ups instead of raw checks.
- **Production deployment guide** (e.g. a cloud VM or container service with managed MongoDB).

## AI Development Experience – Code0

[Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0) (Frigga Cloud's AI
engineering context tool, installed in the Kiro editor as the **CodeZero** extension) was used
for five development tasks. For each task Code0 got one prompt. Its answer was then checked
against the code before it was accepted: file:line references were verified, tests were re-run,
the code was mutation-tested, and fixes were confirmed against the live app.

| #   | Task                                                                                     | How Code0 helped                                                                                        | Verified                                                                                       | Outcome                                                                                                 |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | **Explain the codebase**, done last on the finished code                                 | File-by-file map, four end-to-end flows with ~130 file:line references, five risks                      | 131/132 citations exact (script-checked); risks confirmed in code                              | Found a real SSRF gap (redirects to the cloud metadata address), now fixed with a real-HTTP test        |
| 2   | **Uptime % helper** (`calculateUptimePercent` in `server/src/services/stats.service.js`) | Implementation with integer-first rounding, strict input checks, 22 new tests                           | Rounding exact for 2,001,000 inputs (BigInt comparison); correct on real seeded data           | Accepted unchanged; uptime now shows on the dashboard                                                   |
| 3   | **Incident acknowledge and notes UI** (`client/src/components/IncidentActions.jsx`)      | Component and validation matching the server's rules, 14 tests including in-flight states               | 30/30 client tests; live Playwright run against the real API: 17/17 checks                     | Accepted with one formatting fix                                                                        |
| 4   | **Tests for the monitor validation rules** (`server/tests/monitor.validation.test.js`)   | 74 request-level tests with boundary values, plus six rule gaps it reported                             | Mutation testing: 7 of 7 deliberately broken rules caught; all six gaps reproduced via the API | Accepted; four of the gaps then fixed (credentials in URLs, metadata hosts, name length, 3xx redirects) |
| 5   | **Debugging a bug found in testing**: pausing a monitor left its incident open forever   | Root cause across three files with line references, four fix options, approved plan, 7 regression tests | 6 of 7 new tests fail with the fix disabled; original reproduction re-run on the live app      | Fixed; also caught renames wrongly resetting failure counts                                             |

The rest of the project was built with Claude Code as the coding assistant; Claude Code also ran
the verification checks recorded in the log.

**→ [CODE0_LOG.md](CODE0_LOG.md)**: each task with its exact prompt, how Code0 helped, what was
independently verified, and the outcome. The full Code0 conversations and verification tables are
in [`docs/code0/`](docs/code0/); screenshots of each CodeZero answer are
`docs/screenshots/code0-task1.png` to `code0-task5.png`.

## License

[MIT](LICENSE) © 2026 Sameer Kadam
