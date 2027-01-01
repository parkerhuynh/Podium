'use strict';
// Password reset by email (cloud/worker.js, cloud/mail.js) on a real SQLite database with a stand-in for Gmail, and the
// reset steps on the sign-in screen.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const { ROOT, startPodium } = require('./helpers');

let DatabaseSync = null, chromium = null;
try { ({ DatabaseSync } = require('node:sqlite')); } catch { }
try { ({ chromium } = require('playwright')); } catch { }
const skip = !DatabaseSync && 'this Node has no SQLite';

// The other side of the socket: answers like smtp.gmail.com and keeps what it was sent.
const gmail = { log: [], refuse: '' };
globalThis.PODIUM_TEST_CONNECT = (addr, opts) => {
  assert.deepEqual([addr.hostname, addr.port, opts.secureTransport], ['smtp.gmail.com', 465, 'on']);
  let out, data = false;
  const reply = s => out.enqueue(new TextEncoder().encode(s + '\r\n'));
  return {
    readable: new ReadableStream({ start(c) { out = c; reply('220 hi'); } }),
    writable: new WritableStream({ write(b) {
      const s = new TextDecoder().decode(b); gmail.log.push(s);
      if (gmail.refuse && s.startsWith(gmail.refuse)) return reply('535 no');
      if (data) { data = false; return reply('250 ok'); }
      if (s.startsWith('EHLO')) { reply('250-smtp.gmail.com'); return reply('250 AUTH PLAIN'); }
      if (s.startsWith('AUTH')) return reply('235 ok');
      if (s.startsWith('DATA')) { data = true; return reply('354 go'); }
      reply('250 ok');
    } }),
    close: async () => { },
  };
};
const mail = (type = 'plain') => Buffer.from(gmail.log.at(-1).split('--podium-part').find(p => p.includes('text/' + type)).split('\r\n\r\n')[1], 'base64').toString('utf8');
const codeIn = text => text.match(/Your code: ([A-Z2-9]{4}-[A-Z2-9]{4})/)[1];

let W;
test.before(async () => {
  if (skip) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'podium-reset-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(dir, 'cf.js'), 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }\nexport const connect = (...a) => globalThis.PODIUM_TEST_CONNECT(...a);\n');
  for (const f of fs.readdirSync(path.join(ROOT, 'cloud')).filter(f => f.endsWith('.js')))
    fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(ROOT, 'cloud', f), 'utf8').replace(/from 'cloudflare:\w+'/g, "from './cf.js'").replace(/import (\w+) from '\.\/\w+\.html';/g, "const $1 = '';"));
  crypto.subtle.timingSafeEqual ||= (a, b) => Buffer.from(a).equals(Buffer.from(b));
  W = await import('file://' + path.join(dir, 'worker.js'));
});
function cloud(vars = { MAIL_USER: 'podium@gmail.com\n', MAIL_PASSWORD: 'abcd efgh ijkl mnop\n' }) {
  const db = new DatabaseSync(':memory:');
  const exec = (q, ...a) => { const s = db.prepare(q), rows = s.columns().length ? s.all(...a) : (s.run(...a), []); return { toArray: () => rows, one: () => { assert.equal(rows.length, 1); return rows[0]; } }; };
  const box = new W.Accounts({ storage: { sql: { exec } } }, {});
  const env = { ...vars, limit: true, RESET_LIMIT: { limit: async () => ({ success: env.limit }) }, ACCOUNTS: { idFromName: n => n, get: () => box } };
  const post = async (p, body) => { const r = await W.default.fetch(new Request('https://x.dev/auth/' + p, { method: 'POST', body: JSON.stringify(body) }), env); return { status: r.status, ...await r.json() }; };
  return { env, box, db, post, up: email => post('password', { mode: 'signup', email, password: 'old password 1', name: 'Sam' }), into: (email, password) => post('password', { mode: 'signin', email, password }) };
}

test('a reset sets the new password and keeps the sync code, so synced data stays readable', { skip }, async () => {
  const c = cloud(), made = await c.up('sam@x.org');
  gmail.log = [];
  assert.deepEqual(await c.post('reset', { email: ' Sam@X.org ' }), { status: 200, sent: true });
  assert.equal(Buffer.from(gmail.log.find(l => l.startsWith('AUTH')).split(' ')[2], 'base64').toString(), '\0podium@gmail.com\0abcdefghijklmnop');
  assert.ok(gmail.log.includes('RCPT TO:<sam@x.org>\r\n')); assert.match(mail(), /made on \w+ \d+, \d{4}/);
  const code = codeIn(mail()), html = mail('html');
  assert.ok(html.includes(`>${code}<`) && html.includes('>sam@x.org<')); assert.match(html, /replies aren’t read/); assert.match(gmail.log.at(-1), /\r\n--podium-part--\r\n\.\r\n$/);
  assert.ok(!JSON.stringify(c.db.prepare('SELECT * FROM resets').all()).includes(code.replace('-', '')), 'the code itself isn’t stored');
  const r = await c.post('reset', { email: 'sam@x.org', code: ' ' + code.toLowerCase(), password: 'new password 1' });
  assert.deepEqual(r, { status: 200, email: 'sam@x.org', name: 'Sam', code: made.code });
  assert.equal((await c.into('sam@x.org', 'old password 1')).status, 401);
  assert.equal((await c.into('sam@x.org', 'new password 1')).code, made.code);
  const again = await c.post('reset', { email: 'sam@x.org', code, password: 'third password 1' });
  assert.equal(again.err, 'SIGN-9'); assert.equal((await c.into('sam@x.org', 'new password 1')).status, 200);
});
test('a code only works for its own account, for 30 minutes, and only the newest one', { skip }, async t => {
  const c = cloud(); await c.up('a@x.org'); await c.up('b@x.org');
  await c.post('reset', { email: 'a@x.org' }); const first = codeIn(mail());
  const bad = async (email, code) => { assert.equal((await c.post('reset', { email, code, password: 'new password 1' })).err, 'SIGN-9'); assert.equal((await c.into(email, 'old password 1')).status, 200); };
  await bad('b@x.org', first); await bad('a@x.org', 'AAAA-AAAA'); await bad('a@x.org', ''); await bad('b@x.org', '');
  assert.equal((await c.post('reset', { email: 'a@x.org', code: first, password: 'short' })).status, 400, 'a short password doesn’t use the code up');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 61000 });
  await c.post('reset', { email: 'a@x.org' }); const second = codeIn(mail());
  await bad('a@x.org', first);
  t.mock.timers.tick(30 * 60000 + 1); await bad('a@x.org', second);
  t.mock.timers.tick(1000); await c.post('reset', { email: 'a@x.org' }); const third = codeIn(mail());
  assert.equal((await c.post('reset', { email: 'a@x.org', code: third, password: 'new password 1' })).status, 200);
  await c.post('reset', { email: 'a@x.org', code: '', password: 'hijacked it 1' });
  assert.equal((await c.into('a@x.org', 'new password 1')).status, 200, 'a used code leaves nothing an empty code matches');
});
test('starting empty gives the account a new sync code, so the old one can’t follow it', { skip }, async () => {
  const c = cloud(), made = await c.up('a@x.org'); await c.post('reset', { email: 'a@x.org' });
  const r = await c.post('reset', { email: 'a@x.org', code: codeIn(mail()), password: 'new password 1', fresh: true });
  assert.match(r.code, /^[A-Z2-9]{20}$/); assert.notEqual(r.code, made.code);
  assert.equal((await c.into('a@x.org', 'new password 1')).code, r.code);
});
test('a reset also ends the lock from too many wrong passwords', { skip }, async () => {
  const c = cloud(); await c.up('a@x.org');
  for (let i = 0; i < 10; i++) await c.into('a@x.org', 'wrong password 1');
  assert.equal((await c.into('a@x.org', 'old password 1')).err, 'SIGN-2');
  await c.post('reset', { email: 'a@x.org' }); await c.post('reset', { email: 'a@x.org', code: codeIn(mail()), password: 'new password 1' });
  assert.equal((await c.into('a@x.org', 'new password 1')).status, 200);
});
test('a Google account can set a password, and both ways in open the same Podium', { skip }, async () => {
  const c = cloud(); c.box.signIn('n1', 'google1', 'G@x.org', 'Gee');
  const google = c.box.take('n1').code;
  assert.equal((await c.up('g@x.org')).err, 'SIGN-4', 'signing up can’t claim it: only the emailed code can');
  gmail.log = [];
  assert.equal((await c.post('reset', { email: 'g@x.org' })).sent, true);
  const r = await c.post('reset', { email: 'g@x.org', code: codeIn(mail()), password: 'new password 1' });
  assert.deepEqual([r.status, r.code, r.name], [200, google, 'Gee']);
  assert.equal((await c.into('g@x.org', 'new password 1')).code, google);
});
test('signing in by password on a Google account with none says so', { skip }, async () => {
  const c = cloud(); c.box.signIn('n1', 'google1', 'g@x.org', 'Gee');
  assert.equal((await c.into('g@x.org', 'some password 1')).err, 'SIGN-13');
  gmail.log = []; await c.post('reset', { email: 'g@x.org' });
  assert.match(mail(), /make a password/); assert.doesNotMatch(mail() + mail('html'), /Someone else made|stays the same/);
});
test('a signed-in Google account can make a password, once', { skip }, async () => {
  const c = cloud(); c.box.signIn('n1', 'google1', 'g@x.org', 'Gee');
  const code = c.box.take('n1').code, set = body => c.post('setpw', body);
  assert.deepEqual(await set({ code }), { status: 200, has: false });
  assert.equal((await set({ code, password: 'short' })).status, 400);
  assert.deepEqual(await set({ code, password: 'new password 1' }), { status: 200, has: true });
  assert.equal((await c.into('g@x.org', 'new password 1')).code, code);
  await set({ code, password: 'another password 1' });
  assert.equal((await c.into('g@x.org', 'new password 1')).code, code, 'it never replaces a password');
  assert.deepEqual(await set({ code: 'NOTACODE', password: 'new password 1' }), { status: 200, has: true });
});
test('starting a Google account empty moves Google sign-in too', { skip }, async () => {
  const c = cloud(); c.box.signIn('n1', 'google1', 'g@x.org', 'Gee');
  const old = c.box.take('n1').code; gmail.log = [];
  await c.post('reset', { email: 'g@x.org' });
  const r = await c.post('reset', { email: 'g@x.org', code: codeIn(mail()), password: 'new password 1', fresh: true });
  assert.notEqual(r.code, old);
  c.box.signIn('n2', 'google1', 'g@x.org', 'Gee'); assert.equal(c.box.take('n2').code, r.code);
});
test('limits how many emails go out, and says why none was sent', { skip }, async t => {
  const c = cloud(); await c.up('a@x.org'); await c.box.signIn('n', 'google1', 'g@x.org', 'G');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const ask = async email => (await c.post('reset', { email })).err;
  gmail.log = [];
  assert.equal(await ask('nobody@x.org'), 'SIGN-8'); assert.equal(gmail.log.length, 0);
  assert.equal(await ask('a@x.org'), undefined); assert.equal(await ask('a@x.org'), 'SIGN-10');
  for (let i = 0; i < 4; i++) { t.mock.timers.tick(61000); assert.equal(await ask('a@x.org'), undefined); }
  t.mock.timers.tick(61000); assert.equal(await ask('a@x.org'), 'SIGN-12');
  t.mock.timers.tick(86400000); assert.equal(await ask('a@x.org'), undefined, 'the next day it works again');
  c.db.prepare('UPDATE resets SET n = 400').run(); await c.up('b@x.org'); assert.equal(await ask('b@x.org'), 'SIGN-12');
  c.env.limit = false; assert.equal(await ask('a@x.org'), 'SIGN-10');
});
test('says so when Gmail refuses or resets aren’t set up', { skip }, async t => {
  t.mock.method(console, 'error', () => { });
  const c = cloud(); await c.up('a@x.org'); gmail.refuse = 'AUTH';
  try { assert.equal((await c.post('reset', { email: 'a@x.org' })).err, 'SIGN-11'); } finally { gmail.refuse = ''; }
  assert.equal((await cloud({}).post('reset', { email: 'a@x.org' })).err, 'SIGN-7');
});

test('the sign-in screen: ask for a code, set a new password, signed in', { skip: !chromium && 'Playwright isn’t installed' }, async () => {
  const P = await startPodium(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  try {
    await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', cloudUrl: 'https://cloud.test' } });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), sent = [];
    await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
    const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
    await ctx.route('https://cloud.test/auth/reset', r => {
      if (r.request().method() !== 'POST') return r.fulfill({ status: 204, headers: head });
      const b = r.request().postDataJSON(); sent.push(b);
      const [status, body] = b.code === undefined ? [200, { sent: true }] : b.code === 'ABCD-2345' ? [200, { email: b.email, name: 'Sam', code: 'A'.repeat(20) }] : [401, { err: 'SIGN-9' }];
      return r.fulfill({ status, contentType: 'application/json', headers: head, body: JSON.stringify(body) });
    });
    const page = await ctx.newPage(); await page.goto(P.home());
    await page.waitForFunction(() => typeof acctGate === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    await page.waitForTimeout(1500); await page.keyboard.press('Escape'); // What's new
    await page.evaluate(() => acctGate('signin'));
    const shot = n => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') });
    // a field picked right as the screen appears keeps the cursor: the screen's own focus comes a moment later
    assert.equal(await page.evaluate(async () => { $('#acctGate [data-am=signup]').click(); $('#acctGate [name=password]').focus(); await new Promise(r => setTimeout(r, 80)); const n = document.activeElement.name; $('#acctGate [data-am=signin]').click(); return n; }), 'password');
    await page.fill('#acctGate [name=email]', 'sam@x.org'); await shot('1-signin');
    await page.click('#acctGate [data-am=forgot]');
    assert.equal(await page.inputValue('#acctGate [name=email]'), 'sam@x.org', 'the email already typed is kept'); await shot('2-forgot');
    await page.click('#acctGate [type=submit]');
    await page.fill('#acctGate [name=code]', 'WRONG'); await page.fill('#acctGate [name=password]', 'new password 1'); await page.fill('#acctGate [name=password2]', 'other password 1');
    await page.click('#acctGate [type=submit]'); assert.match(await page.textContent('.accterr'), /don’t match/); assert.equal(sent.length, 1);
    await page.fill('#acctGate [name=password2]', 'new password 1'); await page.click('#acctGate [type=submit]');
    await page.waitForFunction(() => /SIGN-9/.test(document.querySelector('.accterr').textContent)); await shot('3-code');
    await page.fill('#acctGate [name=code]', 'ABCD-2345'); await page.click('#acctGate [type=submit]');
    await page.waitForFunction(() => typeof S === 'object' && S.settings.account && S.settings.account.email === 'sam@x.org') // signing in reloads the page;
    assert.deepEqual(sent.at(-1), { email: 'sam@x.org', code: 'ABCD-2345', password: 'new password 1', fresh: false });
  } finally { await browser.close(); await P.stop(); }
});

test('the app asks for a password: after Google, and when signing in without one', { skip: !chromium && 'Playwright isn’t installed' }, async () => {
  const P = await startPodium(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  try {
    await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test', cloudUrl: 'https://cloud.test', account: { email: 'g@x.org', name: 'Gee', code: 'A'.repeat(20) } } });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), sent = [];
    await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
    const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
    await ctx.route('https://cloud.test/auth/*', r => {
      if (r.request().method() !== 'POST') return r.fulfill({ status: 204, headers: head });
      const what = r.request().url().split('/').pop(), b = r.request().postDataJSON(); sent.push([what, b]);
      const [status, body] = what === 'setpw' ? [200, { has: !!b.password }] : what === 'password' ? [409, { err: 'SIGN-13' }] : [200, { sent: true }];
      return r.fulfill({ status, contentType: 'application/json', headers: head, body: JSON.stringify(body) });
    });
    const page = await ctx.newPage(); await page.goto(P.home());
    await page.waitForFunction(() => typeof acctAskPw === 'function' && typeof S === 'object' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    await page.waitForTimeout(1500); await page.keyboard.press('Escape'); // What's new
    const shot = n => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') });
    await page.evaluate(() => acctAskPw());
    await page.fill('#acctGate [name=password]', 'new password 1'); await page.fill('#acctGate [name=password2]', 'new password 1'); await shot('new-password');
    await page.click('#acctGate [type=submit]');
    await page.waitForFunction(() => !document.querySelector('#acctGate') && S.settings.account.pw === true);
    assert.deepEqual(sent.at(-1), ['setpw', { code: 'A'.repeat(20), password: 'new password 1' }]);
    await page.evaluate(() => { delete S.settings.account; acctGate('signin'); });
    await page.fill('#acctGate [name=email]', 'g@x.org'); await page.fill('#acctGate [name=password]', 'whatever1'); await page.click('#acctGate [type=submit]');
    await page.waitForSelector('#acctGate [name=code]');
    assert.equal(await page.textContent('#acctH'), 'Create a password'); assert.equal(await page.$('#acctGate [name=fresh]'), null); await shot('create-code');
    assert.deepEqual(sent.at(-1), ['reset', { email: 'g@x.org' }]);
  } finally { await browser.close(); await P.stop(); }
});

test('new passwords meet the rules on the server and on screen; older weaker ones still sign in', { skip }, async () => {
  const c = cloud(), weak = ['short1', 'onlyletters', '1234567890', 'password123', 'Podium2026!', 'jordan2026'];
  for (const password of weak) assert.equal((await c.post('password', { mode: 'signup', email: 'jordan@x.org', password })).status, 400, password);
  assert.equal((await c.up('jordan@x.org')).status, 200);
  await c.post('reset', { email: 'jordan@x.org' });
  const code = codeIn(mail());
  assert.equal((await c.post('reset', { email: 'jordan@x.org', code, password: 'onlyletters' })).status, 400);
  c.box.signIn('n', 'google1', 'riley@x.org', 'R');
  assert.equal((await c.post('setpw', { code: c.box.take('n').code, password: 'riley2026' })).status, 400, 'their own email name');
  // an account from before the rules
  const salt = 'ab', hash = require('crypto').pbkdf2Sync('weakpassword', salt, 100000, 32, 'sha256').toString('hex');
  c.db.prepare('UPDATE pw SET salt = ?, hash = ?').run(salt, hash);
  assert.equal((await c.into('jordan@x.org', 'weakpassword')).status, 200);
  const fn = file => /const COMMON_PW[\s\S]*?\n}\n/.exec(require('fs').readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r/g, ''))[0].replace('export ', '');
  assert.equal(fn('public/workspaces.js'), fn('cloud/worker.js'));
});
