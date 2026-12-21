#!/usr/bin/env node
/**
 * A tiny fake service to point a monitor at, so outages can be demonstrated on demand.
 *
 *   node scripts/demo-target.js            # listens on http://localhost:4100
 *   GET  /health                           # 200 "ok" while healthy, 503 while "down"
 *   POST /toggle?state=down|up             # switch state (no body needed)
 *   GET  /slow?ms=1500                     # responds after a delay, for response-time charts
 *
 * No dependencies: plain Node http module.
 */
const http = require('http');

const PORT = Number(process.env.DEMO_TARGET_PORT || 4100);
let healthy = true;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === '/health') {
    res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'text/plain' });
    res.end(healthy ? 'ok' : 'service unavailable');
    return;
  }

  if (url.pathname === '/toggle' && req.method === 'POST') {
    healthy = url.searchParams.get('state') !== 'down';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ healthy }));
    return;
  }

  if (url.pathname === '/slow') {
    const ms = Math.min(Number(url.searchParams.get('ms')) || 1000, 10000);
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(`slow ok after ${ms} ms`);
    }, ms);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});

server.listen(PORT, () => {
  process.stdout.write(
    `Demo target listening on http://localhost:${PORT} (GET /health, POST /toggle)\n`,
  );
});

module.exports = server;
