'use strict';
// Importing old Excel flows, in a real browser: columns land in the right speech, lines stay beside what they answer,
// nothing written is lost, and rounds you already have aren't touched.
const test = require('node:test'), assert = require('node:assert/strict');
const { startPodium } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';

let P, browser, ctx, page; const errs = [];
test.before(async () => {
  if (skip) return;
  P = await startPodium(); browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  await P.req('PUT', '/api/state', {
    settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test' },
    flows: [{ id: 'mine', created: Date.now(), format: 'hs', layout: 2, cur: 0, prep: {}, tournament: 'Mine', round: '1', sheets: [{ id: 's1', name: 'Advantage 1', start: 'A', rows: 30, cells: { '0:0': 'my text' }, marks: {}, star: {}, ext: {}, widths: {} }] }],
  });
  ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e && e.stack || e)));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.waitForTimeout(1200); await page.keyboard.press('Escape');
});
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); });

// A workbook made by Podium's own Excel writer. Tabs: [name, header, ...rows]; empty rows aren't in the file, as in Excel.
async function book(name, tabs) {
  const r = await fetch(P.base + '/api/flows/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: P.base, 'X-Podium-Key': P.key() },
    body: JSON.stringify({ name, sheets: tabs.map(([n, cols, ...rows]) => ({ name: n, cols, rows: rows.map(x => x.map(t => t && (t.t ? t : { t }))) })) }) });
  assert.equal(r.status, 200);
  return { name, mimeType: '', buffer: Buffer.from(await r.arrayBuffer()) };
}
async function pick(files) {
  await page.evaluate(() => { closeDrawer(); go('flow'); openFlowImport(); });
  await page.setInputFiles('#drawer .pfimpfile', files);
  await page.waitForFunction(() => $('#drawer .pfimpmsg').textContent !== 'Reading…');
}
const added = async () => { await page.click('#drawer [data-xf=go]'); return page.evaluate(() => JSON.parse(JSON.stringify(S.flows.filter(f => f.id !== 'mine')))); };
const reset = () => page.evaluate(() => { S.flows = S.flows.filter(f => f.id === 'mine'); ui.flowId = null; save(); });

test('a policy workbook becomes a round, every box in its speech and on its line', { skip }, async () => {
  await pick([await book('Glenbrooks R3 vs Lexington AB (Neg) 2025-11-22.xlsx', [
    ['Econ', ['1AC', '1NC', '2AC', '2NC', '1NR', '1AR', '2NR', '2AR'], ['Growth low', 'Growth high'], [], [], ['War', 'No war', 'Yes war', 'from the 2nc', 'from the 1nr']],
    ['Cap K', ['1NC', '2AC', '2NC/1NR', '1AR', '2NR', '2AR'], ['Link', 'No link', 'Yes link']],
    ['CX', ['Questions', 'Answers'], ['Who solves?', 'We do']],
    ['Blank', ['1AC', '1NC']],
  ])]);
  assert.deepEqual(await page.$$eval('#drawer [data-xfs]', b => b.map(x => x.checked)), [true, true, false], 'the CX tab is offered, unticked; the blank one isn’t shown');
  const [f] = await added();
  assert.deepEqual([f.tournament, f.round, f.opp, f.side, f.date, f.format], ['Glenbrooks', '3', 'Lexington AB', 'N', '2025-11-22', 'hs']);
  assert.deepEqual(f.sheets.map(s => [s.name, s.start, s.cells]), [
    ['Econ', 'A', { '0:0': 'Growth low', '0:1': 'Growth high', '3:0': 'War', '3:1': 'No war', '3:2': 'Yes war', '3:3': 'from the 2nc\nfrom the 1nr' }],
    ['Cap K', 'N', { '0:1': 'Link', '0:2': 'No link', '0:3': 'Yes link' }],
  ]);
  assert.equal(await page.evaluate(() => S.flows[0].id + S.flows[0].sheets[0].cells['0:0']), 'minemy text');
  // the same file again is left out unless you tick it
  await pick([await book('Glenbrooks R3 vs Lexington AB (Neg) 2025-11-22.xlsx', [['Econ', ['1AC', '1NC'], ['a', 'b']]])]);
  assert.equal(await page.isDisabled('#drawer [data-xf=go]'), true);
  await reset();
});

test('Podium’s own Excel files come back as they were', { skip }, async () => {
  const src = await page.evaluate(() => { const f = { id: 'x', format: 'pf', layout: 2, cur: 0, tournament: 'TOC', round: 'Octas', opp: 'Rival CD', side: 'A', date: '2026-04-25', sheets: [Object.assign(newSheet('Contention 1', 'A'), { cells: { '0:0': 'Jobs', '2:1': 'No jobs', '2:7': 'last' }, star: { '0:0': 1 }, ext: { '2:1': 1 } })] }; return { cells: f.sheets[0].cells, out: flowExport(f) }; });
  const s = src.out.sheets[0];
  await pick([await book(src.out.name + '.xlsx', [[s.name, s.cols, ...s.rows]])]);
  const [f] = await added();
  assert.deepEqual([f.format, f.tournament, f.round, f.opp, f.side, f.date], ['pf', 'TOC', 'Octas', 'Rival CD', 'A', '2026-04-25']);
  assert.deepEqual([f.sheets[0].cells, f.sheets[0].star, f.sheets[0].ext], [src.cells, { '0:0': 1 }, { '2:1': 1 }]);
  await reset();
});

test('several files at once, files it can’t use, and Undo', { skip }, async () => {
  await pick([await book('LD round.xlsx', [['Framework', ['1AC', '1NC', '1AR', '2NR', '2AR'], ['Util', 'Kant', 'Util wins', 'Kant wins', 'end']]]),
    await book('No header.xlsx', [['Heg DA', ['Uniqueness', 'Non-unique'], ['Link', 'No link']]]),
    { name: 'old.xls', mimeType: '', buffer: Buffer.from('x') }, { name: 'broken.xlsx', mimeType: '', buffer: Buffer.from('not a zip') }]);
  assert.match(await page.textContent('#drawer .pfimpmsg'), /old\.xls: an old Excel file.*broken\.xlsx: couldn’t be read/);
  const got = Object.fromEntries((await added()).map(f => [f.tournament, f]));
  assert.equal(got['LD round'].format, 'ld');
  assert.deepEqual(got['LD round'].sheets[0].cells, { '0:0': 'Util', '0:1': 'Kant', '0:2': 'Util wins', '0:3': 'Kant wins', '0:4': 'end' });
  assert.deepEqual(got['No header'].sheets[0].cells, { '0:1': 'Uniqueness', '0:2': 'Non-unique', '1:1': 'Link', '1:2': 'No link' });
  await page.click('#toasts button');
  assert.deepEqual(await page.evaluate(() => S.flows.map(f => f.id)), ['mine']);
});

test('file names', { skip }, async () => {
  const names = ['Greenhill_Round_5_v_Westminster_KM_Aff', 'Octafinals - Berkeley vs Bronx Science', 'St Marks Doubles Harker RS neg 10-18-25', 'my flow'];
  assert.deepEqual(await page.evaluate(n => n.map(x => Object.values(xfName(x)).join('/')), names), [
    'Greenhill/5/Westminster KM/A/', 'Berkeley/Octafinals/Bronx Science//', 'St Marks/Doubles/Harker RS/N/2025-10-18', 'my flow////']);
  assert.deepEqual(errs, []);
});
