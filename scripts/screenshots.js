#!/usr/bin/env node
/**
 * Captures README screenshots of every main page with Playwright.
 *
 *   npm --prefix scripts run screenshots
 *
 * Seeds the demo account, starts the stack, logs in through the real UI and saves PNGs to
 * docs/screenshots/. Requires Docker (for MongoDB).
 */
const path = require('path');
const { chromium } = require('playwright');
const { ROOT, APP_URL, startStack, stopStack, log } = require('./lib/stack');

const OUT_DIR = path.join(ROOT, 'docs', 'screenshots');
const DEMO = { email: 'demo@pulsecheck.dev', password: 'demo1234' };

async function shoot(page, name, { fullPage = true } = {}) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300); // let charts finish their layout
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage });
  log(`saved docs/screenshots/${name}.png`);
}

async function main() {
  await startStack({ seed: true, scheduler: false });
  const browser = await chromium.launch();
  const errors = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));

    await page.goto(`${APP_URL}/register`);
    await page.getByLabel('Name').fill('Ada Lovelace');
    await page.getByLabel('Email').fill('ada@example.com');
    await page.getByRole('button', { name: 'Create account' }).click();
    await shoot(page, 'register', { fullPage: false }); // shows client-side validation

    await page.goto(`${APP_URL}/login`);
    await shoot(page, 'login', { fullPage: false });

    await page.getByLabel('Email').fill(DEMO.email);
    await page.getByLabel('Password').fill(DEMO.password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
    await shoot(page, 'dashboard');

    await page.getByRole('link', { name: 'Monitors', exact: true }).click();
    await page.getByRole('heading', { name: 'Monitors' }).waitFor();
    await shoot(page, 'monitors');

    await page.getByRole('link', { name: 'Public API' }).click();
    await page.getByRole('heading', { name: 'Public API' }).waitFor();
    await page.getByRole('button', { name: '7 days' }).click();
    await page.locator('.recharts-line').first().waitFor();
    await shoot(page, 'monitor-detail');

    await page.goto(`${APP_URL}/monitors/new`);
    await page.getByRole('heading', { name: 'Add a monitor' }).waitFor();
    await shoot(page, 'monitor-form', { fullPage: false });

    await page.goto(`${APP_URL}/incidents`);
    await page.getByRole('heading', { name: 'Incidents' }).waitFor();
    await page.locator('.incident-list__item').first().waitFor();
    await shoot(page, 'incidents');

    // The resolved Public API incident has the richest timeline (opened, acked, note, resolved).
    await page.locator('.incident-list__item', { hasText: 'Public API' }).first().click();
    await page.locator('.timeline__item').first().waitFor();
    await shoot(page, 'incident-detail');

    if (errors.length) {
      throw new Error(`Browser errors while capturing:\n${errors.join('\n')}`);
    }
  } finally {
    await browser.close();
    await stopStack();
  }
}

main().catch((err) => {
  process.stderr.write(`${err.stack || err.message}\n`);
  stopStack().finally(() => process.exit(1));
});
