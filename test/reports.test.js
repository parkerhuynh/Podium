'use strict';
// Error codes and problem reports (public/errors.js): private things are taken out, nothing is sent without pressing
// Send, and a page error or a crash is offered once.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const { startPodium, ROOT } = require('./helpers');

const code = fs.readFileSync(path.join(ROOT, 'public/errors.js'), 'utf8');
const app = vm.createContext({ addEventListener() { }, document: { addEventListener() { } }, window: {}, console });
vm.runInContext(code + '\n;Object.assign(globalThis, { ERRS });', app);

test('a report leaves out file names, folders, emails, searches and quoted text', () => {
  const secret = [
    "Error: ENOENT: no such file or directory, open '/Users/jane doe/Dropbox/Debate Team/Lincoln Cap K.docx'",
    'Error: EPERM: operation not permitted, open C:\\Users\\Jane\\Documents\\Podium\\Lincoln, neg.docx',
    'SyntaxError: Unexpected token \'M\', "My secret\n"Lincoln" 1AC" is not valid JSON',
    'Couldn’t read “Lincoln neg” or ‘Lincoln aff’ or Lincoln.pdf for jane.doe@school.org',
    'GET http://127.0.0.1:4317/api/search?q=Lincoln failed; https://www.tabroom.com/user/login?name=Lincoln',
    'the app couldn’t answer for 9s (last request GET /api/notes/Lincoln)',
    'bad key 0123456789abcdef0123456789abcdef and ABCDEFGH23456789JKLM',
  ];
  for (const s of secret) assert.doesNotMatch(app.reportClean(s), /lincoln|jane|school|secret|dropbox|0123456789abcdef|23456789JKLM/i, app.reportClean(s));
});
test('a report keeps what a fix needs', () => {
  assert.match(app.reportClean("TypeError: Cannot read properties of undefined (reading 'sheets')"), /reading 'sheets'/);
  assert.match(app.reportClean('    at renderFlow (http://127.0.0.1:4317/flow.js?v=3:210:14)'), /renderFlow \(flow\.js:210:14\)/);
  assert.match(app.reportClean('    at saveState (/Users/jane/Library/Application Support/Podium/app/server.js:530:9)'), /saveState \(server\.js:530:9\)/);
  assert.match(app.reportClean('    at x (C:\\Users\\jane\\AppData\\Roaming\\Podium\\app\\server.js:5:9)'), /x \(server\.js:5:9\)/);
  assert.match(app.reportClean('busy (Podium 4.4.12): the app couldn’t answer for 9.1s (last request PUT /api/state)'), /9\.1s \(last request PUT \/api\/state\)/);
});
test('every code used in the app and Podium Cloud is in the list', () => {
  const files = ['server.js', 'cloud/worker.js', ...fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.js')).map(f => 'public/' + f)];
  for (const f of files) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/'((?:NET|CLOUD|SIGN|SYNC|SAVE|UPD|FILES|APP)-\d+)'/g)) assert.ok(app.ERRS[m[1]], `${m[1]} in ${f}`);
});
test('a save that fails says why', () => {
  const e = (m, code) => Object.assign(new Error(m), { code });
  assert.match(app.saveErr(e('ENOSPC: no space left on device', 'ENOSPC')), /\(SAVE-1\)$/);
  assert.match(app.saveErr(e('Storage is full')), /\(SAVE-1\)$/);
  assert.match(app.saveErr(e('EACCES: permission denied', 'EACCES')), /\(SAVE-2\)$/);
  assert.match(app.saveErr(e('HTTP 500')), /HTTP 500 \(SAVE-4\)$/);
});

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed';
const start = async (P, ctx) => {
  await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', cloudUrl: 'https://cloud.test' } });
  await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
};
const ready = async page => {
  await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
  await page.waitForTimeout(1500); await page.keyboard.press('Escape'); // What's new; the report waits for it to close
};

test('a page error offers a report once, and only Send sends it', { skip }, async () => {
  const P = await startPodium(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } }), sent = [];
    await start(P, ctx);
    let answer = { status: 503, body: '{"error":"x","err":"CLOUD-1"}' };
    await ctx.route('https://cloud.test/report', r => { if (r.request().method() === 'POST') sent.push(r.request().postDataJSON()); return r.fulfill({ ...answer, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' } }); });
    const page = await ctx.newPage(); await page.goto(P.home()); await ready(page);
    const boom = () => page.evaluate(() => { setTimeout(() => { throw new Error('bad box in "My secret 1AC"'); }); });
    await boom();
    await page.click('#crashBar [data-cr=see]', { timeout: 20000 });
    const shown = await page.textContent('#crashBox pre');
    assert.match(shown, /page error .*bad box in "…"/); assert.doesNotMatch(shown, /secret/); assert.equal(sent.length, 0);
    await page.fill('#crNote', 'typing');
    await page.click('#crashBox [data-cr=send]');
    await page.waitForFunction(() => /CLOUD-1/.test(document.querySelector('.crmsg').textContent));
    answer = { status: 200, body: '{"ok":true}' };
    await page.click('#crashBox [data-cr=send]');
    await page.waitForSelector('#crashBox', { state: 'detached' });
    assert.equal(sent.length, 2); assert.equal(sent[1].text, shown); assert.equal(sent[1].note, 'typing');
    assert.doesNotMatch(JSON.stringify(sent), /secret/);
    await page.reload(); await ready(page); await boom(); await page.waitForTimeout(3000);
    assert.equal(await page.$('#crashBar'), null, 'the same error isn’t asked about again');
    // a crash is always offered
    fs.appendFileSync(path.join(P.data, 'crash.log'), new Date().toISOString() + ' quitting (Podium 1): too many errors in a minute\n');
    await page.evaluate(() => reportAsk());
    assert.match(await page.textContent('#crashBar'), /stopped unexpectedly/);
    await page.click('#crashBar [data-cr=no]'); await page.waitForTimeout(300); await page.evaluate(() => reportAsk());
    assert.equal(await page.$('#crashBar'), null); assert.equal(sent.length, 2);
  } finally { await browser.close(); await P.stop(); }
});

test('after an update, crashes of the version before aren’t reported as this one’s', async () => {
  const { copyApp } = require('./helpers'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'podium-report-')), root = copyApp(path.join(home, 'app')), data = path.join(root, 'data');
  const v = require(path.join(root, 'package.json')).version, log = path.join(home, 'server.log'), oom = 'FATAL ERROR: JavaScript heap out of memory\n';
  const run = n => `\n  Podium ${n} is running → http://127.0.0.1\n`, line = t => new Date().toISOString() + ' ' + t + '\n';
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'crash.log'), line('files (Podium 4.4.11): old')); fs.writeFileSync(path.join(home, 'app.log'), line('restarting the server: old'));
  fs.writeFileSync(log, run('4.4.11') + oom + run(v));
  const Q = await startPodium({ root, data, env: { PODIUM_SHELL: 'electron' } });
  try {
    let d = (await Q.req('GET', '/api/crash')).json;
    assert.deepEqual(d.events, []); assert.equal(d.fatal, '');
    // this version's own are, also after you've been asked once
    await Q.req('POST', '/api/crash/seen', { at: 1, titles: [] });
    fs.appendFileSync(path.join(home, 'app.log'), line('restarting the server: new')); fs.appendFileSync(log, oom + run(v));
    d = (await Q.req('GET', '/api/crash')).json;
    assert.deepEqual(d.events.map(e => e.text), ['restarting the server: new']); assert.match(d.fatal, /heap out of memory/);
  } finally { await Q.stop(); fs.rmSync(home, { recursive: true, force: true }); }
});
