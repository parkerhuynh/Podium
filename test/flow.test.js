'use strict';
// Flow in a real browser: typing in one sheet must never land on another sheet.
// Skipped when Playwright isn't installed (the PR check installs it).
const test = require('node:test'), assert = require('node:assert/strict');
const { startPodium } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';

let P, browser;
test.before(async () => { if (skip) return; P = await startPodium(); browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); });
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); });

async function openFlow() {
  const sheet = (id, name, a1) => ({ id, name, start: 'A', rows: 30, cells: a1 ? { '0:0': a1 } : {}, marks: {}, star: {}, ext: {}, widths: {} });
  await P.req('PUT', '/api/state', {
    settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test' },
    flows: [{ id: 'fl1', created: 1, format: 'hs', layout: 2, cur: 0, prep: {}, tournament: 'T', round: '1', sheets: [sheet('s1', 'Advantage 1', 'Adv one text'), sheet('s2', 'Advantage 2', 'Adv two text')] }],
  });
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(String(e && e.stack || e)));
  await page.goto(P.home());
  await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { ui.flowId = 'fl1'; ui.sheetId = 's1'; go('flow'); });
  await page.waitForTimeout(400);
  const cells = () => page.evaluate(() => Object.fromEntries(S.flows[0].sheets.map(s => [s.name, s.cells['0:0'] || ''])));
  // start writing in the top-left box of Advantage 1 (typing a letter opens the box)
  const type = async text => { await page.evaluate(() => { const s = fsel(); s.ar = s.br = 0; s.ac = s.bc = 0; gridEl().focus(); }); await page.keyboard.type(text); await page.waitForTimeout(100); };
  return { ctx, page, errs, cells, type };
}

for (const [what, leave] of [
  ['clicking another sheet’s tab', page => page.click('#v-flow .stab[data-sheet="s2"]')],
  ['adding a sheet with + Advantage', async page => { await page.evaluate(() => { const d = $$('#v-flow details').find(x => x.querySelector('[data-addsheet]')); d.open = true; }); await page.click('#v-flow [data-addsheet="Advantage"]'); }],
  ['the next-sheet key', page => page.evaluate(() => { ui.sheetId = 's2'; renderFlow(); })],
]) {
  test(`writing in a box, then ${what}, keeps the text on its own sheet`, { skip }, async () => {
    const { ctx, page, errs, cells, type } = await openFlow();
    await type('XYZ');
    assert.equal((await cells())['Advantage 1'], 'XYZ');
    await leave(page);
    await page.waitForTimeout(300);
    const after = await cells();
    await ctx.close();
    assert.equal(after['Advantage 1'], 'XYZ');
    assert.equal(after['Advantage 2'], 'Adv two text', 'the other sheet was overwritten');
    for (const [name, t] of Object.entries(after)) if (!/^Advantage [12]$/.test(name)) assert.equal(t, '', `the new “${name}” sheet got the text`);
    assert.deepEqual(errs, []);
  });
}

test('lines typed one after another don’t group, nor does ⌘/Ctrl+Enter; ⌘/Ctrl+G responses do', { skip }, async () => {
  const { ctx, page, errs } = await openFlow();
  await page.evaluate(() => { const s = fsel(); Object.assign(s, { ar: 1, br: 1, ac: 1, bc: 1 }); gridEl().focus(); });
  for (const t of ['one', 'two', 'three']) { await page.keyboard.type(t); await page.keyboard.press('Enter'); }
  const grouped = () => page.locator('#v-flow td.grp').count();
  assert.equal(await grouped(), 0);
  await page.evaluate(() => { const s = fsel(); Object.assign(s, { ar: 0, br: 0, ac: 1, bc: 1 }); gridEl().focus(); });
  await page.keyboard.type('answer');
  await page.keyboard.press('Control+g');
  await page.keyboard.type('another answer');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert.equal(await grouped(), 2);
  const col = await page.evaluate(() => [0, 1, 2, 3, 4].map(r => curSheet(curFlow()).cells[r + ':1'] || ''));
  await ctx.close();
  assert.deepEqual(col, ['answer', 'another answer', '', 'one', 'two']);
  assert.deepEqual(errs, []);
});

test('a 1NC doc: each off-case gets a sheet, case answers go on the advantage, analytics are kept', { skip }, async () => {
  const { ctx, page, errs } = await openFlow();
  const r = await page.evaluate(() => {
    const p = (text, level = 0, more) => ({ text, level, allBold: false, lead: '', ...more });
    const items = docArgs([
      p('1NC', 1), p('Off', 2), p('1NC---T', 3), p('Interpretation: metering is not regulation', 4), p('Smith 24, professor', 0, { lead: 'Smith 24' }), p('card words', 0, { cut: true }),
      p('No ground for the neg'), p('OFF---Spending DA', 3), p('Spending is capped now', 4), p('their link is new'),
      p('Case', 2), p('AT: Adv one', 3), p('No solvency: pilots fail', 4),
    ]);
    const f = curFlow(); f.sheets[0].name = 'Advantage 1: one'; f.sheets.push(newSheet('DA---Spending', 'N'));
    flowDoc(f, items, 1, true, true);
    return Object.fromEntries(f.sheets.map(s => [s.name, Object.keys(s.cells).filter(k => k.endsWith(':1')).map(k => s.cells[k])]));
  });
  const aff = await page.evaluate(() => docPositions(docArgs([{ text: '1AC', level: 1 }, { text: 'Plan', level: 3 }, { text: 'Meter every well', level: 4 }, { text: 'Advantage 1---Water', level: 3 }, { text: 'Aquifers drain', level: 4 }]), true).map(p => [p.name, p.boxes.map(b => b.text)]));
  await ctx.close();
  assert.deepEqual(r.T, ['Interpretation: metering is not regulation — Smith 24', 'No ground for the neg']);
  assert.deepEqual(r['DA---Spending'], ['Spending is capped now', 'their link is new']);
  assert.deepEqual(r['Advantage 1: one'], ['No solvency: pilots fail']);
  assert.deepEqual(aff, [['Advantage 1---Water', ['Aquifers drain']]]);
  assert.deepEqual(errs, []);
});

test('from the 1AC only an unanswered impact counts as dropped', { skip }, async () => {
  const { ctx, page, errs } = await openFlow();
  const rows = await page.evaluate(() => {
    const f = curFlow(), sh = curSheet(f);
    sh.cells = { '0:0': 'Inherency: states cap pumping', '1:0': 'Impact: famine in the Plains', '2:0': 'Solvency', '3:0': 'Harms', '4:0': 'Crops fail', '0:1': '', '9:1': '' };
    sh.head = { '3:0': 1 }; f.cur = 5;
    return Object.keys(sheetDrops(f, sh)).sort();
  });
  await ctx.close();
  assert.deepEqual(rows, ['1:0', '4:0']);
  assert.deepEqual(errs, []);
});

test('doc layouts: positions named on their own lines, no heading styles, condensing notes left out', { skip }, async () => {
  const { ctx, page, errs } = await openFlow();
  const got = await page.evaluate(() => {
    const p = (text, level = 0, more) => ({ text, level, allBold: false, lead: '', cut: false, ...more });
    const sheets = paras => docPositions(docArgs(paras), false).map(s => [s.name, s.boxes.filter(b => !b.head).map(b => b.text)]);
    const card = words => [p('Lee 24, professor', 0, { lead: 'Lee 24' }), p(words, 0, { cut: true }), p('<<CONDENSED, NONE OMITTED>>'), p('[Figure 4 omitted]'), p('PARAGRAPH INTEGRITY RESUMES'), p('more words', 0, { cut: true })];
    return {
      // every block is called "1NC"; the name is the plain line under it
      labelled: sheets([p('1NC vs Somebody', 1), p('1NC', 3), p('T - Metering'), p('Metering is not regulation', 4), ...card('words'), p('1NC', 3), p('Courts CP'), p('Courts should do it <<MARKED>>', 4), p('1NC', 3), p('Failure to specify an agent is a voting issue', 4), p('Adv---Water', 2), p('Aquifers---1NC', 3), p('No shortage', 4)]),
      // no heading styles at all: bold tags, plain position names
      bare: sheets([p('1NC'), p('OFF'), p('1'), p('Metering is not regulation', 0, { allBold: true }), ...card('words'), p('Politics DA'), p('Plan costs capital', 0, { allBold: true }), ...card('words'), p('States CP'), p('States solve', 0, { allBold: true }), p('Case'), p('No shortage', 0, { allBold: true })]),
    };
  });
  await ctx.close();
  assert.deepEqual(got.labelled, [['T - Metering', ['Metering is not regulation']], ['Courts CP', ['Courts should do it']], ['Spec', ['Failure to specify an agent is a voting issue']], ['Adv---Water', ['No shortage']]]);
  assert.deepEqual(got.bare, [['Metering is not regulation', ['Metering is not regulation']], ['Politics DA', ['Plan costs capital']], ['States CP', ['States solve']], ['Case', ['No shortage']]]);
  assert.deepEqual(errs, []);
});

test('⌘/Ctrl+G groups in the first column and away from the argument, ⌘/Ctrl+Enter only adds a line', { skip }, async () => {
  const { ctx, page, errs } = await openFlow();
  const go = async (ar, ac, keys) => {
    await page.evaluate(([ar, ac]) => { Object.assign(curSheet(curFlow()), { cells: {}, ans: {} }); renderFlow(); Object.assign(fsel(), { ar, br: ar, ac, bc: ac }); gridEl().focus(); }, [ar, ac]);
    for (const k of keys) k.startsWith('=') ? await page.keyboard.type(k.slice(1)) : await page.keyboard.press(k);
    return page.locator('#v-flow td.grp').count();
  };
  assert.equal(await go(0, 0, ['=a', 'Control+Enter', '=b', 'Enter']), 0);
  assert.equal(await go(0, 0, ['=a', 'Control+g', '=b', 'Enter']), 2);
  assert.equal(await go(3, 1, ['=a', 'Control+g', '=b', 'Control+g', '=c', 'Enter']), 3);
  assert.equal(await go(0, 1, ['=a', 'Enter', '=b', 'Control+g', 'Enter']), 0, 'a written box starts its own group, waiting for the next line');
  assert.equal(await go(0, 1, ['=a', 'Enter', 'Control+g', '=b', 'Enter']), 2, 'an empty box joins the one above');
  assert.equal(await go(0, 1, ['=a', 'Enter', '=b', 'Enter', 'ArrowUp', 'ArrowUp', 'Shift+ArrowDown', 'Control+g']), 2, 'selected boxes');
  await ctx.close();
  assert.deepEqual(errs, []);
});

test('header boxes are never dropped, and can be turned off', { skip }, async () => {
  const { ctx, page, errs } = await openFlow();
  const got = await page.evaluate(() => {
    const f = curFlow(), sh = curSheet(f);
    Object.assign(sh, { cells: { '0:1': 'Topicality', '1:1': 'No link' }, head: { '0:1': 1 }, marks: { '0:1': 'drop' } }); f.cur = 6;
    const dropped = Object.keys(sheetDrops(f, sh));
    S.settings.flowHeads = false; applyFlowLook(); renderFlow();
    const hidden = getComputedStyle($('#v-flow td.hd .ct')).opacity;
    flowDoc(f, [{ text: 'A block', head: true }, { text: 'A tag' }], 2, false, false);
    return [dropped, hidden, Object.values(sh.cells).includes('A block'), Object.values(sh.cells).includes('A tag')];
  });
  await ctx.close();
  assert.deepEqual(got, [['1:1'], '0', false, true]);
  assert.deepEqual(errs, []);
});
