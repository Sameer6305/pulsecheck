# PulseCheck

A self-hosted uptime and incident monitor for small dev teams. PulseCheck checks your APIs and
websites on a schedule, records how fast they respond, and opens an incident when one goes down.

> Work in progress. The full README (architecture, API reference, screenshots, testing) lands
> with the documentation phase.

## Quick start (backend only, for now)

Requirements: Node.js 20.19 or newer, Docker Desktop.

```bash
npm run install:all          # install root and server dependencies
npm run db:up                # start MongoDB in Docker
cp server/.env.example server/.env   # then set JWT_SECRET to a long random string
npm run dev:server           # API on http://localhost:4000
```

Check it is up: `curl http://localhost:4000/api/health`

## Tests

```bash
npm test
```
