'use strict';
// Pairing alerts: Podium Cloud's phone pushes (cloud/alerts.js: encryption a phone can read, VAPID signature, which alerts
// a watch is owed), its copy of the Tabroom readers, and the app's own alerts after a Tabroom sync (Playwright).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const { webcrypto: C } = require('crypto');
const { startPodium, ROOT } = require('./helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { }
const skip = !chromium && 'Playwright isn’t installed';

let A;
test.before(async () => {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'podium-push-')), 'alerts.mjs');
  fs.copyFileSync(path.join(ROOT, 'cloud', 'alerts.js'), tmp);
  A = await import('file://' + tmp);
});

test('cloud/tabroom.js is the same code as server.js (run node tools/cloud-tabroom.js)', () => {
  const { build, OUT } = require('../tools/cloud-tabroom.js');
  assert.equal(fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n'), build()); // Windows checkouts have CRLF
});

test('a push is encrypted so the phone can read it (RFC 8291 aes128gcm)', async () => {
  const ua = await C.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPub = new Uint8Array(await C.subtle.exportKey('raw', ua.publicKey)), auth = C.getRandomValues(new Uint8Array(16));
  const msg = JSON.stringify({ title: 'Round 3 pairings are out', body: 'Aff vs Example AB · Room 204' });
  const body = await A.wpEncrypt(A.b64u(uaPub), A.b64u(auth), msg);
  // decrypt the way a browser does
  const salt = body.slice(0, 16), rs = new DataView(body.buffer, body.byteOffset).getUint32(16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  assert.equal(rs, 4096); assert.equal(idlen, 65);
  const asKey = await C.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await C.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const hk = async (s, ikm, info, n) => new Uint8Array(await C.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await C.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const e = s => new TextEncoder().encode(s);
  const ikm = await hk(auth, ecdh, new Uint8Array([...e('WebPush: info\0'), ...uaPub, ...asPub]), 32);
  const cek = await hk(salt, ikm, e('Content-Encoding: aes128gcm\0'), 16), nonce = await hk(salt, ikm, e('Content-Encoding: nonce\0'), 12);
  const pt = new Uint8Array(await C.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await C.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), ct));
  assert.equal(pt[pt.length - 1], 2, 'last-record padding delimiter');
  assert.equal(new TextDecoder().decode(pt.slice(0, -1)), msg);
});

test('the VAPID header is a valid ES256 token for the push service', async () => {
  const p = await C.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = A.b64u(new Uint8Array(await C.subtle.exportKey('raw', p.publicKey)));
  const h = await A.vapidHeader('https://web.push.apple.com/QGx…', { pub, priv: p.privateKey });
  const m = h.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/); assert.ok(m, h);
  assert.equal(m[4], pub);
  const claims = JSON.parse(Buffer.from(m[2], 'base64url').toString());
  assert.equal(claims.aud, 'https://web.push.apple.com'); assert.match(claims.sub, /^https:\/\//); assert.ok(claims.exp > Date.now() / 1000);
  assert.ok(await C.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, p.publicKey, A.unb64u(m[3]), new TextEncoder().encode(m[1] + '.' + m[2])));
});

test('start times: "Sat 12:45 PM CST" on the tournament Saturday; no zone on the page uses the phone’s', () => {
  const w = { date: '2026-12-18', end: '2026-12-20' }; // Fri–Sun
  assert.equal(new Date(A.startAt(w, { dow: 'Sat', time: '12:45', tz: 'CST' }, 'America/New_York')).toISOString(), '2026-12-19T18:45:00.000Z');
  assert.equal(new Date(A.startAt(w, { dow: 'Sun', time: '09:00', tz: '' }, 'America/Los_Angeles')).toISOString(), '2026-12-20T17:00:00.000Z');
  assert.equal(A.startAt(w, null, 'UTC'), 0);
});

test('alerts: nothing for rounds already out, then new pairing, changed room, and the start reminder, each once', () => {
  const w = { tid: '1', event: 'CX', me: 'Us CD', name: 'Glenbrooks', date: '2026-12-19', end: '2026-12-19', len: 120, sides: ['Aff', 'Neg'] };
  const mem = {}, seen = k => mem[k], mark = (k, v) => { mem[k] = v; };
  const start = { dow: 'Sat', time: '12:45', tz: 'CST' }, at = Date.parse('2026-12-19T18:45:00Z');
  const r1 = { id: '11', label: 'CX Round 1', data: { pairs: [{ aff: 'Us CD', neg: 'Old AB', room: '1', judge: 'A' }], start: null } };
  const t0 = at - 3 * 3600000;
  assert.deepEqual(A.alertsFor(w, [r1], t0, 15, 'America/Chicago', seen, mark), [], 'turned on after round 1 was out');
  const r2 = { id: '12', label: 'CX Round 2', data: { pairs: [{ aff: 'Example AB', neg: 'Us CD', room: '204', judge: 'Jane Smith' }], start } };
  let a = A.alertsFor(w, [r1, r2], t0 + 60000, 15, 'America/Chicago', seen, mark);
  assert.equal(a.length, 1); assert.equal(a[0].title, 'Round 2 pairings are out');
  assert.equal(a[0].body, 'Neg vs Example AB · Room 204 · Judge Jane Smith · 12:45 PM–2:45 PM · Glenbrooks');
  assert.deepEqual(A.alertsFor(w, [r1, r2], t0 + 120000, 15, 'America/Chicago', seen, mark), [], 'once');
  r2.data = { ...r2.data, pairs: [{ ...r2.data.pairs[0], room: '310' }] };
  a = A.alertsFor(w, [r1, r2], t0 + 180000, 15, 'America/Chicago', seen, mark);
  assert.equal(a[0].title, 'Round 2 pairing changed'); assert.match(a[0].body, /Room 310/);
  a = A.alertsFor(w, [r1, r2], at - 14 * 60000, 15, 'America/Chicago', seen, mark);
  assert.equal(a.length, 1); assert.equal(a[0].title, 'Round 2 starts in 14 minutes (12:45 PM–2:45 PM)'); assert.match(a[0].body, /^Neg vs Example AB/);
  assert.deepEqual(A.alertsFor(w, [r1, r2], at - 12 * 60000, 15, 'America/Chicago', seen, mark), []);
});

test('watches: only real push services, tidy fields', () => {
  const keys = { p256dh: 'B' + 'a'.repeat(86), auth: 'b'.repeat(22) };
  assert.ok(A.cleanWatch({ sub: { endpoint: 'https://evil.example.com/x', keys }, watches: [] }).error);
  assert.ok(A.cleanWatch({ sub: { endpoint: 'http://fcm.googleapis.com/x', keys }, watches: [] }).error);
  const c = A.cleanWatch({ sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys }, lead: 999, tz: 'Not/AZone', watches: [{ tid: '123', event: 'CX', me: 'Us CD', date: 'bad' }, { tid: 'x', event: 'CX', me: 'a' }] });
  assert.equal(c.lead, 120); assert.equal(c.tz, ''); assert.equal(c.watches.length, 1); assert.equal(c.watches[0].date, '');
});

test('the app alerts when a Tabroom sync brings your pairing, and again when its judge changes', { skip }, async () => {
  const P = await startPodium();
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  try {
    await P.req('PUT', '/api/state', { settings: { termsAccepted: '2026-12-16', betaSeen: true, booted: true, tourDone: true, nameAsked: true, userName: 'Test' } });
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    await ctx.route(url => !url.href.startsWith(P.base), r => r.abort());
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(String(e && e.stack || e)));
    await page.goto(P.home());
    await page.waitForFunction(() => typeof go === 'function' && S && S.settings && S.settings.booted, null, { timeout: 15000 });
    await page.waitForTimeout(800);
    const out = await page.evaluate(async () => {
      window.__toasts = []; const t0 = window.toast; window.toast = (m, ...a) => { window.__toasts.push(m); return t0(m, ...a); };
      // Tabroom, as the server would answer: round 2 out with a start time
      let judge = 'Jane Smith';
      const api0 = api; api = async (m, p, b) => {
        if (p === '/api/tabroom/rounds') return { id: '1', rounds: [{ id: '12', label: 'CX Round 2', event: 'CX' }], events: ['CX'], eventIds: {} };
        if (p === '/api/tabroom/round') return { pairs: [{ aff: 'Example AB', neg: 'Us CD', room: '204', judge }], flip: false, start: { dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()], time: '12:45', tz: '' } };
        return api0(m, p, b);
      };
      S.tourns = [{ id: 't1', name: 'Glenbrooks', date: today(), me: 'Us CD', teams: [], bracket: { wins: {} }, rounds: [], tabroom: { id: '1', event: 'CX', events: ['CX'], at: Date.now() - 600000 } }];
      await tSync(S.tourns[0], true);
      judge = 'Pat Lee';
      await tSync(S.tourns[0], true);
      await tSync(S.tourns[0], true);
      return { toasts: window.__toasts.filter(x => /pairing/.test(x)), html: (tu.id = 't1', tEdit(tcur()), document.querySelector('#drawer').innerHTML.includes('data-tpair')) };
    });
    assert.equal(out.toasts.length, 2, JSON.stringify(out.toasts));
    assert.match(out.toasts[0], /^Round 2 pairings are out: Neg vs Example AB · Room 204 · Judge Jane Smith · 12:45\sPM–2:45\sPM$/);
    assert.match(out.toasts[1], /^Round 2 pairing changed: .*Judge Pat Lee/);
    assert.ok(out.html, 'the pairing alerts switch is on the Tournaments page');
    await ctx.close();
    assert.deepEqual(errs, []);
  } finally { await browser.close(); await P.stop(); }
});
