'use strict';
// Shared test helpers: start a real Podium server on a spare port with its own throwaway data folder.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');

const ROOT = path.join(__dirname, '..');

function freePort() {
  return new Promise((ok, bad) => { const s = http.createServer(); s.once('error', bad); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// opts.root: a copy of Podium to run (default: this repo). opts.env: extra environment.
async function startPodium(opts = {}) {
  const port = opts.port || await freePort();
  const data = opts.data || fs.mkdtempSync(path.join(os.tmpdir(), 'podium-test-data-'));
  const root = opts.root || ROOT;
  const env = { ...process.env, PORT: String(port), PODIUM_DATA: data, PODIUM_SELFTEST: '1', DD_NO_AUTOUPDATE: '1', ...(opts.env || {}) };
  if (!(opts.env || {}).PODIUM_SHELL) delete env.PODIUM_SHELL;
  for (const [k, v] of Object.entries(env)) if (v === undefined || v === null) delete env[k];
  let log = '';
  const child = spawn(process.execPath, [path.join(root, 'server.js'), ...(opts.args || [])], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', d => { log += d; }); child.stderr.on('data', d => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  const t = {
    port, data, root, base, child, log: () => log,
    key: () => { try { return fs.readFileSync(path.join(data, 'local-key'), 'utf8').trim(); } catch { return ''; } },
    home: () => base + '/?k=' + t.key(),
    async req(method, p, body, headers = {}) {
      const h = { 'X-Podium-Key': t.key(), ...headers };
      if (method !== 'GET' && !('Origin' in h)) h.Origin = base;
      if (body !== undefined && typeof body !== 'string') { body = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
      const r = await fetch(base + p, { method, headers: h, body, signal: AbortSignal.timeout(20000) });
      const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { }
      return { status: r.status, text, json, headers: r.headers };
    },
    async stop() {
      try { await fetch(base + '/api/quit', { method: 'POST', headers: { Origin: base }, signal: AbortSignal.timeout(3000) }); } catch { }
      try { child.kill(); } catch { }
      // Windows won't delete a folder a program is still running in, so wait until it's gone
      if (child.exitCode === null && child.signalCode === null) await new Promise(ok => child.once('exit', ok));
      if (!opts.keepData) try { fs.rmSync(data, { recursive: true, force: true }); } catch { }
    },
  };
  await waitUp(base, 20000, () => child.exitCode !== null && `server quit early:\n${log}`);
  return t;
}
async function waitUp(base, ms, dead, version) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const why = dead && dead(); if (why) throw new Error(why);
    try { const r = await fetch(base + '/api/update-check?local=1', { signal: AbortSignal.timeout(1500) }); const j = await r.json(); if (j.current && (!version || j.current === version)) return j; } catch { }
    await sleep(200);
  }
  throw new Error(`Podium at ${base} didn't answer${version ? ' as ' + version : ''} within ${ms}ms`);
}

// The files git tracks (a clean copy of the app, like the release zip), copied to dest.
function copyApp(dest) {
  const { execFileSync } = require('child_process');
  let files;
  try { files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean); } catch { files = null; }
  fs.mkdirSync(dest, { recursive: true });
  if (!files) { for (const f of ['server.js', 'package.json', 'README.md', 'public']) fs.cpSync(path.join(ROOT, f), path.join(dest, f), { recursive: true }); return dest; }
  for (const f of files) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    fs.mkdirSync(path.dirname(path.join(dest, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(dest, f));
  }
  return dest;
}

module.exports = { ROOT, freePort, sleep, startPodium, waitUp, copyApp };
