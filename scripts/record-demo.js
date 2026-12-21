#!/usr/bin/env node
/**
 * Records a ~60 second walkthrough with Playwright video:
 *   register → add monitor → check runs → service goes down → incident opens →
 *   acknowledge + note → service recovers → incident resolves → dashboard
 *
 *   npm --prefix scripts run demo
 *
 * Output: docs/demo/pulsecheck-demo.mp4, plus docs/demo/pulsecheck-demo.gif for the README.
 * (Playwright records WebM; it is converted and then removed.) Uses the local demo target (scripts/demo-target.js) as the
 * monitored service so the outage happens on cue.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const ffmpeg = require('ffmpeg-static');
const { ROOT, APP_URL, TARGET_URL, startStack, stopStack, log } = require('./lib/stack');

const OUT_DIR = path.join(ROOT, 'docs', 'demo');
const VIDEO_TMP = path.join(OUT_DIR, '.raw');
const SIZE = { width: 1280, height: 800 };

// Pacing: stretch every pause so the walkthrough lasts about a minute.
const PACE = 1.35;
const pause = (page, ms) => page.waitForTimeout(ms * PACE);
const setTarget = (state) => fetch(`${TARGET_URL}/toggle?state=${state}`, { method: 'POST' });

/** Shows a caption bar at the bottom of the page so the video explains itself. */
async function caption(page, text) {
  await page.evaluate((message) => {
    let bar = document.getElementById('demo-caption');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'demo-caption';
      Object.assign(bar.style, {
        position: 'fixed',
        left: '50%',
        bottom: '24px',
        transform: 'translateX(-50%)',
        background: 'rgba(15, 23, 42, 0.92)',
        color: '#fff',
        padding: '10px 18px',
        borderRadius: '999px',
        font: '600 15px system-ui, sans-serif',
        zIndex: 9999,
        boxShadow: '0 6px 20px rgba(0,0,0,.25)',
      });
      document.body.appendChild(bar);
    }
    bar.textContent = message;
  }, text);
}

async function clickCheckNow(page) {
  const button = page.getByRole('button', { name: 'Check now' });
  await button.click();
  // The label switches to "Checking…" while the request runs, then back.
  await page.getByRole('button', { name: 'Check now' }).waitFor();
  await pause(page, 900);
}

async function main() {
  fs.rmSync(VIDEO_TMP, { recursive: true, force: true });
  fs.mkdirSync(VIDEO_TMP, { recursive: true });
  await startStack({ seed: false, scheduler: false });
  await setTarget('up');

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: SIZE,
    recordVideo: { dir: VIDEO_TMP, size: SIZE },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  try {
    const email = `demo-${Date.now()}@example.com`;

    await page.goto(`${APP_URL}/register`);
    await caption(page, '1 · Create an account');
    await page.getByLabel('Name').pressSequentially('Sameer', { delay: 60 });
    await page.getByLabel('Email').pressSequentially(email, { delay: 25 });
    await page
      .getByLabel('Password', { exact: true })
      .pressSequentially('password123', { delay: 40 });
    await page.getByLabel('Confirm password').pressSequentially('password123', { delay: 40 });
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
    await caption(page, 'Empty dashboard: no monitors yet');
    await pause(page, 2800);

    await page.getByRole('link', { name: 'Add your first monitor' }).click();
    await caption(page, '2 · Add a monitor for an API');
    await page.getByLabel('Name').pressSequentially('Payments API', { delay: 50 });
    await page.getByLabel('URL').pressSequentially(`${TARGET_URL}/health`, { delay: 30 });
    await page.getByLabel('Check every').selectOption('1');
    await pause(page, 1500);
    await page.getByRole('button', { name: 'Create monitor' }).click();
    await page.getByRole('heading', { name: 'Payments API' }).waitFor();

    await caption(page, '3 · Run a check: the API is up');
    await pause(page, 1500);
    await clickCheckNow(page);
    await pause(page, 2500);

    await setTarget('down');
    await caption(page, '4 · The API starts returning 503: three failed checks…');
    await pause(page, 1200);
    for (let i = 0; i < 3; i += 1) await clickCheckNow(page);
    await page.getByText('Ongoing incident').waitFor();
    await caption(page, 'Incident opened automatically after 3 consecutive failures');
    await pause(page, 4000);

    await page.getByRole('link', { name: 'View incident' }).click();
    await page.getByRole('heading', { name: 'Timeline' }).waitFor();
    await caption(page, '5 · Acknowledge and leave a note for the team');
    await pause(page, 2500);
    await page.getByRole('button', { name: 'Acknowledge' }).click();
    await page.getByText('Acknowledged by Sameer').waitFor();
    await pause(page, 800);
    await page
      .getByLabel('Add a note')
      .pressSequentially('Upstream returns 503 after deploy; rolling back.', { delay: 30 });
    await page.getByRole('button', { name: 'Add note' }).click();
    await page.getByText('Sameer added a note').waitFor();
    await pause(page, 3000);

    await setTarget('up');
    await page.getByRole('link', { name: 'View monitor' }).click();
    await page.getByRole('heading', { name: 'Payments API' }).waitFor();
    await caption(page, '6 · Rollback done: the next check succeeds…');
    await pause(page, 1200);
    await clickCheckNow(page);
    await page.getByText('Ongoing incident').waitFor({ state: 'detached' });
    await caption(page, '…and the incident resolves itself');
    await pause(page, 2500);
    await page.getByRole('button', { name: '1 hour' }).click();
    await caption(page, 'Response time per minute; red markers show the failed checks');
    await pause(page, 4000);

    await page.getByRole('link', { name: 'Incidents', exact: true }).click();
    await page.getByRole('heading', { name: 'Incidents', exact: true }).waitFor();
    await page.locator('.incident-list__item').first().waitFor();
    await caption(page, 'Incident history with duration and cause');
    await pause(page, 3500);

    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
    await caption(page, '7 · Dashboard: status, uptime and response time at a glance');
    await pause(page, 5000);

    if (errors.length) throw new Error(`Browser errors during the demo:\n${errors.join('\n')}`);
  } finally {
    await context.close(); // finalises the video file
    await browser.close();
    await stopStack();
  }

  const [raw] = fs.readdirSync(VIDEO_TMP).filter((f) => f.endsWith('.webm'));
  const webm = path.join(VIDEO_TMP, 'pulsecheck-demo.webm');
  const mp4 = path.join(OUT_DIR, 'pulsecheck-demo.mp4');
  const gif = path.join(OUT_DIR, 'pulsecheck-demo.gif');
  fs.renameSync(path.join(VIDEO_TMP, raw), webm);

  log('Converting to MP4 and GIF…');
  const quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
  execFileSync(ffmpeg, [
    ...quiet,
    '-i',
    webm,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '26',
    '-movflags',
    '+faststart',
    mp4,
  ]);
  // Two-pass palette keeps the GIF sharp and small.
  const filters = 'fps=8,scale=960:-1:flags=lanczos';
  const palette = path.join(OUT_DIR, '.palette.png');
  execFileSync(ffmpeg, [
    ...quiet,
    '-i',
    webm,
    '-vf',
    `${filters},palettegen=max_colors=128`,
    palette,
  ]);
  execFileSync(ffmpeg, [
    ...quiet,
    '-i',
    webm,
    '-i',
    palette,
    '-lavfi',
    `${filters}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4`,
    gif,
  ]);
  fs.rmSync(palette, { force: true });
  fs.rmSync(VIDEO_TMP, { recursive: true, force: true });

  for (const file of [mp4, gif]) {
    const mb = (fs.statSync(file).size / 1024 / 1024).toFixed(1);
    log(`saved docs/demo/${path.basename(file)} (${mb} MB)`);
  }
}

main().catch((err) => {
  process.stderr.write(`${err.stack || err.message}\n`);
  stopStack().finally(() => process.exit(1));
});
