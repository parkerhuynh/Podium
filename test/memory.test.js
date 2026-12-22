'use strict';
// A connected folder of any size must not run Podium out of memory: the check runs in its own thread, its index has a
// limit (files past it are found by name), and if that thread does run out, the app itself keeps going.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { startPodium, sleep } = require('./helpers');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'podium-memory-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
for (let i = 0; i < 6; i++) { // File 5 is the newest
  const f = path.join(dir, `File ${i}.txt`); fs.writeFileSync(f, `word${i} ` + 'evidence '.repeat(2000));
  fs.utimesSync(f, 1.7e9 + i, 1.7e9 + i);
}
async function scanned(env) {
  const P = await startPodium({ env: { NODE_OPTIONS: undefined, ...env } }); // a heap size there would override the thread's own limit
  const st = (await P.req('GET', '/api/state')).json; st.settings = { ...(st.settings || {}), searchFolders: [dir] };
  await P.req('PUT', '/api/state', st); await P.req('POST', '/api/search/scan', {});
  for (let i = 0; i < 100; i++) { const s = (await P.req('GET', '/api/search/status')).json; if (!s.scan.running && (s.at || s.scan.error)) return [P, s]; await sleep(100); }
  throw new Error('the folder check never finished:\n' + P.log());
}

test('past the limit, the oldest files are kept by name only', async () => {
  const [P, s] = await scanned({ PODIUM_SEARCH_MAX: '40000' });
  try {
    assert.equal(s.files, 6); assert.equal(s.nameOnly, 3);
    const n = async q => (await P.req('GET', '/api/search?kind=files&q=' + encodeURIComponent(q))).json.total;
    assert.equal(await n('word5'), 1, 'the newest file is searched by its text');
    assert.equal(await n('word0'), 0); assert.equal(await n('"file 0"'), 1, 'the oldest is still found by name');
  } finally { await P.stop(); }
});

test('the folder check running out of memory leaves Podium running', async () => {
  for (let i = 0; i < 300; i++) fs.writeFileSync(path.join(dir, `Big ${i}.txt`), `“${i}” ` + 'evidence '.repeat(25000));
  const [P, s] = await scanned({ PODIUM_SEARCH_HEAP: '16' });
  try {
    assert.match(s.scan.error, /too big/);
    assert.doesNotMatch(P.log(), /checking in the app instead/);
    assert.equal((await P.req('GET', '/api/state')).status, 200);
  } finally { await P.stop(); }
});
