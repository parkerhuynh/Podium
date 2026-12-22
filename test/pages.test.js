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

// The page zooms with Text size, so anything placed by screen position has to allow for it. Also: nothing may spill out of the tour's card.
test('the tour and the pop-up menus stay on screen at every text size', { skip }, async () => {
  const errs = [];
  const { ctx, page } = await open(e => errs.push(e));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.addStyleTag({ content: '*{transition:none!important}' });
  for (const size of [1, 1.4]) {
    const bad = await page.evaluate(async size => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), out = [];
      const off = r => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
      S.settings.textSize = size; applyA11y(); go('home'); startTour();
      for (let i = 0; i < TOUR.length; i++) {
        tourGo(i); await wait(90); await Promise.allSettled(document.getAnimations().map(a => a.finished)); await wait(10);
        const card = $('.tourcard'), c = card.getBoundingClientRect(), t = TOUR[i];
        if (off(c)) out.push(`${t.title}: card off screen`);
        if ([...card.children].some(x => x.getBoundingClientRect().right > c.right)) out.push(`${t.title}: runs off the card`);
        const el = t.el && t.el.startsWith('.nav') && document.querySelector(t.el), h = $('.tourhole').getBoundingClientRect(), e = el && el.getBoundingClientRect();
        if (e && e.width && Math.abs(e.top + e.height / 2 - h.top - h.height / 2) > 2) out.push(`${t.title}: points at the wrong place`);
      }
      endTour();
      go('home'); wsMenu(); if (off($('#wsMenu').getBoundingClientRect())) out.push('workspace menu off screen'); $('#wsMenu').remove();
      sampleRound(); flowCtxMenu(innerWidth - 5, innerHeight - 5); if (off($('#fctx').getBoundingClientRect())) out.push('Flow menu off screen'); $('#fctx').remove();
      go('cut'); await wait(90); if (off($('.cxstatus').getBoundingClientRect())) out.push('Docs status bar off screen');
      return out;
    }, size);
    assert.deepEqual(bad, [], 'text size ' + size);
  }
  await ctx.close();
  assert.deepEqual(errs, []);
});
