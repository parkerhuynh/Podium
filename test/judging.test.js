'use strict';
// Judge a round: start a round, flow it, run the timer, fill in the ballot and copy the RFD; and the judges' link,
// which has to open with no intro, terms or account screen. In a real browser through Playwright.
const test = require('node:test'), assert = require('node:assert/strict');
const { startPodium } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed (npm i --no-save playwright && npx playwright install chromium)';

let P, browser;
test.before(async () => { if (skip) return; P = await startPodium(); browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); });
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); });

async function open(hash, viewport = { width: 1360, height: 860 }) {
  const errs = [], ctx = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
  // the account screen skips automated browsers; look like a person's, so it would show if the link didn't skip it
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e && e.stack || e)));
  await page.goto(P.home() + hash);
  return { ctx, page, errs };
}

test('the judges’ link opens straight on the page, and a whole round works from there', { skip }, async () => {
  const { ctx, page, errs } = await open('#judging&guest');
  await page.waitForSelector('#jgForm'); await page.waitForTimeout(2500);
  assert.equal(await page.locator('.terms-gate, #boot, #intro').count(), 0, 'no intro, terms or account screen');
  assert.equal(await page.locator('.nav').isVisible(), false);
  await page.fill('[name=aff]', 'Lincoln HP'); await page.fill('[name=neg]', 'Westwood AB'); await page.fill('[name=round]', 'Round 3');
  await page.click('#jgForm .btn.solid');

  // flow: Enter goes down, Tab goes across, and an argument the 1NC skipped is dropped once the 1NC has spoken
  await page.click('[data-jgc="0:0"]');
  await page.keyboard.type('Econ decline now'); await page.keyboard.press('Enter');
  await page.keyboard.type('Harms solved'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Home'); await page.keyboard.press('ArrowUp');
  await page.click('[data-jgc="0:0"]'); await page.keyboard.press('Tab'); await page.keyboard.type('No link <b>');
  assert.deepEqual(await page.evaluate(() => S.judged[0].sheets[0].cells), { '0:0': 'Econ decline now', '1:0': 'Harms solved', '0:1': 'No link <b>' });
  // Enter on the last line makes more lines
  const lines = await page.locator('.jggrid tbody tr').count();
  await page.click(`[data-jgc="${lines - 1}:0"]`); await page.keyboard.type('Last'); await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.jgc), `${lines}:0`);
  await page.click(`[data-jgc="${lines - 1}:0"]`); await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');

  // timer: Space starts it, it keeps time across a reload, prep is kept apart, one clock at a time
  await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Space');
  await page.waitForFunction(() => /^7:5/.test($('#jgClock').textContent));
  await page.evaluate(() => { S.judged[0].tm.at -= 60000; save(); }); await page.evaluate(() => settle());
  await page.reload(); await page.waitForFunction(() => /^6:5/.test($('#jgClock')?.textContent || ''));
  assert.equal(await page.locator('.terms-gate').count(), 0, 'still a guest after a reload');
  await page.click('[data-jgt=N]'); await page.waitForFunction(() => /^7:5/.test($('[data-jgt=N] b').textContent)); await page.click('[data-jgt=N]');
  assert.equal(await page.evaluate(() => S.judged[0].tm.run), false);
  // time runs out
  await page.click('[data-jgt=go]'); await page.evaluate(() => { S.judged[0].tm.left = 0.3; });
  await page.waitForFunction(() => S.judged[0].tm.run === false && $('#jgClock').textContent === '0:00');
  for (let i = 0; i < 4; i++) await page.click('[data-jgt=next]');
  assert.equal(await page.textContent('#jgLbl'), '2AC · 8 min');
  assert.equal(await page.locator('.jggrid td.drop [data-jgc="1:0"]').count(), 1);
  assert.equal(await page.locator('.jggrid td.drop [data-jgc="0:0"]').count(), 0);

  // sheets
  await page.click('[data-jgadd=N]'); await page.fill('.askbox input', 'Politics DA'); await page.click('.askbox [data-yes]');
  await page.waitForFunction(() => $('.jgtabs .on').textContent === 'Politics DA');
  await page.click('[data-jg=delsheet]'); assert.equal(await page.evaluate(() => S.judged[0].sheets.length), 2);
  await page.click('.tundo'); assert.equal(await page.evaluate(() => S.judged[0].sheets.length), 3);

  // the last speech's Next opens the ballot
  for (let i = 0; i < 8; i++) await page.click('[data-jgt=next]');
  assert.match(await page.textContent('.jgballot'), /Harms solved/);
  await page.click('[data-seg=jgwin] [data-v=N]');
  for (const [i, p] of [[0, '29'], [1, '29.5'], [2, '28'], [3, '99']]) { await page.fill(`[data-jgpts="${i}"]`, p); await page.keyboard.press('Tab'); }
  assert.equal(await page.inputValue('[data-jgpts="3"]'), '30', 'points stay between 20 and 30');
  assert.match(await page.textContent('#jgLow'), /low-point/);
  await page.fill('#jgRfd', 'The aff dropped the turn.'); await page.click('[data-jg=copy]');
  await page.waitForFunction(() => /Copied. Paste/.test(document.body.textContent));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'I voted Neg (Westwood AB).\n\nThe aff dropped the turn.');

  // kept apart from rounds you debated, and delete has Undo
  assert.deepEqual(await page.evaluate(() => [(S.flows || []).length, (S.rfds || []).length]), [0, 0]);
  await page.click('[data-jg=all]'); assert.match(await page.textContent('.pxpast'), /Lincoln HP vs Westwood AB.*Westwood AB won/s);
  await page.click('[data-jgdel]'); assert.equal(await page.evaluate(() => S.judged.length), 0);
  await page.click('.tundo'); assert.equal(await page.locator('.pxpast article').count(), 1);
  await ctx.close(); assert.deepEqual(errs, []);
});

test('every event works, and an open round fits a phone', { skip }, async () => {
  const { ctx, page, errs } = await open('#judging&guest', { width: 360, height: 740 });
  await page.waitForSelector('#jgForm');
  const out = await page.evaluate(() => {
    const bad = [], v = $('#v-judging');
    for (const k of Object.keys(FLOW_FORMATS)) {
      JG.id = ''; renderJudging(); const f = $('#jgForm'); f.format.value = k; f.aff.value = 'A Very Long School Name Indeed HP'; f.neg.value = 'Another Very Long School Name AB'; jgStart(f);
      const r = jgCur(); if (r.ballot.spk.length !== (k === 'ld' ? 2 : 4)) bad.push(k + ' speakers');
      for (const t of ['flow', 'ballot']) { JG.tab = t; renderJudging(); if (v.scrollWidth - v.clientWidth > 1) bad.push(`${k} ${t}: ${v.scrollWidth - v.clientWidth}px too wide`); }
      for (let i = 0; i < 20; i++) jgTimer('next');
      if (r.cur !== FLOW_FORMATS[k].speeches.length || JG.tab !== 'ballot') bad.push(k + ' end');
    }
    return bad;
  });
  assert.deepEqual(out, []); await ctx.close(); assert.deepEqual(errs, []);
});

test('rounds you judged stay out of a team workspace, and sync to your own devices', { skip }, async () => {
  const { ctx, page } = await open('#judging&guest');
  await page.waitForSelector('#jgForm');
  assert.deepEqual(await page.evaluate(() => { WS.rec = { id: 't' }; const team = WS_LOCAL.has('judged'); WS.rec = { personal: true }; const own = WS_LOCAL.has('judged'); WS.rec = null; return [team, own]; }), [true, false]);
  await ctx.close();
});
