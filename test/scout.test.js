'use strict';
// Scouting (in a real browser through Playwright): import a team-style sheet, edit, done marks, stats, Excel round trip.
// All teams below are made up. Skipped when Playwright isn't installed.
const test = require('node:test'), assert = require('node:assert/strict');
const { startPodium } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';

let P, browser, ctx, page;
const errs = [];
test.before(async () => {
  if (skip) return;
  P = await startPodium();
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', seenVersion: require('../package.json').version } });
  browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, acceptDownloads: true });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  page = await ctx.newPage();
  page.on('pageerror', e => errs.push(String(e && e.stack || e)));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof renderScout === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 }).catch(e => { throw new Error(e.message + '\n' + errs.join('\n')); });
  await page.keyboard.press('Escape');
});
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); });

const NEG = [['Institution', 'Entry', 'Code', 'New Positions', 'Read At', 'Names', 'Done'],
  ['Maple High', 'Ames & Bell', 'Maple AB', 'HHS Disad, Degrowth CP', 'Fall Classic', 'Sam', 'No'],
  ['Maple High', 'Cho & Diaz', 'Maple CD', 'Cast K, Fact Worship DA, Overload NC, Inshallah CP (with a plank)', 'Fall Classic', 'Sam', 'Yes'],
  ['River Prep', 'Eng & Ford', 'River EF', 'Consult AI CP, Degrowth Counterplan', 'Winter Open', 'Lee', 'No'],
  ['Oak Valley', 'Gray & Hill', 'Oak GH', 'Nothing for neg', '', 'Lee', 'No'],
  ['Pine Ridge', 'Ito & Jones', 'Pine IJ', 'T-Lambertson, SPEC, HHS DA', 'Winter Open', 'Lee', 'No']];
const AFF = [['Institution', 'Entry', 'Code', 'Aff #1', 'Advantages', 'Read At', 'Aff #2', 'Advantages', 'Read At', 'Aff #3', 'Advantages', 'Read At', 'Names', 'Done?'],
  ['Elm Park', 'Kim & Lane', 'Elm KL', 'Single-Payer', 'Costs, Coverage', 'Fall Classic', 'Single-Payer', 'Costs, Medical AI', 'Winter Open', '', '', '', 'Lee', 'Yes'],
  ['Elm Park', 'Moss & Nash', 'Elm MN', 'Single Payer', 'N/A(No docs/disclo)', 'Fall Classic', '', '', '', '', '', '', 'Lee', 'Yes'],
  ['Maple High', 'Ames & Bell', 'Maple AB', 'Medicare Part E', 'Coverage, Rural Hospitals, Heg', 'Fall Classic', '', '', '', '', '', '', 'Sam', 'No']];

test('scouting: import both sides, stats, done marks and Excel round trip', { skip }, async () => {
  const csv = rows => rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\n');
  await page.evaluate(() => go('scout'));
  assert.ok(await page.isVisible('#v-scout .emptyx'), 'empty state');
  await page.click('#v-scout [data-sc="import"]');
  await page.setInputFiles('#drawer .pfimpfile', { name: 'Fall Scouting - Neg.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(NEG)) });
  await page.waitForFunction(() => (S.scouts || []).length === 1 && S.scouts[0].teams.length === 5);
  // the Aff sheet into the same one: teams with the same code get filled in
  await page.click('#v-scout [data-sc="import"]');
  await page.setInputFiles('#drawer .pfimpfile', { name: 'aff.csv', mimeType: 'text/csv', buffer: Buffer.from(csv(AFF)) });
  await page.waitForFunction(() => S.scouts[0].teams.length === 7);
  const s = await page.evaluate(() => S.scouts[0]);
  assert.equal(s.name, 'Fall Scouting');
  const ab = s.teams.find(r => r.code === 'Maple AB');
  assert.equal(ab.npos, 'HHS Disad, Degrowth CP'); assert.equal(ab.a1, 'Medicare Part E'); assert.equal(ab.nwho, 'Sam'); assert.equal(ab.awho, 'Sam');
  assert.equal(s.teams.find(r => r.code === 'Maple CD').ndone, true);
  assert.equal(s.teams.find(r => r.code === 'Elm KL').a2adv, 'Costs, Medical AI');

  const neg = await page.evaluate(() => { const st = scNegStats(scCur().teams); return { total: st.total, unique: st.unique, repeated: st.repeated, types: st.types, shared: st.shared.map(g => [g.name, g.rows.map(r => r.code).sort()]) }; });
  assert.equal(neg.total, 11); // "Nothing for neg" isn't a position
  assert.equal(neg.unique, 9);
  assert.deepEqual(neg.shared, [['Degrowth CP', ['Maple AB', 'River EF']], ['HHS Disad', ['Maple AB', 'Pine IJ']]]);
  assert.deepEqual(neg.types, { DA: 3, CP: 4, K: 1, NC: 1, T: 1, Theory: 1 });
  const aff = await page.evaluate(() => { const st = scAffStats(scCur().teams); return { total: st.total, unique: st.unique, adv: st.advTotal, avg: st.advAvg, shared: st.shared.map(g => [g.name, g.rows.length]), advShared: st.advShared.map(g => [g.name, g.rows.length]) }; });
  assert.deepEqual(aff, { total: 4, unique: 2, adv: 7, avg: 2.3, shared: [['Single-Payer', 2]], advShared: [['Coverage', 2]] });

  // the page: typing in a cell, Done toggles, stats view
  await page.evaluate(() => { scu.side = "neg"; scu.show = "all"; scu.overall = false; renderScout(); });
  const cell = page.locator('#v-scout tr[data-scr] [data-scf="npos"]').first();
  await cell.click(); await page.keyboard.press('End'); await page.keyboard.type(', Cap K');
  await page.waitForFunction(() => S.scouts[0].teams.some(r => /Cap K$/.test(r.npos)));
  const before = await page.evaluate(() => S.scouts[0].teams.filter(r => r.ndone).length);
  await page.locator('#v-scout .scdone').first().click();
  assert.equal(await page.evaluate(() => S.scouts[0].teams.filter(r => r.ndone).length), before + 1);
  assert.equal(await page.locator('#v-scout [data-sc="stats"]').count(), 0, 'no Stats button up top any more');
  assert.doesNotMatch(await page.textContent('#v-scout .tnhead'), /schools/, 'schools are tags, not a stat');
  assert.ok(await page.locator('#v-scout .sctab td.sch .chip.scsch').count() > 0, 'school shown as a tag');
  assert.ok(await page.locator('#v-scout .sctab td.sccode [data-sc="prof"]').count() > 0, 'team code is a profile link');
  await page.click('#v-scout [data-seg="scshow"] [data-v="stats"]');
  assert.ok(await page.isVisible('#v-scout .scstats'));
  assert.match(await page.textContent('#v-scout #scBody'), /Teams reading the same new position/);
  await page.click('#v-scout [data-seg="scside"] [data-v="aff"]');
  assert.match(await page.textContent('#v-scout #scBody'), /Similar advantages/);
  await page.click('#v-scout [data-seg="scside"] [data-v="all"]');
  assert.match(await page.textContent('#v-scout #scBody'), /Most-read neg positions[\s\S]*Most-read affs[\s\S]*Schools/);
  assert.match(await page.textContent('#v-scout #scBody'), /neg scouted/);
  await page.click('#v-scout [data-seg="scshow"] [data-v="all"]');
  assert.equal(await page.locator('#v-scout [data-seg="scside"] [data-v="all"]').count(), 0, 'Overall only in Stats');
  await page.click('#v-scout [data-seg="scside"] [data-v="neg"]');
  // double-click a code to edit it
  await page.locator('#v-scout td.sccode').first().dblclick();
  assert.equal(await page.evaluate(() => document.activeElement.matches('td.sccode[contenteditable]')), true);
  await page.evaluate(() => document.activeElement.blur());

  // Excel out, then back in as a new sheet
  await page.click('#v-scout [data-sc="export"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#drawer [data-scx="xlsx"]')]);
  const file = await dl.path();
  await page.keyboard.press('Escape');
  await page.click('#v-scout [data-sc="import"]');
  await page.selectOption('#scInto', '');
  await page.setInputFiles('#drawer .pfimpfile', { name: 'back.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: require('fs').readFileSync(file) });
  await page.waitForFunction(() => S.scouts.length === 2 && S.scouts[0].teams.length === 7);
  const back = await page.evaluate(() => S.scouts[0].teams.find(r => r.code === 'Elm KL'));
  assert.equal(back.a1adv, 'Costs, Coverage'); assert.equal(back.adone, true); assert.equal(back.school, 'Elm Park');
  assert.deepEqual(errs, []);
});

test('scouting: paste Tabroom entries, names come along', { skip }, async () => {
  await page.evaluate(() => { scu.id = S.scouts[1].id; renderScout(); });
  await page.click('#v-scout [data-sc="paste"]');
  await page.fill('#scEnt', 'School\tLocation\tEntry\tCode\tStatus\nCedar High\tTX\tOrr & Park\tCedar OP\tIn\nBirch School\tTX\tQuinn & Ross\tBirch QR\tIn');
  await page.click('#scEntGo');
  const t = await page.evaluate(() => scCur().teams.find(r => r.code === 'Birch QR'));
  assert.equal(t.entry, 'Quinn & Ross'); assert.equal(t.school, 'Birch School');
  assert.deepEqual(errs, []);
});

test('tournaments archive, workspace switcher at the bottom, tracker focus mode', { skip }, async () => {
  await page.evaluate(() => { S.tourns = [{ id: 'old1', name: 'Fall Classic', date: '2020-10-01', teams: [], rounds: [], bracket: { wins: {} } }, { id: 'new1', name: 'Spring Open', date: '2099-03-01', teams: [], rounds: [], bracket: { wins: {} } }]; ui.tourn.id = ''; go('tourn'); });
  await page.click('#v-tourn [data-tn="archpast"]');
  await page.waitForFunction(() => S.tourns.find(x => x.id === 'old1').archived === true && !S.tourns.find(x => x.id === 'new1').archived);
  assert.equal(await page.locator('#v-tourn [data-tnopen="old1"]').count(), 0, 'archived one is hidden');
  assert.match(await page.textContent('#v-tourn [data-tn="showarch"]'), /^Past \(1\)$/);
  await page.click('#v-tourn [data-tn="showarch"]');
  assert.equal(await page.locator('#v-tourn [data-tnopen="old1"].tnarch').count(), 1, 'shown again, dimmed');
  await page.click('#v-tourn [data-tnopen="old1"]');
  await page.click('#v-tourn [data-tn="archive"]');
  assert.equal(await page.evaluate(() => S.tourns.find(x => x.id === 'old1').archived), false, 'unarchive');

  assert.equal(await page.evaluate(() => !!document.querySelector('.nav .navfoot #wsBtn')), true, 'switcher sits in the sidebar footer');
  await page.click('#wsBtn');
  const menu = await page.evaluate(() => { const m = document.querySelector('#wsMenu'), b = document.querySelector('#wsBtn'); return m && m.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1 && m.getBoundingClientRect().top >= 0; });
  assert.equal(menu, true, 'clicking it opens the menu above it, on screen');
  await page.keyboard.press('Escape');

  await page.evaluate(() => { go('tracker'); startTimer('Cut cards', cats()[0].id); });
  await page.click('#tFocus');
  await page.waitForSelector('#tkFocus .tkfclock');
  assert.match(await page.textContent('#tkFocus .tkfclock'), /^00:00:0\d$/);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#tkFocus').count(), 0);
  await page.evaluate(() => stopTimer(true));
  assert.deepEqual(errs, []);
});

test('tournament Stats: break odds, teams out, Elo match, combined tabs', { skip }, async () => {
  const r = await page.evaluate(() => {
    const codes = ['Maple AB', 'River CD', 'Oak AB', 'Pine CD', 'Elm AB', 'Birch CD', 'Aspen AB', 'Cedar CD'];
    const P = (a, n, win) => ({ id: uid(), aff: a, neg: n, judge: '', room: '', win, ballots: win ? '3-0' : '', spk: {} });
    ui.txgg.HSPolicy = { teams: [{ rank: 1, code: 'Maple High AB: A & B', team: 'Maple High AB', elo: 2100, bids: 2 }, { rank: 2, code: 'Zed XY', team: 'Zed XY', elo: 1900 }], source: 'https://extinction.gg/x' };
    S.tourns = [{ id: 'st1', name: 'Stats Open', date: '2026-12-01', prelims: 2, breakSize: 2, bracket: { wins: {} }, teams: codes.map(c => ({ code: c, school: c.split(' ')[0] + ' High' })),
      rounds: [{ id: 'r1', name: 'Round 1', pairs: [P(codes[0], codes[4], 'A'), P(codes[1], codes[5], 'A'), P(codes[2], codes[6], 'A'), P(codes[3], codes[7], 'A')] },
        { id: 'r2', name: 'Round 2', pairs: [P(codes[0], codes[1], ''), P(codes[2], codes[3], ''), P(codes[4], codes[5], ''), P(codes[6], codes[7], '')] }] }];
    ui.tourn.id = 'st1'; ui.tourn.tab = 'matchups'; go('tourn');
    const t = S.tourns[0], st = tStandings(t), RT = tRatings(t, st), sim = tSim(t, st, RT.R);
    return { tabs: [...document.querySelectorAll('#v-tourn [data-v]')].map(b => b.dataset.v).filter(v => /rounds|standings|bracket|stats|matchups|trends/.test(v)),
      ranked: Object.keys(RT.ranked), sum: sim.odds.reduce((a, b) => a + b, 0), odds: Object.fromEntries(st.map((x, i) => [x.code, sim.odds[i]])), minCut: sim.minCut,
      outs: [...document.querySelectorAll('#v-tourn .tnoutl .tnteam')].map(e => e.textContent).sort(), me: !!document.querySelector('#v-tourn .tnoddst'), team: !!document.querySelector('#v-tourn #tnWho') };
  });
  assert.deepEqual(r.tabs, ['rounds', 'standings', 'bracket', 'stats'], 'Matchups and Trends folded into Stats');
  assert.deepEqual(r.ranked, ['Maple AB'], 'Maple High AB on Extinction.GG = Maple AB here');
  assert.ok(Math.abs(r.sum - 2) < 1e-9, 'two teams break every time');
  assert.equal(r.minCut, 2);
  assert.ok(r.odds['Maple AB'] > 0.6 && r.odds['Maple AB'] < 1, 'the ranked team is favored, not certain');
  assert.equal(r.odds['Elm AB'], 0);
  assert.deepEqual(r.outs, ['Aspen AB', 'Birch CD', 'Cedar CD', 'Elm AB']);
  assert.ok(r.me && r.team, 'break odds table and team view on the Stats tab');
  assert.deepEqual(await page.$$eval('#v-tourn .tntop tbody tr', trs => trs.map(tr => [...tr.cells].slice(0, 4).map(td => td.textContent.trim()))), [['#1', 'Maple AB', 'Maple High', '2100']], 'top teams attending, as a table');
  // remove an added entry
  await page.click('#v-tourn [data-tn="entries"]');
  await page.click('#drawer [data-tnent="7"]');
  assert.equal(await page.evaluate(() => S.tourns[0].teams.some(x => x.code === 'Cedar CD')), false, 'entry removed');
  assert.equal(await page.locator('#drawer [data-tnent]').count(), 7, 'the list stays open, one shorter');
  await page.evaluate(() => closeDrawer());
  assert.deepEqual(errs, []);
});

test('templates read back in; RFD opponent opens the team profile', { skip }, async () => {
  const r = await page.evaluate(async () => {
    const judges = pfParse(PF_TPL.map(x => x.join(', ')).join('\n'));
    const body = { name: 'x', sheets: [['Neg', ...scTable({ teams: [scRow({ school: 'Example High', code: 'Example AB', npos: 'Degrowth CP' })] }, 'neg')]].map(([n, h, ...rows]) => ({ name: n, cols: h, rows: rows.map(x => x.map(t => ({ t }))) })) };
    const buf = await (await fetch('/api/flows/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).arrayBuffer();
    const tabs = await scReadXlsx(buf), got = scFromRows(tabs[0].rows);
    S.rfds = [{ id: 'rf1', tourn: 'Fall Classic', round: 'R1', side: 'aff', opp: 'Example AB', judge: '', result: 'W', rfd: 'Clear', date: '2026-12-01' }, { id: 'rf2', tourn: 'Fall Classic', round: 'R2', side: 'neg', opp: 'Somebody', judge: '', result: 'L', rfd: 'x', date: '2026-12-01' }];
    ru.tab = 'rounds'; go('rfds'); await new Promise(ok => setTimeout(ok, 200));
    return { judges: judges.map(j => [j.first, j.last, j.school, j.rounds, j.tier]), team: got && got.rows[0], links: [...document.querySelectorAll('#v-rfds [data-teamprof]')].map(b => b.dataset.teamprof) };
  });
  assert.deepEqual(r.judges, [['Jane', 'Doe', 'Example High', 4, 1], ['Sam', 'Lee', 'Sample Prep', 6, 3]]);
  assert.equal(r.team && r.team.code, 'Example AB'); assert.equal(r.team.npos, 'Degrowth CP');
  assert.deepEqual(r.links, ['Example AB'], 'only a name that looks like a team code is a link');
  await page.click('#v-rfds [data-teamprof="Example AB"]');
  await page.waitForFunction(() => ui.view === 'scout' && ui.scout.tab === 'teams');
  assert.equal(await page.locator('#drawer.on, #drawer[open]').count(), 0, 'the RFD editor did not open');
  assert.deepEqual(errs, []);
});

test('speaking streak bar fills left to right from the streak’s first day', { skip }, async () => {
  const r = await page.evaluate(() => {
    const d = pkS(); d.goal = 15; d.days = {}; const td = today();
    for (const k of [-2, -1, 0]) d.days[addDays(td, k)] = 20 * 60;
    d.days[addDays(td, -5)] = 20 * 60; // an older streak that broke
    const box = document.createElement('div'); box.innerHTML = pkCard();
    const cls = [...box.querySelectorAll('.pkdays i')].map(i => i.classList.contains('on') ? 'on' : i.classList.contains('fut') ? 'fut' : '-');
    d.days = {}; const box2 = document.createElement('div'); box2.innerHTML = pkCard();
    const empty = [...box2.querySelectorAll('.pkdays i')].map(i => i.classList.contains('td') ? 'td' : i.classList.contains('fut') ? 'fut' : '-');
    return { cls, empty };
  });
  assert.deepEqual(r.cls, ['on', 'on', 'on', ...Array(11).fill('fut')]);
  assert.deepEqual(r.empty, ['td', ...Array(13).fill('fut')], 'no streak: today is the first square');
});

test('4.2.8: aff columns, fill-in sheets, partner chat pop-up, tracker rename, event picker', { skip }, async () => {
  // Aff starts with one aff; #2 can be added and removed
  await page.evaluate(() => { S.scouts = [{ id: 'a1', name: 'Aff test', teams: [scRow({ school: 'Example High', code: 'Example AB' })] }]; scu.id = 'a1'; scu.tab = 'sheets'; scu.side = 'aff'; scu.show = 'all'; go('scout'); renderScout(); });
  const heads = () => page.$$eval('#v-scout .sctab thead th', ths => ths.map(t => (t.childNodes[0] || t).textContent.trim()));
  assert.ok(!(await heads()).includes('Aff #2'), 'one aff to start');
  await page.click('#v-scout [data-sc="affadd"]');
  assert.ok((await heads()).includes('Aff #2'), '+ Aff adds #2');
  await page.click('#v-scout [data-sc="affrm"]');
  assert.ok(!(await heads()).includes('Aff #2'), '× takes it away');

  // the fill-in sheet in Import: paste two teams' cells, then add them
  await page.click('#v-scout [data-sc="import"]');
  await page.selectOption('#scInto', 'a1');
  await page.click('#drawer [data-seg="scfillside"] [data-v="neg"]');
  const cell = page.locator('#drawer [data-scfill="neg"] tbody td').first();
  await cell.click();
  await page.evaluate(() => { const td = document.activeElement, dt = new DataTransfer(); dt.setData('text/plain', 'Sample Prep\tCho & Diaz\tSample CD\tDegrowth CP, Cap K\nExample High\tAmes & Bell\tExample AB\tHHS DA'); td.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  await page.click('#drawer [data-sci="fill"]');
  const got = await page.evaluate(() => S.scouts[0].teams.map(r => [r.code, r.npos]));
  assert.deepEqual(got, [['Example AB', 'HHS DA'], ['Sample CD', 'Degrowth CP, Cap K']]);

  // judge prefs: the same kind of sheet
  assert.equal(await page.evaluate(() => /Fill in a sheet here/.test(pfImportBox()) && /minish/.test(pfImportBox())), true);

  // partner chat: a pop-up on any page, with the count on the sidebar button
  await page.evaluate(() => { go('flow'); chPop({ by: 'Sam', text: 'Kick the K' }, 1); });
  assert.match(await page.textContent('#chPop'), /Sam[\s\S]*Kick the K/);
  await page.click('#chPop .chpopx');
  await page.waitForFunction(() => !document.querySelector('#chPop'));

  // tracker: rename while the clock runs, in Focus too, and rename a logged session
  await page.evaluate(() => { go('tracker'); startTimer('Cut cards'); S.sessions.push({ id: 'ss1', label: 'Old name', cat: cats()[0].id, start: Date.now() - 3600000, end: Date.now() - 1800000 }); renderTracker(); tkFocus(); });
  await page.fill('#tkFocus .tkfname', 'Cut cards for Glenbrooks');
  assert.equal(await page.evaluate(() => S.timer.label), 'Cut cards for Glenbrooks');
  await page.keyboard.press('Escape');
  const lb = page.locator('#log [data-id="ss1"] [data-lb]');
  await lb.click(); await page.keyboard.press('End'); await page.keyboard.type(' 2');
  assert.equal(await page.evaluate(() => S.sessions.find(s => s.id === 'ss1').label), 'Old name 2');
  await page.evaluate(() => stopTimer(true));

  // tournaments: picking another event drops the old event's Tabroom rounds and entries, keeps hand-added ones
  const r = await page.evaluate(() => {
    const t = { id: 'ev1', name: 'Ev', date: '2026-12-01', teams: [{ code: 'Old AB' }, { code: 'Mine CD', byHand: true }], rounds: [{ id: 'x', name: 'Round 1', tab: '9', pairs: [{ id: 'p', aff: 'Old AB', neg: 'Old XY', win: 'A', fromTab: true }] }], bracket: { wins: {} }, tabroom: { id: '1', event: 'CX', events: ['CX', 'LD'] } };
    S.tourns = [t]; ui.tourn.id = 'ev1'; go('tourn');
    const opts = [...document.querySelectorAll('#tnEvPick option')].map(o => o.value);
    const sync = window.tSync; window.tSync = () => {}; tSetEvent(t, 'LD'); window.tSync = sync;
    return { opts, ev: t.tabroom.event, rounds: t.rounds.length, teams: t.teams.map(e => e.code) };
  });
  assert.deepEqual(r, { opts: ['CX', 'LD'], ev: 'LD', rounds: 0, teams: ['Mine CD'] });
  assert.deepEqual(errs, []);
});

test('4.2.9: Docs highlighter on/off, Calibri by default with a font menu', { skip }, async () => {
  await page.evaluate(() => { S.settings.cutDoc = {}; S.cutDocs = [{ id: 'd9', name: 'Pen', html: '<p>Some card text to highlight.</p>', created: 1, updated: 1 }]; S.cutDocId = 'd9'; cx.docId = ''; cx.pen = false; go('cut'); });
  await page.waitForSelector('#cxEd');
  assert.equal(await page.evaluate(() => getComputedStyle(cxEd()).fontFamily.split(',')[0]), 'Calibri');
  await page.click('#v-cut .cxhlbtn');
  assert.equal(await page.evaluate(() => cx.pen), true, 'the highlight button turns the highlighter on');
  await page.evaluate(() => { const t = cxEd().querySelector('p').firstChild, r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 4); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.dispatchEvent('#cxEd', 'mouseup');
  await page.waitForFunction(() => /Some/.test(cxEd().querySelector('p').firstElementChild?.textContent || ''));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => cx.pen), false, 'Esc turns it off');
  await page.selectOption('#v-cut [data-cxfont]', 'times');
  assert.equal(await page.evaluate(() => S.settings.cutDoc.font), 'times');
  assert.deepEqual(errs, []);
});
