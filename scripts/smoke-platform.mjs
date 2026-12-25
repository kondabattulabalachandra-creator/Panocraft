import { chromium } from 'playwright-core';
import fs from 'node:fs';

/**
 * Browser smoke test for the Panocraft platform frontend.
 *
 * Runs against an already-seeded/running server (or Vite dev server with proxy):
 *   SMOKE_BASE=http://127.0.0.1:8787/Panocraft/ node scripts/smoke-platform.mjs
 *
 * Env: SMOKE_BASE, SMOKE_EMAIL, SMOKE_PASSWORD, SMOKE_OUT (screenshots dir),
 *      CHROME_PATH. It creates a new "Smoke Test Walkthrough" tour through the
 *      Studio Cloud dialog; use a disposable/seeded dev database only.
 */
const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:8787/Panocraft/';
const EMAIL = process.env.SMOKE_EMAIL || 'admin@panocraft.local';
const PASSWORD = process.env.SMOKE_PASSWORD || 'PanocraftDemo1';
const SHOTS = process.env.SMOKE_OUT || '/tmp/panocraft-smoke/shots';
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const ORIGIN = new URL(BASE).origin;
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

const step = async (name, fn) => {
  try { await fn(); console.log(`OK   ${name}`); }
  catch (err) { console.log(`FAIL ${name}: ${err.message.split('\n')[0]}`); await page.screenshot({ path: `${SHOTS}/fail-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); throw err; }
};

let slug = '';
try {
  await step('landing', async () => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1');
    const h1 = await page.locator('h1').first().innerText();
    if (!/Turn 360/.test(h1)) throw new Error(`unexpected h1: ${h1}`);
    await page.waitForSelector('.pc-tour-card', { timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/landing-1440.png`, fullPage: true });
  });

  await step('explore', async () => {
    await page.locator('a[href="#/explore"]').first().click();
    await page.waitForSelector('.pc-tour-grid-explore .pc-tour-card', { timeout: 8000 });
    const count = await page.locator('.pc-tour-grid-explore .pc-tour-card').count();
    if (count < 4) throw new Error(`expected at least 4 tours, got ${count}`);
    await page.screenshot({ path: `${SHOTS}/explore-1440.png`, fullPage: true });
    await page.locator('.pc-filter-chip', { hasText: 'Industrial' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.pc-tour-grid-explore .pc-tour-card').length === 1);
    await page.locator('.pc-filter-chip', { hasText: 'All tours' }).click();
    await page.waitForFunction((n) => document.querySelectorAll('.pc-tour-grid-explore .pc-tour-card').length === n, count);
  });

  await step('tours-gate', async () => {
    await page.goto(`${BASE}#/tours`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.pc-gate-card');
    await page.screenshot({ path: `${SHOTS}/tours-gate-1440.png`, fullPage: true });
  });

  await step('signin', async () => {
    await page.locator('.pc-gate-card button', { hasText: 'Sign in' }).click();
    await page.waitForSelector('.pc-auth');
    await page.fill('.pc-auth input[name="email"]', EMAIL);
    await page.fill('.pc-auth input[name="password"]', PASSWORD);
    await page.screenshot({ path: `${SHOTS}/auth-dialog.png` });
    await page.locator('.pc-auth button[type="submit"]').click();
    await page.waitForSelector('.pc-cloud-head h1', { timeout: 10000 });
    await page.waitForSelector('.pc-cloud-row', { timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/tours-dashboard-1440.png`, fullPage: true });
  });

  await step('stats-dialog', async () => {
    await page.locator('.pc-cloud-row button[title="View stats"]').first().click();
    await page.waitForSelector('.pc-stats-chart .pc-bars', { timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/stats-dialog.png` });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pc-stats-chart', { state: 'detached' });
  });

  await step('admin', async () => {
    await page.goto(`${BASE}#/admin`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.pc-admin-table tbody tr', { timeout: 8000 });
    const rows = await page.locator('.pc-admin-table tbody tr').count();
    if (rows < 4) throw new Error(`admin table rows ${rows}`);
    await page.screenshot({ path: `${SHOTS}/admin-1440.png`, fullPage: true });
    const star = page.locator('.pc-admin-table tbody tr').last().locator('button[title*="eature"]');
    await star.click();
    await page.waitForSelector('.pc-notice-info', { timeout: 5000 });
    await page.locator('.pc-admin-table tbody tr').last().locator('button[title*="eature"]').click();
    await page.waitForTimeout(300);
  });

  await step('studio-sample', async () => {
    await page.goto(`${BASE}#/studio`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.topbar', { timeout: 15000 });
    await page.waitForTimeout(1200);
    const brand = await page.locator('.studio-brand-link .brand-name').innerText();
    if (!/Panocraft/.test(brand)) throw new Error(`brand not updated: ${brand}`);
    // Dismiss any restore dialog if present.
    const sampleBtn = page.locator('.empty-scenes button', { hasText: 'Try sample tour' });
    if (await sampleBtn.count()) {
      await sampleBtn.first().click();
      await page.waitForSelector('.scene-card', { timeout: 15000 });
    }
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${SHOTS}/studio-1440.png` });
  });

  await step('cloud-publish', async () => {
    const sceneCount = await page.locator('.scene-card').count();
    if (sceneCount < 1) throw new Error('no scenes in sample project');
    await page.locator('.studio-cloud-button').click();
    await page.waitForSelector('.pc-modal');
    await page.waitForSelector('.pc-cloud-form', { timeout: 8000 });
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${SHOTS}/cloud-dialog.png` });
    const beforeSlug = await page.locator('.pc-cloud-preflight .pc-preflight-list li').count();
    if (beforeSlug < 1) throw new Error('preflight list empty');
    // Ensure title unique and public
    await page.fill('.pc-cloud-form input[placeholder^="e.g."]', 'Smoke Test Walkthrough');
    await page.selectOption('.pc-cloud-form select', { index: 4 }).catch(() => {});
    await page.locator('.pc-cloud-form button[type="submit"]').click();
    await page.waitForSelector('.pc-cloud-success', { timeout: 60000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/cloud-success.png` });
    const link = await page.locator('.pc-cloud-success input[readonly]').first().inputValue();
    if (!/\/t\//.test(link)) throw new Error(`bad link ${link}`);
    slug = link.split('/t/')[1];
  });

  await step('hosted-viewer', async () => {
    const viewer = await context.newPage();
    const viewerErrors = [];
    viewer.on('pageerror', (e) => viewerErrors.push(e.message));
    await viewer.goto(`${ORIGIN}/t/${slug}`, { waitUntil: 'networkidle' });
    await viewer.waitForSelector('.pnlm-render-container, #panorama', { timeout: 15000 });
    await viewer.waitForTimeout(1200);
    await viewer.screenshot({ path: `${SHOTS}/hosted-viewer.png` });
    const title = await viewer.title();
    console.log(`     hosted viewer title: ${title}; errors: ${viewerErrors.length}`);
    await viewer.close();
  });

  await step('fresh-cloud-gate', async () => {
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const fp = await fresh.newPage();
    await fp.goto(`${BASE}#/studio`, { waitUntil: 'networkidle' });
    await fp.waitForSelector('.studio-cloud-button', { timeout: 15000 });
    await fp.waitForTimeout(1200);
    const sample = fp.getByRole('button', { name: /Try sample tour/ }).locator('visible=true');
    if (await sample.count()) { await sample.first().click(); await fp.waitForTimeout(2000); }
    await fp.locator('.studio-cloud-button').click();
    await fp.waitForSelector('.pc-cloud-gate', { timeout: 8000 });
    await fp.waitForTimeout(350);
    await fp.screenshot({ path: `${SHOTS}/cloud-gate.png` });
    await fp.locator('.pc-cloud-gate button', { hasText: 'Sign in to Panocraft Cloud' }).click();
    await fp.waitForSelector('.pc-auth');
    await fp.fill('.pc-auth input[name="email"]', EMAIL);
    await fp.fill('.pc-auth input[name="password"]', PASSWORD);
    await fp.locator('.pc-auth button[type="submit"]').click();
    await fp.waitForSelector('.pc-cloud-form', { timeout: 10000 });
    await fp.waitForTimeout(300);
    console.log('     signed in from cloud gate; nested modals closed: ' + ((await fp.locator('.pc-auth').count()) === 0));
    await fresh.close();
  });

  await step('mobile-390', async () => {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const mp = await mobile.newPage();
    const mErrors = [];
    mp.on('pageerror', (e) => mErrors.push(e.message));
    for (const [name, hash] of [['landing', ''], ['explore', '#/explore'], ['publisher', '#/publisher'], ['studio', '#/studio']]) {
      await mp.goto(`${BASE}${hash}`, { waitUntil: 'networkidle' });
      await mp.waitForTimeout(name === 'studio' ? 2200 : 900);
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      console.log(`     mobile ${name}: horizontal overflow ${overflow}px`);
      await mp.screenshot({ path: `${SHOTS}/mobile-${name}.png`, fullPage: name !== 'studio' });
    }
    const sample = mp.getByRole('button', { name: /Try sample tour/ }).locator('visible=true');
    if (await sample.count()) {
      await sample.first().click();
      await mp.waitForTimeout(2200);
      await mp.screenshot({ path: `${SHOTS}/mobile-studio-loaded.png` });
    }
    // Mobile cloud flow: bottom-nav Cloud -> sign in -> publish form
    await mp.locator('.mobile-bottom-nav button', { hasText: 'Cloud' }).click();
    await mp.waitForSelector('.pc-modal');
    await mp.waitForTimeout(350);
    await mp.screenshot({ path: `${SHOTS}/mobile-cloud-gate.png` });
    await mp.locator('.pc-cloud-gate button', { hasText: 'Sign in to Panocraft Cloud' }).click();
    await mp.waitForSelector('.pc-auth');
    await mp.waitForTimeout(250);
    await mp.screenshot({ path: `${SHOTS}/mobile-auth.png` });
    await mp.fill('.pc-auth input[name="email"]', EMAIL);
    await mp.fill('.pc-auth input[name="password"]', PASSWORD);
    await mp.locator('.pc-auth button[type="submit"]').click();
    await mp.waitForSelector('.pc-cloud-form', { timeout: 10000 });
    await mp.waitForTimeout(400);
    await mp.screenshot({ path: `${SHOTS}/mobile-cloud-form.png` });
    const formOverflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`     mobile cloud form: horizontal overflow ${formOverflow}px; page errors: ${mErrors.length} ${mErrors.slice(0, 3).join(' | ')}`);
    await mobile.close();
  });
} catch {
  process.exitCode = 1;
} finally {
  console.log(`\nConsole/page errors (${errors.length}):`);
  for (const e of errors.slice(0, 12)) console.log('  - ' + e);
  await browser.close();
}
if (process.exitCode) {
  console.log('SMOKE FAILED');
} else {
  console.log('SMOKE DONE slug=' + slug + ' screenshots=' + SHOTS);
}
