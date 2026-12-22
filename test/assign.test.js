'use strict';
// Assigned prep: giving a file to a teammate in a team workspace, what's late, and seeing it from your own workspace.
// Podium Cloud is stood in for by a fake room in the page. Skipped when Playwright isn't installed.
const test = require('node:test'), assert = require('node:assert/strict');
const { startPodium } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';
const CODE = 'ABCDEFGHJKMNPQRSTUVW';
const SET = { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', shareName: 'Ana', memberId: 'me1', seenVersion: require('../package.json').version, workspaces: [{ id: 'maple2', name: 'Maple Debate', code: CODE }], cloudUrl: 'http://127.0.0.1:9' };

let P, browser;
test.before(async () => { if (skip) return; P = await startPodium(); browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); });
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); });

async function open(ws, errs, width = 1360) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  await ctx.addInitScript(ws => { if (!sessionStorage.getItem('podium-ws')) sessionStorage.setItem('podium-ws', ws); }, ws);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(String(e && e.stack || e)));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof asgPull === 'function' && S && S.settings && S.settings.booted && $('#v-squad'), null, { timeout: 15000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => $('#acctGate')?.remove());
  return { ctx, page };
}

test('team workspace: give a file to a teammate with a due date, see it late on the Squad dashboard', { skip }, async () => {
  await P.req('PUT', '/api/state', { settings: SET });
  await P.req('PUT', '/api/state?ws=maple2', { squad: [{ id: 'me1', name: 'Ana', at: 1 }, { id: 'sam', name: 'Sam <b>R</b>', at: 1 }] });
  const errs = [], { ctx, page } = await open('maple2', errs);
  await page.evaluate(() => go('tasks'));
  await page.selectOption('#fcType', 'cp');
  await page.fill('#fcName', 'States CP');
  await page.selectOption('#fcTo', 'sam');
  await page.fill('#fcDue', await page.evaluate(() => addDays(today(), -2)));
  await page.click('[data-fc="new"]');
  let l = await page.evaluate(() => S.fileLists[0]);
  assert.deepEqual([l.name, l.to, l.from], ['States CP', { id: 'sam', name: 'Sam <b>R</b>' }, { id: 'me1', name: 'Ana' }]);
  assert.match(await page.textContent('.fchead'), /for Sam <b>R<\/b>\s*2 days late/);
  // a file with no parts of its own gets one, so it can be checked off
  await page.selectOption('#fcType', 'custom'); await page.selectOption('#fcTo', 'me1'); await page.click('[data-fc="new"]');
  assert.equal(await page.evaluate(() => S.fileLists[0].parts.length), 1);
  await page.evaluate(() => go('squad'));
  assert.match(await page.textContent('#v-squad .fclateb'), /1file late · 2 assigned/);
  assert.match(await page.textContent('#v-squad .sqtab tbody tr'), /States CP.*2 days late.*0 of 4/);
  // every part in: no longer late or listed
  await page.evaluate(() => { S.fileLists[1].parts.forEach(p => p.done = true); renderSquad(); });
  assert.doesNotMatch(await page.textContent('#v-squad .sqtab'), /States CP/);
  // take it back
  await page.evaluate(() => { S.fileLists[0].shut = false; go('tasks'); });
  await page.selectOption('.fclist [data-fc="to"]', '');
  l = await page.evaluate(() => S.fileLists[0]);
  assert.equal('to' in l || 'from' in l, false);
  assert.deepEqual(errs, []);
  await ctx.close();
});

test('your own workspace: files your team gave you show on Home, once announced, gone when done or given to someone else', { skip }, async () => {
  await P.req('PUT', '/api/state', { settings: SET });
  const errs = [], { ctx, page } = await open('', errs);
  const out = await page.evaluate(async () => {
    const { key } = await wsKeys(S.settings.workspaces[0].code), now = Date.now(), said = [], since = [];
    const file = (id, o) => ({ id, type: 'cp', name: 'File ' + id, parts: [{ id: 'p', text: 'x', done: false }], to: { id: 'me1', name: 'Ana' }, from: { id: 'sam', name: 'Sam' }, toAt: now, due: addDays(today(), 1), ...o });
    let puts = [];
    CloudRoom = class { constructor(r, a, on, s) { since.push(s); this.seq = s; this.on = on; (async () => { await 0; for (const [n, d] of puts) await on.put('k', await cEncrypt(key, d ? { n, d } : { n, x: 1 }), ++this.seq, true); await on.ready({}); })(); } close() { } };
    const toast0 = toast; toast = (m, ...a) => { said.push(m); return toast0(m, ...a); };
    const names = () => asgMine().map(x => x.l.id);
    puts = [['fileLists/a', file('a')], ['fileLists/b', file('b', { due: addDays(today(), -1) })], ['fileLists/c', file('c', { to: { id: 'zed', name: 'Zed' } })], ['notes/n', { id: 'n' }], ['fileLists/d', null]];
    await asgPull(); const r1 = names(), home = $('#v-home').textContent;
    puts = []; await asgPull();
    puts = [['fileLists/a', file('a', { to: { id: 'sam', name: 'Sam' } })], ['fileLists/b', file('b', { parts: [{ id: 'p', text: 'x', done: true }] })]];
    await asgPull();
    return { r1, home, r3: names(), said: said.filter(m => /gave you/.test(m)), since };
  });
  assert.deepEqual(out.r1, ['b', 'a'], 'mine only, late first');
  assert.match(out.home, /File b from Sam · Maple Debate1 day late/);
  assert.deepEqual(out.r3, []);
  assert.equal(out.said.length, 2, out.said.join(' | '));
  assert.deepEqual(out.since, [0, 5, 5], 'each look reads only what changed since');
  assert.deepEqual(errs, []);
  await ctx.close();
});

test('phone: the assign row fits', { skip }, async () => {
  const errs = [], { ctx, page } = await open('maple2', errs, 360);
  await page.evaluate(() => { S.fileLists = [{ id: 'z', type: 'da', name: 'A very long file name for a disad', due: '2020-01-01', to: { id: 'sam', name: 'Samantha Rivera-Long' }, from: { id: 'q', name: 'Q' }, parts: [{ id: 'p', text: 'x' }] }]; });
  for (const v of ['tasks', 'squad']) {
    await page.evaluate(v => go(v), v); await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), v + ' scrolls sideways');
    const off = await page.evaluate(v => [...document.querySelectorAll('#fileCheck select,#fileCheck input,#fileCheck .fcdue')].filter(e => v === 'tasks' && e.getBoundingClientRect().right > innerWidth + 1).length, v);
    assert.equal(off, 0);
  }
  assert.deepEqual(errs, []);
  await ctx.close();
});
