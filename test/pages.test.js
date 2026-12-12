'use strict';
// Opens the app in a real browser (Chromium through Playwright) and visits every page, failing on any script error.
// Skipped when Playwright isn't installed (the PR check installs it).
const test = require('node:test'), assert = require('node:assert/strict');
const { startPodium } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';

let P, browser;
test.before(async () => { if (skip) return; P = await startPodium(); browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); });
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); });

async function open(onErr) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  // nothing leaves this computer during the test: outside requests fail like they would offline
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', e => onErr(String(e && e.stack || e)));
  return { ctx, page };
}

test('first launch loads with no script errors', { skip }, async () => {
  const errs = [];
  const { ctx, page } = await open(e => errs.push(e));
  await page.goto(P.base + '/');
  await page.waitForFunction(() => typeof go === 'function' && typeof S === 'object' && S && S.settings, null, { timeout: 15000 });
  await page.waitForTimeout(2500); // boot screen, terms, look picker
  await ctx.close();
  assert.deepEqual(errs, []);
});

test('every page opens with no script errors', { skip }, async () => {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-12', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', showMap: true } });
  const errs = [];
  const { ctx, page } = await open(e => errs.push(e));
  await page.goto(P.base + '/');
  await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  const views = await page.$$eval('.nav .v[data-view]', bs => bs.map(b => b.dataset.view));
  assert.ok(views.length >= 10, 'found the sidebar pages: ' + views.join(', '));
  for (const v of views) {
    const before = errs.length;
    await page.evaluate(v => go(v), v);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => ui.view), v);
    if (errs.length > before) errs[errs.length - 1] = `[${v}] ` + errs[errs.length - 1];
  }
  // the Settings panel too
  await page.evaluate(() => openAppSettings());
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => ui.drawer), 'settings');
  await ctx.close();
  assert.deepEqual(errs, []);
});
