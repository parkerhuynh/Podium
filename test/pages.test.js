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
        tourGo(i); await wait(90); await Promise.allSettled(document.getAnimations().filter(a => a.effect.getComputedTiming().endTime !== Infinity).map(a => a.finished)); // Podi never stops await wait(10);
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

test('names and "are you sure?" use Podium’s own box, not browser pop-ups', { skip: !chromium && 'Playwright isn’t installed' }, async () => {
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), errs = [];
  try {
    const page = await (await browser.newContext()).newPage(); page.on('pageerror', e => errs.push(String(e && e.stack || e)));
    await page.addInitScript(() => { window.prompt = window.confirm = () => { throw new Error('browser pop-up'); }; }); // the desktop app has no prompt()
    await page.goto(P.home());
    await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    // Rename a board; page keys typed in the box stay in the box
    await page.evaluate(() => { S.settings.showMap = true; addBoard('Old name'); go('map'); document.querySelector('#boardRen').click(); });
    await page.locator('.askbox input').pressSequentially('Board 1'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => curBoard().name === 'Board 1'); assert.equal(await page.evaluate(() => ui.view), 'map');
    // New board, cancelled then made
    const n = await page.evaluate(() => S.boards.length), make = () => page.evaluate(() => { newBoardFromTemplate(Object.keys(TEMPLATES)[0]); });
    await make(); await page.keyboard.press('Escape'); await page.waitForSelector('.askbox', { state: 'detached' });
    assert.equal(await page.evaluate(() => S.boards.length), n);
    await make(); await page.click('.askbox [data-yes]'); await page.waitForFunction(n => S.boards.length === n + 1, n);
    // + Pairing asks for both teams at once
    await page.evaluate(() => { S.tourns = [{ id: 'tq', name: 'Q', teams: [], rounds: [{ id: 'r', name: 'Round 1', pairs: [] }], bracket: { wins: {} } }]; tu.id = 'tq'; tu.tab = 'rounds'; go('tourn'); });
    await page.click('#v-tourn [data-tn=addpair]'); await page.locator('.askbox input').nth(0).fill('Lincoln HP'); await page.click('.askbox [data-yes]');
    assert.equal(await page.locator('.askbox').count(), 1, 'stays open until both teams are filled in');
    await page.locator('.askbox input').nth(1).fill('Westwood AB'); await page.click('.askbox [data-yes]');
    await page.waitForFunction(() => S.tourns[0].rounds[0].pairs[0]?.neg === 'Westwood AB');
    // deleting a doc asks nothing, and Undo brings it back
    await page.evaluate(() => { S.cutDocs = [{ id: 'd1', name: 'Speech', html: '<p>words</p>' }, { id: 'd2', name: 'Other', html: '' }]; S.cutDocId = 'd1'; go('cut'); cxDelDoc(S.cutDocs[0]); });
    assert.deepEqual(await page.evaluate(() => S.cutDocs.map(d => d.id)), ['d2']);
    await page.click('.tundo');
    assert.deepEqual(await page.evaluate(() => [S.cutDocs.map(d => d.id), S.cutDocId, /words/.test(S.cutDocs[0].html)]), [['d1', 'd2'], 'd1', true]);
    // Files' two tabs switch in place; changing page still slides
    const slides = v => page.evaluate(async v => { await new Promise(r => setTimeout(r, 400)); go(v); return document.querySelector('.view.on').getAnimations().length + document.querySelectorAll('.view.leaving').length; }, v);
    assert.ok(await slides('files') > 0); assert.equal(await slides('library'), 0); assert.equal(await slides('files'), 0); assert.ok(await slides('tasks') > 0);
    // Flow's settings are in Settings, and still work
    await page.evaluate(() => openFlowSettings()); await page.click('[data-seg=fcx] [data-v=on]');
    assert.equal(await page.evaluate(() => S.settings.flowCx && ui.drawer), 'settings');
  } finally { await browser.close(); }
  assert.deepEqual(errs, []);
});

test('no page scrolls sideways, on a laptop or a phone', { skip }, async () => {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test' } });
  const bad = [];
  for (const [width, height] of [[1280, 800], [390, 844], [360, 740]]) {
    const errs = [], { ctx, page } = await open(e => errs.push(e));
    await page.setViewportSize({ width, height });
    await page.goto(P.home());
    await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' });
    // Tabroom's list of upcoming tournaments, which this test can't count on reaching
    await page.evaluate(() => { const t = new Date(Date.now() + 864e5 * 3), d = ymd(t); UP.key = upKey(); UP.data = { at: Date.now(), list: [{ id: 1, name: 'A Very Long Invitational Tournament Name at Somewhere University', start: d, end: d, city: 'Springfield', loc: 'IL/US', mode: 'In person', reg: 'Open until December 30' }] }; });
    for (const v of ['home', 'tasks', 'calendar', 'tracker', 'scout', 'tourn', 'prefs', 'rfds', 'cards', 'files', 'engine', 'judge', 'opp', 'coach', 'flow', 'drills', 'practice', 'judging']) {
      const over = await page.evaluate(async v => { if (v === 'flow') sampleRound(); if (v === 'tourn') tu.id = 'upcoming'; go(v); await new Promise(r => setTimeout(r, 150)); const s = $('#v-' + v); return s.scrollWidth - s.clientWidth; }, v);
      if (over > 1) bad.push(`${v} at ${width}px: ${over}px too wide`);
    }
    await ctx.close();
    assert.deepEqual(errs, []);
  }
  assert.deepEqual(bad, []);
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

// Futuristic is Modern plus future.css and always dark; leaving it must put everything back.
test('the Futuristic style turns on, stays dark in light mode, and turns off cleanly', { skip }, async () => {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test' } });
  const errs = [];
  const { ctx, page } = await open(e => errs.push(e));
  await page.addInitScript(() => localStorage.setItem('dd-theme', 'light'));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.waitForTimeout(1200); await page.keyboard.press('Escape');
  const look = () => page.evaluate(() => { const h = document.documentElement, d = $('#v-home .futdial'); return [h.classList.contains('future'), h.dataset.ui, h.dataset.theme, !!d && getComputedStyle(d).display !== 'none', localStorage.getItem('dd-ui')]; });
  const pick = v => page.evaluate(v => { go('home'); openAppSettings(); $(`.uipack[data-v="${v}"]`, drawer).click(); }, v);
  const before = await look();
  assert.deepEqual(before, [false, 'modern', 'light', false, null]);
  await pick('future');
  assert.deepEqual(await look(), [true, 'modern', 'dark', true, 'future']);
  await pick('modern');
  assert.deepEqual(await look(), before);
  await ctx.close();
  assert.deepEqual(errs, []);
});
