'use strict';
// Scouting → Teams (against a stand-in for openCaselist's API), and safer saves: a closing window's patch, field-by-field
// merges, saves in a row. Browser parts run in Playwright and are skipped when it isn't installed. All teams are made up.
const test = require('node:test'), assert = require('node:assert/strict');
const http = require('http');
const { startPodium, freePort } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';

const TOKEN = 'goodtoken0123456789abcdef';
const WIKI = {
  '/v1/caselists': [{ name: 'hspolicy25', display_name: 'HS Policy 2025' }],
  '/v1/caselists/hspolicy25/schools': [{ name: 'MapleHigh', display_name: 'Maple High', state: 'CA' }, { name: 'RiverPrep', display_name: 'River Prep', state: 'TX' }],
  '/v1/caselists/hspolicy25/schools/MapleHigh/teams': [{ name: 'AmBe', display_name: 'Maple High AmBe', debater1_first: 'Ava', debater1_last: 'Ames', debater2_first: 'Ben', debater2_last: 'Bell' }],
  '/v1/caselists/hspolicy25/schools/MapleHigh/teams/AmBe/rounds': [
    { round_id: 1, side: 'A', tournament: 'Fall Classic', round: '1', opponent: 'River Prep EF', judge: 'Pat Doe', report: '1AC Medicare Part E', opensource: 'hspolicy25/MapleHigh/AmBe/aff.docx' },
    { round_id: 2, side: 'N', tournament: 'Fall Classic', round: '2', opponent: 'Oak GH', judge: 'Lee Roe', report: '1NC: Degrowth CP, HHS DA 2NR: Degrowth CP', opensource: '' },
    { round_id: 3, side: 'N', tournament: 'Winter Open', round: '4', opponent: 'Pine IJ', judge: 'Pat Doe', report: '1NC - Degrowth Counterplan, Cap K\n2NR - Degrowth CP', opensource: '' }],
  '/v1/caselists/hspolicy25/schools/MapleHigh/teams/AmBe/cites': [
    { cite_id: 10, round_id: 1, title: 'Medicare Part E', cites: '1AC\nAdv 1: Coverage' },
    { cite_id: 11, round_id: 2, title: 'Degrowth CP', cites: 'CP text: degrow' }],
};
const xRow = (n, code, names, st, bids, elo) => `<a href="https://extinction.gg/HSPolicy2627/match_history/${encodeURIComponent(code)}" class="list-group-item list-group-item-action elo-row"><!----><div class="line1 svelte-x"><span class="rank svelte-x">${n}</span> <span class="code svelte-x">${code.replace(/&/g, '&amp;')}</span> <!--[--><span class="state svelte-x" title="x">${st}</span><!--]--> ${bids ? `<span class="bids svelte-x">${bids} bids</span>` : ''} <span class="elo svelte-x">${elo}</span></div> <div class="names svelte-x">${names}</div></a>`;
const XGG_HTML = '<html><div class="list-group elo-board">' + xRow(1, 'Maple High AB: Ames & Bell', 'Ava Ames and Ben Bell', 'CA', 3, 2090) + xRow(2, 'River Prep EF: Eng & Ford', 'Eli Eng and Fay Ford', 'TX', 0, 2001) + '</div></html>';
// one team's match history, same markup as Extinction.GG's (made-up rounds)
const mhCard = (title, aff, neg, winner) => `<div class="round-anchor svelte-x" id="x"><div class="card"><div class="card-header"><h5 class="mb-0 card-title">${title}<!----></h5></div><div class="card-body"><h6 class="card-subtitle"><a href="#">${aff.replace(/&/g, '&amp;')}</a> (aff) vs <a href="#">${neg.replace(/&/g, '&amp;')}</a> (neg)</h6><p class="card-text">Winner: ${winner} (2-1)</p></div></div></div>`;
const ME = 'Maple High AB: Ames & Bell', XGG_MH = '<html>' + mhCard('Fall Open Round 1', ME, 'Pine IJ: Ivy & Jay', 'Aff') + mhCard('Fall Open Round 2', 'Oak KL: Kim & Lu', ME, 'Aff') + mhCard('Fall Open Round 3', 'Elm MN: Mo & Ng', ME, 'Neg') + mhCard('Fall Open Octofinals (Top 16)', ME, 'Oak KL: Kim & Lu', 'Neg') + '</html>';
let fake, P, browser, hits = [];
test.before(async () => {
  const port = await freePort();
  fake = http.createServer((req, res) => {
    req.resume(); req.on('end', () => {
      hits.push(req.url);
      const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
      // a stand-in for Extinction.GG's leaderboard page, same markup (made-up teams)
      if (/^\/xgg\/HSPolicy\d{4}\/leaderboard$/.test(req.url)) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(XGG_HTML); }
      if (/^\/xgg\/HSPolicy\d{4}\/match_history\//.test(req.url)) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(XGG_MH); }
      if (!(req.headers.cookie || '').includes('caselist_token=' + TOKEN)) return send(401, { message: 'Not logged in' });
      const u = req.url.split('?')[0];
      return WIKI[u] ? send(200, WIKI[u]) : send(404, { message: 'Not found' });
    });
  });
  await new Promise(ok => fake.listen(port, '127.0.0.1', ok));
  P = await startPodium({ env: { CASELIST_API: `http://127.0.0.1:${port}/v1`, XGG_BASE: `http://127.0.0.1:${port}/xgg` } });
  if (!skip) browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
});
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); if (fake) fake.close(); });

test('Teams API: signed out says so, then schools, teams and a team’s rounds and cites', async () => {
  assert.equal((await P.req('GET', '/api/caselist/schools?list=hspolicy25')).json.signedOut, true);
  assert.match((await P.req('GET', '/api/caselist/team?list=hspolicy25&school=../x&team=AmBe')).json.error, /Pick a team/);
  assert.equal((await P.req('POST', '/api/caselist/token', { token: TOKEN })).json.ok, true);
  const sc = (await P.req('GET', '/api/caselist/schools?list=hspolicy25')).json;
  assert.deepEqual(sc.schools.map(s => s.display), ['Maple High', 'River Prep']);
  const tm = (await P.req('GET', '/api/caselist/teams?list=hspolicy25&school=MapleHigh')).json;
  assert.deepEqual(tm.teams[0].debaters, ['Ava Ames', 'Ben Bell']);
  const t = (await P.req('GET', '/api/caselist/team?list=hspolicy25&school=MapleHigh&team=AmBe')).json;
  assert.equal(t.rounds.length, 3); assert.equal(t.rounds[0].file, 'hspolicy25/MapleHigh/AmBe/aff.docx');
  assert.equal(t.cites[1].title, 'Degrowth CP');
  const n = hits.length; await P.req('GET', '/api/caselist/team?list=hspolicy25&school=MapleHigh&team=AmBe');
  assert.equal(hits.length, n, 'a second look within 5 minutes comes from the cache');
  assert.match((await P.req('GET', '/api/caselist/teams?list=hspolicy25&school=Nope')).json.error, /no page/);
  // top teams from the Elo leaderboard (needs no openCaselist sign-in)
  const top = (await P.req('GET', '/api/caselist/top?fmt=HSPolicy')).json;
  assert.deepEqual(top.teams.map(t => [t.rank, t.team, t.names, t.state, t.bids, t.elo]), [[1, 'Maple High AB', 'Ava Ames and Ben Bell', 'CA', 3, 2090], [2, 'River Prep EF', 'Eli Eng and Fay Ford', 'TX', 0, 2001]]);
  assert.match((await P.req('GET', '/api/caselist/top?fmt=nope')).json.error, /format/);
  const rec = (await P.req('GET', '/api/caselist/record?url=' + encodeURIComponent(top.teams[0].url))).json;
  assert.deepEqual([rec.all, rec.aff, rec.neg, rec.elims], [[2, 2], [1, 1], [1, 1], [0, 1]], 'win rates from the match history');
  assert.match((await P.req('GET', '/api/caselist/record?url=' + encodeURIComponent('https://evil.example/x'))).json.error, /Extinction/);
});

test('Teams tab: search a school, open a team, filter, add it to a scouting sheet', { skip }, async () => {
  await P.req('POST', '/api/caselist/token', { token: TOKEN });
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', seenVersion: require('../package.json').version, clList: 'hspolicy25' }, scouts: [{ id: 's1', name: 'Glenbrooks', teams: [] }] });
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(String(e && e.stack || e)));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof renderScout === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => { ui.scout.tab = 'teams'; go('scout'); });
  await page.waitForSelector('#sctQ', { timeout: 10000 });
  await page.waitForSelector('.scttop tbody tr');
  assert.equal(await page.locator('.scttop tbody tr').count(), 2);
  await page.click('.sctact [data-scttop="1"]');
  await page.waitForSelector('.scttab tbody tr');
  assert.match(await page.textContent('.scthead h2'), /Maple High AmBe/);
  await page.click('[data-sct="back"]'); await page.click('[data-sct="back"]');
  // the team code opens the same team on its Stats profile
  await page.click('.sctcode[data-scttop="1"]');
  await page.waitForSelector('.sctstats');
  assert.match(await page.textContent('.scthead h2'), /Maple High AmBe/);
  await page.click('[data-seg="sctview"] button[data-v="wiki"]');
  await page.click('[data-sct="back"]'); await page.click('[data-sct="back"]');
  await page.fill('#sctQ', 'mapl');
  await page.click('[data-sctschool="MapleHigh"]');
  await page.click('[data-sctteam="AmBe"]');
  await page.waitForSelector('.scttab tbody tr');
  assert.equal(await page.locator('.scttab tbody tr').count(), 3);
  assert.match(await page.textContent('.scthead'), /Ava Ames & Ben Bell/);
  await page.click('[data-seg="sctside"] button[data-v="Neg"]');
  assert.equal(await page.locator('.scttab tbody tr').count(), 2);
  assert.equal(await page.locator('.sctcite').count(), 1);
  await page.fill('#sctFind', 'nothing like this');
  assert.equal(await page.locator('.scttab tbody tr').count(), 0);
  // Stats: affs, common 2NRs, neg positions, counted from cites and round reports
  await page.click('[data-seg="sctview"] button[data-v="stats"]');
  const st = await page.textContent('.sctstats');
  assert.match(st, /Medicare Part E/); assert.match(st, /Common 2NRs[\s\S]*Degrowth CP\s*CP\s*2/); assert.match(st, /Cap K/);
  await page.click('[data-sct="addsheet"]');
  const row = await page.evaluate(() => S.scouts[0].teams[0]);
  assert.equal(row.code, 'Maple High AmBe');
  assert.deepEqual(row.cl.twoNR, [['Degrowth CP', 2]]); assert.equal(row.cl.affs[0][0], 'Medicare Part E');
  assert.equal(row.npos, 'Degrowth CP, Cap K, HHS DA'); assert.equal(row.a1, 'Medicare Part E');
  await page.click('[data-seg="sctab"] button[data-v="sheets"]');
  await page.waitForSelector('.sctab');
  // filling a team typed in from Tabroom: merged into the Neg and Aff sides, never over what you typed
  await page.evaluate(() => { S.scouts[0].teams.push(scRow({ school: 'Maple High', code: 'Maple High AB', entry: 'Ava Ames & Ben Bell', npos: 'My own note' })); S.scouts[0].teams.splice(0, 1); save(); ui.scout.side = 'neg'; renderScout(); });
  await page.click('[data-scw="all"]');
  await page.waitForFunction(() => S.scouts[0].teams[0].cl, null, { timeout: 10000 });
  await page.waitForFunction(() => /Degrowth CP \(2\)/.test(document.querySelector('.sctab td.sccl').textContent), null, { timeout: 5000 });
  const r2 = await page.evaluate(() => S.scouts[0].teams[0]);
  assert.equal(r2.npos, 'My own note'); assert.equal(r2.a1, 'Medicare Part E');
  const lines = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.sctab td[data-scf="code"]')); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; });
  assert.equal(lines, 1, 'the code stays on one line');
  assert.equal(await page.evaluate(() => S.scouts[0].teams[0].cl.team), 'AmBe');
  assert.deepEqual(errs, []);
  await ctx.close();
});

test('saves: a closing window’s patch only replaces what it changed; saves in a row all land', async () => {
  const st = (await P.req('GET', '/api/state')).json;
  const r1 = await P.req('PUT', '/api/state', { ...st, notes: [{ id: 'n1', title: 'A' }], _rev: st._rev });
  assert.equal(r1.status, 200);
  // another window (older copy) closes with a change to tasks only: notes stay
  const p = await P.req('POST', '/api/state?patch=1', { tasks: [{ id: 't1', title: 'From the closing window' }] });
  assert.equal(p.status, 200);
  const now = (await P.req('GET', '/api/state')).json;
  assert.equal(now.notes[0].title, 'A'); assert.equal(now.tasks[0].id, 't1');
  // a stale whole save is refused with the newest copy to merge with
  assert.equal((await P.req('PUT', '/api/state', { ...st, _rev: st._rev })).status, 409);
  // many saves at once: every one gets its own revision, the last one is what's on disk
  let rev = now._rev; const outs = [];
  for (let i = 0; i < 8; i++) { outs.push(P.req('PUT', '/api/state', { ...now, n: i, _rev: rev })); rev++; }
  const res = await Promise.all(outs);
  assert.ok(res.every(r => r.status === 200), res.map(r => r.status).join());
  const fs = require('fs'), path = require('path');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.data, 'state.json'), 'utf8')).n, 7);
  // team workspace: same patch rules
  await P.req('PUT', '/api/state?ws=abc123', { flows: [{ id: 'f1' }], _rev: 0 });
  await P.req('POST', '/api/state?ws=abc123&patch=1', { notes: [{ id: 'n9' }] });
  const ws = (await P.req('GET', '/api/state?ws=abc123')).json;
  assert.equal(ws.flows[0].id, 'f1'); assert.equal(ws.notes[0].id, 'n9');
});

test('merging two windows’ changes: the same item edited on both sides keeps both fields', { skip }, async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(P.home());
  await page.waitForFunction(() => typeof mergeVal === 'function', null, { timeout: 15000 });
  const out = await page.evaluate(() => mergeVal(
    [{ id: 'a', title: 'Mine', notes: 'x', tags: { k: 1 } }, { id: 'b', title: 'B' }],
    [{ id: 'a', title: 'Old', notes: 'x', tags: { k: 0 } }, { id: 'b', title: 'B' }],
    [{ id: 'a', title: 'Old', notes: 'Theirs', tags: { k: 0, j: 2 } }, { id: 'b', title: 'B' }, { id: 'c', title: 'New' }]));
  assert.deepEqual(out, [{ id: 'a', title: 'Mine', notes: 'Theirs', tags: { k: 1, j: 2 } }, { id: 'b', title: 'B' }, { id: 'c', title: 'New' }]);
  await ctx.close();
});

test('offline sync: a piece changed here and by a teammate while offline merges both edits', { skip }, async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  await page.goto(P.home());
  await page.waitForFunction(() => typeof wsOnPut === 'function' && typeof BASE !== 'undefined' && BASE, null, { timeout: 15000 });
  const out = await page.evaluate(async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    WS.rec = { id: 'wtest1', code: 'C', name: 'T' }; WS.keys = { key, salt: 's' };
    const base = { id: 'n1', title: 'Old', html: 'body' };
    S.notes = [{ id: 'n1', title: 'Mine', html: 'body' }];
    WS.base['notes/n1'] = JSON.stringify(base); WS.shadow['notes/n1'] = wsHash(JSON.stringify(base));
    const waiting = wsWaiting();
    await wsOnPut('k1', await cEncrypt(key, { n: 'notes/n1', d: { id: 'n1', title: 'Old', html: 'Their body' }, by: 'Sam' }), 5, true);
    // an untouched piece just takes the team's copy
    S.rfds = [{ id: 'r1', rfd: 'same' }]; WS.base['rfds/r1'] = JSON.stringify(S.rfds[0]); WS.shadow['rfds/r1'] = wsHash(WS.base['rfds/r1']);
    await wsOnPut('k2', await cEncrypt(key, { n: 'rfds/r1', d: { id: 'r1', rfd: 'new' }, by: 'Sam' }), 6, true);
    return { note: S.notes[0], rfd: S.rfds[0].rfd, merged: WS.merged, waiting, after: wsWaiting() };
  });
  assert.deepEqual(out.note, { id: 'n1', title: 'Mine', html: 'Their body' });
  assert.equal(out.rfd, 'new'); assert.equal(out.merged, 1);
  assert.ok(out.waiting.includes('notes/n1'));
  assert.ok(out.after.includes('notes/n1'), 'the merged note still has to go up');
  assert.ok(!out.after.includes('rfds/r1'));
  await ctx.close();
});
