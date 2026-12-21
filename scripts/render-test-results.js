#!/usr/bin/env node
/**
 * Runs the server and client test suites, saves their output as text in docs/test-results/,
 * and renders each one to a PNG (a terminal-style card) for the README.
 *
 *   npm --prefix scripts run test-results
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'test-results');
const ANSI = /\u001b\[[0-9;]*m/g; // colour codes

const SUITES = [
  {
    name: 'server',
    title: 'Server tests — Jest + Supertest + mongodb-memory-server',
    command: 'npm',
    // Reporters are named explicitly: Jest trims its output when it detects an automated agent.
    args: [
      '--prefix',
      'server',
      'test',
      '--',
      '--verbose',
      '--reporters=default',
      '--reporters=summary',
    ],
  },
  {
    name: 'client',
    title: 'Client tests — Vitest + React Testing Library',
    command: 'npm',
    args: ['--prefix', 'client', 'test', '--', '--reporter=verbose'],
  },
];

function runSuite(suite) {
  const result = spawnSync(suite.command, suite.args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0', CI: 'true' },
    maxBuffer: 20 * 1024 * 1024,
  });
  const output = `${result.stdout}${result.stderr}`.replace(ANSI, '');
  // Drop npm's "> pkg@1.0.0 test" banner lines and trailing blank lines.
  const cleaned = output
    .split('\n')
    .filter((line) => !/^> /.test(line))
    .join('\n')
    .trim();
  return { ...suite, ok: result.status === 0, output: cleaned };
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function toHtml({ title, output, ok }) {
  const lines = output.split('\n').map((line) => {
    let cls = '';
    if (/✓|√|PASS|passed/.test(line)) cls = 'pass';
    if (/✕|×|FAIL|failed/.test(line) && !/0 failed/.test(line)) cls = 'fail';
    if (
      /^(Tests|Test Suites|Test Files|Snapshots|Time|Duration)\b|^\s+(Tests|Test Files)\s/.test(
        line,
      )
    )
      cls = 'summary';
    return `<span class="${cls}">${escapeHtml(line) || ' '}</span>`;
  });
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; background: #0b1220; font-family: ui-monospace, 'SF Mono', Menlo, monospace; }
    .card { margin: 24px; border-radius: 12px; overflow: hidden; background: #0f172a;
            box-shadow: 0 10px 30px rgb(0 0 0 / .4); width: 1100px; }
    .bar { display: flex; align-items: center; gap: 8px; padding: 12px 16px; background: #1e293b;
           color: #cbd5e1; font: 600 14px system-ui, sans-serif; }
    .dot { width: 12px; height: 12px; border-radius: 50%; }
    .status { margin-left: auto; padding: 2px 10px; border-radius: 999px; font-size: 12px;
              background: ${ok ? '#14532d' : '#7f1d1d'}; color: ${ok ? '#86efac' : '#fecaca'}; }
    pre { margin: 0; padding: 16px 20px; color: #cbd5e1; font-size: 12.5px; line-height: 1.5;
          white-space: pre-wrap; }
    .pass { color: #86efac; } .fail { color: #fca5a5; } .summary { color: #f8fafc; font-weight: 700; }
  </style></head><body><div class="card">
    <div class="bar"><span class="dot" style="background:#f87171"></span>
      <span class="dot" style="background:#fbbf24"></span><span class="dot" style="background:#34d399"></span>
      &nbsp;${escapeHtml(title)}<span class="status">${ok ? 'PASSING' : 'FAILING'}</span></div>
    <pre>${lines.join('\n')}</pre></div></body></html>`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = SUITES.map(runSuite);
  const browser = await chromium.launch();
  try {
    for (const result of results) {
      fs.writeFileSync(path.join(OUT_DIR, `${result.name}.txt`), `${result.output}\n`);
      const page = await browser.newPage({ viewport: { width: 1148, height: 800 } });
      await page.setContent(toHtml(result));
      await page.locator('.card').screenshot({ path: path.join(OUT_DIR, `${result.name}.png`) });
      await page.close();
      process.stdout.write(
        `[test-results] ${result.name}: ${result.ok ? 'passing' : 'FAILING'} -> docs/test-results/${result.name}.{txt,png}\n`,
      );
    }
  } finally {
    await browser.close();
  }
  if (!results.every((r) => r.ok)) process.exit(1);
}

main().catch((err) => {
  process.stderr.write(`${err.stack || err.message}\n`);
  process.exit(1);
});
