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
