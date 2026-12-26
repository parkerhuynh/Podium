'use strict';
// Continue with Google, end to end: the real cloud/worker.js on a real SQLite database (Google itself is a stand-in)
// and the real app in a browser. Whatever happens between pressing the button and finishing in the other tab, going
// back to Podium has to find you signed in.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { ROOT, startPodium } = require('./helpers');

let DatabaseSync = null, chromium = null;
try { ({ DatabaseSync } = require('node:sqlite')); } catch { }
try { ({ chromium } = require('playwright')); } catch { }
const skip = !DatabaseSync ? 'this Node has no SQLite' : !chromium && 'Playwright isn’t installed';

let P, browser, cloud, base, box, lose = 0;
test.before(async () => {
  if (skip) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'podium-google-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(dir, 'cf.js'), 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }\nexport const connect = () => { };\n');
  for (const f of fs.readdirSync(path.join(ROOT, 'cloud')).filter(f => f.endsWith('.js')))
    fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(ROOT, 'cloud', f), 'utf8').replace(/from 'cloudflare:\w+'/g, "from './cf.js'").replace(/import (\w+) from '\.\/\w+\.html';/g, "const $1 = '';"));
  const W = await import('file://' + path.join(dir, 'worker.js'));
  const db = new DatabaseSync(':memory:');
  const exec = (q, ...a) => { const s = db.prepare(q), rows = s.columns().length ? s.all(...a) : (s.run(...a), []); return { toArray: () => rows, one: () => rows[0] }; };
  box = new W.Accounts({ storage: { sql: { exec } } }, {});
  const env = { GOOGLE_CLIENT_ID: 'app', GOOGLE_CLIENT_SECRET: 's', ACCOUNTS: { idFromName: n => n, get: () => box } };
  const real = globalThis.fetch;
  globalThis.fetch = (u, o) => { // Google's answer: the code is the email of whoever signed in
    if (!String(u).startsWith('https://oauth2.googleapis.com/token')) return real(u, o);
    const email = o.body.get('code'); return Promise.resolve(Response.json({ id_token: `h.${btoa(JSON.stringify({ aud: 'app', sub: 'g-' + email, email, name: 'Sam Lee' }))}.s` }));
  };
  cloud = http.createServer(async (q, r) => {
    if (!q.url.startsWith('/auth/')) { r.writeHead(404); return r.end(); }
    const a = await W.default.fetch(new Request(base + q.url), env), body = await a.text();
    if (lose && body.includes('"code"')) { lose--; return q.socket.destroy(); } // the answer never arrives
    r.writeHead(a.status, Object.fromEntries(a.headers)); r.end(body);
  });
  await new Promise(ok => cloud.listen(0, '127.0.0.1', ok));
  base = 'http://127.0.0.1:' + cloud.address().port;
  P = await startPodium(); browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
});
test.after(async () => { if (browser) await browser.close(); if (P) await P.stop(); if (cloud) { cloud.closeAllConnections(); cloud.close(); } });

const ready = page => page.waitForFunction(() => typeof acctGate === 'function' && typeof BASE !== 'undefined' && BASE && S.settings, null, { timeout: 15000 });
async function open(settings = {}, desktop) {
  await P.req('PUT', '/api/state?force', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', cloudUrl: base, ...settings } });
  const ctx = await browser.newContext(desktop ? { userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/140 Electron/45.7.0 Safari/537.36' } : {});
  await ctx.route(u => !u.href.startsWith(P.base) && !u.href.startsWith(base), r => r.abort());
  // the desktop app sends the page to your own browser and window.open answers null
  await ctx.addInitScript(desktop => { window.open = u => { (window.OPENED = window.OPENED || []).push(u); return desktop ? null : {}; }; }, !!desktop);
  const page = await ctx.newPage(); await page.goto(P.home()); await ready(page);
  return { ctx, page };
}
// press the button; answers the address of the tab it opened
async function press(page) {
  await page.evaluate(() => acctGate('signin'));
  await page.click('[data-aa=google]');
  return page.waitForFunction(() => window.OPENED && OPENED.pop()).then(h => h.jsonValue());
}
// finish in that tab
async function finish(url, email = 'sam@x.org') {
  const n = new URL(url).searchParams.get('n'), r = await fetch(`${base}/auth/callback?state=${n}&code=${email}`);
  assert.match(await r.text(), /signed in to Podium/);
}
const signedIn = async email => {
  for (let i = 0; i < 40; i++) { const s = (await P.req('GET', '/api/state')).json; if (s.settings.account) return assert.equal(s.settings.account.email, email); await new Promise(r => setTimeout(r, 250)); }
  assert.fail('still signed out 10 seconds after finishing with Google');
};

test('Google sign-in finishes', { skip }, async t => {
  await t.test('in the desktop app, where window.open answers nothing', async () => { const { ctx, page } = await open({}, true); await finish(await press(page)); await signedIn('sam@x.org'); await ctx.close(); });
  await t.test('asking Podium Cloud keeps failing: the sign-in screen says so', async () => {
    const { ctx, page } = await open({}, true); await ctx.route('**/auth/poll**', r => r.abort()); await press(page);
    await page.waitForFunction(() => /NET-|CLOUD-/.test(document.querySelector('#acctGate .accterr').textContent), null, { timeout: 20000 }); await ctx.close();
  });
  await t.test('the plain way', async () => { const { ctx, page } = await open(); await finish(await press(page)); await signedIn('sam@x.org'); await ctx.close(); });
  await t.test('the button was pressed twice and the first tab finished', async () => { const { ctx, page } = await open(); const a = await press(page); await press(page); await finish(a); await signedIn('sam@x.org'); await ctx.close(); });
  await t.test('Podium loaded again while you were in the other tab', async () => { const { ctx, page } = await open(); const a = await press(page); await page.reload(); await ready(page); await finish(a); await signedIn('sam@x.org'); await ctx.close(); });
  await t.test('the answer got lost on the way', async () => { const { ctx, page } = await open(); const a = await press(page); lose = 1; await finish(a); await signedIn('sam@x.org'); await ctx.close(); });
  await t.test('another account was signed in here before', async () => {
    const { ctx, page } = await open({ lastAccount: 'old@x.org' }); await finish(await press(page));
    await page.click('dialog.askbox [data-yes]', { timeout: 8000 }); await signedIn('sam@x.org'); await ctx.close();
  });
});

test('an answered sign-in code runs out 2 minutes later', { skip }, async t => {
  const n = 'a'.repeat(48); let now = Date.now(); t.mock.method(Date, 'now', () => now);
  box.signIn(n, 'g-1', 'sam@x.org', 'Sam');
  assert.equal(box.take(n).email, 'sam@x.org');
  now += 60000; assert.equal(box.take(n).email, 'sam@x.org', 'a lost answer can be asked for again');
  now += 70000; assert.equal(box.take(n), null, 'asking again doesn’t make it last longer');
});
