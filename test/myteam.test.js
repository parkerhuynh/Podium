'use strict';
// My team: only the picked team code's rounds count, and the sign-up form asks for it.
const test = require('node:test'), assert = require('node:assert/strict');
const { startPodium } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed';

test('My team counts that team’s rounds and draws the picture', { skip }, async () => {
  const P = await startPodium(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  try {
    const pair = (id, aff, neg, win) => ({ id, aff, neg, win, judge: '' });
    await P.req('PUT', '/api/state', {
      settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', myTeam: { code: 'Northfield AB', fmt: 'HSPolicy' } },
      tourns: [
        { id: 't1', name: 'Fall Classic', me: '', teams: [], rounds: [{ id: 'r1', name: 'Round 1', pairs: [pair('p1', 'Northfield AB', 'Eastside CD', 'A')] }] },
        { id: 't2', name: 'Other Partner', me: 'Northfield AC', teams: [], rounds: [{ id: 'r1', name: 'Round 1', pairs: [pair('p2', 'Northfield AC', 'Eastside CD', 'A')] }] },
      ],
      rfds: [{ id: 'f1', tourn: 'Winter Open', round: 'R2', side: 'neg', result: 'L' }, { id: 'f2', tourn: 'Other Partner', round: 'R2', result: 'W' }],
    });
    const page = await browser.newPage(), errs = [];
    await page.route(url => !url.href.startsWith(P.base), r => r.abort());
    await page.route('**/api/caselist/top*', r => r.fulfill({ json: { error: 'offline' } }));
    page.on('pageerror', e => errs.push(String(e)));
    await page.goto(P.home());
    await page.waitForFunction(() => typeof mtStats === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    const s = await page.evaluate(() => { go('home'); return mtStats('northfield ab'); });
    assert.deepEqual([s.all.w, s.all.l, s.aff.w, s.neg.l, s.tourns], [1, 1, 1, 1, 2]);
    assert.match(await page.textContent('#homeTeam'), /Northfield AB[\s\S]*1–1/);
    assert.ok((await page.evaluate(() => mtPicture(mtTeam(), mtStats(mtTeam().code)).toDataURL())).length > 5000);
    // picking another team from Home
    await page.dispatchEvent('#homeTeam [data-mt=edit]', 'click'); // the What’s new box may be on top
    await page.fill('#homeTeam [name=team]', 'Northfield AC');
    await page.dispatchEvent('#homeTeam .mtform .solid', 'click'); // the What’s new box may be on top
    assert.match(await page.textContent('#homeTeam'), /Northfield AC[\s\S]*2–1/);
    // the same team section leads Team profile, with the RFDs on its own tab
    await page.evaluate(() => go('rfds'));
    assert.match(await page.textContent('#v-rfds'), /Team profile[\s\S]*Northfield AC/);
    await page.dispatchEvent('#v-rfds [data-seg=rftab] [data-v=rounds]', 'click');
    assert.match(await page.textContent('#v-rfds .rfdlist'), /Winter Open/);
    await page.evaluate(() => acctGate('signup'));
    assert.equal(await page.isVisible('#acctGate [name=team]'), true);
    assert.deepEqual(errs, []);
  } finally { await browser.close(); await P.stop(); }
});
