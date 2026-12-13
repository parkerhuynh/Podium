'use strict';
// The whole update path, against a fake GitHub on a local port: the release gate, the trial start,
// the swap (with old files kept in .previous/), going back, and a broken download that must change nothing.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { execFileSync } = require('child_process');
const { startPodium, waitUp, copyApp, freePort, ROOT } = require('./helpers');

const OLD = require(path.join(ROOT, 'package.json')).version;
const canZip = (() => { try { execFileSync('zip', ['-v'], { stdio: 'ignore' }); execFileSync('unzip', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'podium-update-'));
// A release zip like GitHub's: one folder holding the app, with this version and an optional change to server.js.
function makeZip(name, version, serverEdit) {
  const dir = path.join(tmp, name), app = path.join(dir, 'podium-' + version);
  copyApp(app);
  const pkg = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')); pkg.version = version;
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify(pkg, null, 2));
  if (serverEdit) fs.writeFileSync(path.join(app, 'server.js'), serverEdit(fs.readFileSync(path.join(app, 'server.js'), 'utf8')));
  execFileSync('zip', ['-qr', path.join(tmp, name + '.zip'), path.basename(app)], { cwd: dir });
  return path.join(tmp, name + '.zip');
}

const gh = { latest: OLD, released: new Set(), zip: null };
let ghServer, ghBase, P;
const noRev = o => { if (!o || typeof o !== 'object') return o; const c = { ...o }; delete c._rev; return c; }; // the save revision isn't part of your data

test.before(async () => {
  if (!canZip) return;
  const port = await freePort(); ghBase = `http://127.0.0.1:${port}`;
  ghServer = http.createServer((req, res) => {
    const p = new URL(req.url, ghBase).pathname;
    if (p === '/main/package.json') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ version: gh.latest })); }
    const m = /^\/released\/(.+)\/package\.json$/.exec(p);
    if (m) { if (!gh.released.has(m[1])) { res.statusCode = 404; return res.end('404'); } res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ version: m[1] })); }
    if (p === '/zip' && gh.zip) return fs.createReadStream(gh.zip).pipe(res);
    res.statusCode = 404; res.end();
  }).listen(port, '127.0.0.1');
  const root = copyApp(path.join(tmp, 'installed'));
  fs.writeFileSync(path.join(root, 'public', 'dropped-in-new-version.js'), '// only in the old version\n');
  P = await startPodium({ root, env: {
    UPDATE_PKG_URL: ghBase + '/main/package.json', UPDATE_ZIP_URL: ghBase + '/zip', UPDATE_RELEASED_URL: ghBase + '/released/{v}/package.json',
  } });
  await P.req('PUT', '/api/state', { tasks: [{ id: 'keep-me' }] });
});
test.after(async () => {
  if (P) await P.stop();
  if (ghServer) ghServer.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('a version on main that has no release yet is not offered', { skip: !canZip && 'needs zip and unzip' }, async () => {
  gh.latest = '99.0.0'; gh.zip = makeZip('good', '99.0.0');
  const c = await P.req('GET', '/api/update-check');
  assert.equal(c.json.update, false); assert.equal(c.json.pending, '99.0.0');
  const u = await P.req('POST', '/api/update');
  assert.equal(u.json.ok, false); assert.match(u.json.error, /still being built/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.root, 'package.json'), 'utf8')).version, OLD);
});

test('a broken download is tried, refused, and changes nothing', { skip: !canZip && 'needs zip and unzip' }, async () => {
  gh.latest = '99.0.1'; gh.released.add('99.0.1');
  gh.zip = makeZip('broken', '99.0.1', s => s.replace("'use strict';", "'use strict';\nthrow new Error('this version is broken');"));
  const u = await P.req('POST', '/api/update');
  assert.equal(u.json.ok, false); assert.match(u.json.error, /trial start|didn’t start/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.root, 'package.json'), 'utf8')).version, OLD);
  assert.ok(fs.existsSync(path.join(P.root, 'public', 'dropped-in-new-version.js')));
  assert.ok(!fs.existsSync(path.join(P.root, '.update-staging')), 'staging folder cleaned up');
  assert.equal((await P.req('GET', '/api/update-check?local=1')).json.current, OLD, 'still running the old version');
});

test('a released version installs, restarts, and keeps your data', { skip: !canZip && 'needs zip and unzip' }, async () => {
  gh.latest = '99.0.0'; gh.released.add('99.0.0'); gh.zip = makeZip('good2', '99.0.0');
  const c = await P.req('GET', '/api/update-check');
  assert.equal(c.json.update, true); assert.equal(c.json.latest, '99.0.0');
  const u = await P.req('POST', '/api/update');
  assert.equal(u.json.ok, true, u.text); assert.equal(u.json.version, '99.0.0');
  await waitUp(P.base, 30000, null, '99.0.0');
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.root, 'package.json'), 'utf8')).version, '99.0.0');
  assert.ok(!fs.existsSync(path.join(P.root, 'public', 'dropped-in-new-version.js')), 'files the new version dropped are gone');
  assert.equal(fs.readFileSync(path.join(P.root, '.previous', 'VERSION'), 'utf8'), OLD);
  assert.ok(fs.existsSync(path.join(P.data, 'update-pending.json')));
  assert.deepEqual(noRev((await P.req('GET', '/api/state')).json), { tasks: [{ id: 'keep-me' }] });
  assert.equal((await P.req('GET', '/api/update-check')).json.previous, OLD);
});

test('going back restores the version before', { skip: !canZip && 'needs zip and unzip' }, async () => {
  const r = await P.req('POST', '/api/rollback');
  assert.equal(r.json.ok, true, r.text); assert.equal(r.json.version, OLD);
  await waitUp(P.base, 30000, null, OLD);
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.root, 'package.json'), 'utf8')).version, OLD);
  assert.ok(fs.existsSync(path.join(P.root, 'public', 'dropped-in-new-version.js')));
  assert.ok(!fs.existsSync(path.join(P.root, '.previous')));
  assert.deepEqual(noRev((await P.req('GET', '/api/state')).json), { tasks: [{ id: 'keep-me' }] });
});
