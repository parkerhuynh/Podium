'use strict';
// Round recap, focus timer, opponent notes, round reminders (in a real browser through Playwright) and the openCaselist
// sign-in (against a stand-in for openCaselist's API). Browser parts are skipped when Playwright isn't installed.
const test = require('node:test'), assert = require('node:assert/strict');
const http = require('http');
const { startPodium, freePort } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';

// A stand-in for api.opencaselist.com: "good@example.com" / "pw" signs in (token in the answer, no cookie), anything
// else is a 401 like Tabroom gives; the token "goodtoken0123456789abcdef" is accepted for /caselists.
let fake, fakeBase, P, browser;
const TOKEN = 'goodtoken0123456789abcdef';
test.before(async () => {
  const port = await freePort();
  fake = http.createServer((req, res) => {
    let body = ''; req.on('data', d => { body += d; }); req.on('end', () => {
      const send = (s, j, h = {}) => { res.writeHead(s, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(j)); };
      if (req.url === '/v1/login' && req.method === 'POST') {
        const b = JSON.parse(body || '{}');
        if (b.username === 'good@example.com' && b.password === 'pw') return send(201, { token: TOKEN, expires: '2027-01-01', trusted: true });
        return send(401, { message: 'Invalid username or password' });
      }
      if (req.url.startsWith('/v1/caselists')) return (req.headers.cookie || '').includes('caselist_token=' + TOKEN) ? send(200, [{ name: 'hspolicy25', display_name: 'HS Policy 2025' }]) : send(401, { message: 'Not logged in' });
      send(404, {});
    });
  });
  await new Promise(ok => fake.listen(port, '127.0.0.1', ok));
  fakeBase = `http://127.0.0.1:${port}/v1`;
  P = await startPodium({ env: { CASELIST_API: fakeBase } });
  if (!skip) browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
});
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); if (fake) fake.close(); });

test('openCaselist sign-in: a wrong password says why, a right one signs in, a capital letter in the email is fine', async () => {
  const bad = await P.req('POST', '/api/caselist/signin', { user: 'good@example.com', pass: 'nope' });
  assert.match(bad.json.error, /Tabroom didn’t accept/);
  assert.match(bad.json.error, /Forgot password/);
  const ok = await P.req('POST', '/api/caselist/signin', { user: 'Good@Example.com ', pass: 'pw' });
  assert.deepEqual(ok.json, { ok: true, user: 'good@example.com' });
  assert.equal((await P.req('GET', '/api/caselist/status')).json.signedIn, true);
  const lists = await P.req('GET', '/api/caselist/lists');
  assert.equal(lists.json.lists[0].name, 'hspolicy25');
  await P.req('POST', '/api/caselist/signout');
  assert.equal((await P.req('GET', '/api/caselist/status')).json.signedIn, false);
});

test('openCaselist sign-in from the browser: the hand-off page signs Podium in', { skip }, async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(P.base + '/caselist-signin.html#t=' + TOKEN);
  assert.equal(new URL(page.url()).hash, '', 'the sign-in is taken out of the address bar');
  await page.click('#go');
  await page.waitForSelector('#msg.ok', { timeout: 10000 });
  assert.equal((await P.req('GET', '/api/caselist/status')).json.signedIn, true);
  await page.goto(P.base + '/caselist-signin.html?again#t=short');
  assert.match(await page.textContent('#msg'), /No openCaselist sign-in/);
  await ctx.close();
  await P.req('POST', '/api/caselist/signout');
});

async function openApp() {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test' } });
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(String(e && e.stack || e)));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.keyboard.press('Escape');
  // a tournament that's on today, with a round against Example AB, and a flow of that round one speech from the end
  await page.evaluate(() => {
    const d = new Date(Date.now() + 10 * 60000), pad = n => String(n).padStart(2, '0');
    const at = `${today()}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    S.tourns = [{ id: 't1', name: 'Glenbrooks', date: today(), me: 'Us CD', teams: [], bracket: { wins: {} }, rounds: [{ id: 'r1', name: 'Round 2', at, pairs: [{ id: 'p1', aff: 'Us CD', neg: 'Example AB', judge: 'Jane Smith', room: '101', win: 'A', ballots: '', spk: {} }] }] }];
    S.flows = [{ id: 'f1', created: Date.now(), format: 'hs', layout: 2, cur: 11, prep: {}, tournament: 'Glenbrooks', round: '2', opp: 'Example AB', judge: 'Jane Smith', date: today(), side: 'A',
      cx: { 'CX of 1NC': 'They concede the link is non-unique' },
      sheets: [{ id: 's1', name: 'Fed DA', start: 'N', rows: 30, cells: { '0:1': 'Fed DA: spending kills the economy', '0:2': 'Non-unique: spending is up', '1:2': 'Link turn' }, marks: {}, star: { '1:2': 1 }, ext: {}, widths: {} }] }];
    S.rfds = []; save();
  });
  return { ctx, page, errs };
}

test('finishing a flow saves its round recap into RFDs, once, and the PDF prints', { skip }, async () => {
  const { ctx, page, errs } = await openApp();
  await page.evaluate(() => { ui.flowId = 'f1'; go('flow'); });
  await page.waitForTimeout(300);
  await page.evaluate(() => setSpeech(12)); // past the 2AR: Round over
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => S.rfds);
  assert.equal(r.length, 1);
  assert.equal(r[0].flowId, 'f1');
  assert.equal(r[0].tourn, 'Glenbrooks'); assert.equal(r[0].round, 'R2'); assert.equal(r[0].opp, 'Example AB');
  assert.equal(r[0].judge, 'Jane Smith'); assert.equal(r[0].side, 'aff');
  assert.equal(r[0].result, 'W', 'the result comes from the Tournaments page');
  assert.equal(r[0].recap.stars.length, 1);
  assert.equal(r[0].recap.cx[0].v, 'They concede the link is non-unique');
  assert.ok(await page.evaluate(() => ui.drawer === 'roundsum' && $('#rsRfd').textContent.includes('Open the round’s RFD')));
  // going back a speech and finishing again updates the same RFD
  await page.evaluate(() => { closeDrawer(); S.rfds[0].rfd = 'Voted aff on the link turn'; setSpeech(11); setSpeech(12); });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.rfds.length), 1);
  assert.equal(await page.evaluate(() => S.rfds[0].rfd), 'Voted aff on the link turn', 'what you typed stays');
  // the RFDs page shows the recap, and the PDF has the RFD, the recap and the flow
  await page.evaluate(() => { closeDrawer(); ru.tab = 'rounds'; go('rfds'); });
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#v-rfds .rcbox').count(), 1);
  await page.evaluate(() => { window.__printed = 0; });
  await page.click('#v-rfds [data-rcpdf]');
  assert.equal(await page.evaluate(() => ui.drawer), null, 'the PDF button doesn’t open the edit drawer');
  await page.waitForTimeout(100);
  const doc = await page.evaluate(() => $('#printFrame').contentDocument.body.innerText);
  assert.match(doc, /Voted aff on the link turn/); assert.match(doc, /Round recap/); assert.match(doc, /Fed DA/); assert.match(doc, /Non-unique/);
  // the edit drawer shows it too
  await page.click('#v-rfds .rfdrow');
  assert.ok(await page.evaluate(() => !!$('#rfForm .rcbox') && !!$('#rfForm [data-rcpdf]')));
  await ctx.close();
  assert.deepEqual(errs, []);
});

test('focus timer: full screen, runs the round’s timer, Esc leaves; a plain countdown with no flow', { skip }, async () => {
  const { ctx, page, errs } = await openApp();
  await page.evaluate(() => { S.flows[0].cur = 0; ui.flowId = 'f1'; go('flow'); });
  await page.waitForTimeout(300);
  await page.click('#v-flow [data-focus]');
  await page.waitForSelector('#focusT.on');
  assert.equal(await page.textContent('#fcClock'), '8:00');
  assert.equal(await page.textContent('#fcLbl'), '1AC');
  await page.keyboard.press('Space');
  await page.waitForTimeout(1300);
  assert.equal(await page.evaluate(() => ui.ft && ui.ft.running), true);
  assert.notEqual(await page.textContent('#fcClock'), '8:00');
  assert.equal(await page.evaluate(() => $('#fClock').textContent), await page.textContent('#fcClock'), 'the Flow page shows the same time');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.textContent('#fcLbl'), 'CX of 1AC');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#focusT').count(), 0);
  // no flow: a plain countdown
  await page.evaluate(() => { S.flows = []; ui.flowId = null; go('home'); fcOpen(); });
  assert.equal(await page.evaluate(() => $('#focusT').dataset.mode), 'solo');
  await page.click('[data-fclen="3"]');
  assert.equal(await page.textContent('#fcClock'), '3:00');
  await page.keyboard.press('Space');
  // the clock ticks once a second; on a busy CI machine the first tick can land after 1.2 s, so wait for it
  await page.waitForFunction(() => $('#fcClock').textContent !== '3:00', null, { timeout: 5000 });
  assert.equal(await page.textContent('#fcClock'), '2:59');
  await page.keyboard.press('Escape');
  await ctx.close();
  assert.deepEqual(errs, []);
});

test('opponent notes: the Opponents tab lists teams, each has a page, notes are kept', { skip }, async () => {
  const { ctx, page, errs } = await openApp();
  await page.evaluate(() => { ui.flowId = 'f1'; go('flow'); setSpeech(12); closeDrawer(); ru.tab = 'opps'; go('rfds'); });
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#v-rfds .optab'), /Example AB/);
  await page.click('#v-rfds .optab tr[data-oppopen]');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => ui.view), 'opp');
  assert.equal(await page.textContent('#v-opp h1'), 'Example AB');
  assert.match(await page.textContent('#v-opp .tnhead'), /1–0/);
  assert.match(await page.textContent('#v-opp'), /Fed DA/, 'what they ran, from the flow');
  await page.fill('#opNotes', 'Reads Fed DA every neg round');
  await page.fill('#opArgF input', 'Cap K'); await page.press('#opArgF input', 'Enter');
  await page.waitForTimeout(600);
  const n = await page.evaluate(() => S.oppNotes[jdKey('Example AB')]);
  assert.equal(n.notes, 'Reads Fed DA every neg round'); assert.deepEqual(n.args, ['Cap K']);
  await page.click('#v-opp [data-op="print"]');
  assert.match(await page.evaluate(() => $('#printFrame').contentDocument.body.innerText), /Reads Fed DA every neg round/);
  await ctx.close();
  assert.deepEqual(errs, []);
});

test('round reminders: 15 minutes before a round, once', { skip }, async () => {
  const { ctx, page, errs } = await openApp();
  await page.evaluate(() => { localStorage.removeItem('podium-reminded'); RM.done = null; window.__toasts = []; const t = window.toast; window.toast = (m, ...a) => { window.__toasts.push(m); return t(m, ...a); }; });
  assert.equal(await page.evaluate(() => rmDue().length), 1);
  await page.evaluate(() => rmCheck());
  const msgs = await page.evaluate(() => window.__toasts);
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /Round 2 starts in (9|10) minutes/); assert.match(msgs[0], /Aff vs Example AB · Room 101 · Judge Jane Smith/);
  await page.evaluate(() => rmCheck());
  assert.equal((await page.evaluate(() => window.__toasts)).length, 1, 'only once');
  // the Starts box on the Tournaments page sets the time, and the checkbox turns reminders off
  await page.evaluate(() => { tu.id = 't1'; go('tourn'); });
  await page.waitForTimeout(300);
  const box = page.locator('#v-tourn [data-trat]').first();
  if (await box.count()) {
    await box.fill('2030-01-01T09:00'); await box.dispatchEvent('change');
    assert.equal(await page.evaluate(() => S.tourns[0].rounds[0].at), '2030-01-01T09:00');
    await page.locator('#v-tourn [data-tn=edit]').last().click();
    await page.locator('#drawer [data-trrem]').uncheck();
    assert.equal(await page.evaluate(() => S.settings.roundRemind), false);
  } else assert.fail('no Starts box on the rounds tab');
  await ctx.close();
  assert.deepEqual(errs, []);
});
