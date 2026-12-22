'use strict';
// Speech doc drop (cloud/drop.js) with a stand-in for Cloudflare's storage: who may remove what, limits, and that closing
// deletes everything.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const { ROOT } = require('./helpers');

globalThis.WebSocketRequestResponsePair = class { };
let M, env;
const A = 'a'.repeat(32), B = 'b'.repeat(32), H = 'https://x.dev';
function storage() {
  const m = new Map(), s = {
    m, alarmAt: 0,
    get: async k => Array.isArray(k) ? new Map(k.filter(x => m.has(x)).map(x => [x, m.get(x)])) : m.get(k),
    put: async (k, v) => { for (const [a, b] of typeof k === 'string' ? [[k, v]] : Object.entries(k)) { assert.ok(!(b.byteLength > 2 * 1024 * 1024), 'a value over Cloudflare’s 2 MB'); m.set(a, b); } },
    delete: async k => { [].concat(k).forEach(x => m.delete(x)); },
    list: async ({ prefix }) => new Map([...m].filter(([k]) => k.startsWith(prefix))),
    setAlarm: async t => { s.alarmAt = t; }, deleteAlarm: async () => { s.alarmAt = 0; }, deleteAll: async () => m.clear(),
  };
  return s;
}
test.before(async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'podium-drop-')), 'drop.mjs');
  fs.writeFileSync(f, fs.readFileSync(path.join(ROOT, 'cloud', 'drop.js'), 'utf8')
    .replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject { constructor(ctx) { this.ctx = ctx; } }').replace("import PAGE from './drop.html';", "const PAGE = '';"));
  M = await import('file://' + f);
  const objs = new Map();
  env = { objs, DROP_LIMIT: { limit: async () => ({ success: true }) }, DROPS: { idFromName: n => n, get: n => { if (!objs.has(n)) objs.set(n, new M.Drop({ storage: storage(), setWebSocketAutoResponse() { }, getWebSockets: () => [] })); return objs.get(n); } } };
});
const call = async (p, body) => { const r = await M.drop(new Request(H + p, body === undefined ? {} : { method: 'POST', body: body instanceof Uint8Array ? body : JSON.stringify(body) }), env, new URL(H + p)); return { status: r.status, r, j: /json/.test(r.headers.get('content-type')) ? await r.json() : null }; };
const start = async (hours = 2) => (await call('/drop', { name: 'Round 3', hours, key: A })).j.code;
const up = (code, name, bytes, key = B) => call(`/drop/${code}/file?${new URLSearchParams({ name, by: 'Sam', key })}`, bytes);

test('a doc goes up and comes back byte for byte, as a download', async () => {
  const code = await start(); assert.match(code, /^[A-Z2-9]{6}$/);
  const data = new Uint8Array(2.5 * 1024 * 1024).map((_, i) => i % 251);
  const { j } = await up(code, '1AC – Água/v2.docx', data);
  const s = (await call('/drop/' + code)).j;
  assert.equal(s.files.length, 1); assert.equal(s.files[0].name, '1AC – Água-v2.docx'); assert.equal(s.files[0].by, 'Sam');
  assert.ok(!JSON.stringify(s).includes(B) && !JSON.stringify(s).includes(A), 'nobody’s key is ever sent out');
  const { r } = await call(`/drop/${code}/file/${j.id}`);
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), data);
  assert.match(r.headers.get('content-disposition'), /^attachment; .*filename\*=UTF-8''1AC%20%E2%80%93/);
});
test('only whoever put a doc up, or started the drop, can remove it; only the starter can close', async () => {
  const code = await start(), one = new Uint8Array([1]);
  const a = (await up(code, 'a.docx', one)).j.id, b = (await up(code, 'b.pdf', one)).j.id;
  assert.equal((await call(`/drop/${code}/remove`, { id: a, key: 'c'.repeat(32) })).status, 403);
  assert.equal((await call(`/drop/${code}/remove`, { id: a, key: B })).status, 200);
  assert.equal((await call(`/drop/${code}/remove`, { id: b, key: A })).status, 200);
  assert.equal((await call('/drop/' + code)).j.files.length, 0);
  assert.equal([...env.objs.get(code).st.m.keys()].join(), 'meta', 'the files’ contents are gone too');
  assert.equal((await call(`/drop/${code}/close`, { key: B })).status, 403);
  assert.equal((await call(`/drop/${code}/close`, { key: A })).status, 200);
  assert.equal((await call('/drop/' + code)).status, 404); assert.equal(env.objs.get(code).st.m.size, 0);
});
test('it closes at its time: the alarm deletes everything, and a late alarm still means closed', async t => {
  const code = await start(4), st = env.objs.get(code).st; await up(code, 'a.docx', new Uint8Array([1]));
  assert.ok(Math.abs(st.alarmAt - Date.now() - 4 * 3600000) < 5000);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 4 * 3600000 + 1 });
  assert.equal((await call('/drop/' + code)).status, 404); assert.equal((await up(code, 'b.docx', new Uint8Array([1]))).status, 404);
  await env.objs.get(code).alarm(); assert.equal(st.m.size, 0);
});
test('refuses pages and programs, empty and oversized files, a full drop, bad codes and odd closing times', async () => {
  const code = await start(), one = new Uint8Array([1]);
  for (const n of ['x.html', 'x.exe', 'x.docm', 'x.svg', 'x']) assert.equal((await up(code, n, one)).status, 400, n);
  assert.equal((await up(code, 'a.docx', new Uint8Array(0))).status, 400);
  assert.equal((await up(code, 'a.docx', new Uint8Array(10 * 1024 * 1024 + 1))).status, 413);
  for (let i = 0; i < 5; i++) assert.equal((await up(code, i + '.pdf', new Uint8Array(10 * 1024 * 1024))).status, 200);
  assert.equal((await up(code, 'a.docx', one)).status, 413);
  assert.equal((await call('/drop/ABCDEF')).status, 404); assert.equal((await call('/drop/abc')).status, 404);
  assert.equal((await call('/drop', { name: '', hours: 9999, key: A })).status, 400);
});
