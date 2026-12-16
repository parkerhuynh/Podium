'use strict';
// The connected folder: cards saved into it are in the index at once, Cards results hold only cards (no files),
// and the Card library sorts every card by side, kind, year, author and argument.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { startPodium } = require('./helpers');

let P, dir;
test.before(async () => {
  P = await startPodium();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'podium-folder-'));
  const st = (await P.req('GET', '/api/state')).json;
  st.settings = { ...(st.settings || {}), searchFolders: [dir] };
  assert.equal((await P.req('PUT', '/api/state', st)).status, 200);
});
test.after(async () => { await P.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const card = (tag, cite, words) => ({ tag, cite, citeRuns: [[2, cite.split(' [')[0]], [0, cite.slice(cite.indexOf(' ['))]], runs: [[0, 'Some context and '], [5, words], [1, ' and more underlined.']] });

test('a card saved into the folder is searchable right away, and Cards shows only cards', async () => {
  const f = path.join(dir, 'Aff - Water.docx');
  let r = await P.req('POST', '/api/cut/save', { card: card('Aquifers are running dry', 'Smith ’24 [Jane; Prof; Journal, “Water,” https://x.y]', 'aquifers collapse'), file: f, block: 'Advantage 1' });
  assert.ok(r.json.ok, JSON.stringify(r.json));
  r = await P.req('POST', '/api/cut/save', { card: card('Spending triggers a fight', 'Lee 2023 [Kim; Analyst; Paper, “Budget,” https://a.b]', 'shutdown follows'), file: path.join(dir, 'Neg - Spending DA.docx'), block: 'Spending DA' });
  assert.ok(r.json.ok);

  r = await P.req('GET', '/api/search?q=aquifers&kind=cards');
  assert.equal(r.json.results.length, 1);
  assert.ok(r.json.results.every(x => x.type === 'card'));
  assert.equal(r.json.files, undefined, 'Cards answers carry no file list');
  assert.equal(r.json.results[0].read, 'aquifers collapse');

  r = await P.req('GET', '/api/search?q=aquifers&kind=all');
  assert.ok(r.json.files.length >= 1, 'All still lists the matching files');
});

test('Card library sorts cards and narrows by facet', async () => {
  let r = await P.req('GET', '/api/search/library');
  assert.equal(r.json.total, 2);
  const f = Object.fromEntries(r.json.facets.side);
  assert.equal(f.aff, 1); assert.equal(f.neg, 1);
  assert.deepEqual(r.json.facets.year.map(y => y[0]).sort(), ['2023', '2024']);
  assert.ok(r.json.facets.author.some(a => a[0] === 'Smith'));
  r = await P.req('GET', '/api/search/library?side=neg');
  assert.equal(r.json.total, 1); assert.equal(r.json.results[0].tag, 'Spending triggers a fight');
  assert.equal(r.json.results[0].year, '2023');
});

// In a real browser: Card search → My folder, Docs' card finder, Quick Cards, fixers, breadcrumbs, highlight map,
// a card as a tag on Flow, and the Card library. Skipped when Playwright isn't installed.
let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
test('the folder in Card search, Docs, Flow and the Card library', { skip: !chromium && 'Playwright isn’t installed' }, async () => {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-12', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', navPin: true, searchFolders: [dir] } });
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const errs = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(String(e && e.stack || e)));
    await page.goto(P.home());
    await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    await page.waitForTimeout(1200); await page.keyboard.press('Escape');

    // Card search defaults to My folder and shows only cards
    await page.evaluate(() => go('cards'));
    assert.equal(await page.evaluate(() => clSrc()), 'folder');
    await page.fill('#cardQ', 'aquifers'); await page.press('#cardQ', 'Enter');
    await page.waitForSelector('#cardResults .fsr.card');
    assert.equal(await page.$$eval('#cardResults .fsr', x => x.length), 1);
    assert.match(await page.textContent('#cardResults'), /Aquifers are running dry/);

    // a card as a tag on Flow
    await page.evaluate(() => { sampleRound(); });
    await page.waitForTimeout(300);
    await page.evaluate(() => { select(1, 1); pwFlowTag({ tag: 'Aquifers are running dry', author: 'Smith ’24' }); });
    const cell = await page.evaluate(() => { const f = curFlow(), sh = curSheet(f); return Object.values(sh.cells).find(t => t.includes('Aquifers')); });
    assert.equal(cell, 'Aquifers are running dry — Smith ’24');
    await page.evaluate(() => flowCtxMenu(300, 300));
    assert.ok(await page.$('#fctx [data-fx="pwcard"]'), 'right-click menu has Insert a card as a tag');
    await page.keyboard.press('Escape');

    // Docs: finder, insert, Quick Card, fixer, breadcrumbs, highlight map
    await page.evaluate(() => go('cut'));
    await page.waitForSelector('#pwQ'); assert.ok(await page.$('#pwCrumb')); assert.ok(await page.$('#pwMap'));
    await page.fill('#pwQ', 'spending');
    await page.waitForSelector('#pwRes [data-pwins]');
    await page.click('#pwRes [data-pwins]');
    await page.waitForFunction(() => /Spending triggers a fight/.test(cxEd().textContent));
    await page.evaluate(() => { const t = [...cxEd().querySelectorAll('h4')].find(h => /Spending/.test(h.textContent)); const r = document.createRange(); r.selectNodeContents(t); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); cx.lastCard = cxCardAt(t); });
    await page.waitForTimeout(100);
    assert.match(await page.textContent('#pwCrumb'), /Spending triggers a fight/);
    await page.evaluate(() => { const c = cxCardHere(); c.body[0].insertAdjacentHTML('beforeend', '<span>  eco- nomic  collapse .</span>'); });
    await page.click('.cxmenus summary:text("Card")'); await page.click('[data-pw="fix"]');
    assert.match(await page.evaluate(() => cxCardHere().body[0].textContent), /economic collapse\./);
    await page.click('.cxmenus summary:text("Card")'); await page.click('[data-pw="quick"]');
    assert.equal(await page.evaluate(() => S.quickCards.length), 1);
    await page.fill('#pwQ', ''); await page.fill('#pwQ', 'Spending');
    await page.waitForSelector('#pwRes .pwq');

    // Card library
    await page.evaluate(() => go('library'));
    await page.waitForSelector('#pwFacets .chip');
    await page.click('#pwFacets .chip:has-text("Neg")');
    await page.waitForFunction(() => /1 card\b/.test(document.querySelector('#pwList .rescount')?.textContent || ''));
    await ctx.close();
  } finally { await browser.close(); }
  assert.deepEqual(errs, []);
});

test('tournament mode on a phone: timer on top, tabs, the paradigm as text, Today in the tab bar', { skip: !chromium && 'Playwright isn’t installed' }, async () => {
  const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-12', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'T' },
    tourns: [{ id: 't1', name: 'Glenbrooks', date: today, me: 'Podium AB', teams: [], rounds: [{ name: 'Round 3', pairs: [{ aff: 'Podium AB', neg: 'Lincoln CD', judge: 'Jane Doe', room: '204' }] }] }],
    paradigms: { 'jane doe': { name: 'Jane Doe', text: 'Tech over truth.\nNo new 2AR arguments.', at: Date.now() } } });
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), errs = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e && e.stack || e)));
    await page.goto(P.home());
    await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    await page.waitForTimeout(800);
    assert.deepEqual(await page.$$eval('.mtabs [data-mt]', x => x.map(b => b.dataset.mt)).then(t => t.slice(0, 2)), ['home', 'day']);
    await page.evaluate(() => go('day'));
    await page.waitForSelector('#v-day.dyphone .pdtabs');
    await page.$eval('[data-pdtab="judge"]', b => b.click());
    assert.match(await page.textContent('#v-day .dyjudge'), /Tech over truth/);
    assert.equal(await page.isVisible('#v-day .dyround'), false);
    await ctx.close();
  } finally { await browser.close(); }
  assert.deepEqual(errs, []);
});

test('a paradigm page from Tabroom becomes plain text', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }; // eslint-disable-line no-unused-vars
  const decodeEnt = eval('(' + src.match(/const decodeEnt = ([^\n]*);/)[1] + ')'); // eslint-disable-line no-unused-vars
  const paradigmText = eval('(' + src.match(/function paradigmText[\s\S]*?\n}\n/)[0] + ')');
  assert.equal(paradigmText('<h4>Jane Doe</h4><div class="paradigm ltborderbottom"><h5>Paradigm Statement</h5><p>Tech over truth.</p><p>Condo is fine &amp; good.<br>No new 2AR args.</p></div><h5>Full Judging Record</h5><table><tr><td>x</td></tr></table>'),
    'Tech over truth.\nCondo is fine & good.\nNo new 2AR args.');
});
