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
  await page.goto(P.home());
  await page.waitForFunction(() => typeof go === 'function' && typeof S === 'object' && S && S.settings, null, { timeout: 15000 });
  await page.waitForTimeout(2500); // boot screen, terms, look picker
  await ctx.close();
  assert.deepEqual(errs, []);
});

test('every page opens with no script errors', { skip }, async () => {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', showMap: true } });
  const errs = [];
  const { ctx, page } = await open(e => errs.push(e));
  await page.goto(P.home());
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

test('when sign-in fails, Podium says whether it is the network or Podium Cloud', { skip }, async () => {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', cloudUrl: 'https://cloud.test' } });
  const { ctx, page } = await open(() => { });
  await page.goto(P.home());
  await page.waitForFunction(() => typeof acctPassword === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  const tryIt = () => page.evaluate(() => acctPassword('signin', 'a@b.co', 'password1'));
  let r = await tryIt(); // nothing gets out
  assert.match(r.error, /This network can’t reach Podium Cloud.*cloud\.test/); assert.ok(r.offline);
  // Cloudflare's own error page: no permission for the app to read it
  await ctx.route('https://cloud.test/**', x => x.fulfill({ status: 500, contentType: 'text/html', body: 'error code: 1101' }));
  r = await tryIt(); assert.match(r.error, /isn’t your internet/); assert.ok(r.offline);
  // Podium Cloud's own answer when it breaks or is over its limit
  await ctx.route('https://cloud.test/auth/password', x => x.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' }, body: '{"error":"Podium Cloud has reached its limit for today."}' }));
  r = await tryIt(); assert.match(r.error, /limit for today/); assert.ok(r.offline);
  await ctx.close();
});
