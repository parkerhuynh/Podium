'use strict';
// Starts the real server (spare port, throwaway data folder) and checks its API and pages answer.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { startPodium, ROOT } = require('./helpers');

let P;
const noRev = o => { if (!o || typeof o !== 'object') return o; const c = { ...o }; delete c._rev; return c; }; // the save revision isn't part of your data
test.before(async () => { P = await startPodium(); });
test.after(async () => { await P.stop(); });

test('it says which version it is', async () => {
  const r = await P.req('GET', '/api/update-check?local=1');
  assert.equal(r.status, 200);
  assert.equal(r.json.current, require(path.join(ROOT, 'package.json')).version);
});

test('the API needs Podium’s key; the key in the address turns into a cookie', async () => {
  const k = P.key();
  assert.match(k, /^[a-f0-9]{64}$/);
  assert.equal((await P.req('GET', '/api/state', undefined, { 'X-Podium-Key': '' })).status, 401);
  assert.equal((await P.req('GET', '/api/state', undefined, { 'X-Podium-Key': 'f'.repeat(64) })).status, 401);
  assert.equal((await P.req('GET', '/?k=' + 'f'.repeat(64), undefined, { 'X-Podium-Key': '' })).status, 403);
  const r = await fetch(P.home(), { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/');
  const c = r.headers.get('set-cookie');
  assert.match(c, /podium_k=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict/);
  assert.equal((await P.req('GET', '/api/state', undefined, { 'X-Podium-Key': '', Cookie: c.split(';')[0] })).status, 200);
  // the page itself and the version ping stay open
  assert.equal((await P.req('GET', '/', undefined, { 'X-Podium-Key': '' })).status, 200);
  assert.equal((await P.req('GET', '/api/update-check?local=1', undefined, { 'X-Podium-Key': '' })).status, 200);
});

test('a fresh install starts with an empty state', async () => {
  const r = await P.req('GET', '/api/state');
  assert.equal(r.status, 200); assert.deepEqual(noRev(r.json), {});
});

test('state saves and loads back the same', async () => {
  const s = { tasks: [{ id: 'a', title: 'Cut the politics DA', done: false }], settings: { userName: 'Test' }, flows: [], n: 3 };
  assert.equal((await P.req('PUT', '/api/state', s)).status, 200);
  assert.deepEqual(noRev((await P.req('GET', '/api/state')).json), s);
  // a daily backup is made and no half-written files are left behind
  assert.ok(fs.readdirSync(path.join(P.data, 'backups')).some(f => /^state-\d{4}-\d\d-\d\d\.json$/.test(f)));
  assert.deepEqual(fs.readdirSync(P.data).filter(f => f.endsWith('.tmp')), []);
});

test('many saves at once all land, and the file stays whole', async () => {
  await Promise.all(Array.from({ length: 30 }, (_, i) => P.req('PUT', '/api/state', { n: i, pad: 'x'.repeat(20000) })));
  const s = JSON.parse(fs.readFileSync(path.join(P.data, 'state.json'), 'utf8'));
  assert.equal(typeof s.n, 'number');
});

test('a save that isn’t a state object is refused', async () => {
  const before = (await P.req('GET', '/api/state')).json;
  for (const bad of [[1, 2], 'null', '"text"']) assert.equal((await P.req('PUT', '/api/state', bad)).status, 400);
  assert.equal((await P.req('PUT', '/api/state', '{not json')).status, 400);
  assert.deepEqual((await P.req('GET', '/api/state')).json, before);
});

test('a damaged state.json falls back to the last good copy instead of starting empty', async () => {
  // the running server keeps the newest data in memory, so the damage is found at the next start
  const A = await startPodium({ keepData: true });
  await A.req('PUT', '/api/state', { tasks: [{ id: 'one' }] });
  await A.req('PUT', '/api/state', { tasks: [{ id: 'two' }] }); // state.json.bak now holds "one"
  await A.stop();
  fs.writeFileSync(path.join(A.data, 'state.json'), '{"tasks": [{"id": "tw'); // cut short
  const B = await startPodium({ data: A.data });
  try {
    const r = await B.req('GET', '/api/state');
    assert.deepEqual(noRev(r.json), { tasks: [{ id: 'one' }] });
    assert.ok(fs.readdirSync(B.data).some(f => f.startsWith('state.json.broken-')), 'the damaged file is kept');
    assert.match(fs.readFileSync(path.join(B.data, 'crash.log'), 'utf8'), /state\.json unreadable/);
  } finally { await B.stop(); }
});

test('backups: back up now, restore one, and undo the restore', async () => {
  await P.req('PUT', '/api/state', { tasks: [{ id: 'k', title: 'Keep me' }] });
  const now = await P.req('POST', '/api/backups/now', {}); assert.ok(now.json.ok, JSON.stringify(now.json));
  await P.req('PUT', '/api/state', { tasks: [{ id: 'k', title: 'Keep me' }, { id: 'n', title: 'Added later' }] });
  const list = (await P.req('GET', '/api/backups')).json.items;
  const b = list.find(x => x.name === now.json.name); assert.ok(b); assert.equal(b.kind, 'manual'); assert.equal(b.sum.tasks, 1);
  const r = await P.req('POST', '/api/backups/restore', { name: b.name }); assert.ok(r.json.ok && r.json.before);
  assert.equal((await P.req('GET', '/api/state')).json.tasks.length, 1);
  await P.req('POST', '/api/backups/restore', { name: r.json.before });
  assert.equal((await P.req('GET', '/api/state')).json.tasks.length, 2);
  assert.ok((await P.req('POST', '/api/backups/restore', { name: '../state.json' })).json.error);
});

test('other websites can’t change anything', async () => {
  assert.equal((await P.req('PUT', '/api/state', { x: 1 }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await P.req('POST', '/api/quit', '', { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await P.req('PUT', '/api/state', { x: 1 }, { Origin: '', 'Sec-Fetch-Site': 'cross-site' })).status, 403);
});

test('requests for another host name are refused (DNS rebinding)', async () => {
  const http = require('http');
  const status = await new Promise((ok, bad) => http.get({ host: '127.0.0.1', port: P.port, path: '/api/state', headers: { Host: 'evil.example' } }, r => { r.resume(); ok(r.statusCode); }).on('error', bad));
  assert.equal(status, 403);
});

test('files outside public/ can’t be read', async () => {
  for (const p of ['/../server.js', '/..%2fserver.js', '/%2e%2e/package.json', '/..%5cserver.js']) {
    const r = await P.req('GET', p);
    assert.ok([400, 403, 404].includes(r.status), `${p} → ${r.status}`);
    assert.doesNotMatch(r.text, /require\('http'\)/);
  }
});

test('unknown API routes answer 404 as JSON', async () => {
  const r = await P.req('GET', '/api/no-such-thing');
  assert.equal(r.status, 404); assert.ok(r.json && r.json.error);
});

test('local API routes answer without crashing', async () => {
  for (const p of ['/api/engine/usage', '/api/engine/status', '/api/search/status', '/api/caselist/status', '/api/caselist/lists', '/api/tabroom/status', '/api/rec/list', '/api/cut/files']) {
    const r = await P.req('GET', p);
    assert.ok(r.status < 500, `${p} → ${r.status} ${r.text.slice(0, 200)}`);
  }
  assert.equal(P.child.exitCode, null, 'still running');
});

test('the page and every file it loads are served', async () => {
  const r = await P.req('GET', '/');
  assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  const refs = [...r.text.matchAll(/(?:src|href)="(\/[^"#?:]+\.(?:js|css|svg|png|json))"/g)].map(m => m[1]);
  assert.ok(refs.length > 10);
  for (const ref of refs) assert.equal((await P.req('GET', ref)).status, 200, ref);
});

test('an error outside a request is noted in crash.log and the server keeps running', async () => {
  assert.equal((await P.req('POST', '/api/selftest/throw', {})).status, 200);
  await new Promise(r => setTimeout(r, 300));
  assert.equal(P.child.exitCode, null, 'still running');
  assert.equal((await P.req('GET', '/api/update-check?local=1')).status, 200);
  assert.match(fs.readFileSync(path.join(P.data, 'crash.log'), 'utf8'), /uncaught error.*selftest/);
});

test('a save from a window that missed a newer save is refused with the newest data, so nothing is overwritten', async () => {
  const base = (await P.req('GET', '/api/state')).json;
  assert.equal((await P.req('PUT', '/api/state', { ...base, tasks: [{ id: 'a' }] })).status, 200);
  const late = await P.req('PUT', '/api/state', { ...base, tasks: [{ id: 'b' }] });
  assert.equal(late.status, 409);
  assert.deepEqual(late.json.state.tasks, [{ id: 'a' }]);
  assert.deepEqual((await P.req('GET', '/api/state')).json.tasks, [{ id: 'a' }]);
});
