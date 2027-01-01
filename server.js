#!/usr/bin/env node
'use strict';
// Podium — local server. No dependencies: needs Node.js 18+.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { exec, execFile, execFileSync, spawn } = require('child_process');

// Files' folder check runs in a background thread that loads this same file (see runSearchScan): that copy only scans.
const WT = require('worker_threads'), SEARCH_THREAD = !WT.isMainThread && !!(WT.workerData && WT.workerData.podiumSearch);
const PORT = Number(process.env.PORT) || 4317;
const HOST = '127.0.0.1';
const ORIGIN = `http://${HOST}:${PORT}`;
const ALLOWED_ORIGINS = [ORIGIN, `http://localhost:${PORT}`];
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
// PODIUM_DATA moves the data folder (the tests use a throwaway one; an update's trial start uses an empty one).
const DATA = process.env.PODIUM_DATA ? path.resolve(process.env.PODIUM_DATA) : path.join(ROOT, 'data');
// A trial start of freshly downloaded code (see verifyStaged): answer requests, touch nothing outside DATA.
const SELFTEST = !!process.env.PODIUM_SELFTEST;
// Set when Podium runs inside its desktop app (electron/main.js). The app has its own window and Dock icon,
// so the browser launcher, the ~/Applications script app and the login item aren't used.
const DESKTOP = process.env.PODIUM_SHELL === 'electron';
const BACKUPS = path.join(DATA, 'backups');
const STATE_FILE = path.join(DATA, 'state.json');
const WS_DIR = path.join(DATA, 'ws');
const TOKEN_FILE = path.join(DATA, 'google-token.json');
// The installed app has no folder you can drop files into, so the credentials live in the data folder
// (Calendar → Set up → Choose the file). The old spot next to server.js still works for source installs.
const CRED_FILE = path.join(DATA, 'google-credentials.json');
const CRED_OLD = path.join(ROOT, 'google-credentials.json');
const REDIRECT = `${ORIGIN}/oauth/callback`;
const SCOPE = 'https://www.googleapis.com/auth/calendar';
const CAL = process.env.GOOGLE_API_BASE || 'https://www.googleapis.com/calendar/v3';
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';

if (typeof fetch !== 'function') {
  console.error('Podium needs Node.js 18 or newer. Download the LTS version from https://nodejs.org');
  process.exit(1);
}

fs.mkdirSync(BACKUPS, { recursive: true });

/* ---------------- crashes ---------------- */
// A bug in one feature shouldn't take the whole app down. Note what went wrong in data/crash.log and keep serving.
// If errors pile up (more than 5 in a minute), quit instead: the desktop app starts a fresh server (electron/main.js).
const CRASH_LOG = path.join(DATA, 'crash.log');
let crashTimes = [];
function noteCrash(kind, err) {
  const line = `${new Date().toISOString()} ${kind} (Podium ${(readJSONSync(path.join(ROOT, 'package.json')).version) || '?'}): ${(err && err.stack) || err}\n`;
  console.error(line.trim());
  try { const st = fs.statSync(CRASH_LOG); if (st.size > 1e6) fs.renameSync(CRASH_LOG, CRASH_LOG + '.old'); } catch { }
  try { fs.appendFileSync(CRASH_LOG, line, { mode: 0o600 }); } catch { }
}
// What the page's problem report is made from (public/errors.js): the events in crash.log and the desktop app's app.log,
// and the line Node prints when it runs out of memory (it has no time, so only from the last few starts). This only goes to Podium's own page, which takes private things out.
const CRASH_SEEN = path.join(DATA, 'crash-seen.json'); // up to when you've already been asked
function crashEvents() {
  const seen = readJSONSync(CRASH_SEEN);
  const tail = f => { let fd; try { fd = fs.openSync(f, 'r'); const n = fs.fstatSync(fd).size, b = Buffer.alloc(Math.min(n, 100000)); fs.readSync(fd, b, 0, b.length, n - b.length); return b.toString('utf8'); } catch { return ''; } finally { if (fd !== undefined) fs.closeSync(fd); } };
  const events = [CRASH_LOG, ...(DESKTOP ? [path.join(ROOT, '..', 'app.log')] : [])].flatMap(f => tail(f).split(/^(?=\d{4}-\d\d-\d\dT[\d:.]+Z )/m)
    .map(l => /^(\S+Z) ([\s\S]+)$/.exec(l)).filter(Boolean).map(m => ({ at: Date.parse(m[1]), text: m[2].trim().slice(0, 4000) }))).filter(e => e.at >= (seen.since || 0)).sort((a, b) => a.at - b.at).slice(-60);
  const starts = [{}]; // each start in server.log: its version and the line it died with
  if (DESKTOP) for (const l of tail(path.join(ROOT, '..', 'server.log')).split('\n')) { const m = /Podium ([\d.]+) is running → /.exec(l); if (m) starts.push({ v: m[1] }); else if (/^FATAL ERROR:/.test(l)) starts[starts.length - 1].fatal = l; }
  const fatal = (starts.slice(-3).filter(s => s.v === PKG.version && s.fatal).pop() || {}).fatal || '';
  const mb = f => { try { return Math.ceil(fs.statSync(f).size / 1e6); } catch { return 0; } };
  return { events, fatal, seen: { at: +seen.at || 0, titles: Array.isArray(seen.titles) ? seen.titles : [] },
    info: { version: PKG.version, os: `${process.platform} ${process.arch} ${os.release()}`, memory: Math.round(os.totalmem() / 2 ** 30), data: mb(STATE_FILE), index: mb(path.join(DATA, 'search-index-3.json')) } };
}
process.on('uncaughtException', err => {
  noteCrash('uncaught error', err);
  if (err && err.code === 'EADDRINUSE') return; // the port handler below deals with these
  crashTimes = crashTimes.filter(t => Date.now() - t < 60000); crashTimes.push(Date.now());
  if (crashTimes.length > 5) { noteCrash('quitting', 'too many errors in a minute'); process.exit(70); }
});
process.on('unhandledRejection', err => noteCrash('unhandled promise rejection', err));
// If something holds up the server (everything waits while it runs), note how long and what was being asked for,
// so a "stuck on Loading…" report can be traced in crash.log.
let lastReq = '', lagAt = Date.now();
// A watcher on its own thread: if the server is held up for 30 seconds or more (so it can't note anything itself),
// it writes down what it was doing, so the cause shows up in crash.log even if Podium has to be restarted.
const beat = new Float64Array(new SharedArrayBuffer(8)), reqBuf = new Uint8Array(new SharedArrayBuffer(200));
if (!SEARCH_THREAD) try {
  beat[0] = Date.now(); setInterval(() => { beat[0] = Date.now(); }, 1000).unref();
  const w = new WT.Worker(`const { workerData: d } = require('worker_threads'), fs = require('fs'); let noted = 0;
    setInterval(() => { const late = Date.now() - d.beat[0]; if (late < 30000) { noted = 0; return; } if (noted && Date.now() - noted < 60000) return; noted = Date.now();
      const req = Buffer.from(d.req).toString('utf8').replace(/\\0+$/, '');
      try { fs.appendFileSync(d.log, new Date().toISOString() + ' stuck: the app hasn’t answered for ' + Math.round(late / 1000) + 's (last request ' + (req || 'none') + ')\\n'); } catch { } }, 5000);`,
    { eval: true, workerData: { beat, req: reqBuf, log: CRASH_LOG } });
  w.unref(); w.on('error', () => { });
} catch { }
const noteReq = s => { lastReq = s; reqBuf.fill(0); Buffer.from(s.slice(0, 190)).copy(Buffer.from(reqBuf.buffer)); };
if (!SEARCH_THREAD) setInterval(() => { const d = Date.now() - lagAt - 1000; lagAt = Date.now(); if (d > 3000) noteCrash('busy', `the app couldn’t answer for ${(d / 1000).toFixed(1)}s (last request ${lastReq || 'none'}${typeof searchScan !== 'undefined' && searchScan.running ? ', Files was checking folders' : ''})`); }, 1000).unref();
// Logos: a free, volunteer-run card database. Search words go there; it uses no Claude.
const LOGOS = process.env.LOGOS_API || 'https://logos-debate.duckdns.org';
const logosCache = new Map(); // filled from data/logos-cache.json once DATA exists (see loadLogosCache)
const LOGOS_TTL_SEARCH = 24 * 3600e3, LOGOS_TTL_CARD = 30 * 24 * 3600e3; // a card never changes; a search can gain cards
let logosSaveT = null;
function loadLogosCache() {
  try { const o = JSON.parse(fs.readFileSync(path.join(DATA, 'logos-cache.json'), 'utf8')); const now = Date.now(); for (const [k, e] of Object.entries(o)) if (e && now - e.t < (k.includes('/card?') ? LOGOS_TTL_CARD : LOGOS_TTL_SEARCH)) logosCache.set(k, e); } catch { }
}
function saveLogosCache() {
  clearTimeout(logosSaveT);
  logosSaveT = setTimeout(() => { try { const f = path.join(DATA, 'logos-cache.json'); const json = JSON.stringify(Object.fromEntries([...logosCache].slice(-120))); if (json.length > 40e6) return; fs.writeFileSync(f + '.tmp', json); fs.renameSync(f + '.tmp', f); } catch { } }, 2000);
}
if (!SEARCH_THREAD) loadLogosCache();
const PKG = readJSONSync(path.join(ROOT, 'package.json'));
const REPO = ((PKG.repository && PKG.repository.url) || '').replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '');
function readJSONSync(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } }
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
// Reports cover the version that's running: crashes from before an update aren't offered again as new ones. Going back a
// version keeps the newer one's crashes, because they're why.
if (!SEARCH_THREAD) { const s = readJSONSync(CRASH_SEEN); if (!s.v || newer(PKG.version, s.v)) try { fs.writeFileSync(CRASH_SEEN, JSON.stringify({ ...s, v: PKG.version, since: Date.now() })); } catch { } }

/* ---------------- updates from GitHub ---------------- */
// How an update reaches you:
// 1. A new version on main only counts once its release exists (the vX.Y.Z tag the Desktop app workflow makes
//    after the tests and both installers pass). Until then the update check says you're up to date.
// 2. The code comes from that tag, not from main, so it is exactly what was tested.
// 3. The download is unpacked inside Podium's folder and started once on a spare port with an empty data folder
//    (a "trial start"). If it doesn't start and answer, nothing is changed.
// 4. Only then is each file or folder swapped in by renaming, and the old ones are kept in .previous/. If the swap
//    fails part way, the old ones are put back. Files the new version dropped are gone instead of lingering.
// 5. If the new version keeps crashing right after an update, the desktop app puts .previous/ back (electron/main.js).
const PKG_URL = process.env.UPDATE_PKG_URL || `https://raw.githubusercontent.com/${REPO}/main/package.json`;
const NOTES_URL = PKG_URL.replace(/package\.json$/, 'public/changelog.json');
let notesCache = null;
// {v} is the version. With UPDATE_ZIP_URL set (tests), that zip is used and there is no release check.
const ZIP_URL = process.env.UPDATE_ZIP_URL || `https://codeload.github.com/${REPO}/zip/refs/tags/v{v}`;
const RELEASED_URL = process.env.UPDATE_RELEASED_URL || (process.env.UPDATE_PKG_URL ? '' : `https://raw.githubusercontent.com/${REPO}/v{v}/package.json`);
const PREV_DIR = path.join(ROOT, '.previous'), STAGE_DIR = path.join(ROOT, '.update-staging');
const UPDATE_MARK = path.join(DATA, 'update-pending.json'); // read by electron/main.js to roll back a crashing update
const KEEP = new Set(['data', 'google-credentials.json', '.git', 'node_modules', '.previous', '.update-staging']);
const autoUpdateOn = () => { const st = readJSONSync(STATE_FILE); return !(st.settings && st.settings.autoUpdate === false); };
const released = new Map(); // version -> true once its tag is seen
async function isReleased(v) {
  if (!RELEASED_URL || released.get(v)) return true;
  try {
    const r = await fetch(RELEASED_URL.replace('{v}', v) + '?t=' + Date.now(), { signal: AbortSignal.timeout(6000), headers: { 'Cache-Control': 'no-cache' } });
    if (r.ok && (await r.json()).version === v) { released.set(v, true); return true; }
  } catch { }
  return false;
}
let pendingVersion = null; // on main but not released yet
async function latestVersion() {
  if (!REPO && !process.env.UPDATE_PKG_URL) return null;
  const r = await fetch(PKG_URL + '?t=' + Date.now(), { signal: AbortSignal.timeout(6000), headers: { 'Cache-Control': 'no-cache' } });
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  const v = (await r.json()).version;
  if (v && newer(v, PKG.version) && !(await isReleased(v))) { pendingVersion = v; return PKG.version; }
  pendingVersion = null;
  return v;
}
const freePort = () => new Promise((ok, bad) => { const t = http.createServer(); t.once('error', bad); t.listen(0, HOST, () => { const p = t.address().port; t.close(() => ok(p)); }); });
// Start the downloaded server.js once on a spare port with an empty data folder, and check that it answers.
async function verifyStaged(dir, v) {
  for (const f of ['server.js', 'package.json', 'public/index.html', 'public/app.js']) if (!fs.existsSync(path.join(dir, f))) throw new Error('The download is missing ' + f);
  execFileSync(process.execPath, ['--check', path.join(dir, 'server.js')], { stdio: 'ignore', timeout: 30000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  const port = await freePort(), data = fs.mkdtempSync(path.join(os.tmpdir(), 'podium-trial-'));
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(port), PODIUM_DATA: data, PODIUM_SELFTEST: '1', DD_NO_AUTOUPDATE: '1' };
  delete env.PODIUM_SHELL;
  const child = spawn(process.execPath, [path.join(dir, 'server.js')], { cwd: dir, env, stdio: 'ignore', windowsHide: true });
  let exited = null; child.on('exit', c => { exited = c; });
  try {
    for (let t0 = Date.now(); Date.now() - t0 < 30000;) {
      if (exited !== null) throw new Error('The new version quit on its trial start (' + exited + ')');
      try {
        const r = await fetch(`http://${HOST}:${port}/api/update-check?local=1`, { signal: AbortSignal.timeout(2000) });
        const j = await r.json();
        if (j.current !== v) throw new Error('The new version says it is ' + j.current);
        const page = await fetch(`http://${HOST}:${port}/`, { signal: AbortSignal.timeout(2000) });
        if (!page.ok) throw new Error('The new version’s page answered ' + page.status);
        return true;
      } catch (e) { if (/new version/.test(e.message)) throw e; }
      await new Promise(r => setTimeout(r, 250));
    }
    throw new Error('The new version didn’t start within 30 seconds');
  } finally {
    try { child.kill(); } catch { }
    try { fs.rmSync(data, { recursive: true, force: true }); } catch { }
  }
}
// On Windows a rename fails while anything (an antivirus scan, say) has a file open: wait a moment and try again.
function renameRetry(a, b) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(a, b); } catch (e) {
      if (i >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * (i + 1));
    }
  }
}
// Swap each top-level entry of dir into ROOT by renaming, keeping the old ones in .previous/. All or nothing.
function swapIn(dir, from, to) {
  fs.rmSync(PREV_DIR, { recursive: true, force: true }); fs.mkdirSync(PREV_DIR);
  const done = []; // [name, hadOld]. Inside a swapped folder (public/), files the new version dropped are gone too.
  try {
    for (const name of fs.readdirSync(dir)) {
      if (KEEP.has(name)) continue;
      const cur = path.join(ROOT, name), had = fs.existsSync(cur);
      if (had) renameRetry(cur, path.join(PREV_DIR, name));
      done.push([name, had]);
      renameRetry(path.join(dir, name), cur);
    }
  } catch (e) {
    // put everything back the way it was
    for (const [name, had] of done.reverse()) {
      try {
        fs.rmSync(path.join(ROOT, name), { recursive: true, force: true });
        if (had) renameRetry(path.join(PREV_DIR, name), path.join(ROOT, name));
      } catch { }
    }
    throw new Error('Couldn’t replace Podium’s files (' + e.message + '). Nothing was changed.');
  }
  fs.writeFileSync(path.join(PREV_DIR, 'VERSION'), String(from));
  try { fs.writeFileSync(UPDATE_MARK, JSON.stringify({ from, to, at: Date.now() })); } catch { }
}
let updating = false;
// Download the newest released code, try it, and swap it in. Your data/ folder and google-credentials.json are never touched.
async function applyUpdate() {
  const as = upd => e => { throw Object.assign(e, { upd }); }; // which step failed, for the message's code ('' = nothing went wrong)
  if (updating) throw Object.assign(new Error('Already updating'), { upd: '' });
  updating = true;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-desk-'));
  try {
    const want = await latestVersion().catch(as('UPD-1'));
    if (!want || !newer(want, PKG.version)) throw Object.assign(new Error(pendingVersion ? `Podium ${pendingVersion} is still being built. Try again in a few minutes.` : 'Already up to date'), { upd: '' });
    const r = await fetch(ZIP_URL.replace('{v}', want), { signal: AbortSignal.timeout(60000) }).catch(as('UPD-1'));
    if (!r.ok) throw Object.assign(new Error('Download failed (' + r.status + ')'), { upd: 'UPD-2' });
    const zip = path.join(tmp, 'dd.zip');
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer().catch(as('UPD-2'))));
    const out = path.join(tmp, 'x'); fs.mkdirSync(out);
    try {
      if (process.platform === 'win32') execFileSync('tar', ['-xf', zip, '-C', out]);
      else execFileSync('unzip', ['-q', zip, '-d', out]);
    } catch (e) { as('UPD-2')(e); }
    const dirs = fs.readdirSync(out).map(d => path.join(out, d)).filter(d => fs.statSync(d).isDirectory());
    const src = dirs.find(d => fs.existsSync(path.join(d, 'server.js')) && fs.existsSync(path.join(d, 'package.json')));
    if (!src) throw Object.assign(new Error('The download doesn’t look like Podium'), { upd: 'UPD-2' });
    const v = readJSONSync(path.join(src, 'package.json')).version;
    if (!v || !newer(v, PKG.version)) throw new Error('Already up to date');
    if (v !== want && !process.env.UPDATE_ZIP_URL) throw new Error(`The download is ${v}, not ${want}`);
    // unpack next to the running copy (same disk, so the swap is a rename), without the parts that stay
    fs.rmSync(STAGE_DIR, { recursive: true, force: true });
    fs.cpSync(src, STAGE_DIR, { recursive: true, filter: f => !KEEP.has(path.relative(src, f).split(path.sep)[0]) });
    for (const f of ['start.command', 'update.command']) try { fs.chmodSync(path.join(STAGE_DIR, f), 0o755); } catch { }
    await verifyStaged(STAGE_DIR, v).catch(as('UPD-3'));
    try { swapIn(STAGE_DIR, PKG.version, v); } catch (e) { as('UPD-4')(e); }
    if (process.platform === 'darwin' && hasMacApp() && !DESKTOP) try { installMacApp(); } catch { }
    return v;
  } finally {
    updating = false;
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { }
    try { fs.rmSync(STAGE_DIR, { recursive: true, force: true }); } catch { }
  }
}
// Put back the version kept in .previous/ (after an update that doesn't work). Returns the version restored.
function rollBack() {
  const v = fs.readFileSync(path.join(PREV_DIR, 'VERSION'), 'utf8').trim();
  for (const name of fs.readdirSync(PREV_DIR)) {
    if (name === 'VERSION') continue;
    fs.rmSync(path.join(ROOT, name), { recursive: true, force: true });
    renameRetry(path.join(PREV_DIR, name), path.join(ROOT, name));
  }
  fs.rmSync(PREV_DIR, { recursive: true, force: true });
  try { fs.rmSync(UPDATE_MARK, { force: true }); } catch { }
  return v;
}
// Start a fresh copy of the server (running the new code) and quit this one.
function relaunch(open) {
  try { fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); } catch { }
  const log = fs.openSync(path.join(DATA, 'server.log'), 'a');
  let going = false;
  const go = () => {
    if (going) return; going = true;
    stateMem.chain.finally(() => { // saves on their way finish first
      spawn(process.execPath, [path.join(ROOT, 'server.js'), '--restarted', ...(open ? ['--open'] : [])], { cwd: ROOT, detached: true, stdio: ['ignore', log, log] }).unref();
      process.exit(0);
    });
  };
  if (server.listening) { server.close(go); server.closeAllConnections && server.closeAllConnections(); setTimeout(go, 3000); } else go();
}

/* ---------------- the Mac app (no Terminal needed) ---------------- */
const MAC_APP = path.join(os.homedir(), 'Applications', 'Podium.app');
const OLD_MAC_APP = path.join(os.homedir(), 'Applications', 'Debate Desk.app'); // the app's name before 1.6.0
const hasMacApp = () => fs.existsSync(MAC_APP) || fs.existsSync(OLD_MAC_APP);
function icns(png) {
  // A .icns file holding one 512px PNG ('ic09'); macOS scales it for the Dock and Finder.
  const entry = Buffer.alloc(8); entry.write('ic09', 0, 'ascii'); entry.writeUInt32BE(png.length + 8, 4);
  const head = Buffer.alloc(8); head.write('icns', 0, 'ascii'); head.writeUInt32BE(png.length + 16, 4);
  return Buffer.concat([head, entry, png]);
}
const shq = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
function installMacApp() {
  const c = path.join(MAC_APP, 'Contents');
  fs.mkdirSync(path.join(c, 'MacOS'), { recursive: true }); fs.mkdirSync(path.join(c, 'Resources'), { recursive: true });
  fs.writeFileSync(path.join(c, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Podium</string>
<key>CFBundleDisplayName</key><string>Podium</string>
<key>CFBundleIdentifier</key><string>local.debatedesk.launcher</string>
<key>CFBundleExecutable</key><string>Podium</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>${PKG.version}</string>
<key>CFBundleShortVersionString</key><string>${PKG.version}</string>
<key>LSUIElement</key><true/>
</dict></plist>
`);
  fs.writeFileSync(path.join(c, 'Resources', 'icon.icns'), icns(fs.readFileSync(path.join(PUB, 'icon-512.png'))));
  const exe = path.join(c, 'MacOS', 'Podium');
  fs.writeFileSync(exe, `#!/bin/bash
# Starts Podium in the background (no Terminal window) and opens it.
DIR=${shq(ROOT)}
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$PATH"
NODE="$(command -v node)"
[ -z "$NODE" ] && NODE="$(ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1)"
if [ -z "$NODE" ]; then
  osascript -e 'display alert "Podium needs Node.js" message "Install the LTS version from nodejs.org, then open Podium again."' >/dev/null
  open "https://nodejs.org"; exit 1
fi
if [ ! -f "$DIR/server.js" ]; then
  osascript -e 'display alert "Podium cannot find its folder" message "The debate-desk folder was moved or deleted. Double-click start.command in its new place once to fix this app."' >/dev/null
  exit 1
fi
mkdir -p "$DIR/data"
LOG="$DIR/data/server.log"
[ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 1000000 ] && : > "$LOG"
OPEN="--open"; [ "$1" = "--background" ] && OPEN=""
cd "$DIR" && nohup "$NODE" server.js $OPEN >> "$LOG" 2>&1 &
`);
  fs.chmodSync(exe, 0o755);
  try { execFileSync('touch', [MAC_APP]); } catch { }
  // Replace the launcher from before the rename, so only Podium.app is left.
  if (fs.existsSync(OLD_MAC_APP)) try { fs.rmSync(OLD_MAC_APP, { recursive: true, force: true }); } catch { }
}
// Pins Podium.app to the Dock, unless it is already there. Returns true if it added it.
const DOCK_MARK = path.join(DATA, '.dock-added');
function addToDock(app = MAC_APP) {
  const url = require('url').pathToFileURL(app).href + '/';
  let cur = '';
  try { cur = execFileSync('defaults', ['read', 'com.apple.dock', 'persistent-apps'], { encoding: 'utf8' }); } catch { }
  let added = false;
  if (!cur.includes(url) && !cur.includes(app)) {
    execFileSync('defaults', ['write', 'com.apple.dock', 'persistent-apps', '-array-add',
      `<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>${xmlEsc(url)}</string><key>_CFURLStringType</key><integer>15</integer></dict></dict></dict>`]);
    try { execFileSync('killall', ['Dock']); } catch { } // the Dock restarts and shows the new icon
    added = true;
  }
  if (app === MAC_APP) try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(DOCK_MARK, new Date().toISOString()); } catch { }
  return added;
}
// When Podium is installed from Chrome or Edge ("Install as app"), the browser makes its own Podium.app
// with Podium's icon. Its window shows in the Dock as Podium, and opening it again brings that window back.
function macShim() {
  for (const d of ['Chrome Apps.localized', 'Chrome Apps', 'Edge Apps.localized', 'Edge Apps']) {
    const p = path.join(os.homedir(), 'Applications', d, 'Podium.app');
    if (fs.existsSync(p)) return p;
  }
  return null;
}
// Starts Podium quietly when you log in, so the installed app always has something to open.
const LOGIN_AGENT = path.join(os.homedir(), 'Library', 'LaunchAgents', 'local.podium.server.plist');
function installLoginItem() {
  const exe = path.join(MAC_APP, 'Contents', 'MacOS', 'Podium');
  if (!fs.existsSync(exe)) installMacApp();
  fs.mkdirSync(path.dirname(LOGIN_AGENT), { recursive: true });
  fs.writeFileSync(LOGIN_AGENT, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>local.podium.server</string>
<key>ProgramArguments</key><array><string>${xmlEsc(exe)}</string><string>--background</string></array>
<key>RunAtLoad</key><true/>
<key>AbandonProcessGroup</key><true/>
</dict></plist>
`);
}

/* ---------------- flows: Excel files + Dropbox folder ---------------- */
// Dropbox's desktop app keeps a normal folder on your computer in sync, so saving
// into that folder is saving to Dropbox. No Dropbox sign-in is needed here.
function dropboxDirs() {
  const home = os.homedir(), out = [];
  if (process.env.DROPBOX_DIR) out.push(process.env.DROPBOX_DIR);
  const infos = [path.join(home, '.dropbox', 'info.json')];
  if (process.env.LOCALAPPDATA) infos.push(path.join(process.env.LOCALAPPDATA, 'Dropbox', 'info.json'));
  if (process.env.APPDATA) infos.push(path.join(process.env.APPDATA, 'Dropbox', 'info.json'));
  for (const f of infos) { const j = readJSONSync(f); for (const k of ['personal', 'business']) if (j[k] && j[k].path) out.push(j[k].path); }
  const cs = path.join(home, 'Library', 'CloudStorage');
  try { for (const d of fs.readdirSync(cs)) if (/^Dropbox/i.test(d)) out.push(path.join(cs, d)); } catch { }
  out.push(path.join(home, 'Dropbox'));
  return [...new Set(out)].filter(d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
}
function flowFolder() {
  const st = readJSONSync(STATE_FILE), custom = st.settings && st.settings.flowFolder;
  if (custom) return { dir: custom, base: custom, custom: true, ok: (() => { try { return fs.statSync(custom).isDirectory(); } catch { return false; } })() };
  const dir = path.join(PODIUM_HOME(), 'Flows'); // Documents/Podium/Flows
  return { dir, base: PODIUM_HOME(), custom: false, ok: true };
}

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipFiles(files) {
  const zlib = require('zlib'), locals = [], centrals = []; let off = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content, 'utf8'), comp = zlib.deflateRawSync(data), nm = Buffer.from(name, 'utf8'), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(0, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(0, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, comp); centrals.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const xmlEsc = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
// flow = { name, sheets: [{ name, cols: ['1AC', ...], rows: [[{ t, drop, ext }, ...], ...] }] }
function flowXlsx(flow) {
  const sheets = (Array.isArray(flow.sheets) ? flow.sheets : []).slice(0, 60);
  if (!sheets.length) throw Object.assign(new Error('This round has no sheets'), { status: 400 });
  const used = new Set();
  const names = sheets.map((sh, i) => {
    let n = String(sh.name || 'Sheet ' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Sheet ' + (i + 1);
    let k = 2; while (used.has(n.toLowerCase())) n = n.slice(0, 27) + ' (' + k++ + ')';
    used.add(n.toLowerCase()); return n;
  });
  const sheetXml = sh => {
    const cols = (sh.cols || []).slice(0, 20), rows = (sh.rows || []).slice(0, 2000);
    const cell = (r, c, v, st) => `<c r="${colName(c)}${r}" t="inlineStr" s="${st}"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    let out = `<row r="1">${cols.map((n, c) => cell(1, c, n, 1)).join('')}</row>`;
    rows.forEach((row, i) => {
      const cs = (row || []).slice(0, cols.length).map((x, c) => x && x.t ? cell(i + 2, c, (x.star ? '★ ' : '') + (x.drop ? '[DROPPED] ' : '') + (x.ext ? '[EXTENDED] ' : '') + x.t, x.drop ? 2 : x.star ? 4 : x.ext ? 3 : 0) : '').join('');
      if (cs) out += `<row r="${i + 2}">${cs}</row>`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${Math.max(1, cols.length)}" width="36" customWidth="1"/></cols><sheetData>${out}</sheetData></worksheet>`;
  };
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE4E2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF3CC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="medium"><color rgb="FF000000"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((sh, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh)]),
  ];
  return zipFiles(files);
}
const safeFileName = n => (String(n || 'Flow').replace(/[\\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120) || 'Flow') + '.xlsx';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const readJSON = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };
// Your data folder (state, Google sign-in token, logs) is readable by your account only, not other people on this computer.
function lockDown() {
  if (process.platform === 'win32') return;
  try { fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); fs.chmodSync(DATA, 0o700); } catch { }
  try { for (const n of fs.readdirSync(DATA)) { const f = path.join(DATA, n); try { if (fs.lstatSync(f).isFile()) fs.chmodSync(f, 0o600); } catch { } } } catch { }
  try { if (fs.existsSync(CRED_OLD)) fs.chmodSync(CRED_OLD, 0o600); } catch { }
}
// Write to a temporary file, flush it to the disk, then rename it over the old one: a crash or a power cut
// mid-save leaves either the old file or the new one, never half of one.
let tmpN = 0;
function writeJSON(f, v) {
  const tmp = `${f}.${process.pid}.${++tmpN}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600); // only you can read your data and sign-in tokens
  try { fs.writeSync(fd, JSON.stringify(v, null, 2)); try { fs.fsyncSync(fd); } catch { } } finally { fs.closeSync(fd); }
  try { fs.renameSync(tmp, f); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { } throw e; }
}
const wsRevs = new Map(); // each team workspace file's revision, once read
// Run jobs with the same key one after another (two saves of one file mustn't interleave).
const locks = new Map();
function oneAtATime(key, fn) {
  const run = (locks.get(key) || Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => { }); locks.set(key, tail);
  tail.then(() => { if (locks.get(key) === tail) locks.delete(key); });
  return run;
}
// The same, without holding up other requests while the disk works.
async function writeFileAtomic(f, str) {
  const tmp = `${f}.${process.pid}.${++tmpN}.tmp`;
  const fh = await fs.promises.open(tmp, 'w', 0o600);
  try { await fh.writeFile(str); try { await fh.sync(); } catch { } } finally { await fh.close(); }
  try { await fs.promises.rename(tmp, f); } catch (e) { fs.promises.rm(tmp, { force: true }).catch(() => { }); throw e; }
}

// Other websites may not show Podium inside a frame (click-tricking), guess file types, or see where links came from.
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
};
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SEC_HEADERS, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((ok, bad) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > 25e6) { bad(Object.assign(new Error('Body too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { bad(Object.assign(e, { status: 400 })); } });
    req.on('error', bad);
  });
}

/* ---------------- state ---------------- */
// Your saved state. If state.json can't be read (cut short by a disk problem, say), use the last good copy
// instead of starting empty, because an empty start would then be saved over everything.
const STATE_GOOD = STATE_FILE + '.bak'; // the copy before the last save
function loadState() {
  if (stateMem.data) return stateMem.data;
  if (!fs.existsSync(STATE_FILE)) return {};
  const tries = [STATE_FILE, STATE_GOOD];
  try { tries.push(...fs.readdirSync(BACKUPS).filter(f => /^state-.*\.json$/.test(f)).sort().reverse().map(f => path.join(BACKUPS, f))); } catch { }
  for (const f of tries) {
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        if (f !== STATE_FILE) {
          noteCrash('state.json unreadable', 'using ' + path.basename(f) + ' instead');
          try { fs.copyFileSync(STATE_FILE, STATE_FILE + '.broken-' + Date.now()); } catch { }
        }
        return (stateMem.data = v);
      }
    } catch { }
  }
  return {};
}
// The newest saved data, kept in memory: its settings (read often) and its revision number. Each save names the
// revision it started from; a save from a window that hasn't seen the newest one is refused (see /api/state), so two
// windows can't overwrite each other.
// The newest data itself is kept in memory too, so reading it doesn't mean reading the file again, and saves go to
// disk one after another, off the main path: a big state.json no longer stops other requests while it's written.
const stateMem = { settings: undefined, rev: undefined, data: undefined, chain: Promise.resolve(), latest: '', whole: null };
function stateRev() { if (stateMem.rev === undefined) { const r = readJSONSync(STATE_FILE)._rev; stateMem.rev = Number.isFinite(r) ? r : 0; } return stateMem.rev; }
const stateSettings = () => stateMem.settings !== undefined ? stateMem.settings : (stateMem.settings = loadState().settings || {});
function saveState(state) {
  state._rev = stateRev() + 1; stateMem.rev = state._rev; stateMem.settings = state.settings || {}; stateMem.data = state;
  const json = stateMem.latest = JSON.stringify(state, null, 2);
  const job = stateMem.chain.then(() => writeState(json));
  stateMem.chain = job.catch(e => noteCrash('state save failed', e && e.message));
  return job;
}
async function writeState(json) {
  if (json !== stateMem.latest) return; // a newer save is queued behind this one and holds everything this one had
  // keep the old copy only if it was whole: checked once, then known, because every write after is ours and atomic
  if (stateMem.whole === null) { try { JSON.parse(await fs.promises.readFile(STATE_FILE, 'utf8')); stateMem.whole = true; } catch { stateMem.whole = false; } }
  if (stateMem.whole) await fs.promises.copyFile(STATE_FILE, STATE_GOOD).catch(() => { });
  // Once a day, the data as it was before today's first change is kept in data/backups (the last 30 days).
  backupState('daily');
  await writeFileAtomic(STATE_FILE, json);
  stateMem.whole = true;
  backupState('daily'); // the very first save of a new install has nothing before it: keep that one
}
/* ---------------- backups: one a day, kept 30 days; restore any of them in one click ---------------- */
const BACKUP_RE = /^state-(\d{4}-\d{2}-\d{2})(?:-(manual|before-restore)-(\d+))?\.json$/;
function backupState(kind) {
  try {
    if (!fs.existsSync(STATE_FILE)) return null;
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const name = kind === 'daily' ? `state-${day}.json` : `state-${day}-${kind}-${Date.now()}.json`, b = path.join(BACKUPS, name);
    if (kind === 'daily' && fs.existsSync(b)) return null;
    fs.copyFileSync(STATE_FILE, b);
    pruneBackups();
    return name;
  } catch { return null; }
}
function pruneBackups() {
  const all = fs.readdirSync(BACKUPS).filter(f => BACKUP_RE.test(f));
  const daily = all.filter(f => !BACKUP_RE.exec(f)[2]).sort(), extra = all.filter(f => BACKUP_RE.exec(f)[2]).sort();
  daily.slice(0, Math.max(0, daily.length - 30)).forEach(f => { try { fs.unlinkSync(path.join(BACKUPS, f)); } catch { } });
  extra.slice(0, Math.max(0, extra.length - 10)).forEach(f => { try { fs.unlinkSync(path.join(BACKUPS, f)); } catch { } });
}
// What a backup holds, counted, so you can tell them apart before you restore one.
function backupSummary(o) {
  const n = k => Array.isArray(o && o[k]) ? o[k].length : 0;
  return { tasks: n('tasks'), flows: n('flows'), tourns: n('tourns'), rfds: n('rfds'), notes: n('notes'), prefSheets: n('prefSheets'), cutDocs: n('cutDocs') };
}
function listBackups() {
  return fs.readdirSync(BACKUPS).filter(f => BACKUP_RE.test(f)).map(f => {
    const m = BACKUP_RE.exec(f), st = fs.statSync(path.join(BACKUPS, f));
    let sum = null; try { sum = backupSummary(JSON.parse(fs.readFileSync(path.join(BACKUPS, f), 'utf8'))); } catch { }
    return { name: f, day: m[1], kind: m[2] || 'daily', at: m[3] ? +m[3] : st.mtimeMs, size: st.size, sum };
  }).sort((a, b) => b.at - a.at);
}
async function restoreBackup(name) {
  if (!BACKUP_RE.test(String(name || ''))) return { error: 'Not a backup' };
  const f = path.join(BACKUPS, name);
  let data; try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return { error: 'That backup can’t be read' }; }
  await stateMem.chain; // saves already on their way go first, so the restore isn't written over
  const before = backupState('before-restore'); // so a restore can be undone
  await saveState(data);
  return { ok: true, before };
}

/* ---------------- google ---------------- */
function creds() {
  if (process.env.GOOGLE_CLIENT_ID) return { client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET || '' };
  const j = readJSON(CRED_FILE, null) || readJSON(CRED_OLD, null);
  if (!j) return null;
  const c = j.installed || j.web || j;
  return c && c.client_id ? c : null;
}

const oauthStates = new Set();

async function tokenRequest(params) {
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || 'Token request failed'), { status: r.status, code: j.error });
  return j;
}

async function accessToken() {
  const t = readJSON(TOKEN_FILE, null);
  if (!t) throw Object.assign(new Error('Google Calendar is not connected'), { status: 401 });
  if (t.access_token && t.expiry > Date.now() + 60_000) return t.access_token;
  const c = creds();
  if (!c) throw Object.assign(new Error('Missing google-credentials.json'), { status: 401 });
  try {
    const j = await tokenRequest({ client_id: c.client_id, client_secret: c.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' });
    t.access_token = j.access_token;
    t.expiry = Date.now() + j.expires_in * 1000;
    writeJSON(TOKEN_FILE, t);
    return t.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant') { fs.rmSync(TOKEN_FILE, { force: true }); e.status = 401; e.message = 'Google access expired — reconnect'; }
    throw e;
  }
}

async function gapi(method, url, body) {
  const tok = await accessToken();
  const r = await fetch(url.startsWith('http') ? url : CAL + url, {
    method,
    headers: { Authorization: 'Bearer ' + tok, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || 'Google error ' + r.status), { status: r.status });
  return j;
}

async function listEvents(timeMin, timeMax) {
  const cals = (await gapi('GET', '/users/me/calendarList?maxResults=250')).items || [];
  const events = [];
  await Promise.all(cals.map(async c => {
    let pageToken = '';
    do {
      const q = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' });
      if (pageToken) q.set('pageToken', pageToken);
      let j;
      try { j = await gapi('GET', `/calendars/${encodeURIComponent(c.id)}/events?${q}`); } catch { return; }
      for (const ev of j.items || []) {
        if (ev.status === 'cancelled' || !ev.start) continue;
        events.push({
          id: ev.id, calendarId: c.id, calendar: c.summaryOverride || c.summary,
          title: ev.summary || '(no title)',
          start: ev.start.dateTime || ev.start.date, end: (ev.end && (ev.end.dateTime || ev.end.date)) || ev.start.dateTime || ev.start.date,
          allDay: !!ev.start.date, link: ev.htmlLink, location: ev.location || '', updated: ev.updated,
          taskId: (ev.extendedProperties && ev.extendedProperties.private && ev.extendedProperties.private.ddTaskId) || null,
        });
      }
      pageToken = j.nextPageToken;
    } while (pageToken);
  }));
  return {
    calendars: cals.map(c => ({ id: c.id, name: c.summaryOverride || c.summary, primary: !!c.primary, writable: ['owner', 'writer'].includes(c.accessRole) })),
    events,
  };
}

async function upsert({ calendarId = 'primary', eventId, resource }) {
  const cal = encodeURIComponent(calendarId);
  const out = j => ({ id: j.id, updated: j.updated, calendarId });
  if (eventId) {
    try { return out(await gapi('PATCH', `/calendars/${cal}/events/${encodeURIComponent(eventId)}`, { ...resource, status: 'confirmed' })); }
    catch (e) { if (![404, 410].includes(e.status)) throw e; }
  }
  const clean = o => o && Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));
  return out(await gapi('POST', `/calendars/${cal}/events`, { ...resource, start: clean(resource.start), end: clean(resource.end) }));
}

/* ---------------- routes ---------------- */
async function handleApi(req, res, u) {
  const p = u.pathname;
  const m = req.method;

  if (m !== 'GET') {
    // Only Podium's own page may change anything: refuse other sites, even when the browser leaves out Origin.
    const o = req.headers.origin, site = req.headers['sec-fetch-site'];
    if (o && !ALLOWED_ORIGINS.includes(o)) return send(res, 403, { error: 'Bad origin' });
    if (site && site !== 'same-origin' && site !== 'none') return send(res, 403, { error: 'Bad origin' });
  }

  if (p === '/api/engine/usage' && m === 'GET') return send(res, 200, readJSON(USAGE_FILE, {}));
  if (p === '/api/engine/status' && m === 'GET') return send(res, 200, await engineStatus({ settings: stateSettings() }));
  if (p === '/api/engine/send' && m === 'POST') return engineSend(req, res);
  if (p === '/api/engine/setup' && m === 'POST') { const { step } = await readBody(req); try { return send(res, 200, engineSetup(String(step || ''))); } catch (e) { return send(res, 200, { error: e.message }); } }
  if (p === '/api/engine/stop' && m === 'POST') {
    const { runId } = await readBody(req); const c = engineRuns.get(String(runId || ''));
    if (c) c.kill('SIGTERM'); return send(res, 200, { ok: !!c });
  }
  if (p === '/api/engine/upload' && m === 'POST') {
    const { name, data } = await readBody(req);
    const st = readJSON(STATE_FILE, {}), dir = engineDir(((st.settings || {}).engineDir) || '');
    const safe = path.basename(String(name || 'file')).replace(/[^\w .()\-]+/g, '_').slice(0, 120) || 'file';
    const f = path.join(dir, 'uploads', safe);
    fs.writeFileSync(f, Buffer.from(String(data || ''), 'base64'));
    return send(res, 200, { ok: true, path: f, rel: path.join('uploads', safe) });
  }
  if (p === '/api/map/autofill' && m === 'POST') return mapAutofill(req, res);
  if (p === '/api/search/status' && m === 'GET') return send(res, 200, searchStats());
  if (p === '/api/search/scan' && m === 'POST') { runSearchScan(); return send(res, 200, { ok: true }); }
  if (p === '/api/search' && m === 'GET') return send(res, 200, runSearch(u.searchParams.get('q'), u.searchParams.get('pos') || '', u.searchParams.get('kind') || 'all', u.searchParams.get('folder') || ''));
  if (p === '/api/search/library' && m === 'GET') return send(res, 200, cardLibrary(Object.fromEntries(u.searchParams)));
  if (p === '/api/search/card' && m === 'GET') { const c = await openCard(u.searchParams.get('file') || '', +u.searchParams.get('ci')); return c ? send(res, 200, c) : send(res, 404, { error: 'That card isn’t in the index any more. Rescan.' }); }
  if (p === '/api/search/open' && m === 'POST') {
    const { file, reveal } = await readBody(req), f = String(file || '');
    // Only documents the search found (never a program), and no shell in between, so odd file names can't run anything.
    if (!inSearchFolders(f) || !loadSearchIdx().files[f] || !fs.existsSync(f)) return send(res, 400, { error: 'That file isn’t in your search folders' });
    if (process.platform === 'darwin') execFile('open', reveal ? ['-R', f] : [f]);
    else if (process.platform === 'win32') execFile('explorer', reveal ? ['/select,', f] : [f]);
    else execFile('xdg-open', [reveal ? path.dirname(f) : f]);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/search/pick' && m === 'POST') return send(res, 200, { path: await pickFolder() });
  if (p === '/api/search/suggest' && m === 'GET') {
    const sug = [...dropboxDirs(), homeP('Documents'), homeP('Desktop'), homeP('Downloads')].filter(d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
    return send(res, 200, { folders: sug });
  }
  if (p === '/api/engine/open' && m === 'POST') {
    const { file, reveal } = await readBody(req);
    const st = readJSON(STATE_FILE, {}), dir = engineDir(((st.settings || {}).engineDir) || '');
    const f = file ? path.resolve(dir, String(file)) : dir;
    if (f !== dir && !insideDir(dir, f)) return send(res, 400, { error: 'Not in the engine folder' });
    if (!fs.existsSync(f)) return send(res, 404, { error: 'File not found' });
    if (process.platform === 'darwin') execFile('open', reveal && f !== dir ? ['-R', f] : [f]);
    else if (process.platform === 'win32') execFile('explorer', reveal && f !== dir ? ['/select,', f] : [f]);
    else execFile('xdg-open', [reveal ? path.dirname(f) : f]);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/prefs/import' && m === 'POST') { const b = await readBody(req); return send(res, 200, await prefsImport(b)); }
  if (p === '/api/tabroom/rounds' && m === 'POST') { const b = await readBody(req); return send(res, 200, await tabRounds(b.link)); }
  if (p === '/api/tabroom/round' && m === 'POST') { const b = await readBody(req); return send(res, 200, await tabRound(b.tourn, b.round)); }
  if (p === '/api/tabroom/results' && m === 'POST') { const b = await readBody(req); return send(res, 200, await tabResults(b.tourn, b.round)); }
  if (p === '/api/tabroom/events' && m === 'POST') { const b = await readBody(req); return send(res, 200, await tabEvents(b.link)); }
  if (p === '/api/tabroom/entries' && m === 'POST') { const b = await readBody(req); return send(res, 200, await tabEntries(b.tourn, b.event)); }
  if (p === '/api/tabroom/paradigm' && m === 'GET') return send(res, 200, await tabParadigm(u.searchParams.get('first'), u.searchParams.get('last'), u.searchParams.get('url')));
  if (p === '/api/tabroom/upcoming' && m === 'GET') return send(res, 200, await tabUpcoming(u.searchParams.get('state'), u.searchParams.get('circuit')));
  if (p === '/api/tabroom/status' && m === 'GET') return send(res, 200, tabStatus());
  if (p === '/api/tabroom/signin' && m === 'POST') { const b = await readBody(req); return send(res, 200, await tabSignIn(b.user, b.pass)); }
  if (p === '/api/tabroom/signout' && m === 'POST') return send(res, 200, tabSignOut());
  if (p.startsWith('/api/rec/')) return recApi(req, res, u, p, m);
  if (p.startsWith('/api/stt/')) return sttApi(req, res, p, m);
  if (p === '/api/drill/doc' && m === 'POST') { const b = await readBody(req); try { return send(res, 200, await drillDoc(b.name, b.data)); } catch { return send(res, 200, { error: 'Couldn’t read that file.' }); } }
  if (p === '/api/cut/files' && m === 'GET') return send(res, 200, cutFiles());
  if (p === '/api/cut/fetch' && m === 'POST') { const b = await readBody(req); return send(res, 200, await cutFetch(b.url)); }
  if (p === '/api/cut/file' && m === 'POST') { const b = await readBody(req); try { return send(res, 200, await cutFile(b.name, b.data)); } catch { return send(res, 200, { error: 'Couldn’t read that file.' }); } }
  if (p === '/api/notes/import' && m === 'POST') { const b = await readBody(req); return send(res, 200, await notesImport(b)); }
  if (p === '/api/notes/docx' && m === 'POST') { const b = await readBody(req); return send(res, 200, notesDocx(b), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); }
  if (p === '/api/cut/docx' && m === 'POST') { const b = await readBody(req); return send(res, 200, cutDocx(b), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); }
  if (p === '/api/rfds/docx' && m === 'POST') { const b = await readBody(req); return send(res, 200, rfdDocx(b), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); }
  if (p === '/api/cut/save' && m === 'POST') { const b = await readBody(req); try { return send(res, 200, cutSave(b)); } catch (e) { return send(res, 200, { error: 'Couldn’t save: ' + (e.code === 'EEXIST' ? 'that file already exists.' : e.code === 'EBUSY' || e.code === 'EPERM' ? 'the file is open or locked.' : e.message) }); } }
  if (p === '/api/cut/cardmirror' && m === 'POST') { const b = await readBody(req); return send(res, 200, await cardToCM(b.card || {})); }

  if (p === '/api/cardmirror/speech' && m === 'POST') {
    const b = await readBody(req);
    const ROLES = ['block', 'hat', 'pocket', 'tag', 'analytic'];
    const items = (Array.isArray(b && b.items) ? b.items : []).slice(0, 300)
      .map(i => ({ role: ROLES.includes(i && i.role) ? i.role : 'analytic', text: String((i && i.text) || '').replace(/\s+/g, ' ').trim().slice(0, 4000) }))
      .filter(i => i.text);
    if (!items.length) return send(res, 200, { ok: false, error: 'empty' });
    return send(res, 200, await sendToSpeechDoc(items));
  }

  // tests only (trial starts and the test suite): an error outside any request, which must be noted, not fatal
  if (SELFTEST && p === '/api/selftest/throw' && m === 'POST') { setTimeout(() => { throw new Error('selftest: an error outside a request'); }); return send(res, 200, { ok: true }); }
  // A team workspace (workspaces.js) keeps its own data in data/ws/<id>.json; your settings stay in state.json for all of them.
  const wsId = p === '/api/state' ? u.searchParams.get('ws') || '' : '';
  if (wsId) {
    if (!/^[a-z0-9]{6,40}$/.test(wsId)) return send(res, 400, { error: 'Bad workspace' });
    const f = path.join(WS_DIR, wsId + '.json');
    if (m === 'GET') { const st = readJSON(f, {}) || {}; st.settings = stateSettings(); st._rev = st._rev || 0; return send(res, 200, st); }
    if (m === 'DELETE') { try { fs.unlinkSync(f); } catch { } wsRevs.delete(wsId); return send(res, 200, { ok: true }); }
    let b = await readBody(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { error: 'Not a saved state' });
    return oneAtATime('ws:' + wsId, async () => {
    const cur = () => readJSON(f, {}) || {}, rev = wsRevs.has(wsId) ? wsRevs.get(wsId) : (cur()._rev || 0);
    if (u.searchParams.has('patch')) { delete b._rev; b = Object.assign(cur(), b); } // a closing window's last changes, part by part
    else if (Number.isFinite(b._rev) && b._rev !== rev && !u.searchParams.has('force')) { const c = cur(); c.settings = stateSettings(); c._rev = rev; return send(res, 409, { error: 'conflict', rev, state: c }); }
    if (b.settings && JSON.stringify(stateSettings()) !== JSON.stringify(b.settings)) { const st = loadState(); st.settings = b.settings; await saveState(st); }
    delete b.settings; b._rev = rev + 1;
    await fs.promises.mkdir(WS_DIR, { recursive: true }); await fs.promises.copyFile(f, f + '.bak').catch(() => { });
    await writeFileAtomic(f, JSON.stringify(b)); wsRevs.set(wsId, b._rev); return send(res, 200, { ok: true, rev: b._rev });
    });
  }
  if (p === '/api/state' && m === 'GET') { const st = loadState(); st._rev = stateRev(); return send(res, 200, st); }
  if (p === '/api/state' && (m === 'PUT' || m === 'POST')) {
    const b = await readBody(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { error: 'Not a saved state' });
    // A window saving over a newer save from another window gets the newest data back to merge with, instead.
    // A closing window sends only the parts it changed, put over the newest data, never its whole (maybe old) copy.
    if (u.searchParams.has('patch')) { delete b._rev; const st = { ...loadState(), ...b }; await saveState(st); return send(res, 200, { ok: true, rev: st._rev }); }
    if (Number.isFinite(b._rev) && b._rev !== stateRev() && !u.searchParams.has('force')) { const st = loadState(); st._rev = stateRev(); return send(res, 409, { error: 'conflict', rev: stateRev(), state: st }); }
    await saveState(b); return send(res, 200, { ok: true, rev: b._rev });
  }
  if (p === '/api/backups' && m === 'GET') return send(res, 200, { dir: BACKUPS, items: listBackups() });
  if (p === '/api/backups/now' && m === 'POST') { const name = backupState('manual'); return send(res, 200, name ? { ok: true, name } : { error: 'Nothing to back up yet' }); }
  if (p === '/api/backups/restore' && m === 'POST') { const b = await readBody(req); return send(res, 200, await restoreBackup(b.name)); }
  if (p === '/api/backups/file' && m === 'GET') {
    const n = u.searchParams.get('name') || ''; if (!BACKUP_RE.test(n) || !fs.existsSync(path.join(BACKUPS, n))) return send(res, 404, { error: 'Not found' });
    return send(res, 200, fs.readFileSync(path.join(BACKUPS, n)), 'application/json', { 'Content-Disposition': `attachment; filename="Podium backup ${n.replace(/^state-|\.json$/g, '')}.json"` });
  }

  if (p === '/api/cards/search' || p === '/api/cards/card') {
    const search = p.endsWith('search');
    const q = (u.searchParams.get(search ? 'q' : 'id') || '').trim();
    if (!q || q.length > 300 || (!search && !/^[a-f0-9]{16,128}$/i.test(q))) return send(res, 400, { error: 'Bad request' });
    const cursor = Math.max(0, parseInt(u.searchParams.get('cursor') || '0', 10) || 0);
    const url = search ? `${LOGOS}/query?search=${encodeURIComponent(q)}&cursor=${cursor}` : `${LOGOS}/card?id=${q}`;
    const hit = logosCache.get(url);
    if (hit && Date.now() - hit.t < (search ? LOGOS_TTL_SEARCH : LOGOS_TTL_CARD)) return send(res, 200, hit.v);
    let r;
    try { r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Podium/' + PKG.version } }); }
    catch { return send(res, 502, { error: 'could not reach Logos' }); }
    if (!r.ok) return send(res, 502, { error: 'Logos answered ' + r.status });
    const v = await r.json().catch(() => null);
    if (!v) return send(res, 502, { error: 'unexpected reply from Logos' });
    while (logosCache.size >= 400) logosCache.delete(logosCache.keys().next().value); // drop the oldest
    logosCache.set(url, { t: Date.now(), v }); saveLogosCache();
    return send(res, 200, v);
  }
  if (p.startsWith('/api/caselist/')) { const r = await clRoute(p, m, u, req, res); if (r !== false) return r; }

  if (p === '/api/crash' && m === 'GET') return send(res, 200, crashEvents());
  if (p === '/api/crash' && m === 'POST') { const b = await readBody(req); noteCrash(b && b.kind === 'page error' ? 'page error' : 'page promise', String((b && b.text) || '').slice(0, 4000)); return send(res, 200, { ok: true }); }
  if (p === '/api/crash/seen' && m === 'POST') {
    const b = await readBody(req) || {};
    fs.writeFileSync(CRASH_SEEN, JSON.stringify({ ...readJSONSync(CRASH_SEEN), at: +b.at || 0, titles: (Array.isArray(b.titles) ? b.titles : []).slice(-100).map(t => String(t).slice(0, 200)) })); return send(res, 200, { ok: true });
  }

  if (p === '/api/update-check') {
    const out = { current: PKG.version, root: ROOT, latest: PKG.version, update: false, auto: autoUpdateOn(), platform: process.platform, macApp: process.platform === 'darwin' && (DESKTOP || hasMacApp()), pwa: process.platform === 'darwin' && !!macShim(), shell: DESKTOP ? 'electron' : 'browser' };
    if (u.searchParams.get('local')) return send(res, 200, out); // just "are you there, which version" (the desktop app's health check, trial starts)
    try { const v = await latestVersion(); if (v) { out.latest = v; out.update = newer(v, PKG.version); } if (pendingVersion) out.pending = pendingVersion; } catch (e) { out.error = e.message; }
    if (fs.existsSync(path.join(PREV_DIR, 'VERSION'))) try { out.previous = fs.readFileSync(path.join(PREV_DIR, 'VERSION'), 'utf8').trim(); } catch { }
    return send(res, 200, out);
  }

  if (p === '/api/update-notes' && m === 'GET') {
    // What's in the versions newer than this one, from the changelog on GitHub, for the "new version ready" banner.
    try {
      if (!notesCache || Date.now() - notesCache.t > 10 * 60 * 1000) {
        const r = await fetch(NOTES_URL + '?t=' + Date.now(), { signal: AbortSignal.timeout(6000), headers: { 'Cache-Control': 'no-cache' } });
        if (!r.ok) throw new Error('GitHub answered ' + r.status);
        notesCache = { t: Date.now(), list: await r.json() };
      }
      const list = (Array.isArray(notesCache.list) ? notesCache.list : []).filter(e => e && e.v && newer(e.v, PKG.version)).slice(0, 12);
      return send(res, 200, { current: PKG.version, notes: list });
    } catch (e) { return send(res, 200, { current: PKG.version, notes: [], error: e.message }); }
  }

  if (p === '/api/update' && m === 'POST') {
    let v;
    try { v = await applyUpdate(); } catch (e) { if (e.upd !== '') noteCrash('update failed', e.message); return send(res, 200, { ok: false, error: e.message, code: e.code === 'ENOSPC' ? 'UPD-5' : e.upd !== undefined ? e.upd : 'UPD-6' }); }
    send(res, 200, { ok: true, version: v });
    setTimeout(() => relaunch(false), 200);
    return;
  }

  // Go back to the version before the last update (kept in .previous/), then restart.
  if (p === '/api/rollback' && m === 'POST') {
    let v; try { v = rollBack(); } catch (e) { return send(res, 200, { ok: false, error: e.code === 'ENOENT' ? 'There’s no earlier version to go back to' : e.message }); }
    send(res, 200, { ok: true, version: v });
    setTimeout(() => relaunch(false), 200);
    return;
  }

  if (p === '/api/quit' && m === 'POST') {
    send(res, 200, { ok: true });
    stateMem.chain.finally(() => setTimeout(() => process.exit(0), 200)); // saves on their way finish first
    return;
  }

  if (p === '/api/mac-app' && m === 'POST') {
    if (DESKTOP) return send(res, 400, { error: 'You’re already using the Podium app' });
    if (process.platform !== 'darwin') return send(res, 400, { error: 'This is for Macs' });
    try { installMacApp(); } catch (e) { return send(res, 500, { error: e.message }); }
    let dock = false;
    try { addToDock(); dock = true; } catch { exec(`open -R ${shq(MAC_APP)}`); } // if the Dock can't be changed, show the app in Finder to drag instead
    return send(res, 200, { ok: true, path: MAC_APP, dock });
  }

  if (p === '/api/mac-app/pwa' && m === 'POST') {
    // Called right after "Install as app": pin the browser's Podium app to the Dock and start Podium at login.
    if (process.platform !== 'darwin' || DESKTOP) return send(res, 200, { ok: true });
    let shim = null;
    for (let i = 0; i < 30 && !(shim = macShim()); i++) await new Promise(r => setTimeout(r, 500));
    let dock = false;
    try { installLoginItem(); } catch { }
    if (shim) try { addToDock(shim); dock = true; } catch { }
    return send(res, 200, { ok: true, shim, dock });
  }

  if (p === '/api/flows/pick' && m === 'POST') { // Choose… for the flows folder: saved as settings.flowFolder by the page
    const d = await pickFolder('Choose a folder for your saved flows');
    return send(res, 200, d ? { dir: path.resolve(d) } : { cancelled: true });
  }
  if (p === '/api/flows/folder') {
    const f = flowFolder();
    return send(res, 200, { ...f, detected: dropboxDirs() });
  }

  if (p === '/api/flows/xlsx' && m === 'POST') {
    const flow = await readBody(req);
    return send(res, 200, flowXlsx(flow), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { 'Content-Disposition': `attachment; filename="${encodeURIComponent(safeFileName(flow.name))}"` });
  }

  if (p === '/api/flows/save' && m === 'POST') {
    const flow = await readBody(req), f = flowFolder();
    if (!f.ok) return send(res, 400, { error: f.custom ? 'That save folder doesn’t exist any more' : 'No Dropbox folder found on this computer' });
    const buf = flowXlsx(flow);
    const dir = path.resolve(f.dir);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, safeFileName(flow.name));
    if (path.dirname(file) !== dir) return send(res, 400, { error: 'Bad file name' });
    fs.writeFileSync(file, buf);
    return send(res, 200, { ok: true, path: file, where: f.custom ? f.dir : path.join('Documents', 'Podium', 'Flows') });
  }

  if (p === '/api/google/credentials' && m === 'POST') { // the OAuth client JSON Google gave you, picked in the setup drawer
    const j = (await readBody(req)).json, c = j && (j.installed || j.web);
    if (!c || typeof c.client_id !== 'string' || !/\.apps\.googleusercontent\.com$/.test(c.client_id)) return send(res, 400, { error: 'That isn’t the OAuth client file from Google Cloud (it has no client_id)' });
    writeJSON(CRED_FILE, { installed: { client_id: c.client_id, client_secret: String(c.client_secret || '') } });
    try { if (process.platform !== 'win32') fs.chmodSync(CRED_FILE, 0o600); } catch { }
    return send(res, 200, { ok: true });
  }
  if (p === '/api/google/status') return send(res, 200, { configured: !!creds(), connected: !!readJSON(TOKEN_FILE, null), redirect: REDIRECT });

  if (p === '/auth/google') {
    const c = creds();
    if (!c) return send(res, 400, 'Google Calendar isn’t set up yet: Calendar → Connect Google → choose your OAuth client file', 'text/plain');
    const oauthState = crypto.randomBytes(16).toString('hex');
    oauthStates.add(oauthState); setTimeout(() => oauthStates.delete(oauthState), 15 * 60_000);
    const q = new URLSearchParams({ client_id: c.client_id, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state: oauthState });
    return send(res, 302, '', 'text/plain', { Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q });
  }

  if (p === '/oauth/callback') {
    const c = creds();
    const st = u.searchParams.get('state');
    if (!c || !oauthStates.has(st)) return send(res, 400, 'This sign-in link expired. Go back to Podium and click Connect again.', 'text/plain');
    oauthStates.delete(st);
    if (u.searchParams.get('error')) return send(res, 302, '', 'text/plain', { Location: '/?gerror=' + encodeURIComponent(u.searchParams.get('error')) + '#calendar' });
    const j = await tokenRequest({ code: u.searchParams.get('code'), client_id: c.client_id, client_secret: c.client_secret, redirect_uri: REDIRECT, grant_type: 'authorization_code' });
    const prev = readJSON(TOKEN_FILE, {});
    writeJSON(TOKEN_FILE, { access_token: j.access_token, refresh_token: j.refresh_token || prev.refresh_token, expiry: Date.now() + j.expires_in * 1000 });
    return send(res, 302, '', 'text/plain', { Location: '/?connected=1#calendar' });
  }

  if (p === '/api/google/disconnect' && m === 'POST') {
    const t = readJSON(TOKEN_FILE, null);
    if (t && t.refresh_token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t.refresh_token), { method: 'POST' }).catch(() => {});
    fs.rmSync(TOKEN_FILE, { force: true });
    return send(res, 200, { ok: true });
  }

  if (p === '/api/google/events' && m === 'GET') {
    const min = u.searchParams.get('timeMin'), max = u.searchParams.get('timeMax');
    if (!min || !max) return send(res, 400, { error: 'timeMin and timeMax required' });
    return send(res, 200, await listEvents(min, max));
  }

  if (p === '/api/google/upsert' && m === 'POST') return send(res, 200, await upsert(await readBody(req)));
  // A scheduled practice round: an event on your Google Calendar with the invitees as guests, so Google emails each one
  // an invite. The event's link opens the room in Podium (practice.js makes the text; this only passes it on).
  if (p === '/api/google/invite' && m === 'POST') {
    const b = await readBody(req), EM = /^[^\s@<>",;]{1,64}@[^\s@<>",;]{1,190}\.[^\s@<>",;]{2,}$/;
    const emails = [...new Set((Array.isArray(b.emails) ? b.emails : []).map(x => String(x).trim().toLowerCase()).filter(x => EM.test(x)))].slice(0, 50);
    const start = new Date(b.start), end = new Date(b.end);
    if (isNaN(start) || isNaN(end) || end <= start) return send(res, 400, { error: 'Pick a start and end time' });
    const tz = typeof b.timeZone === 'string' && /^[\w/+-]{1,64}$/.test(b.timeZone) ? b.timeZone : undefined;
    const ev = await gapi('POST', '/calendars/primary/events?sendUpdates=all', {
      summary: String(b.summary || 'Practice round').slice(0, 200), description: String(b.description || '').slice(0, 4000), location: String(b.location || '').slice(0, 500),
      start: { dateTime: start.toISOString(), ...(tz ? { timeZone: tz } : {}) }, end: { dateTime: end.toISOString(), ...(tz ? { timeZone: tz } : {}) },
      attendees: emails.map(email => ({ email })), source: b.location && /^https:\/\//.test(b.location) ? { title: 'Join in Podium', url: String(b.location).slice(0, 500) } : undefined,
    });
    return send(res, 200, { ok: true, id: ev.id, link: ev.htmlLink, invited: emails.length });
  }

  if (p === '/api/google/delete' && m === 'POST') {
    const { calendarId = 'primary', eventId } = await readBody(req);
    if (!eventId) return send(res, 400, { error: 'eventId required' });
    try { await gapi('DELETE', `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`); }
    catch (e) { if (![404, 410].includes(e.status)) throw e; }
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}

function serveStatic(req, res, u) {
  let rel; try { rel = decodeURIComponent(u.pathname); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
  if (rel.includes('\0')) return send(res, 400, 'Bad request', 'text/plain');
  if (rel === '/') rel = '/index.html';
  const f = path.normalize(path.join(PUB, rel));
  if (!f.startsWith(PUB + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(f, (err, buf) => {
    if (err) {
      // The app's own folder is gone (moved, replaced or deleted while running): step aside so the next launch works.
      if (!fs.existsSync(path.join(PUB, 'index.html'))) {
        send(res, 410, '<!doctype html><meta charset="utf-8"><title>Podium</title><body style="font:15px/1.6 system-ui;padding:60px;max-width:560px">'
          + '<h2>Podium was moved or replaced while it was open.</h2><p>This old copy has now closed. Open Podium again (Applications, or <b>start.command</b> in its folder) and the new version will start.</p>', 'text/html; charset=utf-8');
        setTimeout(() => process.exit(0), 300);
        return;
      }
      return send(res, 404, 'Not found', 'text/plain');
    }
    send(res, 200, buf, TYPES[path.extname(f)] || 'application/octet-stream');
  });
}

lockDown();
/* ---------------- local key ----------------
   Every /api call needs Podium's secret key (data/local-key, readable only by you), carried in an HttpOnly cookie,
   so other apps and other users on this computer can't read your data or drive Tabroom and the Engine.
   The window gets the cookie by opening /?k=<key>: the desktop app reads the key file (PODIUM_KEYED), and the
   browser launcher (openApp) puts it in the address it opens. Desktop apps from before 3.1.5 don't know the key,
   so for them the first page load after each start gets it (they load the page right after starting the server). */
const KEY_FILE = path.join(DATA, 'local-key');
const KEY = (() => {
  try { const k = fs.readFileSync(KEY_FILE, 'utf8').trim(); if (/^[a-f0-9]{64}$/.test(k)) return k; } catch { }
  const k = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(KEY_FILE, k, { mode: 0o600 });
  return k;
})();
const KEY_COOKIE = 'podium_k';
let firstLoadFree = DESKTOP && !process.env.PODIUM_KEYED;
const keyOk = k => typeof k === 'string' && k.length === KEY.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(KEY));
const cookieKey = req => { const m = /(?:^|;\s*)podium_k=([a-f0-9]+)/.exec(req.headers.cookie || ''); return m ? m[1] : ''; };
const keyCookie = () => `${KEY_COOKIE}=${KEY}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`;
// Left open: the version ping (the desktop app's "is it up" check), quit (older desktop apps send it on exit), Google's
// return from sign-in (it carries a one-time state), and the openCaselist hand-off page, which opens in your own browser.
const keyFree = (m, p) => (m === 'GET' && p === '/api/update-check') || (m === 'POST' && p === '/api/quit')
  || p === '/oauth/callback' || (m === 'POST' && p === '/api/caselist/token');
const server = http.createServer(async (req, res) => {
  try {
    // Only answer requests addressed to this machine (blocks DNS-rebinding tricks).
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return send(res, 403, 'Forbidden', 'text/plain');
    const u = new URL(req.url, ORIGIN);
    noteReq(req.method + ' ' + u.pathname);
    if (u.searchParams.has('k')) {
      if (!keyOk(u.searchParams.get('k'))) return send(res, 403, 'Wrong key. Open Podium from its app.', 'text/plain');
      u.searchParams.delete('k');
      return send(res, 302, '', 'text/plain', { Location: u.pathname + u.search + u.hash, 'Set-Cookie': keyCookie() });
    }
    const hasKey = keyOk(cookieKey(req)) || keyOk(req.headers['x-podium-key']);
    if (!hasKey && firstLoadFree && req.method === 'GET' && u.pathname === '/') res.setHeader('Set-Cookie', keyCookie());
    if (u.pathname === '/') firstLoadFree = false;
    if (!hasKey && (u.pathname.startsWith('/api/') || u.pathname === '/auth/google') && !keyFree(req.method, u.pathname)) {
      return send(res, 401, { error: 'Podium needs its key. Quit Podium and open it again from its app.' });
    }
    if (u.pathname.startsWith('/api/') || u.pathname === '/auth/google' || u.pathname === '/oauth/callback') return await handleApi(req, res, u);
    if (u.pathname.startsWith('/stt/')) return await sttServe(req, res, u);
    serveStatic(req, res, u);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.message, code: e.code });
  }
});

/* ---------------- Card search: openCaselist (an offline archive, and live search) ---------------- */
// Two sources, neither uses Claude:
// 1. The archive: cards from the OpenCaselist dataset on Hugging Face (Yusuf5/OpenCaselist, MIT license, about
//    4.8 million cards from 2013 to 2024). Podium reads only the columns it needs straight out of the dataset's
//    Parquet files (with HTTP range requests, through the vendored hyparquet reader in public/vendor) and keeps
//    the seasons you pick in data/caselist/archive. Searching it is local and works with no internet.
// 2. Live: api.opencaselist.com's own search, signed in with your Tabroom account. Your password goes to
//    openCaselist and nowhere else; Podium keeps only the sign-in token it gets back.
const CL_DIR = path.join(DATA, 'caselist');
const CL_ARCH = path.join(CL_DIR, 'archive');
const CL_CATALOG = path.join(CL_DIR, 'catalog.json');
const CL_SESSION = path.join(CL_DIR, 'session.json');
const HF_DATASET = process.env.CASELIST_HF || 'https://huggingface.co/datasets/Yusuf5/OpenCaselist';
const HF_TREE = process.env.CASELIST_HF_TREE || 'https://huggingface.co/api/datasets/Yusuf5/OpenCaselist/tree/main/data';
const CL_API = process.env.CASELIST_API || 'https://api.opencaselist.com/v1';
const CL_UA = () => 'Podium/' + PKG.version;
// openCaselist's API sits behind its website's own front door: ask the way its site does (Origin, Referer and a
// browser's User-Agent), or the request can be turned away before it reaches the sign-in.
const CL_WEB = { Origin: 'https://opencaselist.com', Referer: 'https://opencaselist.com/', 'User-Agent': `Mozilla/5.0 (${process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64' : 'X11; Linux x86_64'}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Podium/${PKG.version}` };
const clSafe = s => /^[a-z0-9_-]{1,64}$/i.test(String(s || ''));

let hypLib = null;
async function hyparquet() {
  if (hypLib) return hypLib;
  const zlib = require('zlib'), base = require('url').pathToFileURL(path.join(PUB, 'vendor')).href;
  const [h, z] = await Promise.all([import(base + '/hyparquet/index.js'), import(base + '/fzstd.mjs')]);
  hypLib = { ...h, compressors: {
    ZSTD: b => z.decompress(b),
    GZIP: b => new Uint8Array(zlib.gunzipSync(b)),
    BROTLI: b => new Uint8Array(zlib.brotliDecompressSync(b)),
  } };
  return hypLib;
}
// A Parquet file on Hugging Face, read in pieces with Range requests (hyparquet asks only for what it needs).
function hfFile(name, size) {
  const u = `${HF_DATASET}/resolve/main/${name.split('/').map(encodeURIComponent).join('/')}`;
  return {
    byteLength: size,
    async slice(a, b) {
      const end = (b === undefined ? size : b) - 1;
      for (let t = 0; ; t++) {
        if (CLJOB && CLJOB.stop) throw new Error('stopped');
        try {
          const r = await fetch(u, { headers: { Range: `bytes=${a}-${end}`, 'User-Agent': CL_UA() }, signal: AbortSignal.timeout(180000) });
          if (r.status !== 206 && r.status !== 200) throw new Error('Hugging Face answered ' + r.status);
          let buf = await r.arrayBuffer();
          if (r.status === 200 && buf.byteLength !== end + 1 - a) buf = buf.slice(a, end + 1); // the server ignored Range
          if (CLJOB) CLJOB.bytes = (CLJOB.bytes || 0) + buf.byteLength;
          return buf;
        } catch (e) {
          if (t >= 3 || e.message === 'stopped') throw e;
          await new Promise(ok => setTimeout(ok, 2000 * (t + 1)));
        }
      }
    },
  };
}
async function hfShards() {
  const r = await fetch(HF_TREE, { headers: { 'User-Agent': CL_UA() }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('Hugging Face answered ' + r.status);
  return (await r.json()).filter(f => f.type === 'file' && /\.parquet$/.test(f.path))
    .map(f => ({ path: f.path, size: (f.lfs && f.lfs.size) || f.size })).sort((a, b) => a.path.localeCompare(b.path));
}
const yearOf = v => v instanceof Date ? String(v.getUTCFullYear()) : String(v == null ? '' : v).slice(0, 4);

// One job at a time: building the catalog, or downloading seasons into the archive.
let CLJOB = null;
const clJobView = () => CLJOB && { kind: CLJOB.kind, done: CLJOB.done, total: CLJOB.total, msg: CLJOB.msg, error: CLJOB.error, bytes: CLJOB.bytes || 0, running: !CLJOB.end };
function clRun(kind, fn) {
  if (CLJOB && !CLJOB.end) return false;
  CLJOB = { kind, done: 0, total: 0, msg: 'Starting…', bytes: 0 };
  fs.mkdirSync(CL_ARCH, { recursive: true, mode: 0o700 });
  const job = CLJOB;
  Promise.resolve().then(fn).then(() => { job.msg = job.stop ? 'Stopped' : 'Done'; }, e => { job.error = e.message === 'stopped' ? null : e.message; job.msg = e.message === 'stopped' ? 'Stopped' : 'Stopped: ' + e.message; }).finally(() => { job.end = Date.now(); });
  return true;
}
// The catalog: which caselists (season and event) each row group of each file holds, so a download reads only
// the row groups it needs. It reads four small columns from every file, a few MB in all.
function clCatalog() {
  return clRun('catalog', async () => {
    const H = await hyparquet(), shards = await hfShards(), out = { at: Date.now(), shards: [], lists: {} };
    CLJOB.total = shards.length;
    for (const s of shards) {
      CLJOB.msg = 'Reading ' + s.path.split('/').pop();
      const file = hfFile(s.path, s.size), metadata = await H.parquetMetadataAsync(file);
      const have = new Set(H.parquetSchema(metadata).children.map(c => c.element.name));
      const cols = ['caselistName', 'caselistDisplayName', 'year', 'event', 'level'].filter(c => have.has(c));
      const groups = []; let start = 0;
      for (const rg of metadata.row_groups) {
        const n = Number(rg.num_rows), counts = {};
        const rows = await H.parquetReadObjects({ file, metadata, columns: cols, rowStart: start, rowEnd: start + n, compressors: H.compressors });
        for (const r of rows) {
          const k = String(r.caselistName || r.caselistDisplayName || 'unknown').replace(/[^a-z0-9_-]/gi, '').slice(0, 64) || 'unknown';
          counts[k] = (counts[k] || 0) + 1;
          if (!out.lists[k]) out.lists[k] = { name: k, display: String(r.caselistDisplayName || k), year: yearOf(r.year), event: String(r.event || ''), level: String(r.level || ''), rows: 0, bytes: 0 };
          out.lists[k].rows++;
        }
        groups.push({ start, rows: n, bytes: Number(rg.total_byte_size || 0), lists: counts });
        start += n;
      }
      out.shards.push({ path: s.path, size: s.size, rows: start, groups });
      CLJOB.done++;
    }
    // a rough download size: the share of each file's bytes that a caselist's rows take (the archive keeps about 40%)
    for (const s of out.shards) for (const g of s.groups) for (const [k, n] of Object.entries(g.lists)) out.lists[k].bytes += Math.round(s.size * (n / Math.max(1, s.rows)));
    writeJSON(CL_CATALOG, out);
  });
}
const clLists = () => { try { return fs.readdirSync(CL_ARCH).filter(d => clSafe(d) && fs.statSync(path.join(CL_ARCH, d)).isDirectory()); } catch { return []; } };
const clPieceDone = (list, piece) => fs.existsSync(path.join(CL_ARCH, list, piece + '.idx.json'));
// The columns the archive keeps. The dataset's other columns (full text, summaries, round reports) are left on Hugging Face.
const CL_COLS = ['id', 'tag', 'cite', 'fullcite', 'markup', 'spoken', 'pocket', 'hat', 'block', 'side', 'round', 'tournament', 'caselistName', 'caselistDisplayName', 'year', 'duplicateCount', 'teamDisplayName', 'schoolDisplayName'];
const CL_BLOCK = 200; // cards per compressed block in a .cards file
function clDownload(lists) {
  const want = new Set(lists.filter(clSafe));
  return clRun('download', async () => {
    const cat = readJSON(CL_CATALOG, null); if (!cat) throw new Error('Build the list of seasons first.');
    const H = await hyparquet(), zlib = require('zlib');
    // the row groups that hold a caselist you picked and that aren't in the archive yet
    const todo = [];
    cat.shards.forEach((s, si) => s.groups.forEach((g, gi) => {
      const need = Object.keys(g.lists).filter(k => want.has(k) && !clPieceDone(k, `${si}-${gi}`));
      if (need.length) todo.push({ s, si, g, gi, need });
    }));
    CLJOB.total = todo.length;
    const metas = {};
    for (const t of todo) {
      if (CLJOB.stop) throw new Error('stopped');
      CLJOB.msg = `Downloading ${t.need.map(k => (cat.lists[k] || {}).display || k).join(', ')}`;
      const file = hfFile(t.s.path, t.s.size);
      const metadata = metas[t.s.path] || (metas[t.s.path] = await H.parquetMetadataAsync(file));
      const have = new Set(H.parquetSchema(metadata).children.map(c => c.element.name));
      const rows = await H.parquetReadObjects({ file, metadata, columns: CL_COLS.filter(c => have.has(c)), rowStart: t.g.start, rowEnd: t.g.start + t.g.rows, compressors: H.compressors });
      for (const k of t.need) {
        const mine = rows.filter(r => String(r.caselistName || r.caselistDisplayName || 'unknown').replace(/[^a-z0-9_-]/gi, '').slice(0, 64) === k);
        const dir = path.join(CL_ARCH, k), piece = `${t.si}-${t.gi}`; fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        const idx = { list: k, display: (cat.lists[k] || {}).display || k, year: (cat.lists[k] || {}).year || '', blocks: [], rows: [] };
        const parts = []; let off = 0;
        for (let i = 0; i < mine.length; i += CL_BLOCK) {
          const blk = mine.slice(i, i + CL_BLOCK).map(r => ({ tag: r.tag || '', cite: r.cite || '', fullcite: r.fullcite || '', markup: r.markup || '', spoken: r.spoken || '' }));
          const gz = zlib.gzipSync(JSON.stringify(blk), { level: 6 });
          idx.blocks.push([off, gz.length]); parts.push(gz); off += gz.length;
        }
        mine.forEach((r, i) => idx.rows.push([
          String(r.id == null ? i : r.id), String(r.tag || '').slice(0, 400), String(r.cite || '').slice(0, 200), r.side === 'A' || r.side === 'N' ? r.side : '',
          [r.pocket, r.hat, r.block].filter(Boolean).map(String).join(' · ').slice(0, 200), String(r.spoken || '').slice(0, 300),
          Number(r.duplicateCount) || 0, String(r.round || ''), [r.schoolDisplayName, r.teamDisplayName].filter(Boolean).join(' ').slice(0, 80), String(r.tournament || '').slice(0, 80),
        ]));
        fs.writeFileSync(path.join(dir, piece + '.cards'), Buffer.concat(parts), { mode: 0o600 });
        writeJSON(path.join(dir, piece + '.idx.json'), idx); // written last: a piece counts as done once this is there
        clDrop(path.join(dir, piece + '.idx.json'));
      }
      CLJOB.done++;
    }
  });
}
function clRemove(lists) {
  for (const k of lists) if (clSafe(k)) { try { fs.rmSync(path.join(CL_ARCH, k), { recursive: true, force: true }); } catch { } }
  clIdxCache.clear(); clIdxBytes = 0;
}
function clArchiveInfo() {
  const cat = readJSON(CL_CATALOG, null), have = {};
  for (const k of clLists()) {
    let rows = 0, bytes = 0, pieces = 0;
    for (const f of fs.readdirSync(path.join(CL_ARCH, k))) {
      const p = path.join(CL_ARCH, k, f);
      try { bytes += fs.statSync(p).size; } catch { }
      if (f.endsWith('.idx.json')) { pieces++; rows += (clIdx(p).rows || []).length; }
    }
    let total = 0; if (cat) cat.shards.forEach(s => s.groups.forEach(g => { if (g.lists[k]) total++; }));
    have[k] = { rows, bytes, complete: !cat || pieces >= total, display: (cat && cat.lists[k] && cat.lists[k].display) || k };
  }
  return { catalog: cat ? { at: cat.at, lists: Object.values(cat.lists).sort((a, b) => b.year.localeCompare(a.year) || a.display.localeCompare(b.display)) } : null, have, job: clJobView() };
}

// Search: every word (or "quoted phrase") must appear in the tag, cite, headings or read-aloud text.
const clIdxCache = new Map(); let clIdxBytes = 0;
function clIdx(f) {
  let v = clIdxCache.get(f);
  if (v) { clIdxCache.delete(f); clIdxCache.set(f, v); return v; } // most recently used last
  try { v = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { v = { rows: [], blocks: [] }; }
  v.size = 0; v.hay = v.rows.map(r => { const h = (r[1] + ' ' + r[2] + ' ' + r[4] + ' ' + r[5]).toLowerCase(); v.size += h.length * 2; return h; });
  clIdxCache.set(f, v); clIdxBytes += v.size;
  while (clIdxBytes > 400e6 && clIdxCache.size > 1) { const [k, o] = clIdxCache.entries().next().value; clIdxCache.delete(k); clIdxBytes -= o.size; }
  return v;
}
function clDrop(f) { const o = clIdxCache.get(f); if (o) { clIdxCache.delete(f); clIdxBytes -= o.size; } }
const clTerms = q => (String(q).toLowerCase().match(/"[^"]+"|\S+/g) || []).map(t => t.replace(/"/g, '').trim()).filter(Boolean).slice(0, 12);
let clLast = null;
function clSearch(q, side, only) {
  const terms = clTerms(q); if (!terms.length) return { results: [], total: 0 };
  const key = JSON.stringify([terms, side, only]);
  if (clLast && clLast.key === key && Date.now() - clLast.t < 5 * 60_000) return clLast;
  const hits = [], lists = clLists().filter(k => !only || only === k);
  for (const k of lists) {
    const dir = path.join(CL_ARCH, k);
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.idx.json'))) {
      const ix = clIdx(path.join(dir, f)), piece = f.slice(0, -9);
      for (let i = 0; i < ix.rows.length; i++) {
        const h = ix.hay[i]; if (!terms.every(t => h.includes(t))) continue;
        const r = ix.rows[i]; if (side && r[3] !== side) continue;
        const tag = r[1].toLowerCase(), cite = r[2].toLowerCase();
        const score = terms.reduce((s, t) => s + (tag.includes(t) ? 3 : 0) + (cite.includes(t) ? 2 : 0), 0) + Math.log2(1 + r[6]) + (+ix.year || 0) / 1000;
        hits.push({ score, k, piece, i, ix });
      }
    }
  }
  hits.sort((a, b) => b.score - a.score);
  clLast = { key, t: Date.now(), total: hits.length, all: hits.slice(0, 2000).map(h => {
    const r = h.ix.rows[h.i];
    return { id: `${h.k}:${h.piece}:${h.i}`, tag: r[1], cite: r[2], side: r[3], headings: r[4], highlighted_text: r[5], dup: r[6], round: r[7], team: r[8], tournament: r[9], list: h.ix.display, year: h.ix.year };
  }) };
  return clLast;
}
function clCard(id) {
  const m = /^([a-z0-9_-]{1,64}):(\d+-\d+):(\d+)$/i.exec(String(id || '')); if (!m) return null;
  const dir = path.join(CL_ARCH, m[1]), ix = clIdx(path.join(dir, m[2] + '.idx.json')), i = +m[3];
  const r = ix.rows[i], b = ix.blocks[Math.floor(i / CL_BLOCK)]; if (!r || !b) return null;
  const fd = fs.openSync(path.join(dir, m[2] + '.cards'), 'r'), buf = Buffer.alloc(b[1]);
  try { fs.readSync(fd, buf, 0, b[1], b[0]); } finally { fs.closeSync(fd); }
  const c = JSON.parse(require('zlib').gunzipSync(buf).toString('utf8'))[i % CL_BLOCK];
  return { id, ...clMarkupCard(c), side: r[3], headings: r[4], dup: r[6], round: r[7], team: r[8], tournament: r[9], list: ix.display, year: ix.year };
}
// The dataset's markup is simple HTML from the original Word file: <h4> tag, <p> paragraphs, <u> underlined,
// <mark> highlighted (read aloud), <strong>/<b> emphasis. Tags aren't always balanced, so this counts them.
// It answers in the shape the Card search page draws: body paragraphs plus [paragraph, from, to] spans.
const clEnt = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|#39);/gi, (_, e) => {
  const l = e.toLowerCase();
  if (l[0] === '#') { const n = l[1] === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10); try { return String.fromCodePoint(n); } catch { return ''; } }
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[l];
});
function clMarkupCard(c) {
  const paras = [], st = { u: 0, mark: 0, strong: 0, h4: 0 }; let cur = null;
  const flags = () => (st.u > 0 ? 1 : 0) | (st.mark > 0 ? 2 : 0) | (st.strong > 0 ? 4 : 0);
  const brk = () => { if (cur && cur.text.trim()) paras.push(cur); cur = null; };
  const add = t => { if (!t) return; if (!cur) cur = { h: st.h4 > 0, text: '', f: [] }; const f = flags(); cur.text += t; for (let i = 0; i < t.length; i++) cur.f.push(f); };
  const re = /<\s*(\/?)\s*([a-z0-9]+)[^>]*>|([^<]+)|</gi; let m;
  while ((m = re.exec(c.markup || ''))) {
    if (m[3] !== undefined) { add(clEnt(m[3])); continue; }
    if (!m[2]) { add('<'); continue; }
    const close = !!m[1], t = m[2].toLowerCase(), d = close ? -1 : 1;
    if (t === 'u') st.u = Math.max(0, st.u + d);
    else if (t === 'mark') st.mark = Math.max(0, st.mark + d);
    else if (t === 'strong' || t === 'b') st.strong = Math.max(0, st.strong + d);
    else if (/^h[1-6]$/.test(t)) { brk(); st.h4 = Math.max(0, st.h4 + d); }
    else if (t === 'p' || t === 'br' || t === 'div' || t === 'li') brk();
  }
  brk();
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
  let body = paras.filter(p => !p.h);
  const tag = (paras.find(p => p.h) || {}).text || c.tag || '';
  // the first paragraphs are usually the cite: leave them out of the body
  const fc = norm(c.fullcite || ''), sc = norm(c.cite || '');
  for (let k = 0; k < 3 && body.length > 1; k++) { const t = norm(body[0].text); if (t && (fc.includes(t) || (sc && t.startsWith(sc)) || (sc && sc.includes(t)))) body = body.slice(1); else break; }
  const out = { tag: clEnt(String(tag)).trim(), cite: String(c.fullcite || c.cite || '').trim(), body: [], underlines: [], highlights: [], emphasis: [], p0: 0 };
  const short = String(c.cite || '').trim(); const at = short ? out.cite.indexOf(short) : -1;
  out.cite_emphasis = at >= 0 ? [[at, at + short.length]] : [];
  body.forEach((p, pi) => {
    // trim the paragraph but keep the flags lined up
    const s = p.text.search(/\S/), e = p.text.length - (p.text.match(/\s*$/)[0].length);
    const text = p.text.slice(s, e), f = p.f.slice(s, e);
    out.body.push(text);
    for (const [bit, arr] of [[1, out.underlines], [2, out.highlights], [4, out.emphasis]]) {
      let i = 0; while (i < f.length) { if (!(f[i] & bit)) { i++; continue; } let j = i; while (j < f.length && f[j] & bit) j++; arr.push([pi, i, j]); i = j; }
    }
  });
  const hl = out.highlights.map(([p, a, b]) => out.body[p].slice(a, b)).join(' ').replace(/\s+/g, ' ').trim();
  out.highlighted_text = hl || String(c.spoken || '').trim();
  return out;
}

// Live search on openCaselist.
const clSession = () => readJSON(CL_SESSION, null);
async function clApi(route, opt = {}) {
  const s = clSession(); if (!s || !s.token) return { status: 401 };
  const r = await fetch(CL_API + route, { ...opt, headers: { Accept: 'application/json', ...CL_WEB, Cookie: `caselist_token=${s.token}`, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.timeout || 30000) });
  if (r.status === 401) { try { fs.unlinkSync(CL_SESSION); } catch { } }
  return r;
}
async function clSignIn(user, pass) {
  user = String(user || '').trim(); pass = String(pass || '');
  if (/@/.test(user)) user = user.toLowerCase(); // Tabroom sign-ins are email addresses; a capital from autocorrect shouldn't fail
  if (!user || !pass) return { error: 'Enter your Tabroom email and password.' };
  let r;
  try { r = await fetch(CL_API + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...CL_WEB }, body: JSON.stringify({ username: user, password: pass, remember: true }), signal: AbortSignal.timeout(30000) }); }
  catch (e) { return { error: `Couldn’t reach openCaselist (${(e.cause && e.cause.code) || e.message}). Check your internet connection.` }; }
  const txt = await r.text().catch(() => ''); let j = {}; try { j = JSON.parse(txt); } catch { }
  if (r.status === 401) return { error: 'Tabroom didn’t accept that email and password (openCaselist checks them with Tabroom). Use the email and password that sign you in on tabroom.com. If you sign in to Tabroom with Google, you have no Tabroom password yet: on tabroom.com, sign out, choose “Forgot password” and set one, then use it here. Or use “Sign in with your browser” below.', code: 401 };
  if (r.status === 429) return { error: 'openCaselist allows a few sign-in tries a minute. Wait a minute and try again.', code: 429 };
  if (!r.ok) return { error: (j.message || txt.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || 'no reason given') + ` (openCaselist answered ${r.status})` };
  const cookies = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
  // the sign-in comes back as a cookie and, in the answer itself, as { token, expires, trusted }
  const tok = (cookies.join('\n').match(/caselist_token=([^;,\s]+)/) || [])[1] || (typeof j.token === 'string' && /^[A-Za-z0-9._~-]{16,256}$/.test(j.token) ? j.token : '');
  if (!tok) return { error: `openCaselist said yes (${r.status}) but sent no sign-in token back.` };
  fs.mkdirSync(CL_DIR, { recursive: true, mode: 0o700 });
  writeJSON(CL_SESSION, { token: tok, user, at: Date.now() });
  return { ok: true, user };
}
// Recent disclosures on one caselist (who uploaded which round when), for the opponent alerts.
const clRecentCache = new Map();
async function clRecent(list) {
  if (!clSafe(list)) return { error: 'Bad caselist' };
  const hit = clRecentCache.get(list); if (hit && Date.now() - hit.t < 10 * 60_000) return hit.v;
  let r; try { r = await clApi(`/caselists/${encodeURIComponent(list)}/recent`); } catch { return { error: 'Couldn’t reach openCaselist.' }; }
  if (r.status === 401) return { signedOut: true };
  if (!r.ok) return { error: 'openCaselist answered ' + r.status };
  const j = await r.json().catch(() => []);
  const v = { list, recent: (Array.isArray(j) ? j : []).slice(0, 1000).map(x => ({ school: x.school_name || '', schoolDisplay: x.school_display_name || x.school_name || '', team: x.team_name || '', teamDisplay: x.team_display_name || x.team_name || '', side: x.side || '', tournament: x.tournament || '', round: x.round || '', opponent: x.opponent || '', file: x.opensource || '', at: x.updated_at || '' })) };
  clRecentCache.set(list, { t: Date.now(), v });
  return v;
}
// A sign-in made on openCaselist's own website (the desktop app's sign-in window hands over the token).
async function clUseToken(tok) {
  tok = String(tok || '').trim();
  if (!/^[A-Za-z0-9._~-]{16,256}$/.test(tok)) return { error: 'That isn’t an openCaselist sign-in.' };
  fs.mkdirSync(CL_DIR, { recursive: true, mode: 0o700 });
  writeJSON(CL_SESSION, { token: tok, user: '', at: Date.now(), web: true });
  let r; try { r = await clApi('/caselists'); } catch { return { error: 'Couldn’t reach openCaselist to check the sign-in.' }; }
  if (r.status === 401) return { error: 'openCaselist didn’t accept that sign-in. Try again.' };
  clListsCache = null;
  return { ok: true };
}
let clListsCache = null;
async function clLiveLists() {
  if (clListsCache && Date.now() - clListsCache.t < 3600_000) return clListsCache.v;
  const r = await clApi('/caselists');
  if (r.status === 401) return { signedOut: true };
  if (!r.ok) return { error: 'openCaselist answered ' + r.status };
  const v = { lists: (await r.json()).map(c => ({ name: c.name || c.slug, display: c.display_name || c.name || c.slug, year: c.year, event: c.event })).filter(c => c.name) };
  clListsCache = { t: Date.now(), v };
  return v;
}
async function clLive(q, shard) {
  q = String(q || '').replace(/[|~^;?!&%$*+=]/g, ' ').trim().slice(0, 200);
  if (!q) return { results: [] };
  if (shard && !clSafe(shard)) return { error: 'Bad caselist' };
  let r;
  try { r = await clApi(`/search?q=${encodeURIComponent(q)}&shard=${encodeURIComponent(shard || '')}`); }
  catch { return { error: 'Couldn’t reach openCaselist. Check your internet connection, or search the archive instead.' }; }
  if (r.status === 401) return { signedOut: true };
  const j = await r.json().catch(() => null);
  if (r.status === 429) return { error: (j && j.message) || 'openCaselist allows 4 searches a minute. Wait a moment and try again.' };
  if (!r.ok || !Array.isArray(j)) return { error: (j && j.message) || 'openCaselist answered ' + r.status };
  return { results: j.slice(0, 200).map(x => ({ type: x.type || '', title: x.title || x.team_display_name || '', caselist: x.caselist_display_name || x.caselist || '', school: x.school_display_name || x.school || '', team: x.team_display_name || x.team || '', path: x.path || '', download: x.download_path || '', year: x.year || '', snippet: String(x.snippet || '').slice(0, 2000) })) };
}
// Scouting → Teams: one team's wiki on a caselist, read through the same sign-in as Card search.
// Schools and teams are cached for an hour, a team's rounds and cites for 5 minutes (openCaselist limits requests).
const clWikiCache = new Map();
const clName = s => /^[A-Za-z0-9_.' -]{1,80}$/.test(String(s || '')); // openCaselist school and team names
async function clWikiGet(route, ttl) {
  const hit = clWikiCache.get(route); if (hit && Date.now() - hit.t < ttl) return hit.v;
  let r; try { r = await clApi(route); } catch { return { error: 'Couldn’t reach openCaselist. Check your internet connection.' }; }
  if (r.status === 401) return { signedOut: true };
  if (r.status === 404) return { error: 'openCaselist has no page for that.' };
  if (r.status === 429) return { error: 'openCaselist allows only a few requests a minute. Wait a moment and try again.' };
  if (!r.ok) return { error: 'openCaselist answered ' + r.status };
  const j = await r.json().catch(() => null);
  const v = { items: Array.isArray(j) ? j : [] };
  if (clWikiCache.size > 300) clWikiCache.clear();
  clWikiCache.set(route, { t: Date.now(), v });
  return v;
}
async function clSchools(list) {
  if (!clSafe(list)) return { error: 'Pick a caselist' };
  const r = await clWikiGet(`/caselists/${encodeURIComponent(list)}/schools`, 3600_000); if (!r.items) return r;
  return { schools: r.items.map(x => ({ name: String(x.name || ''), display: String(x.display_name || x.name || ''), state: String(x.state || '') })).filter(x => x.name) };
}
async function clTeams(list, school) {
  if (!clSafe(list) || !clName(school)) return { error: 'Pick a school' };
  const r = await clWikiGet(`/caselists/${encodeURIComponent(list)}/schools/${encodeURIComponent(school)}/teams`, 3600_000); if (!r.items) return r;
  const who = (x, i) => [x[`debater${i}_first`], x[`debater${i}_last`]].filter(Boolean).join(' ').trim();
  return { teams: r.items.map(x => ({ name: String(x.name || ''), display: String(x.display_name || x.name || ''), debaters: [1, 2, 3, 4].map(i => who(x, i)).filter(Boolean), notes: String(x.notes || '').slice(0, 4000) })).filter(x => x.name) };
}
async function clTeam(list, school, team) {
  if (!clSafe(list) || !clName(school) || !clName(team)) return { error: 'Pick a team' };
  const base = `/caselists/${encodeURIComponent(list)}/schools/${encodeURIComponent(school)}/teams/${encodeURIComponent(team)}`;
  const [rr, cr] = await Promise.all([clWikiGet(base + '/rounds', 300_000), clWikiGet(base + '/cites', 300_000)]);
  if (rr.signedOut || cr.signedOut) return { signedOut: true };
  if (!rr.items) return rr;
  return {
    rounds: rr.items.slice(0, 500).map(x => ({ id: x.round_id, side: String(x.side || ''), tournament: String(x.tournament || ''), round: String(x.round || ''), opponent: String(x.opponent || ''), judge: String(x.judge || ''), report: String(x.report || '').slice(0, 6000), file: String(x.opensource || ''), video: /^https?:\/\//.test(String(x.video || '')) ? String(x.video) : '' })),
    cites: (cr.items || []).slice(0, 1000).map(x => ({ id: x.cite_id, round: x.round_id, title: String(x.title || ''), cites: String(x.cites || '').slice(0, 20000) })),
  };
}
// Scouting → Teams → Top teams: the season's Elo leaderboard from Extinction.GG, which welcomes reuse with credit and a
// link (extinction.gg/about). Its page lists the top 60 as plain HTML; read every 6 hours at most.
const XGG_FMT = { HSPolicy: 'Policy (HS)', HSLD: 'LD (HS)', HSPF: 'PF (HS)', CollegePolicy: 'Policy (college)' };
const xggCache = new Map();
const xggSeason = (d = new Date()) => { const y = d.getFullYear() % 100 - (d.getMonth() < 6 ? 1 : 0); return String(y).padStart(2, '0') + String((y + 1) % 100).padStart(2, '0'); };
function xggParse(html) {
  const out = [], tx = s => String(s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  const re = /<a href="([^"]*\/match_history\/[^"]*)"[^>]*\belo-row\b[^>]*>([\s\S]*?)<\/a>/g;
  let m; while ((m = re.exec(String(html || ''))) && out.length < 200) {
    const f = k => tx((m[2].match(new RegExp(`class="${k}[ "][^>]*>([\\s\\S]*?)</(?:span|div)>`)) || [])[1]);
    const rank = parseInt(f('rank'), 10), code = f('code'); if (!rank || !code) continue;
    out.push({ rank, code, team: code.split(':')[0].trim(), names: f('names'), state: f('state'), bids: parseInt(f('bids'), 10) || 0, elo: parseInt(f('elo'), 10) || 0, url: /^https:\/\/extinction\.gg\//.test(m[1]) ? m[1] : '' });
  }
  return out;
}
// One team's season on Extinction.GG (its match history page): each round's side and whether they won.
function xggRecParse(html, self) {
  const tx = x => String(x || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').trim(), me = tx(self).toLowerCase();
  const rounds = [];
  for (const c of String(html || '').split('class="round-anchor').slice(1)) {
    const title = tx((c.match(/card-title">([\s\S]*?)<\/h5>/) || [])[1]), sub = (c.match(/card-subtitle">([\s\S]*?)<\/h6>/) || [])[1] || '';
    const sides = [...sub.matchAll(/>([^<]*)<\/a>\s*\((aff|neg)\)/g)].map(m => [tx(m[1]).toLowerCase(), m[2]]);
    const mine = sides.find(x => x[0] === me) || null, won = (c.match(/Winner:\s*(Aff|Neg)/i) || [])[1];
    if (!mine || !won) continue; // byes and rounds without a decision
    const opp = sides.find(x => x !== mine), name = (sub.match(new RegExp('>([^<]*)</a>\\s*\\(' + (mine[1] === 'aff' ? 'neg' : 'aff') + '\\)')) || [])[1];
    rounds.push({ title, side: mine[1], win: won.toLowerCase() === mine[1], elim: !/Round \d+$/.test(title), opp: tx(name || (opp && opp[0]) || '') });
  }
  const rec = f => { const r = rounds.filter(f), w = r.filter(x => x.win).length; return [w, r.length - w]; };
  return { rounds, all: rec(() => true), aff: rec(x => x.side === 'aff'), neg: rec(x => x.side === 'neg'), elims: rec(x => x.elim) };
}
const xggRecCache = new Map();
async function xggRecord(url) {
  const m = String(url || '').match(/^https:\/\/extinction\.gg(\/[A-Za-z]+\d{4}\/match_history\/[^?#]+)$/); if (!m) return { error: 'Not an Extinction.GG team page' };
  const hit = xggRecCache.get(m[1]); if (hit && Date.now() - hit.t < 6 * 3600_000) return hit.v;
  let r; try { r = await fetch((process.env.XGG_BASE || 'https://extinction.gg') + m[1], { headers: { 'User-Agent': 'Podium (debate app)', Accept: 'text/html' }, signal: AbortSignal.timeout(20000) }); }
  catch { return { error: 'Couldn’t reach Extinction.GG.' }; }
  if (!r.ok) return { error: `Extinction.GG answered ${r.status}` };
  const v = { ...xggRecParse(await r.text(), decodeURIComponent(m[1].split('/').pop())), source: url };
  xggRecCache.set(m[1], { t: Date.now(), v }); return v;
}
async function xggTop(fmt) {
  if (!XGG_FMT[fmt]) return { error: 'Pick a format' };
  const key = fmt + xggSeason(), hit = xggCache.get(key); if (hit && Date.now() - hit.t < 6 * 3600_000) return hit.v;
  const url = `${process.env.XGG_BASE || 'https://extinction.gg'}/${key}/leaderboard`;
  let r; try { r = await fetch(url, { headers: { 'User-Agent': 'Podium (debate app)', Accept: 'text/html' }, signal: AbortSignal.timeout(20000) }); }
  catch { return { error: 'Couldn’t reach Extinction.GG. Check your internet connection.' }; }
  if (!r.ok) return { error: `Extinction.GG answered ${r.status}` };
  const teams = xggParse(await r.text());
  if (!teams.length) return { error: 'Extinction.GG’s leaderboard looked different than expected, so Podium couldn’t read it.' };
  const v = { fmt, season: key.slice(-4), teams, source: url.replace(/^https?:\/\/[^/]+/, 'https://extinction.gg'), at: Date.now() };
  xggCache.set(key, { t: Date.now(), v }); return v;
}
// Save an open-source file from a search result in Downloads/Podium caselist and show it.
async function clDownloadFile(p) {
  p = String(p || '');
  if (!p || p.includes('..') || p.startsWith('/') || p.length > 500) return { error: 'Bad file' };
  let r;
  try { r = await clApi('/download?path=' + encodeURIComponent(p), { timeout: 120000 }); }
  catch { return { error: 'Couldn’t reach openCaselist.' }; }
  if (r.status === 401) return { signedOut: true };
  if (r.status === 429) return { error: 'openCaselist allows 10 downloads a minute. Wait a moment.' };
  if (!r.ok) return { error: 'openCaselist answered ' + r.status };
  const dir = path.join(os.homedir(), 'Downloads', 'Podium caselist'); fs.mkdirSync(dir, { recursive: true });
  const base = path.basename(p).replace(/[\\/:*?"<>|]/g, '_') || 'caselist.docx';
  let f = path.join(dir, base), n = 1; while (fs.existsSync(f)) f = path.join(dir, base.replace(/(\.[^.]*)?$/, m => ` (${n++})${m}`));
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  if (process.platform === 'darwin') execFile('open', ['-R', f]);
  else if (process.platform === 'win32') execFile('explorer', ['/select,', f]);
  else execFile('xdg-open', [dir]);
  return { ok: true, file: f };
}
async function clRoute(p, m, u, req, res) {
  if (p === '/api/caselist/archive' && m === 'GET') return send(res, 200, clArchiveInfo());
  if (p === '/api/caselist/catalog' && m === 'POST') return send(res, 200, clCatalog() ? { ok: true } : { error: 'Something is already downloading.' });
  if (p === '/api/caselist/archive' && m === 'POST') {
    const b = await readBody(req);
    if (Array.isArray(b.remove) && b.remove.length) { if (CLJOB && !CLJOB.end) return send(res, 200, { error: 'Stop the download first.' }); clRemove(b.remove); clLast = null; }
    if (Array.isArray(b.add) && b.add.length && !clDownload(b.add)) return send(res, 200, { error: 'Something is already downloading.' });
    return send(res, 200, clArchiveInfo());
  }
  if (p === '/api/caselist/stop' && m === 'POST') { if (CLJOB) CLJOB.stop = true; return send(res, 200, { ok: true }); }
  if (p === '/api/caselist/search' && m === 'GET') {
    const q = (u.searchParams.get('q') || '').slice(0, 300), side = u.searchParams.get('side') || '', list = u.searchParams.get('list') || '';
    const cursor = Math.max(0, parseInt(u.searchParams.get('cursor') || '0', 10) || 0);
    const r = clSearch(q, side === 'A' || side === 'N' ? side : '', clSafe(list) ? list : '');
    return send(res, 200, { results: (r.all || []).slice(cursor, cursor + 50), total: r.total, cursor: cursor + 50 });
  }
  if (p === '/api/caselist/card' && m === 'GET') {
    let c = null; try { c = clCard(u.searchParams.get('id')); } catch { }
    return c ? send(res, 200, c) : send(res, 404, { error: 'That card isn’t in the archive any more.' });
  }
  if (p === '/api/caselist/status' && m === 'GET') { const s = clSession(); return send(res, 200, { signedIn: !!(s && s.token), user: s ? s.user : '' }); }
  if (p === '/api/caselist/signin' && m === 'POST') { const b = await readBody(req); return send(res, 200, await clSignIn(b.user, b.pass)); }
  if (p === '/api/caselist/token' && m === 'POST') { const b = await readBody(req); return send(res, 200, await clUseToken(b.token)); }
  if (p === '/api/caselist/signout' && m === 'POST') { try { fs.unlinkSync(CL_SESSION); } catch { } clListsCache = null; return send(res, 200, { ok: true }); }
  if (p === '/api/caselist/lists' && m === 'GET') { try { return send(res, 200, await clLiveLists()); } catch { return send(res, 200, { error: 'Couldn’t reach openCaselist.' }); } }
  if (p === '/api/caselist/recent' && m === 'GET') return send(res, 200, await clRecent(u.searchParams.get('list')));
  if (p === '/api/caselist/live' && m === 'GET') return send(res, 200, await clLive(u.searchParams.get('q'), u.searchParams.get('shard')));
  if (p === '/api/caselist/record' && m === 'GET') return send(res, 200, await xggRecord(u.searchParams.get('url')));
  if (p === '/api/caselist/top' && m === 'GET') return send(res, 200, await xggTop(u.searchParams.get('fmt') || 'HSPolicy'));
  if (p === '/api/caselist/schools' && m === 'GET') return send(res, 200, await clSchools(u.searchParams.get('list')));
  if (p === '/api/caselist/teams' && m === 'GET') return send(res, 200, await clTeams(u.searchParams.get('list'), u.searchParams.get('school')));
  if (p === '/api/caselist/team' && m === 'GET') return send(res, 200, await clTeam(u.searchParams.get('list'), u.searchParams.get('school'), u.searchParams.get('team')));
  if (p === '/api/caselist/file' && m === 'POST') { const b = await readBody(req); return send(res, 200, await clDownloadFile(b.path)); }
  return false;
}

/* ---------------- CardMirror: send to the speech doc ---------------- */
// CardMirror publishes where it listens in a shared "cardmirror-bridge" folder. Podium (the server, so no
// browser Origin header goes along) asks it for the open docs, then inserts into the one marked as the speech doc.
const CM_DIR = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'cardmirror-bridge')
  : process.platform === 'win32' ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'cardmirror-bridge')
  : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'cardmirror-bridge');
function cmSession() {
  for (const n of ['cardmirror.session.json', 'cardmirror.json']) {
    try { const j = JSON.parse(fs.readFileSync(path.join(CM_DIR, n), 'utf8')); if (j && j.port && j.token) return j; } catch { }
  }
  return null;
}
function pidAlive(pid) { if (!pid) return true; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
function cmCall(s, method, route, body) {
  return new Promise(resolve => {
    const data = body ? JSON.stringify(body) : null;
    const rq = http.request({ host: '127.0.0.1', port: s.port, path: route, method, timeout: 5000,
      headers: { 'X-Bridge-Token': s.token, 'X-App-Id': 'podium', ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, r => {
      let out = ''; r.setEncoding('utf8'); r.on('data', c => out += c);
      r.on('end', () => { try { resolve(JSON.parse(out)); } catch { resolve({ ok: false, error: 'bad-response' }); } });
    });
    rq.on('timeout', () => rq.destroy(new Error('timeout')));
    rq.on('error', () => resolve({ ok: false, error: 'not-running' }));
    if (data) rq.write(data); rq.end();
  });
}
// The doc to send to: the speech doc, else the doc you have open in CardMirror (most people never mark one).
async function cmTarget() {
  const s = cmSession();
  if (!s || !pidAlive(s.pid)) return { r: { ok: false, error: 'not-running' } };
  const d = await cmCall(s, 'GET', '/docs');
  if (d.error === 'unauthorized') return { r: { ok: false, error: 'not-running' } }; // a session file left from an old launch
  if (!d.ok) return { r: d };
  if (d.pending) return { r: { ok: true, pending: 'consent' } };
  const docs = d.docs || [];
  const doc = docs.find(x => x.isSpeech) || docs.find(x => x.focusedWindow) || docs[0];
  if (!doc) return { r: { ok: false, error: 'no-doc' } };
  return { s, doc, speech: !!doc.isSpeech };
}
// One insert, tried again once if the doc moved or CardMirror was slow to answer.
async function cmInsert(s, doc, body) {
  let r = await cmCall(s, 'POST', '/insert', { ...body, target: doc.target });
  if (!r.ok && (r.error === 'target-not-found' || r.error === 'internal' || r.error === 'bad-response')) {
    const t = await cmTarget(); if (t.doc) { doc = t.doc; r = await cmCall(t.s, 'POST', '/insert', { ...body, target: doc.target }); }
  }
  return { r, doc };
}
const cmDone = (doc, speech) => ({ ok: true, title: doc.title || '', speech });
async function sendToSpeechDoc(items) {
  const t = await cmTarget(); if (!t.doc) return t.r;
  const { s, doc } = t;
  // One insert in CardMirror's own markup, so the analytics land under the heading. (Sent one role at a time,
  // CardMirror snaps a heading to the nearest outline slot but puts analytics at the cursor, so they could part.)
  const h = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = items.map(it => it.role === 'block' ? `<h3 class="pmd-block">${h(it.text)}</h3>`
    : it.role === 'tag' ? `<div class="pmd-card"><h4 class="pmd-tag">${h(it.text)}</h4></div>`
    : `<div class="pmd-analytic-unit"><p class="pmd-analytic">${h(it.text)}</p></div>`).join('');
  const { r: one } = await cmInsert(s, doc, { text: items.map(it => it.text).join('\n'), html, role: 'analytic' });
  if (one.pending) return { ok: true, pending: 'consent' };
  if (one.ok) return cmDone(doc, t.speech);
  if (one.error !== 'bad-request') return one;
  // An older CardMirror that refuses the markup: one role at a time, as before.
  const groups = [];
  for (const it of items) { const last = groups[groups.length - 1]; if (last && last.role === it.role) last.text += '\n' + it.text; else groups.push({ ...it }); }
  for (const g of groups) {
    const r = await cmCall(s, 'POST', '/insert', { text: g.text, role: g.role, target: doc.target });
    if (!r.ok) return r;
    if (r.pending) return { ok: true, pending: 'consent' };
  }
  return cmDone(doc, t.speech);
}

/* ---------------- Docs: article in, card out (no AI) ---------------- */
// Fetches a page (or reads a file you open), pulls out the article's paragraphs and what a cite needs (authors,
// date, title, site), and writes cut cards into Word files in your folders. Everything runs on this computer.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•', shy: '', thinsp: ' ', ensp: ' ', emsp: ' ' };
const decodeEnt = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? (() => { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(n); } catch { return ''; } })() : ENT[e.toLowerCase()] ?? m);
const stripTags = s => decodeEnt(String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/[\s ]+/g, ' ').trim();
function htmlAttrs(tag) { const o = {}; for (const m of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) o[m[1].toLowerCase()] = decodeEnt(m[3] ?? m[4] ?? m[5] ?? ''); return o; }

// The article: paragraphs from <article> (or the page part with the most paragraph text), and its cite details.
function extractArticle(html, url) {
  const meta = {}, metas = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = htmlAttrs(m[0]), k = (a.name || a.property || a.itemprop || '').toLowerCase();
    if (k && a.content) (metas[k] = metas[k] || []).push(a.content.trim());
  }
  const first = (...ks) => { for (const k of ks) if (metas[k] && metas[k][0]) return metas[k][0]; return ''; };
  // JSON-LD: most news sites describe the article there
  let ld = {};
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = x => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(walk); if (x['@graph']) walk(x['@graph']);
        const t = [].concat(x['@type'] || []).join(' '); if (/Article|Report|Posting|Blog|Scholarly/i.test(t) && !ld.headline) ld = x; };
      walk(JSON.parse(m[1].trim()));
    } catch { }
  }
  const names = v => [].concat(v || []).map(a => typeof a === 'string' ? a : a && a.name).filter(Boolean).map(s => String(s).trim());
  let authors = metas.citation_author || [];
  if (!authors.length) authors = names(ld.author);
  if (!authors.length) authors = [first('author', 'article:author', 'parsely-author', 'sailthru.author', 'dc.creator')].filter(a => a && !/^https?:/.test(a));
  if (!authors.length) { const b = html.match(/class=["'][^"']*\b(byline|author-name|author)[^"']*["'][^>]*>([\s\S]{0,300}?)<\//i); if (b) { const t = stripTags(b[2]).replace(/^by\s+/i, ''); if (t && t.length < 80) authors = [t]; } }
  authors = [...new Set(authors.flatMap(a => a.split(/\s*(?:,| and |&)\s*(?=[A-Z])/)).map(a => a.replace(/^by\s+/i, '').trim()).filter(a => a && a.length < 80))].slice(0, 12);
  const date = first('citation_publication_date', 'citation_date', 'article:published_time', 'datepublished', 'date', 'dc.date', 'parsely-pub-date', 'sailthru.date') || ld.datePublished || ld.dateCreated
    || ((html.match(/<time[^>]+datetime=["']([^"']+)["']/i) || [])[1]) || '';
  const title = first('citation_title', 'og:title', 'twitter:title') || ld.headline || stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  const site = first('citation_journal_title', 'og:site_name', 'application-name') || (ld.publisher && ld.publisher.name) || (url ? new URL(url).hostname.replace(/^www\./, '') : '');
  const doi = first('citation_doi', 'dc.identifier');
  // the text
  let body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|template|iframe|form|nav|header|footer|aside|figure|button|select)\b[\s\S]*?<\/\1>/gi, ' ');
  const arts = [...body.matchAll(/<article\b[\s\S]*?<\/article>/gi)].map(m => m[0]);
  const ptext = s => [...s.matchAll(/<(p|blockquote|li|h2|h3)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => ({ k: m[1].toLowerCase(), t: stripTags(m[2]) }));
  let paras = arts.length ? ptext(arts.sort((a, b) => ptext(b).reduce((n, p) => n + p.t.length, 0) - ptext(a).reduce((n, p) => n + p.t.length, 0))[0]) : [];
  if (paras.reduce((n, p) => n + p.t.length, 0) < 600) {
    // no usable <article>: every paragraph on the page (menus and footers were removed above)
    paras = ptext(body).filter(p => p.k === 'p' || p.k === 'blockquote');
  }
  const junk = /^(advertisement|subscribe|sign up|share this|read more|related|click here|cookie|all rights reserved|follow us|newsletter|image:|photo:|credit:)/i;
  const seen = new Set();
  paras = paras.filter(p => p.k !== 'h2' && p.k !== 'h3').map(p => p.t).filter(t => t.length > 1 && !junk.test(t) && !(t.length < 60 && !/[.!?”"]$/.test(t)) && !seen.has(t) && seen.add(t));
  return { authors, date: String(date).trim(), title: String(title || '').trim(), site: String(site || '').trim(), doi, url: url || '', paras };
}

function textParas(text) {
  return String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(p => p.replace(/-\n(?=[a-z])/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim()).filter(p => p.length > 1);
}
// pdftotext runs beside the server, never in its way: a big PDF used to freeze every other request for up to 30 seconds.
function pdfToText(buf, args, ms = 30000) {
  const tmp = path.join(os.tmpdir(), 'podium-pdf-' + crypto.randomBytes(6).toString('hex') + '.pdf');
  return new Promise(ok => fs.writeFile(tmp, buf, err => {
    if (err) return ok(null);
    execFile('pdftotext', [...args, tmp, '-'], { encoding: 'utf8', timeout: ms, maxBuffer: 40e6, windowsHide: true }, (e, out) => { fs.rm(tmp, { force: true }, () => { }); ok(e ? null : String(out || '')); });
  }));
}
async function pdfParas(buf) { const t = await pdfToText(buf, ['-q', '-l', '80']); return t === null ? null : textParas(t); }
const privateHost = h => /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|\[?::1?\]?)$/i.test(h) || /^(127|10|0)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^\[?(fc|fd|fe80)/i.test(h);
async function cutFetch(url) {
  let u; try { u = new URL(String(url || '').trim()); } catch { return { error: 'That isn’t a web address.' }; }
  if (!/^https?:$/.test(u.protocol)) return { error: 'Only http and https links work.' };
  if (privateHost(u.hostname)) return { error: 'Podium only fetches public websites.' };
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
  try {
    // follow redirects one at a time, so none can lead to this computer or your network
    let r, at = u;
    for (let hop = 0; ; hop++) {
      r = await fetch(at, { signal: ac.signal, redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', 'Accept': 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' } });
      const loc = r.status >= 300 && r.status < 400 && r.headers.get('location');
      if (!loc) break;
      if (hop >= 6) return { error: 'That link redirects too many times.' };
      at = new URL(loc, at);
      if (!/^https?:$/.test(at.protocol) || privateHost(at.hostname)) return { error: 'Podium only fetches public websites.' };
    }
    if (!r.ok) return { error: `The site answered ${r.status}${r.status === 403 || r.status === 401 ? ' (it blocks apps or needs a login): open it in your browser, select the article, and paste it here instead' : ''}.` };
    const final = at.href;
    const type = r.headers.get('content-type') || '';
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 30e6) return { error: 'That file is too big.' };
    if (/pdf/i.test(type) || buf.slice(0, 5).toString() === '%PDF-') {
      const paras = await pdfParas(buf);
      if (!paras) return { error: 'Reading PDFs needs pdftotext (part of Poppler). On a Mac: brew install poppler. Or copy the PDF’s text and paste it here.' };
      return { authors: [], date: '', title: decodeURIComponent(path.basename(u.pathname)).replace(/\.pdf$/i, ''), site: u.hostname.replace(/^www\./, ''), url: final, paras, pdf: true };
    }
    if (/^text\/plain/i.test(type)) return { authors: [], date: '', title: decodeURIComponent(path.basename(u.pathname)), site: at.hostname.replace(/^www\./, ''), url: final, paras: textParas(buf.toString('utf8')) };
    const a = extractArticle(buf.toString('utf8'), final);
    if (!a.paras.length) return { ...a, error: 'Couldn’t find the article’s text on that page. Select it in your browser and paste it here instead.' };
    return a;
  } catch (e) { return { error: e.name === 'AbortError' ? 'The site took too long to answer.' : 'Couldn’t reach that site.' }; }
  finally { clearTimeout(t); }
}
// Judge prefs: a judge list from a Google Sheet link (shared so anyone with the link can view) or a file (PDF, CSV,
// text). Only reads: the text goes back to the page, which works out the columns.
const htmlDecode = s => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");
async function prefsFetch(url, ac) {
  let at = new URL(url), r;
  for (let hop = 0; ; hop++) {
    r = await fetch(at, { signal: ac.signal, redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 Podium' } });
    const loc = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!loc) return r;
    at = new URL(loc, at);
    if (hop >= 5 || at.protocol !== 'https:' || !/(^|\.)(google\.com|googleusercontent\.com)$/i.test(at.hostname)) return null;
    if (/accounts\.google\.com|ServiceLogin/i.test(at.href)) return null; // a private sheet sends you to sign in
  }
}
async function prefsImport(b) {
  if (b && b.data) {
    const buf = Buffer.from(String(b.data), 'base64'), name = String(b.name || ''), base = path.basename(name).replace(/\.[^.]+$/, '');
    if (/\.pdf$/i.test(name) || buf.slice(0, 5).toString() === '%PDF-') {
      const text = await pdfToText(buf, ['-q', '-layout', '-l', '60']);
      if (text === null) return { error: 'Reading PDFs needs pdftotext (part of Poppler). On a Mac: brew install poppler. Or open the PDF, select the judge table, copy it and paste it here.' };
      return { name: base, text };
    }
    if (/\.xlsx?$/i.test(name)) return { error: 'Save the spreadsheet as CSV first (File → Save As or Download → CSV), then add that file.' };
    return { name: base, text: buf.toString('utf8').replace(/^\uFEFF/, '') };
  }
  const link = String((b && b.link) || '').trim(), id = (link.match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1];
  if (!id) return { error: 'Paste a Google Sheets link (docs.google.com/spreadsheets/…).' };
  const gid = String((b && b.gid) || (link.match(/[#&?]gid=(\d+)/) || [])[1] || '');
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
  try {
    // the sheet's tabs, so you can pick the tournament (best effort: the page can change)
    let tabs = [];
    try { const h = await prefsFetch(`https://docs.google.com/spreadsheets/d/${id}/htmlview`, ac); if (h && h.ok) { const html = await h.text(); for (const m of html.matchAll(/sheet-button-(\d+)"[^>]*>\s*<a[^>]*>([^<]+)<\/a>/g)) tabs.push({ gid: m[1], name: htmlDecode(m[2]).trim() }); } } catch { }
    const r = await prefsFetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? '&gid=' + gid : ''}`, ac);
    if (!r || r.status === 401 || r.status === 403) return { error: 'That sheet is private. In Google Sheets press Share and set General access to “Anyone with the link”, or use File → Download → CSV and add the file instead.', tabs };
    if (!r.ok) return { error: `Google Sheets answered ${r.status}. Check the link, or download the tab as CSV and add the file.`, tabs };
    const text = await r.text();
    if (/^\s*<(!doctype|html)/i.test(text)) return { error: 'That sheet is private. Set it to “Anyone with the link can view”, or download it as CSV and add the file.', tabs };
    const tab = tabs.find(x => x.gid === gid) || (!gid && tabs[0]) || null;
    return { name: tab ? tab.name : '', text, tabs, gid: tab ? tab.gid : gid };
  } catch (e) { return { error: e.name === 'AbortError' ? 'Google Sheets took too long to answer.' : 'Couldn’t reach Google Sheets.' }; }
  finally { clearTimeout(t); }
}
async function cutFile(name, b64) {
  const buf = Buffer.from(String(b64 || ''), 'base64'), ext = path.extname(String(name || '')).toLowerCase(), base = path.basename(String(name || ''), ext);
  if (ext === '.pdf') { const paras = await pdfParas(buf); return paras ? { title: base, paras } : { error: 'Reading PDFs needs pdftotext (part of Poppler). On a Mac: brew install poppler. Or copy the PDF’s text and paste it here.' }; }
  if (ext === '.docx') { const ps = docxParas(buf); if (!ps) return { error: 'Couldn’t read that Word file.' }; return { title: base, paras: ps.filter(p => !p.level && p.text).map(p => p.text), runs: ps.filter(p => !p.level && p.text).map(p => p.runs) }; }
  if (ext === '.html' || ext === '.htm') return extractArticle(buf.toString('utf8'), '');
  return { title: base, paras: textParas(buf.toString('utf8')) };
}

// Drills: a file as text to read aloud. A Word file comes in read mode: tags, then only the highlighted words.
async function drillDoc(name, b64) {
  const buf = Buffer.from(String(b64 || ''), 'base64'), ext = path.extname(String(name || '')).toLowerCase(), title = path.basename(String(name || ''), ext);
  if (ext === '.docx') {
    const ps = docxParas(buf); if (!ps) return { error: 'Couldn’t read that Word file.' };
    const read = [], all = []; let anyHl = false;
    for (const p of ps) {
      if (!p.text) continue;
      if (p.level >= 1 && p.level <= 3) continue; // pockets, hats, blocks: not read aloud
      if (p.level === 4) { read.push({ k: 'tag', t: p.text }); all.push({ k: 'tag', t: p.text }); continue; }
      all.push({ k: 'read', t: p.text });
      const hl = (p.runs || []).filter(r => r[0] & 4).map(r => r[1]).join(' ').replace(/\s+/g, ' ').trim();
      if (hl) { anyHl = true; read.push({ k: 'read', t: hl }); }
    }
    const items = (anyHl ? read : all).slice(0, 5000);
    return { title, items, mode: anyHl ? 'read mode' : 'every word (nothing was highlighted)' };
  }
  const c = await cutFile(name, b64); if (c.error) return c;
  return { title: c.title || title, items: (c.paras || []).map(t => ({ k: 'read', t: String(t) })).filter(x => x.t.trim()).slice(0, 5000), mode: '' };
}

/* --- writing .docx files: a small zip writer, and Word XML for a card --- */
function zipWrite(entries) { // [[name, Buffer]]
  const zlib = require('zlib'), parts = [], central = []; let off = 0;
  for (const [name, data] of entries) {
    const nb = Buffer.from(name), comp = zlib.deflateRawSync(data), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(0x00210000, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, nb, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(0x00210000, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
function zipReadAll(buf) { // every entry, as [name, Buffer], in order
  const zlib = require('zlib'), out = [];
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString(); p += 46 + nl + xl + cl;
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.slice(ds, ds + csize);
    out.push([name, method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw)]);
  }
  return out;
}
const xesc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const wrun = (t, pr) => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${xesc(t)}</w:t></w:r>`;
function cardXML(card, tagStyle) {
  const cite = (card.citeRuns || []).map(([f, t]) => wrun(t, f & 2 ? '<w:b/><w:sz w:val="26"/>' : '<w:sz w:val="22"/>')).join('');
  const paras = [[]];
  for (const [f, t] of card.runs || []) String(t).split('\n').forEach((x, i) => { if (i) paras.push([]); if (x) paras[paras.length - 1].push([f, x]); });
  const body = paras.filter(p => p.length).map(p => `<w:p>${p.map(([f, t]) => wrun(t, (f & 2 ? '<w:b/>' : '') + ((f & 3) === 3 ? '<w:bdr w:val="single" w:sz="4" w:space="0" w:color="auto"/>' : '') + `<w:sz w:val="${f & 3 ? 22 : 16}"/>` + (f & 4 ? '<w:highlight w:val="yellow"/>' : '') + (f & 1 ? '<w:u w:val="single"/>' : ''))).join('')}</w:p>`).join('');
  return `<w:p><w:pPr><w:pStyle w:val="${tagStyle}"/></w:pPr>${wrun(card.tag || '', '<w:b/><w:sz w:val="26"/>')}</w:p><w:p>${cite}</w:p>${body}`;
}
const NEW_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:u w:val="double"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200"/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style></w:styles>`;
function newDocx(blockTitle, cardsXml) {
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${blockTitle ? `<w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr>${wrun(blockTitle)}</w:p>` : ''}${cardsXml}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zipWrite([
    ['[Content_Types].xml', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>')],
    ['_rels/.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')],
    ['word/_rels/document.xml.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')],
    ['word/document.xml', Buffer.from(doc)],
    ['word/styles.xml', Buffer.from(NEW_STYLES)],
  ]);
}
/* --- RFDs: the rounds you logged, as a Word file laid out like a team's feedback doc (Verbatim-style headings:
   the title as a Pocket, each tournament a Hat, each round a Block, then the decision and the judge's notes) --- */
const RFD_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:aliases w:val="Pocket"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:pBdr><w:top w:val="single" w:sz="24" w:space="1" w:color="auto"/><w:left w:val="single" w:sz="24" w:space="4" w:color="auto"/><w:bottom w:val="single" w:sz="24" w:space="1" w:color="auto"/><w:right w:val="single" w:sz="24" w:space="4" w:color="auto"/></w:pBdr><w:spacing w:before="480"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:aliases w:val="Hat"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:pageBreakBefore/><w:spacing w:before="480"/><w:jc w:val="center"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/><w:u w:val="double"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:aliases w:val="Block"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:pageBreakBefore/><w:spacing w:before="200"/><w:jc w:val="center"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
// b: { title, groups: [{ name, rounds: [{ head, judge, result: 'W'|'L'|'', decision, lines: [] }] }] }
function rfdDocx(b) {
  const para = (style, text) => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${wrun(text)}</w:p>`, plain = t => `<w:p>${t ? wrun(t) : ''}</w:p>`;
  let body = String(b.title || '').trim() ? para('Heading1', String(b.title).trim()) : '';
  for (const g of Array.isArray(b.groups) ? b.groups : []) {
    body += para('Heading2', String(g.name || 'Rounds'));
    for (const r of Array.isArray(g.rounds) ? g.rounds : []) {
      body += para('Heading3', String(r.head || 'Round'));
      if (r.judge) body += `<w:p>${wrun('Judge: ', '<w:b/>')}${wrun(String(r.judge))}</w:p>`;
      const res = r.result === 'W' ? 'Win' : r.result === 'L' ? 'Loss' : '', col = r.result === 'W' ? '188038' : 'C81E1E';
      if (!r.voted && (r.decision || res)) body += `<w:p>${wrun([r.decision, res && (r.decision ? `(${res.toLowerCase()})` : res)].filter(Boolean).join(' '), res ? `<w:b/><w:color w:val="${col}"/>` : '<w:b/>')}</w:p>`;
      let marked = !res || !r.voted; // the notes' own "Voted neg" line gets the win / loss colour
      for (const l of Array.isArray(r.lines) ? r.lines : []) {
        if (!marked && /^\s*voted\s+(aff|neg|pro|con)\b/i.test(l)) { marked = true; body += `<w:p>${wrun(String(l), `<w:b/><w:color w:val="${col}"/>`)}</w:p>`; continue; }
        body += plain(String(l));
      }
    }
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const buf = newDocx('', '');
  return zipWrite(zipReadAll(buf).map(([n, d]) => [n, n === 'word/document.xml' ? Buffer.from(doc) : n === 'word/styles.xml' ? Buffer.from(RFD_STYLES) : d]));
}
/* ---------------- Notes: import a Google Doc or Word file, download a note as Word ---------------- */
// A Google Doc comes as Google's own Word download of it (the doc has to be shared so anyone with the link can view).
// The page gets each paragraph's heading level, whether it's in a list, and its runs (1 underline, 2 bold, 4 highlight).
async function notesImport(b) {
  let buf, title = '';
  if (b && b.data) { buf = Buffer.from(String(b.data), 'base64'); title = path.basename(String(b.name || '')).replace(/\.[^.]+$/, ''); }
  else {
    const link = String((b && b.link) || '').trim(), id = (link.match(/\/document\/(?:u\/\d+\/)?d\/([\w-]{20,})/) || [])[1];
    if (!id) return { error: /spreadsheets|presentation/.test(link) ? 'That’s a Google Sheet or Slides link. Paste a Google Docs link (docs.google.com/document/…).' : 'Paste a Google Docs link (docs.google.com/document/…).' };
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000);
    try {
      const r = await prefsFetch(`https://docs.google.com/document/d/${id}/export?format=docx`, ac);
      if (!r || r.status === 401 || r.status === 403) return { error: 'That doc is private. In Google Docs press Share and set General access to “Anyone with the link”, or use File → Download → Microsoft Word and pick that file.' };
      if (!r.ok) return { error: `Google Docs answered ${r.status}. Check the link, or download the doc as Word and pick that file.` };
      buf = Buffer.from(await r.arrayBuffer());
      const cd = r.headers.get('content-disposition') || '', fn = (cd.match(/filename\*=UTF-8''([^;]+)/i) || [])[1] || (cd.match(/filename="([^"]+)"/i) || [])[1];
      if (fn) { try { title = decodeURIComponent(fn); } catch { title = fn; } title = title.replace(/\.docx$/i, ''); }
    } catch (e) { return { error: e.name === 'AbortError' ? 'Google Docs took too long to answer.' : 'Couldn’t reach Google Docs.' }; }
    finally { clearTimeout(t); }
    if (buf.slice(0, 2).toString() !== 'PK') return { error: 'That doc is private. Set it to “Anyone with the link can view”, or download it as Word and pick that file.' };
  }
  if (buf.slice(0, 2).toString() !== 'PK') return { error: 'That isn’t a Word (.docx) file. An older .doc file needs saving as .docx first.' };
  const ps = docxParas(buf); if (!ps) return { error: 'Couldn’t read that Word file.' };
  // numbered or bulleted: the list's format in numbering.xml
  const nx = readZipEntries(buf, ['word/numbering.xml'])['word/numbering.xml'] || '', absFmt = {}, numAbs = {};
  for (const m of nx.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) absFmt[m[1]] = (m[2].match(/<w:numFmt w:val="([^"]+)"/) || [])[1] || 'bullet';
  for (const m of nx.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)) numAbs[m[1]] = (m[2].match(/<w:abstractNumId w:val="(\d+)"/) || [])[1];
  const kind = n => !n ? '' : /decimal|roman|letter/i.test(absFmt[numAbs[n]] || '') ? 'ol' : 'ul';
  return { title, paras: ps.slice(0, 20000).map(p => ({ level: p.level, an: p.an || undefined, list: kind(p.list), runs: p.runs })) };
}
const NOTE_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  [['Title', 'Title', 52, 0], ['Heading1', 'heading 1', 40, 0], ['Heading2', 'heading 2', 32, 1], ['Heading3', 'heading 3', 26, 2]].map(([id, nm, sz, lvl]) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nm}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${sz * 6}" w:after="120"/>${id === 'Title' ? '' : `<w:outlineLvl w:val="${lvl}"/>`}</w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:style>`).join('') +
  `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="auto"/></w:pBdr></w:pPr><w:rPr><w:i/></w:rPr></w:style></w:styles>`;
// b: { title, paras: [{ style: h1|h2|h3|p|li|ol|quote, runs: [[flags, text]] }] }, flags 1 underline, 2 bold, 4 highlight, 8 italic
function notesDocx(b) {
  const rpr = f => (f & 2 ? '<w:b/>' : '') + (f & 8 ? '<w:i/>' : '') + (f & 1 ? '<w:u w:val="single"/>' : '') + (f & 4 ? '<w:highlight w:val="yellow"/>' : '');
  const runs = rs => (Array.isArray(rs) ? rs : []).map(([f, t]) => String(t).split('\n').map((x, i) => (i ? '<w:r><w:br/></w:r>' : '') + (x ? wrun(x, rpr(+f || 0)) : '')).join('')).join('');
  let body = String(b.title || '').trim() ? `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>${wrun(String(b.title).trim())}</w:p>` : '', n = 0;
  for (const p of Array.isArray(b.paras) ? b.paras.slice(0, 50000) : []) {
    const st = { h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', quote: 'Quote' }[p.style];
    if (p.style !== 'ol') n = 0;
    const lead = p.style === 'li' ? wrun('•\t') : p.style === 'ol' ? wrun(++n + '.\t') : '';
    const ppr = st ? `<w:pStyle w:val="${st}"/>` : lead ? '<w:tabs><w:tab w:val="left" w:pos="567"/></w:tabs><w:ind w:left="567" w:hanging="283"/><w:spacing w:after="40"/>' : '';
    body += `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${lead}${runs(p.runs)}</w:p>`;
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zipWrite(zipReadAll(newDocx('', '')).map(([nm, d]) => [nm, nm === 'word/document.xml' ? Buffer.from(doc) : nm === 'word/styles.xml' ? Buffer.from(NOTE_STYLES) : d]));
}
/* ---------------- Docs: a cut file as a Verbatim-style Word file ---------------- */
// b: { title, paras: [{ level: 0 body | 1 pocket | 2 hat | 3 block | 4 tag, an: analytic, runs: [[flags, text]] }] }
// flags 1 underline, 2 bold (underlined too: emphasis, boxed), 4 highlight, 8 cite (bold, 13pt), 16 shrunk (8pt)
function cutDocx(b) {
  const hl = ['yellow', 'cyan', 'green', 'magenta', 'lightGray'].includes(b.hl) ? b.hl : { aqua: 'cyan', lime: 'green', fuchsia: 'magenta', silver: 'lightGray' }[b.hl] || 'cyan';
  const FC = ['', 'C00000', '0070C0', '00B050', 'ED7D31', '7030A0', '7F7F7F', '008080']; // font colors, as the Docs ribbon has them
  // run properties in the order Word's schema wants them
  const rpr = f => (f & 2 || f & 8 ? '<w:b/>' : '') + (f & 64 ? '<w:strike/>' : '') + ((f >> 9) & 7 ? `<w:color w:val="${FC[(f >> 9) & 7]}"/>` : '')
    + `<w:sz w:val="${f & 8 ? 26 : f & 16 ? 16 : 22}"/>` + (f & 4 ? `<w:highlight w:val="${hl}"/>` : f & 32 ? '<w:highlight w:val="lightGray"/>' : '')
    + (f & 1 ? '<w:u w:val="single"/>' : '') + ((f & 3) === 3 ? '<w:bdr w:val="single" w:sz="4" w:space="0" w:color="auto"/>' : '')
    + (f & 128 ? '<w:vertAlign w:val="superscript"/>' : f & 256 ? '<w:vertAlign w:val="subscript"/>' : '');
  const comments = [], media = [];
  let body = '';
  for (const p of Array.isArray(b.paras) ? b.paras.slice(0, 50000) : []) {
    if (p && Array.isArray(p.table)) { // a table: every cell one paragraph of plain text
      const rows = p.table.slice(0, 200).map(r => (Array.isArray(r) ? r : []).slice(0, 30)), cols = Math.max(1, ...rows.map(r => r.length)), cw = Math.floor(9360 / cols);
      const bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('');
      body += `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${bd}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${cw}"/>`.repeat(cols)}</w:tblGrid>`
        + rows.map(r => `<w:tr>${Array.from({ length: cols }, (_, k) => `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/></w:tcPr>${String(r[k] == null ? '' : r[k]).split('\n').map(line => `<w:p>${line ? wrun(line, '<w:sz w:val="22"/>') : ''}</w:p>`).join('')}</w:tc>`).join('')}</w:tr>`).join('') + '</w:tbl><w:p/>';
      continue;
    }
    if (p && typeof p.img === 'string') { // a picture from the doc (a data URL), at most 6.5 inches wide
      const m = p.img.match(/^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/); if (!m || media.length >= 200) continue;
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1], n = media.length + 1, w = Math.max(1, +p.w || 400), h = Math.max(1, +p.h || 300), k = Math.min(1, 6.5 * 96 / w);
      const cx = Math.round(w * k * 9525), cy = Math.round(h * k * 9525);
      media.push({ name: `image${n}.${ext}`, ext, data: Buffer.from(m[2], 'base64') });
      body += `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      continue;
    }
    const lv = Math.max(0, Math.min(5, +p.level || 0)), runs = (Array.isArray(p.runs) ? p.runs : []).filter(r => Array.isArray(r) && r[1]);
    const cid = p.cm ? comments.push(String(p.cm).slice(0, 5000)) - 1 : -1, cref = cid < 0 ? '' : `<w:r><w:commentReference w:id="${cid}"/></w:r>`;
    const wrapAll = x => cid < 0 ? x : `<w:commentRangeStart w:id="${cid}"/>${x}<w:commentRangeEnd w:id="${cid}"/>${cref}`;
    if (lv === 5) { body += `<w:p>${wrapAll(wrun(runs.map(r => String(r[1])).join(''), '<w:sz w:val="24"/>'))}</w:p>`; continue; } // undertag: 12pt
    if (lv) { body += `<w:p><w:pPr><w:pStyle w:val="Heading${lv}"/></w:pPr>${wrapAll(wrun(runs.map(r => String(r[1])).join(''), p.an ? '<w:i/>' : ''))}</w:p>`; continue; }
    const list = typeof p.prefix === 'string' && p.prefix ? `<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${xesc(p.prefix.replace(/\t$/, ''))}</w:t><w:tab/></w:r>` : '';
    let inner = '';
    if (cid < 0) inner = runs.map(([f, t]) => wrun(String(t), rpr(+f || 0))).join('');
    else { // the comment covers the commented words (flag 4096), or the whole paragraph when none are marked
      const marked = runs.map(r => (+r[0] || 0) & 4096), a = marked.indexOf(4096), z = marked.lastIndexOf(4096);
      inner = runs.map(([f, t], k) => (k === (a < 0 ? 0 : a) ? `<w:commentRangeStart w:id="${cid}"/>` : '') + wrun(String(t), rpr(+f || 0)) + (k === (a < 0 ? runs.length - 1 : z) ? `<w:commentRangeEnd w:id="${cid}"/>${cref}` : '')).join('');
    }
    body += `<w:p>${list ? '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>' : ''}${list}${inner}</w:p>`;
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = NEW_STYLES.replace(/Times New Roman/g, 'Calibri');
  const entries = zipReadAll(newDocx('', '')).map(([nm, d]) => [nm, nm === 'word/document.xml' ? Buffer.from(doc) : nm === 'word/styles.xml' ? Buffer.from(styles) : d]);
  if (comments.length || media.length) {
    const put = (nm, f) => { const e = entries.find(x => x[0] === nm); e[1] = Buffer.from(f(e[1].toString('utf8'))); };
    const types = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
    put('[Content_Types].xml', x => x.replace('</Types>', [...new Set(media.map(m => m.ext))].map(e => `<Default Extension="${e}" ContentType="${types[e]}"/>`).join('')
      + (comments.length ? '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>' : '') + '</Types>'));
    put('word/_rels/document.xml.rels', x => x.replace('</Relationships>', media.map((m, k) => `<Relationship Id="rIdImg${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')
      + (comments.length ? '<Relationship Id="rIdCm" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>' : '') + '</Relationships>'));
    if (comments.length) entries.push(['word/comments.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${comments.map((c, k) => `<w:comment w:id="${k}" w:author="Podium" w:initials="P">${c.split('\n').map(l => `<w:p>${wrun(l)}</w:p>`).join('')}</w:comment>`).join('')}</w:comments>`)]);
    for (const m of media) entries.push(['word/media/' + m.name, m.data]);
  }
  return zipWrite(entries);
}
// Adds a card to the end of a Word file (before its section settings), using the file's own tag style.
function appendDocx(buf, card) {
  const entries = zipReadAll(buf), di = entries.findIndex(e => e[0] === 'word/document.xml'); if (di < 0) throw new Error('not a Word file');
  const styles = (entries.find(e => e[0] === 'word/styles.xml') || [, Buffer.from('')])[1].toString('utf8');
  let tagStyle = 'Heading4';
  for (const m of styles.matchAll(/<w:style\b[^>]*w:type="paragraph"[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) { const nm = (m[2].match(/<w:name w:val="([^"]+)"/) || [])[1] || ''; if (/^heading 4$/i.test(nm)) { tagStyle = m[1]; break; } }
  let xml = entries[di][1].toString('utf8');
  const end = xml.lastIndexOf('</w:body>'), lastP = Math.max(xml.lastIndexOf('</w:p>', end), xml.lastIndexOf('</w:tbl>', end));
  const sp = xml.indexOf('<w:sectPr', Math.max(0, lastP)), at = sp > -1 && sp < end ? sp : end;
  xml = xml.slice(0, at) + cardXML(card, tagStyle) + xml.slice(at);
  entries[di][1] = Buffer.from(xml);
  return zipWrite(entries);
}
// Save a card: into an existing .docx in your search folders, or a new one in one of them. A copy of the file as
// it was goes to data/cut-backups first.
function cutSave(b) {
  const card = b.card || {}; if (!String(card.tag || '').trim()) return { error: 'Write a tag first.' };
  const target = String(b.file || ''), folders = searchFolders();
  if (!target || !folders.some(r => insideDir(r, target))) return { error: 'Pick a file in one of your Files folders.' };
  if (path.extname(target).toLowerCase() !== '.docx') return { error: 'Cards go into Word (.docx) files.' };
  if (fs.existsSync(path.join(path.dirname(target), '~$' + path.basename(target).slice(2)))) return { error: 'That file is open in Word. Close it there first, then save again.' };
  if (fs.existsSync(target)) {
    const old = fs.readFileSync(target), bk = path.join(DATA, 'cut-backups');
    fs.mkdirSync(bk, { recursive: true }); fs.writeFileSync(path.join(bk, Date.now() + '-' + path.basename(target)), old);
    for (const f of fs.readdirSync(bk).sort().slice(0, -30)) try { fs.rmSync(path.join(bk, f)); } catch { }
    const out = appendDocx(old, card), tmp = target + '.podium-tmp';
    fs.writeFileSync(tmp, out); fs.renameSync(tmp, target); reindexOne(target);
    return { ok: true, file: target, added: true };
  }
  if (!fs.existsSync(path.dirname(target))) return { error: 'That folder doesn’t exist.' };
  fs.writeFileSync(target, newDocx(String(b.block || ''), cardXML(card, 'Heading4')), { flag: 'wx' }); reindexOne(target);
  return { ok: true, file: target, created: true };
}
// The file you just saved a card into shows up in Files search right away.
function reindexOne(f) {
  try { const st = fs.statSync(f), idx = loadSearchIdx(), e = indexDocx(f, fs.readFileSync(f), st); if (e) { idx.files[f] = slimEntry(e); searchSaveSoon(); } } catch { }
}
// Word files you can save cards into: those in the Files index, newest first.
function cutFiles() {
  const idx = loadSearchIdx(), roots = searchFolders();
  const files = Object.entries(idx.files).filter(([f, e]) => e.ext === '.docx' && roots.some(r => insideDir(r, f))).sort((a, b) => b[1].mtime - a[1].mtime).slice(0, 3000).map(([f]) => f);
  return { folders: roots, files };
}
// A cut card into the CardMirror speech doc, as a whole card in CardMirror's own markup.
const CM_HL = ['yellow', 'green', 'cyan', 'magenta', 'blue', 'red', 'darkBlue', 'darkCyan', 'darkGreen', 'darkMagenta', 'darkRed', 'darkYellow', 'darkGray', 'lightGray', 'black'];
function cardCMHTML(card) {
  const hl = CM_HL.includes(card.hl) ? card.hl : 'cyan';
  const h = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cite = (card.citeRuns || []).map(([f, t]) => f & 2 ? `<span class="pmd-cite">${h(t)}</span>` : h(t)).join('');
  const paras = [[]];
  for (const [f, t] of card.runs || []) String(t).split('\n').forEach((x, i) => { if (i) paras.push([]); if (x) paras[paras.length - 1].push([f, x]); });
  const run = ([f, t]) => { let x = h(t); if (f & 4) x = `<span class="pmd-highlight" data-highlight="${hl}">${x}</span>`; return (f & 3) === 3 ? `<span class="pmd-emphasis">${x}</span>` : f & 1 ? `<span class="pmd-underline">${x}</span>` : `<span data-half-points="16">${x}</span>`; };
  return `<div class="pmd-card"><h4 class="pmd-tag">${h(card.tag || '')}</h4><p class="pmd-cite-para">${cite}</p>${paras.filter(p => p.length).map(p => `<p class="pmd-card-body">${p.map(run).join('')}</p>`).join('')}</div>`;
}
async function cardToCM(card) {
  const t = await cmTarget(); if (!t.doc) return t.r;
  // the plain text is only for a CardMirror too old to read the markup: the tag line alone, as a tag
  const { r, doc } = await cmInsert(t.s, t.doc, { text: String(card.tag || ''), html: cardCMHTML(card), role: 'tag' });
  if (r.pending) return { ok: true, pending: 'consent' };
  if (r.ok) return cmDone(doc, t.speech);
  if (r.error === 'bad-request') return { ok: false, error: 'old-cardmirror' };
  return r;
}

/* ---------------- Tabroom: a tournament's rounds and pairings from its public postings ---------------- */
// Pairings pages are public. Entries and results need a login: if you sign in, Podium keeps only Tabroom's
// session cookie (in data/, readable by you alone), never your password, and only ever reads pages.
const TAB_SESSION = path.join(DATA, 'tabroom-session.json');
const TAB_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36 Podium';
let tabJar = null;
const tabSess = () => (tabJar = tabJar || readJSONSync(TAB_SESSION));
const tabSignedIn = () => !!Object.keys(tabSess().cookies || {}).length;
function tabTakeCookies(r, jar) {
  const list = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : (r.headers.get('set-cookie') ? r.headers.get('set-cookie').split(/,(?=\s*[\w-]+=)/) : []);
  for (const c of list) {
    const [nv, ...attrs] = c.split(';'), i = nv.indexOf('='); if (i < 1) continue;
    const n = nv.slice(0, i).trim(), v = nv.slice(i + 1).trim();
    const exp = attrs.map(a => a.trim()).find(a => /^expires=/i.test(a)), age = attrs.map(a => a.trim()).find(a => /^max-age=/i.test(a));
    const gone = !v || v === 'deleted' || (age && +age.split('=')[1] <= 0) || (exp && Date.parse(exp.split('=').slice(1).join('=')) < Date.now());
    if (gone) delete jar[n]; else jar[n] = v;
  }
}
const tabCookie = jar => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
async function tabGet(p, opt = {}) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
  const sess = opt.jar ? null : tabSess(), jar = opt.jar || (sess.cookies ? { ...sess.cookies } : {});
  try {
    let at = new URL(p, 'https://www.tabroom.com/'), r, method = opt.form ? 'POST' : 'GET', body = opt.form ? new URLSearchParams(opt.form).toString() : undefined;
    for (let hop = 0; hop < 6; hop++) {
      const headers = { 'User-Agent': TAB_UA, 'Accept': 'text/html' };
      if (Object.keys(jar).length) headers.Cookie = tabCookie(jar);
      if (body) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; headers.Origin = 'https://www.tabroom.com'; headers.Referer = 'https://www.tabroom.com/user/login/login.mhtml'; }
      r = await fetch(at, { signal: ac.signal, redirect: 'manual', method, body, headers });
      tabTakeCookies(r, jar);
      const loc = r.status >= 300 && r.status < 400 && r.headers.get('location'); if (!loc) break;
      at = new URL(loc, at); method = 'GET'; body = undefined;
      if (at.hostname !== 'www.tabroom.com' && at.hostname !== 'tabroom.com') return { error: 'Tabroom sent Podium somewhere else.' };
      if (/\/user\/login\/login/.test(at.pathname)) {
        if (opt.form) return { error: decodeEnt(at.searchParams.get('err') || '') || 'Tabroom didn’t take that email and password.', login: true };
        if (sess && sess.cookies && Object.keys(sess.cookies).length) { tabSignOut(true); return { error: 'Your Tabroom sign-in ran out. Sign in again in Tournaments.', login: true, expired: true }; }
        return { error: 'Tabroom needs a login for that page. Sign in to Tabroom in Tournaments to get it.', login: true };
      }
    }
    if (sess && sess.cookies && Object.keys(sess.cookies).length && tabCookie(jar) !== tabCookie(sess.cookies)) { sess.cookies = jar; try { writeJSON(TAB_SESSION, sess); } catch { } }
    if (!r.ok) return { error: `Tabroom answered ${r.status}.` };
    return { html: await r.text(), url: at.href, jar };
  } catch (e) { return { error: e.name === 'AbortError' ? 'Tabroom took too long to answer.' : 'Couldn’t reach Tabroom.' }; }
  finally { clearTimeout(t); }
}
// A judge's paradigm as text, from Tabroom's public paradigm page (no sign-in), so it can be read on a phone between rounds.
// The paradigm sits in a block whose class mentions "paradigm"; failing that, the text after a "Paradigm" heading up to
// the judging record.
function paradigmText(h) {
  h = String(h || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');
  let body = '';
  const m = h.match(/<div[^>]*class="[^"]*paradigm[^"]*"[^>]*>([\s\S]*)/i);
  if (m) body = m[1].split(/<h\d[^>]*>\s*(?:Full\s+)?Judging Record|<div[^>]*class="[^"]*(?:judgingrecord|record)[^"]*"|<table/i)[0];
  if (!body.replace(/<[^>]+>/g, '').trim()) { const i = h.search(/Paradigm Statement|<h\d[^>]*>\s*Paradigm/i); if (i >= 0) body = h.slice(i, i + 80000).split(/(?:Full\s+)?Judging Record|<table/i)[0].replace(/^[^>]*>/, ''); }
  return decodeEnt(body.replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>|<\/div>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<[^>]+>/g, ''))
    .replace(/^\s*Paradigm Statement\s*/i, '').replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
}
async function tabParadigm(first, last, link) {
  const own = /^https:\/\/(www\.)?tabroom\.com\/index\/paradigm\.html\?judge_person_id=\d+$/.test(String(link || ''));
  if (!own && !String(last || '').trim()) return { error: 'Add the judge’s name first.' };
  let r = await tabGet(own ? link : `/index/paradigm.html?search_first=${encodeURIComponent(first || '')}&search_last=${encodeURIComponent(last || '')}`, { jar: {} });
  if (r.error) return r;
  let text = paradigmText(r.html);
  if (!own) {
    const ids = [...new Set([...r.html.matchAll(/paradigm\.html\?judge_person_id=(\d+)/g)].map(x => x[1]))];
    if (ids.length > 1 && !/judge_person_id=\d+/.test(r.url)) return { error: `Tabroom has ${ids.length} judges by that name. Open the paradigm on Tabroom and paste its link into the judge’s paradigm link (Judge prefs).`, many: ids.length };
    if (ids.length === 1 && !/judge_person_id=\d+/.test(r.url)) { r = await tabGet('/index/paradigm.html?judge_person_id=' + ids[0], { jar: {} }); if (r.error) return r; text = paradigmText(r.html); }
  }
  return text ? { text, url: r.url } : { error: 'Tabroom has no paradigm written for that judge.', url: r.url };
}
// Sign in with the same form tabroom.com uses. The password goes to Tabroom and nowhere else.
async function tabSignIn(user, pass) {
  user = String(user || '').trim(); pass = String(pass || '');
  if (!user || !pass) return { error: 'Type your Tabroom email and password.' };
  const jar = {}, pg = await tabGet('/user/login/login.mhtml', { jar });
  if (pg.error) return pg;
  const form = {};
  const f = (pg.html.match(/<form\b[^>]*login_save[\s\S]*?<\/form>/i) || [pg.html])[0];
  for (const m of f.matchAll(/<input\b[^>]*>/gi)) { const a = htmlAttrs(m[0]); if ((a.type || '').toLowerCase() === 'hidden' && a.name) form[a.name] = decodeEnt(a.value || ''); }
  form.username = user; form.password = pass;
  const r = await tabGet('/user/login/login_save.mhtml', { jar, form });
  if (r.error) return r;
  if (!Object.keys(jar).length || /name=["']password["']/i.test(r.html) && /login_save/.test(r.html)) return { error: 'Tabroom didn’t take that email and password.' };
  const who = stripTags((r.html.match(/<span[^>]*class="[^"]*(?:username|name)[^"]*"[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '');
  tabJar = { cookies: jar, user: user.replace(/^(.).*(@.*)$/, '$1…$2'), name: who.slice(0, 60), at: Date.now() };
  writeJSON(TAB_SESSION, tabJar);
  return tabStatus();
}
function tabSignOut(quiet) {
  const had = tabSignedIn(), jar = { ...(tabSess().cookies || {}) };
  tabJar = {}; try { fs.unlinkSync(TAB_SESSION); } catch { }
  if (had && !quiet) tabGet('/user/login/logout.mhtml', { jar }).catch(() => { }); // ends the session on Tabroom too
  return tabStatus();
}
const tabStatus = () => { const s = tabSess(); return tabSignedIn() ? { signedIn: true, user: s.user || '', name: s.name || '', at: s.at || 0 } : { signedIn: false }; };
const tabId = s => { const m = String(s || '').match(/tourn_id=(\d+)/) || String(s || '').match(/^\s*(\d{3,9})\s*$/); return m ? m[1] : ''; };
// The tournament's name and every round it has posted, as "CX Round 1" and so on.
async function tabRounds(link) {
  const id = tabId(link); if (!id) return { error: 'Paste the tournament’s Tabroom link (it has tourn_id= in it).' };
  const g = await tabGet(`/index/tourn/postings/index.mhtml?tourn_id=${id}`); if (g.error) return g;
  const { name, rounds, eventIds } = tabRoundsParse(g.html);
  if (!rounds.length) return { error: 'No rounds are posted on Tabroom for that tournament yet.', id, name };
  return { id, name, rounds, events: [...new Set(rounds.map(r => r.event))], eventIds, signedIn: tabSignedIn() };
}
// The postings page's rounds and event ids. Podium Cloud (cloud/tabroom.js) has a copy for phone alerts: keep them the same.
function tabRoundsParse(h) {
  const seen = new Set(), rounds = [];
  for (const m of h.matchAll(/<a\b[^>]*round_id=(\d+)[^>]*>([\s\S]*?)<\/a>/g)) {
    const label = stripTags(m[2]); if (!label || seen.has(m[1])) continue; seen.add(m[1]);
    rounds.push({ id: m[1], label, event: label.split(' ')[0] });
  }
  const name = stripTags((h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1]) || '';
  // Each event's links sit in a block whose id is the event's id: entries pages need it.
  const eventIds = {};
  for (const m of h.matchAll(/<div\b[^>]*\beventListing\b[^>]*\bid="(\d+)"[^>]*>([\s\S]*?)<\/div>/g)) {
    const r = m[2].match(/round_id=\d+[^>]*>([\s\S]*?)<\/a>/); if (r) eventIds[stripTags(r[1]).split(' ')[0]] = m[1];
  }
  return { name, rounds, eventIds };
}
async function tabRound(tid, rid) {
  if (!/^\d+$/.test(String(tid)) || !/^\d+$/.test(String(rid))) return { error: 'Bad round.' };
  const g = await tabGet(`/index/tourn/postings/round.mhtml?tourn_id=${tid}&round_id=${rid}`); if (g.error) return g;
  return tabRoundParse(g.html);
}
// One round's pairings page. Podium Cloud (cloud/tabroom.js) has a copy for phone alerts: keep them the same.
function tabRoundParse(h) {
  const tb = (h.match(/<table\b[\s\S]*?<\/table>/) || [''])[0];
  const head = [...tb.matchAll(/<th\b[\s\S]*?<\/th>/g)].map(m => stripTags(m[0]).toLowerCase());
  const col = re => head.findIndex(c => re.test(c));
  let ai = col(/^(aff|pro|gov|prop)/), ni = col(/^(neg|con|opp)/); const ri = col(/^room/), ji = col(/judg/);
  const flip = ai < 0 || ni < 0; // sides decided by a coin flip: the two entry columns have no names
  if (flip) { const e = head.map((c, i) => i).filter(i => i !== ri && i !== ji && !/bracket|seed/.test(head[i])); ai = e[0]; ni = e[1]; }
  const pairs = [];
  for (const tr of (tb.match(/<tbody[\s\S]*?<\/tbody>/) || [''])[0].match(/<tr\b[\s\S]*?<\/tr>/g) || []) {
    const td = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    const cell = i => i >= 0 && td[i] != null ? stripTags(td[i]) : '';
    const aff = cell(ai), neg = cell(ni), room = cell(ri);
    if (!aff || !neg || /^bye$/i.test(room)) continue;
    const judges = ji >= 0 && td[ji] ? [...td[ji].matchAll(/<(?:div|span|a)\b[^>]*>([^<]+)</g)].map(m => m[1].replace(/\s+/g, ' ').trim()).filter(x => x && !/^no code$/i.test(x)) : [];
    pairs.push({ aff, neg, room, judge: [...new Set(judges)].join(', ') || (cell(ji) === 'No Code' ? '' : cell(ji)) });
  }
  return { pairs, flip, elim: /elimination round|this round is the final/i.test(h), start: tabStartTime(h) };
}
// "Rounds Start … Sat 12:45 PM" at the top of a round's pairings: the weekday and 24-hour time ("Sat", "12:45"), for round reminders.
function tabStartTime(h) {
  // Tabroom writes the tournament's own time zone after the time ("12:45 PM CST"); keep it so an online
  // tournament in another zone lands at the right local time (tAtFrom in tourn.js)
  const m = String(h || '').match(/Rounds?\s+Start[\s\S]{0,600}?\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\.?\s+(\d{1,2}):(\d{2})\s*([AP])\.?M\.?(?:\s+(AK[SD]T|H[SD]T|[ECMP][SD]T))?/i);
  if (!m) return null;
  let hh = +m[2] % 12; if (m[4].toUpperCase() === 'P') hh += 12;
  return { dow: m[1].slice(0, 1).toUpperCase() + m[1].slice(1, 3).toLowerCase(), time: String(hh).padStart(2, '0') + ':' + m[3], tz: m[5] ? m[5].toUpperCase() : '' };
}
// Upcoming tournaments: Tabroom's public front page, by state or circuit. Kept for an hour per filter.
const tabUpCache = new Map();
function tabUpParse(h) {
  // The page as Tabroom sends it (no <tbody>, sometimes no sort keys): read every row that links a tournament.
  const at = h.search(/id\s*=\s*["']?tournlist/i);
  const tb = at >= 0 ? h.slice(at, (h.indexOf('</table>', at) + 1 || h.length + 1) - 1) : h;
  const out = [], seen = new Set(), now = Date.now();
  for (const tr of tb.match(/<tr\b[\s\S]*?(?=<tr\b|<\/tbody>|<\/table>|$)/gi) || []) {
    const td = [...tr.matchAll(/<td\b([^>]*)>([\s\S]*?)(?:<\/td>|(?=<td\b)|$)/gi)];
    if (td.length < 4) continue;
    const id = (tr.match(/tourn_id=(\d+)/) || [])[1]; if (!id || seen.has(id)) continue;
    const key = (td[0][1].match(/data-text\s*=\s*["']?(\d{4})-(\d+)/) || []), wk = +key[2] || 0;
    const ds = stripTags(td[0][2]).split(/\s*[-–]\s*/).map(x => x.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/)).filter(Boolean);
    if (!ds.length) continue;
    seen.add(id);
    const m0 = +ds[0][1], d0 = +ds[0][2]; let y;
    if (ds[0][3]) y = +ds[0][3] < 100 ? 2000 + +ds[0][3] : +ds[0][3];
    else if (key[1]) { y = +key[1]; if (m0 === 12 && wk <= 2) y--; else if (m0 === 1 && wk >= 50) y++; } // the sort key counts weeks, which can spill across new year
    else { // no year anywhere: the one that puts it closest to the next few months
      const ny = new Date(now).getFullYear(), aim = now + 60 * 86400000;
      y = [ny - 1, ny, ny + 1].sort((a, b) => Math.abs(new Date(a, m0 - 1, d0) - aim) - Math.abs(new Date(b, m0 - 1, d0) - aim))[0];
    }
    const iso = (yy, m, d) => `${yy}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const start = iso(y, m0, +ds[0][2]), e = ds[ds.length - 1], end = iso(+e[1] < m0 ? y + 1 : y, +e[1], +e[2]);
    const mode = (stripTags((td[4] || [])[2] || '').match(/\b([OPH])\b/) || [])[1] || '';
    const reg = stripTags((td[5] || [])[2] || '').replace(/\s+/g, ' ').trim();
    out.push({ id, name: stripTags(td[1][2]), start, end, city: stripTags(td[2][2]), loc: stripTags(td[3][2]), mode: { O: 'Online', P: 'In person', H: 'Hybrid' }[mode] || '', reg });
  }
  return out;
}
function tabUpOptions(h, name) {
  const s = (h.match(new RegExp(`<select\\b[^>]*name="${name}"[\\s\\S]*?<\\/select>`)) || [''])[0];
  return [...s.matchAll(/<option\b[^>]*value="([^"]+)"[^>]*>([\s\S]*?)<\/option>/g)].map(m => [m[1], stripTags(m[2])]).filter(o => o[1]);
}
async function tabUpcoming(state, circuit) {
  state = /^[A-Z]{2}(-[A-Z]{2,3})?$/.test(String(state || '')) ? state : ''; circuit = /^\d{1,5}$/.test(String(circuit || '')) ? String(circuit) : '';
  const k = state + '|' + circuit, c = tabUpCache.get(k);
  if (c && Date.now() - c.at < 3600000) return c.v;
  const g = await tabGet(`/index/index.mhtml?state=${state}&country=&circuit_id=${circuit}&year=0`, { jar: {} }); // public page: no sign-in sent
  if (g.error) return c ? c.v : g;
  const list = tabUpParse(g.html);
  if (!list.length) {
    try { fs.writeFileSync(path.join(DATA, 'tabroom-list-unread.html'), g.html.slice(0, 2e6), { mode: 0o600 }); } catch { } // kept locally to see what Tabroom sent
    return { error: /challenge|captcha|cloudflare|just a moment/i.test(g.html) ? 'Tabroom asked for a browser check, so Podium can’t read its list right now. Try Refresh in a few minutes.' : 'Couldn’t read Tabroom’s tournament list.' };
  }
  const v = { list, states: tabUpOptions(g.html, 'state'), circuits: tabUpOptions(g.html, 'circuit_id'), at: Date.now() };
  tabUpCache.set(k, { at: Date.now(), v }); return v;
}
// A table's header names and body rows (cells as HTML).
function tabTable(h, want) {
  for (const tb of h.match(/<table\b[\s\S]*?<\/table>/g) || []) {
    const head = [...tb.matchAll(/<th\b[\s\S]*?<\/th>/g)].map(m => stripTags(m[0]).toLowerCase());
    if (want && !want(head)) continue;
    const rows = ((tb.match(/<tbody[\s\S]*?<\/tbody>/) || [tb])[0].match(/<tr\b[\s\S]*?<\/tr>/g) || []).map(tr => [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1])).filter(r => r.length);
    return { head, rows };
  }
  return { head: [], rows: [] };
}
const AFF_W = /^(aff|pro|gov|prop|affirmative|government|proposition)$/i, NEG_W = /^(neg|con|opp|negative|opposition)$/i;
// Winners and ballots for one round (needs the sign-in).
async function tabResults(tid, rid) {
  if (!/^\d+$/.test(String(tid)) || !/^\d+$/.test(String(rid))) return { error: 'Bad round.' };
  if (!tabSignedIn()) return { error: 'Sign in to Tabroom to get results.', login: true };
  const g = await tabGet(`/index/tourn/results/round_results.mhtml?tourn_id=${tid}&round_id=${rid}`); if (g.error) return g;
  const { head, rows } = tabTable(g.html, hd => hd.some(c => /^(aff|pro|gov|prop|entry|team|neg|con)/.test(c)));
  const col = re => head.findIndex(c => re.test(c));
  let ai = col(/^(aff|pro|gov|prop)\b(?!.*(pt|point|spk|speak|rank))/), ni = col(/^(neg|con|opp)\b(?!.*(pt|point|spk|speak|rank))/);
  if (ai < 0 || ni < 0) { const e = head.map((c, i) => /entry|team|^$/.test(c) ? i : -1).filter(i => i >= 0); ai = e[0] ?? 0; ni = e[1] ?? 1; }
  const ap = col(/^(aff|pro|gov).*(pt|point|spk|speak)/), np = col(/^(neg|con|opp).*(pt|point|spk|speak)/);
  const out = [];
  for (const td of rows) {
    const cell = i => i >= 0 && td[i] != null ? stripTags(td[i]) : '';
    const aff = cell(ai), neg = cell(ni); if (!aff || !neg) continue;
    let a = 0, n = 0;
    td.forEach((c, i) => {
      if (i === ai || i === ni) return;
      for (const w of stripTags(c.replace(/<(br|div|p|span|td)\b/gi, ' $&')).split(/[\s,;|/]+/)) { if (AFF_W.test(w)) a++; else if (NEG_W.test(w)) n++; }
      const named = stripTags(c).trim(); if (named === aff) a++; else if (named === neg) n++;
    });
    const rec = td.map(c => stripTags(c)).join(' ').match(/\b([0-3])\s*-\s*([0-3])\b/);
    if (!a && !n) continue;
    const win = a > n ? 'A' : n > a ? 'N' : ''; if (!win) continue;
    const r = { aff, neg, win, ballots: rec ? `${Math.max(+rec[1], +rec[2])}-${Math.min(+rec[1], +rec[2])}` : (a + n > 1 ? `${Math.max(a, n)}-${Math.min(a, n)}` : '') };
    const pts = i => { const v = cell(i).match(/\d{2}(\.\d+)?/g); return v ? +(v.map(Number).filter(x => x >= 20 && x <= 30).reduce((s, x, _, l) => s + x / l.length, 0)).toFixed(1) || null : null; };
    if (ap >= 0 || np >= 0) r.spk = { aff: pts(ap) || '', neg: pts(np) || '' };
    out.push(r);
  }
  return { results: out };
}
// Every entry in an event, with its school (needs the sign-in).
async function tabEntries(tid, eid) {
  if (!/^\d+$/.test(String(tid)) || !/^\d+$/.test(String(eid))) return { error: 'Bad event.' };
  if (!tabSignedIn()) return { error: 'Sign in to Tabroom to get entries.', login: true };
  const g = await tabGet(`/index/tourn/fields.mhtml?tourn_id=${tid}&event_id=${eid}`); if (g.error) return g;
  const { head, rows } = tabTable(g.html, hd => hd.some(c => /school|institution/.test(c)));
  const si = head.findIndex(c => /school|institution/.test(c)), ci = [/^code$/, /code/, /^entry$/].map(re => head.findIndex(c => re.test(c))).find(i => i >= 0) ?? -1;
  const ni = head.findIndex((c, i) => i !== ci && /^(name|names|entry|entry name|competitors?)$/.test(c)); // Tabroom calls the debaters' names "Entry"

  const entries = rows.map(td => { const c = i => i >= 0 && td[i] != null ? stripTags(td[i]) : ''; return { code: c(ci >= 0 ? ci : ni), name: c(ni), school: c(si) }; }).filter(e => e.code);
  return { entries };
}

// A tournament's events (public, before any round is posted): Scouting picks one, then reads its entries.
async function tabEvents(link) {
  const id = tabId(link); if (!id) return { error: 'Paste the tournament’s Tabroom link (it has tourn_id= in it).' };
  const g = await tabGet(`/index/tourn/events.mhtml?tourn_id=${id}`); if (g.error) return g;
  const seen = new Set(), events = [];
  for (const m of g.html.matchAll(/<a\b[^>]*href="[^"]*events\.mhtml\?event_id=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
    const name = stripTags(m[2]); if (!name || seen.has(m[1])) continue; seen.add(m[1]); events.push({ id: m[1], name });
  }
  const name = stripTags((g.html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1]) || '';
  if (!events.length) return { error: 'Tabroom lists no events for that tournament.', id, name };
  return { id, name, events, signedIn: tabSignedIn() };
}

/* ---------------- Engine: talk to Claude Code with the debate-engine skill ---------------- */
// The Engine tab runs Claude Code (the `claude` command, signed in with your Claude account) on this
// computer in headless mode, so the debate-engine skill can research, run its script and write .docx files.
const ENGINE_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill', 'TodoWrite',
  'Bash(python3:*)', 'Bash(python:*)', 'Bash(pip3 install:*)', 'Bash(pip install:*)', 'Bash(python3 -m pip install:*)',
  // the skill copies its script next to the files it makes, saves sources and downloads articles
  'Bash(cd:*)', 'Bash(ls:*)', 'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(mv:*)', 'Bash(cat:*)', 'Bash(head:*)', 'Bash(tail:*)', 'Bash(wc:*)',
  'Bash(grep:*)', 'Bash(find:*)', 'Bash(sort:*)', 'Bash(echo:*)', 'Bash(touch:*)', 'Bash(file:*)', 'Bash(unzip:*)', 'Bash(curl:*)', 'Bash(pdftotext:*)', 'Bash(textutil:*)'];
const ENGINE_PROMPT = `You are running inside Podium, a debate app, in its Engine tab. The person is a debater talking to you in a chat panel.
For debate work (cutting or finding cards, building files and blocks, 1ACs, theory, opponent prep, explaining arguments) use the debate-engine skill and follow it.
Save every file you make in the current working folder unless the person names another folder; Podium shows the new files under your reply with buttons to open them.
Files the person attached are in the "uploads" folder of the working folder.
When the job is cards, blocks, shells, extensions, a 1AC, theory or any other debate file, make the real .docx with the skill's script (copy scripts/cut_cards.py from the skill's folder into the working folder and run it), then say in a line or two what's in it. Don't paste whole cards into the chat instead of making the file.
You run without anyone to approve permission prompts. Deleting files isn't allowed; if a step is refused, find another way or say what was refused.
Answer in short Markdown suited to a chat panel. Ask a question only when you cannot go on without the answer.`;
const engineRuns = new Map();
function enginePromptFile() { const f = path.join(DATA, 'engine-prompt.md'); try { if (fs.readFileSync(f, 'utf8') === ENGINE_PROMPT) return f; } catch { } fs.writeFileSync(f, ENGINE_PROMPT); return f; }
const homeP = (...p) => path.join(os.homedir(), ...p);
const tilde = p => String(p || '').trim().replace(/^~(?=$|[\/\\])/, os.homedir());
let claudePath = null;
function findClaude() {
  if (claudePath && fs.existsSync(claudePath)) return claudePath;
  const win = process.platform === 'win32';
  const tries = win ? [path.join(process.env.APPDATA || '', 'npm', 'claude.cmd'), homeP('.local', 'bin', 'claude.exe'), homeP('.claude', 'local', 'claude.exe')]
    : [homeP('.claude', 'local', 'claude'), homeP('.local', 'bin', 'claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude', homeP('.npm-global', 'bin', 'claude'), homeP('.bun', 'bin', 'claude'), '/usr/bin/claude'];
  for (const t of tries) if (t && fs.existsSync(t)) return (claudePath = t);
  try {
    // Podium may start from the Dock or at login, with a short PATH: ask the login shell.
    const out = win ? execFileSync('where', ['claude'], { encoding: 'utf8', timeout: 5000 })
      : execFileSync(process.env.SHELL || '/bin/zsh', ['-lc', 'command -v claude'], { encoding: 'utf8', timeout: 8000 });
    const p = out.split(/\r?\n/).map(s => s.trim()).find(s => s && fs.existsSync(s));
    if (p) return (claudePath = p);
  } catch { }
  return null;
}
// The debate-engine plugin: installed in Claude Code (loads by itself), or a folder Podium points Claude Code at.
function isEnginePlugin(dir) {
  try { const j = JSON.parse(fs.readFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), 'utf8')); return j.name === 'debate-engine'; } catch { return false; }
}
function findEngine(custom) {
  custom = tilde(custom);
  if (custom) return isEnginePlugin(custom) ? { dir: custom, installed: false } : null;
  const walk = (dir, depth) => {
    if (isEnginePlugin(dir)) return dir;
    if (!depth) return null;
    let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    for (const e of ents) if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') { const r = walk(path.join(dir, e.name), depth - 1); if (r) return r; }
    return null;
  };
  const inst = walk(homeP('.claude', 'plugins'), 6);
  if (inst) return { dir: inst, installed: true };
  for (const base of ['Documents', 'Desktop', 'Developer', 'GitHub', 'Projects', 'code', '']) {
    for (const name of ['Debate-Engine', 'debate-engine', 'Debate Engine']) {
      const d = homeP(base, name); if (isEnginePlugin(d)) return { dir: d, installed: false };
    }
  }
  return null;
}
function engineDir(custom) {
  const d = tilde(custom) || homeP('Documents', 'Podium Engine');
  fs.mkdirSync(path.join(d, 'uploads'), { recursive: true });
  return d;
}
const insideDir = (dir, f) => { const r = path.relative(dir, f); return r && !r.startsWith('..') && !path.isAbsolute(r); };
function listNewFiles(dir, since) {
  const out = [];
  const walk = (d, depth) => {
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.') || e.name === 'uploads' || e.name === 'node_modules') continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (depth) walk(f, depth - 1); continue; }
      // only what you'd open: not the script and specs the skill works with
      if (!/\.(docx?|pdf|xlsx?|pptx?|txt|md|rtf|csv|html?)$/i.test(e.name)) continue;
      try { const st = fs.statSync(f); if (st.mtimeMs >= since - 1000) out.push({ name: path.relative(dir, f), path: f, size: st.size }); } catch { }
    }
  };
  walk(dir, 2);
  return out.slice(0, 30);
}
async function engineStatus(st) {
  const s = (st && st.settings) || {};
  const claude = findClaude(), eng = findEngine(s.enginePath || '');
  let dir = null; try { dir = engineDir(s.engineDir || ''); } catch { }
  return { claude: !!claude, claudePath: claude, engine: eng, dir, python: await hasPython(), signedIn: claude ? await signedIn(claude) : false, platform: process.platform, git: await hasGit(), setup: setupState() };
}
// Whether Claude Code is signed in (true / false), or null if this version of Claude Code can't say.
let signedCache = null;
// These checks run other programs: they wait beside the server instead of holding up every other request.
const runOk = (cmd, args, ms) => new Promise(ok => execFile(cmd, args, { encoding: 'utf8', timeout: ms, windowsHide: true }, (e, out) => ok({ ok: !e, out: String(out || '') })));
async function signedIn(claude) {
  if (signedCache && Date.now() - signedCache.t < 20000) return signedCache.v;
  let v = null;
  const r = await runOk(claude, ['auth', 'status', '--json'], 10000);
  try { const j = JSON.parse(r.out); if (typeof j.loggedIn === 'boolean') v = j.loggedIn; } catch { }
  signedCache = { t: Date.now(), v }; return v;
}
async function hasGit() {
  if (process.platform === 'darwin' && !(await runOk('xcode-select', ['-p'], 5000)).ok) return false; // without the Command Line Tools, git only opens Apple's installer
  return (await runOk('git', ['--version'], 8000)).ok;
}

/* ---------------- Files: search your own folders for files and cards ---------------- */
// You add folders (Dropbox, a backfile folder, Documents...). Podium reads them into data/search-index-3.json:
// every file's name, and the text of Word, text and Markdown files (and PDFs when pdftotext is installed).
// Word files are split into cards: tag, cite, the card text with its highlighting, and the pocket, hat and
// block headings above it. Nothing leaves your computer.
const SEARCH_INDEX = path.join(DATA, 'search-index-3.json'); // its own name, so an older version's (maybe huge) index is never read
// The index is kept in memory, so it has a limit (in characters). Past it, the oldest files are found by name only.
const SEARCH_MAX = +process.env.PODIUM_SEARCH_MAX || 300e6;
const SEARCH_EXT = new Set(['.docx', '.doc', '.pdf', '.txt', '.md', '.rtf', '.xlsx', '.pptx', '.odt', '.html', '.htm', '.csv']);
const SEARCH_SKIP_DIR = /^(\.|node_modules$|__pycache__$|Library$|AppData$|\$RECYCLE\.BIN$|System Volume Information$)/;
let searchIdx = null, searchScan = { running: false, done: 0, total: 0, error: null, started: 0 };
function searchFolders() { const s = (stateMem.settings !== undefined ? stateMem.settings : (stateMem.settings = readJSONSync(STATE_FILE).settings || {})) || {}; return (Array.isArray(s.searchFolders) ? s.searchFolders : []).map(tilde).filter(Boolean); }
const SEARCH_IDX_V = 3; // 3: a card's formatting is read from its file when it's opened, not kept here
function loadSearchIdx() { if (!searchIdx) searchIdx = readJSONSync(SEARCH_INDEX); if (!searchIdx || !searchIdx.files || searchIdx.v !== SEARCH_IDX_V) searchIdx = { v: SEARCH_IDX_V, files: {}, at: 0 }; return searchIdx; }

// a small reader for .docx files (they're zip files)
function readZipEntries(buf, want) {
  const zlib = require('zlib'), out = {};
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return out;
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < n && p + 46 <= buf.length; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    if (want.includes(name)) {
      const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), data = buf.subarray(start, start + csize);
      try { out[name] = (method === 0 ? data : zlib.inflateRawSync(data)).toString('utf8'); } catch { }
    }
    p += 46 + nl + xl + cl;
  }
  return out;
}
const xmlText = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
// Paragraphs of a Word file: heading level (1 pocket, 2 hat, 3 block, 4 tag), text, the bold lead (the cite's
// author and year), and the text again with highlighted parts between \u0001 and \u0002.
// How a run looks, as bits: 1 underlined, 2 bold, 4 highlighted. Verbatim's Underline, Emphasis and cite styles included.
function runFlags(rpr, styleName) {
  let f = 0;
  if (/<w:u\s+w:val="(?!none|0|false)[^"]+"/.test(rpr) || /underline|emphasis/.test(styleName)) f |= 1;
  if (/<w:b(?:\s+w:val="(?!0|false)[^"]*")?\s*\/>/.test(rpr) || /emphasis|strong|cite|bold/.test(styleName)) f |= 2;
  if (/<w:highlight w:val="(?!none)[^"]+"/.test(rpr) || /<w:shd [^>]*w:fill="(?!auto|FFFFFF)[0-9A-F]{6}"/i.test(rpr)) f |= 4;
  if (/<w:strike(?:\s+w:val="(?!0|false)[^"]*")?\s*\/>/.test(rpr)) f |= 64;
  if (/<w:vertAlign w:val="superscript"/.test(rpr)) f |= 128; else if (/<w:vertAlign w:val="subscript"/.test(rpr)) f |= 256;
  const cm = rpr.match(/<w:color w:val="([0-9A-Fa-f]{6})"/); // a font color: the nearest of the Docs ribbon's seven (black and near-black stay plain)
  if (cm) {
    const rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), c = rgb(cm[1]);
    if (Math.max(...c) > 60) { let best = 0, bd = Infinity; ['C00000', '0070C0', '00B050', 'ED7D31', '7030A0', '7F7F7F', '008080'].forEach((h, k) => { const d = rgb(h).reduce((s, v, i) => s + (v - c[i]) ** 2, 0); if (d < bd) { bd = d; best = k + 1; } }); f |= best << 9; }
  }
  return f;
}
function docxParas(buf) {
  const z = readZipEntries(buf, ['word/document.xml', 'word/styles.xml']), xml = z['word/document.xml'];
  if (!xml) return null;
  const names = {}, sflags = {};
  for (const m of (z['word/styles.xml'] || '').matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const nm = m[2].match(/<w:name w:val="([^"]+)"/); names[m[1]] = (nm ? nm[1] : m[1]).toLowerCase();
    sflags[m[1]] = runFlags((m[2].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || ['', ''])[1], names[m[1]]);
  }
  const out = [];
  for (const pm of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const px = pm[1], ps = px.match(/<w:pStyle w:val="([^"]+)"/), sn = ps ? (names[ps[1]] || ps[1]).toLowerCase() : '';
    const hm = sn.match(/heading\s*(\d)/);
    // Verbatim's and CardMirror's styles: Pocket, Hat, Block, Tag (Analytic is a tag that isn't a card), Undertag under a tag
    const level = /pocket|^title$/.test(sn) ? 1 : /\bhat\b/.test(sn) ? 2 : /\bblock\b/.test(sn) ? 3 : /undertag/.test(sn) ? 5 : /\btag\b|analytic/.test(sn) ? 4 : hm ? (+hm[1] <= 5 ? +hm[1] : 0) : 0;
    let text = '', marked = '', lead = '', leading = true; const runs = [];
    for (const rm of px.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)) {
      const rx = rm[1];
      let t = '';
      for (const tm of rx.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)\b[^>]*\/>/g)) t += tm[2] ? ' ' : xmlText(tm[1]);
      if (!t) continue;
      const rpr = (rx.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || ['', ''])[1];
      const rs = rpr.match(/<w:rStyle w:val="([^"]+)"/), rsn = rs ? (names[rs[1]] || rs[1]).toLowerCase() : '';
      // the run's own settings win over its character style's (w:b w:val="0" turns bold off)
      const own = runFlags(rpr, ''), off = f => new RegExp(`<w:${f}\\s+w:val="(0|false|none)"`).test(rpr);
      let fl = (rs ? sflags[rs[1]] || 0 : 0) | own;
      if (off('u')) fl &= ~1; if (off('b')) fl &= ~2;
      const bold = !!(fl & 2) || /cite|strong/.test(rsn), hl = !!(fl & 4);
      if (!bold && t.trim()) leading = false;
      if (bold && leading) lead += t;
      text += t; marked += hl ? '\u0001' + t + '\u0002' : t;
      const last = runs[runs.length - 1]; if (last && last[0] === fl) last[1] += t; else runs.push([fl, t]);
    }
    const num = px.match(/<w:numPr>[\s\S]*?<w:numId w:val="(\d+)"/);
    out.push({ list: num && num[1] !== '0' ? num[1] : '', level, an: level === 4 && /analytic/.test(sn), text: text.replace(/\s+/g, ' ').trim(), marked: marked.replace(/\u0002\u0001/g, '').replace(/[ \t]+/g, ' ').trim(), lead: lead.trim(), runs });
  }
  return out;
}
// The kind of argument from the words around it (file name and headings).
const POSITIONS = [
  ['theory', /\btheory\b|\bcondo\b|conditionality|\bpics? (good|bad)\b|\bspec\b|\bvagueness\b|disclosure|\bfiat\b/i],
  ['t', /(^|[\s_\-—–(])T(?=$|[\s_\-—–:)])|topicality|\bt[- ]?(subsets|substantial|its|should|resolved)\b|\bvoters?\b.*\bt\b/i],
  ['k', /(^|[\s_\-—–(])K(?=$|[\s_\-—–:)])|kritik|\bcap(italism)?\b|\bsecur(ity|itization)\b|\bbiopower\b|\bneolib|\bafropess|\bsettler|\bfem(inism)?\b|\bqueer|\bpsycho|\bbaudrillard|\bheidegger|\bfoucault|\bthe alt(ernative)?\b|\bframework\b/i],
  ['cp', /(^|[\s_\-—–(])CP(?=$|[\s_\-—–:)s])|counter-?plans?\b|\bpic\b|\bconsult\b|\badvantage cp\b|\bstates cp\b/i],
  ['da', /(^|[\s_\-—–(])DA(?=$|[\s_\-—–:)s])|disad(vantage)?s?\b|\bpolitics\b|\belections?\b|\bmidterms?\b|\bptx\b|\bspending\b|\btradeoff\b|\bfed da\b/i],
  ['impact', /impact turns?|\bde-?dev\b|\bspark\b|\bwarming good\b|\bheg(emony)? bad\b|\bgrowth bad\b/i],
  ['case', /case negs?\b|\bcase (turns|defense|answers)\b|\bsolvency (takeouts|deficits)\b|\b(at|a2)[: ]+(the )?aff\b/i],
  ['aff', /(^|[\s_\-—–(])(aff|1ac|2ac|1ar|2ar)(?=$|[\s_\-—–:)s])|\badvantage\b|\bplan text\b|\binherency\b|\bsolvency\b/i],
];
function positionOf(...texts) {
  const t = texts.filter(Boolean).join('  ');
  for (const [k, re] of POSITIONS) if (re.test(t)) return k;
  return 'other';
}
function indexDocx(file, buf, stat) {
  const paras = docxParas(buf); if (!paras) return null;
  const name = path.basename(file), cards = [], heads = { 1: '', 2: '', 3: '' };
  let card = null, text = '';
  const push = () => { if (card) { card.text = card.text.slice(0, 6000); delete card.rlen; cards.push(card); } card = null; };
  paras.forEach((p, i) => {
    if (!p.text) return;
    text += p.text + '\n';
    if (p.level >= 1 && p.level <= 3) { push(); heads[p.level] = p.text; for (let l = p.level + 1; l <= 3; l++) heads[l] = ''; return; }
    if (p.level === 5) return; // an undertag: not the card's cite
    if (p.level === 4) { push(); card = { tag: p.text.slice(0, 600), cite: '', author: '', text: '', pocket: heads[1], hat: heads[2], block: heads[3], i, citeRuns: [], runs: [], rlen: 0 }; return; }
    if (!card) return;
    if (!card.cite && !card.text) { card.cite = p.text.slice(0, 600); card.author = p.lead.slice(0, 120).replace(/[\s,.;:–—-]+$/, ''); card.citeRuns = p.runs; return; }
    card.text += (card.text ? '\n' : '') + p.marked;
    if (card.rlen < 12000) { if (card.runs.length) card.runs.push([0, '\n']); for (const r of p.runs) { card.runs.push(r); card.rlen += r[1].length; } }
  });
  push();
  for (const c of cards) c.pos = positionOf(c.block, c.hat, c.pocket, name);
  return { name, ext: '.docx', size: stat.size, mtime: stat.mtimeMs, pos: positionOf(name, ...paras.filter(p => p.level && p.level < 4).slice(0, 6).map(p => p.text)), text: text.slice(0, 200000), cards };
}
// Reads a file's text without holding up the app (the PDF and Word readers run as separate programs).
const execText = (cmd, args, ms) => new Promise(ok => execFile(cmd, args, { encoding: 'utf8', timeout: ms, maxBuffer: 20e6, windowsHide: true }, (e, out) => ok(e ? '' : String(out || '').slice(0, 200000))));
async function plainText(file, ext) {
  try {
    if (['.txt', '.md', '.csv'].includes(ext)) return (await fs.promises.readFile(file, 'utf8')).slice(0, 200000);
    if (ext === '.html' || ext === '.htm') return (await fs.promises.readFile(file, 'utf8')).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200000);
    if (ext === '.pdf') return await execText('pdftotext', ['-q', '-l', '60', file, '-'], 20000);
    if ((ext === '.doc' || ext === '.rtf' || ext === '.odt') && process.platform === 'darwin') return await execText('textutil', ['-convert', 'txt', '-stdout', file], 20000);
  } catch { }
  return '';
}
// What the index keeps of a file. Going through JSON matters: text cut out of a Word file otherwise holds the whole
// unzipped file in memory for as long as Podium runs.
function slimEntry(e) {
  const json = JSON.stringify(e, (k, v) => k === 'runs' || k === 'citeRuns' ? undefined : v);
  return { ...JSON.parse(json), sz: json.length };
}
const nameOnly = (f, ext, st) => ({ name: path.basename(f), ext, size: st.size, mtime: st.mtimeMs, pos: positionOf(path.basename(f)), text: '', cards: [], lite: true });
const searchUsed = idx => Object.values(idx.files).reduce((n, e) => n + (e.sz || 0), 0);
// One file's index entry: a Word file's cards, or any other file's text.
async function indexFile(f, ext, st) {
  try {
    const entry = ext === '.docx' && st.size < 60e6 ? indexDocx(f, await fs.promises.readFile(f), st) : null;
    return slimEntry(entry || { name: path.basename(f), ext, size: st.size, mtime: st.mtimeMs, pos: positionOf(path.basename(f)), text: st.size < 60e6 ? await plainText(f, ext) : '', cards: [] });
  } catch { return { name: path.basename(f), ext, size: st.size, mtime: st.mtimeMs, pos: positionOf(path.basename(f)), text: '', cards: [] }; }
}
// Walks the folders and reads new or changed files. Files that haven't changed keep their entry.
let searchAgain = false;
// The folder walk and file reading, given an index to bring up to date. Returns what changed.
async function scanFolders(idx, roots, progress) {
  const seen = new Set(), todo = [], lite = [], changed = {};
  {
    let n = 0;
    const walk = async (dir, depth) => {
      if (depth > 12 || todo.length + seen.size > 40000) return;
      let ents = []; try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (++n % 400 === 0) await new Promise(r => setImmediate(r)); // checking a big folder never holds up the app
        const f = path.join(dir, e.name);
        if (e.isDirectory()) { if (!SEARCH_SKIP_DIR.test(e.name)) await walk(f, depth + 1); continue; }
        const ext = path.extname(e.name).toLowerCase();
        if (!e.isFile() || !SEARCH_EXT.has(ext) || e.name.startsWith('~$') || e.name.startsWith('.')) continue;
        if (seen.has(f)) continue; seen.add(f);
        let st; try { st = fs.statSync(f); } catch { continue; }
        const old = idx.files[f];
        if (!old || old.mtime !== st.mtimeMs || old.size !== st.size) todo.push([f, ext, st]);
        else if (old.lite) lite.push([f, ext, st]);
      }
    };
    for (const r of roots) await walk(r, 0);
    const removedList = []; for (const f of Object.keys(idx.files)) if (!seen.has(f)) { delete idx.files[f]; removedList.push(f); }
    let used = searchUsed(idx), done = 0;
    if (used < SEARCH_MAX * 0.8) todo.push(...lite); // there's room again for files kept by name only
    todo.sort((a, b) => b[2].mtimeMs - a[2].mtimeMs); // newest first, so a full index leaves out the oldest
    progress(0, todo.length);
    for (const [f, ext, st] of todo) {
      used -= (idx.files[f] && idx.files[f].sz) || 0;
      idx.files[f] = changed[f] = used < SEARCH_MAX ? await indexFile(f, ext, st) : nameOnly(f, ext, st);
      used += changed[f].sz || 0;
      progress(++done, todo.length); await new Promise(r => setImmediate(r));
    }
    idx.at = Date.now();
    if (todo.length || removedList.length) { fs.mkdirSync(DATA, { recursive: true }); await fs.promises.writeFile(SEARCH_INDEX + '.tmp', JSON.stringify(idx)); await fs.promises.rename(SEARCH_INDEX + '.tmp', SEARCH_INDEX); }
    return { changed, removed: removedList, at: idx.at };
  }
}
// In the background thread: read the index from disk, bring it up to date, write it, report what changed.
function searchThreadMain() {
  (async () => {
    let idx = readJSONSync(SEARCH_INDEX); if (!idx || !idx.files || idx.v !== SEARCH_IDX_V) idx = { v: SEARCH_IDX_V, files: {}, at: 0 };
    let last = 0;
    try {
      const r = await scanFolders(idx, WT.workerData.roots, (done, total) => { if (!done || done === total || Date.now() - last > 300) { last = Date.now(); WT.parentPort.postMessage({ progress: [done, total] }); } });
      WT.parentPort.postMessage({ result: r });
    } catch (e) { WT.parentPort.postMessage({ error: e.message }); }
  })();
}
// Checks your folders in a background thread, so reading thousands of PDFs and Word files never holds up the rest
// of Podium (the recorder, Tournaments, saving). If threads aren't available, it checks here, a little at a time.
async function runSearchScan() {
  if (searchScan.running) { searchAgain = true; return; }
  const roots = searchFolders();
  searchScan = { running: true, done: 0, total: 0, error: null, started: Date.now() };
  const progress = (d, t) => { searchScan.done = d; searchScan.total = t; };
  try {
    let r = null;
    try {
      r = await new Promise((ok, fail) => {
        const w = new WT.Worker(__filename, { workerData: { podiumSearch: true, roots }, argv: [], env: { ...process.env, DD_NO_AUTOUPDATE: '1' }, resourceLimits: { maxOldGenerationSizeMb: +process.env.PODIUM_SEARCH_HEAP || 2048 } });
        let got = false;
        w.on('message', m => { if (m.progress) progress(...m.progress); else if (m.result) { got = true; ok(m.result); w.terminate(); } else if (m.error) { got = true; fail(new Error(m.error)); w.terminate(); } });
        w.on('error', e => { if (!got) { got = true; fail(Object.assign(e, { thread: true })); } });
        w.on('exit', () => { if (!got) { got = true; fail(Object.assign(new Error('the folder check stopped'), { thread: true })); } });
      });
      if (searchIdx) { for (const [f, e] of Object.entries(r.changed)) searchIdx.files[f] = e; for (const f of r.removed) delete searchIdx.files[f]; searchIdx.at = r.at; }
    } catch (e) {
      // out of memory there means out of memory here too, and here it would take all of Podium down with it
      if (e.code === 'ERR_WORKER_OUT_OF_MEMORY') { noteCrash('files', 'the folder check ran out of memory'); throw Object.assign(new Error('Your folders are too big for Podium to read. Choose a smaller folder.'), { scan: 'FILES-1' }); }
      if (!e.thread) throw e;
      noteCrash('files', 'background folder check failed, checking in the app instead: ' + e.message);
      await scanFolders(loadSearchIdx(), roots, progress);
    }
  } catch (e) { searchScan.error = e.message; searchScan.code = e.scan || 'FILES-2'; }
  searchScan.running = false;
  if (searchAgain) { searchAgain = false; searchSoon(1000); } // something changed while it was checking
}
let pdfT = null; // checked once
const hasPdftotext = () => pdfT ?? (pdfT = (() => { try { execFileSync(process.platform === 'win32' ? 'where' : 'which', ['pdftotext'], { stdio: 'ignore', timeout: 4000 }); return true; } catch { return false; } })());
// Files keeps its index ready on its own: loaded when Podium starts, checked for new or changed files then and every
// 10 minutes, and soon after something changes in a folder you added. Opening Files never waits for a scan.
let searchWatchers = [], searchWatchKey = '', searchKick = 0, searchTouched = new Set(), searchTouchT = 0, searchWriteT = 0;
// The connected folder stays up to date without walking it again: when a file changes, only that file is read.
// A folder that moved or lots of changes at once (a Dropbox sync) fall back to one quick check of the whole folder.
async function searchApplyTouched() {
  const list = [...searchTouched]; searchTouched.clear();
  if (!list.length) return;
  if (searchScan.running || list.length > 150) return searchSoon(1000);
  const idx = loadSearchIdx(); let n = 0;
  for (const f of list) {
    let st = null; try { st = await fs.promises.stat(f); } catch { }
    if (!st) { // gone: the file, or every file of a folder that was deleted or moved away
      if (idx.files[f]) { delete idx.files[f]; n++; continue; }
      const pre = f + path.sep; for (const k of Object.keys(idx.files)) if (k.startsWith(pre)) { delete idx.files[k]; n++; }
      continue;
    }
    if (st.isDirectory()) { searchSoon(1000); continue; } // a folder moved in: check it all once
    const ext = path.extname(f).toLowerCase(), old = idx.files[f];
    if (!st.isFile() || !SEARCH_EXT.has(ext) || (old && old.mtime === st.mtimeMs && old.size === st.size)) continue;
    idx.files[f] = searchUsed(idx) < SEARCH_MAX ? await indexFile(f, ext, st) : nameOnly(f, ext, st); n++;
  }
  if (n) { idx.at = Date.now(); searchSaveSoon(); }
}
function searchSaveSoon() {
  clearTimeout(searchWriteT);
  searchWriteT = setTimeout(async () => { try { fs.mkdirSync(DATA, { recursive: true }); await fs.promises.writeFile(SEARCH_INDEX + '.tmp', JSON.stringify(loadSearchIdx())); await fs.promises.rename(SEARCH_INDEX + '.tmp', SEARCH_INDEX); } catch { } }, 1500);
}
function searchSoon(ms) { clearTimeout(searchKick); searchKick = setTimeout(() => runSearchScan().then(searchWatch), ms); }
function searchWatch() {
  const roots = searchFolders(), key = roots.join('\n'); if (key === searchWatchKey) return;
  searchWatchers.forEach(w => { try { w.close(); } catch { } }); searchWatchers = []; searchWatchKey = key;
  if (process.platform !== 'darwin' && process.platform !== 'win32') return; // recursive watching: Mac and Windows
  for (const r of roots) try {
    const w = fs.watch(r, { recursive: true }, (ev, name) => {
      const nm = String(name || ''), ext = path.extname(nm).toLowerCase();
      if (!nm || path.basename(nm).startsWith('~$') || path.basename(nm).startsWith('.')) return;
      if (ext && !SEARCH_EXT.has(ext)) return; // no extension: maybe a folder that moved
      searchTouched.add(path.join(r, nm)); clearTimeout(searchTouchT); searchTouchT = setTimeout(searchApplyTouched, 2500);
    });
    w.on('error', () => { }); searchWatchers.push(w);
  } catch { }
}
if (!SEARCH_THREAD) {
  fs.rm(path.join(DATA, 'search-index.json'), { force: true }, () => { }); // from before 4.5.0
  setTimeout(() => { try { loadSearchIdx(); } catch { } if (searchFolders().length) searchSoon(0); }, 3000);
  // where folders are watched (Mac, Windows) changes come in as they happen, so the whole-folder check is only a safety net
  setInterval(() => { if (searchFolders().length) searchSoon(0); }, (searchWatchers.length ? 120 : 10) * 60000).unref();
}
function searchStats() {
  const idx = loadSearchIdx(), files = Object.values(idx.files);
  return { folders: searchFolders(), files: files.length, cards: files.reduce((n, f) => n + (f.cards ? f.cards.length : 0), 0), at: idx.at, scan: searchScan, pdftotext: hasPdftotext(), watching: searchWatchers.length > 0, nameOnly: files.filter(f => f.lite).length };
}
// Every word of the search has to appear. Tags count most, then cites and headings, then the text.
function runSearch(q, pos, kind, folder) {
  const idx = loadSearchIdx(), words = String(q || '').toLowerCase().match(/"[^"]+"|\S+/g) || [];
  const terms = words.map(w => w.replace(/^"|"$/g, '')).filter(Boolean).slice(0, 12);
  const has = (s, t) => s && s.toLowerCase().includes(t);
  const out = [];
  const snippet = (text, t0) => {
    const plain = String(text || ''), at = t0 ? plain.toLowerCase().indexOf(t0) : -1;
    const s = Math.max(0, at - 90); return (s ? '…' : '') + plain.slice(s, s + 260).replace(/\n/g, ' ') + (plain.length > s + 260 ? '…' : '');
  };
  for (const [file, f] of Object.entries(idx.files)) {
    if (folder && !file.startsWith(folder)) continue;
    if (kind !== 'files' && f.cards && f.cards.length) {
      f.cards.forEach((c, ci) => {
        if (pos && c.pos !== pos) return;
        let score = 0;
        for (const t of terms) {
          const s = (has(c.tag, t) ? 10 : 0) + (has(c.author, t) || has(c.cite, t) ? 6 : 0) + (has(c.block, t) || has(c.hat, t) ? 3 : 0) + (has(f.name, t) ? 2 : 0) + (has(c.text, t) ? 1 : 0);
          if (!s) { score = -1; break; } score += s;
        }
        if (score < 0 || (!terms.length && !pos)) return;
        out.push({ type: 'card', score: score + (f.mtime / 1e13), file, name: f.name, ci, tag: c.tag, cite: c.cite, author: c.author, block: c.block, hat: c.hat, pocket: c.pocket, pos: c.pos, read: cardRead(c.text).slice(0, 600), snippet: snippet(c.text.replace(/[\u0001\u0002]/g, ''), terms.find(t => has(c.text, t))) });
      });
    }
    if (kind !== 'cards') { // whole files: in the results for Files and All (Cards shows only cards)
      if (pos && f.pos !== pos) continue;
      let score = 0;
      for (const t of terms) { const s = (has(f.name, t) ? 8 : 0) + (has(file, t) ? 2 : 0) + (has(f.text, t) ? 1 : 0); if (!s) { score = -1; break; } score += s; }
      if (score < 0 || (!terms.length && !pos)) continue;
      out.push({ type: 'file', score: score + 0.5 + (f.mtime / 1e13), file, name: f.name, ext: f.ext, size: f.size, mtime: f.mtime, pos: f.pos, cards: f.cards ? f.cards.length : 0, snippet: terms.length ? snippet(f.text, terms.find(t => has(f.text, t))) : '' });
    }
  }
  out.sort((a, b) => b.score - a.score);
  const files = out.filter(x => x.type === 'file'), rest = kind === 'cards' ? out.filter(x => x.type === 'card') : kind === 'files' ? files : out.filter(x => x.type === 'card');
  if (kind === 'files') return { results: files.slice(0, 150), total: files.length };
  if (kind === 'cards') return { results: rest.slice(0, 150), total: rest.length };
  return { results: rest.slice(0, 150), total: rest.length, files: files.slice(0, 40), fileTotal: files.length };
}
function searchCard(file, ci) {
  const f = loadSearchIdx().files[file]; if (!f || !f.cards) return null;
  return f.cards[ci] || null;
}
// A card to open: the index has its words, its file has the underlining and bold. If the file can't be read right now
// (Dropbox keeps it online only, say), it opens with its highlighting.
async function openCard(file, ci) {
  const c = searchCard(file, ci); if (!c) return null;
  try {
    const cards = indexDocx(file, await fs.promises.readFile(file), await fs.promises.stat(file)).cards, same = x => x && x.tag === c.tag && x.cite === c.cite;
    const full = same(cards[ci]) ? cards[ci] : cards.find(same); if (full) return full;
  } catch { }
  return { ...c, citeRuns: [[0, c.cite]], runs: c.text.split(/(\u0001[^\u0002]*\u0002)/).filter(Boolean).map(s => s[0] === '\u0001' ? [5, s.slice(1, -1)] : [0, s]) };
}
// The words a card's highlighting reads (the index keeps highlighted parts between \u0001 and \u0002).
function cardRead(t) { return (String(t || '').match(/\u0001[^\u0002]*\u0002/g) || []).map(s => s.slice(1, -1)).join(' ').replace(/\s+/g, ' ').trim(); }
// Card library (experimental): every card in the connected folder, sorted by side, kind of argument, year, author
// and argument name, worked out from its headings, file name and cite. Each filter narrows the counts of the others.
function cardLibrary(o) {
  const idx = loadSearchIdx(), want = { side: o.side || '', kind: o.kind || '', year: o.year || '', author: o.author || '', arg: o.arg || '' };
  const q = String(o.q || '').toLowerCase().trim(), page = Math.max(0, +o.page || 0);
  const NEG = new Set(['da', 'cp', 'k', 't', 'theory', 'case']);
  const facets = { side: {}, kind: {}, year: {}, author: {}, arg: {} }, out = [];
  for (const [file, f] of Object.entries(idx.files)) {
    if (!f.cards || !f.cards.length) continue;
    f.cards.forEach((c, ci) => {
      const heads = [c.pocket, c.hat, c.block, f.name].join('  ');
      const side = /(^|[^a-z])(aff|1ac|2ac|1ar|2ar)([^a-z]|$)/i.test(heads) ? 'aff' : /(^|[^a-z])(neg|1nc|2nc|1nr|2nr)([^a-z]|$)/i.test(heads) ? 'neg' : c.pos === 'aff' ? 'aff' : NEG.has(c.pos) ? 'neg' : 'unsure';
      const ym = String(c.cite || '').match(/[’'‘](\d{2})(?!\d)/), y4 = String(c.cite || '').match(/\b(19[5-9]\d|20[0-4]\d)\b/);
      const year = ym ? String(+ym[1] > 50 ? 1900 + +ym[1] : 2000 + +ym[1]) : y4 ? y4[1] : 'no year';
      const author = String(c.author || '').replace(/\s*[’'‘]?\d{2,4}\b.*$/, '').replace(/[\s,.;:]+$/, '').trim().slice(0, 60) || 'no author';
      const arg = String(c.block || c.hat || f.name.replace(/\.\w+$/, '')).trim().slice(0, 80);
      const v = { side, kind: c.pos || 'other', year, author, arg };
      if (q && ![c.tag, c.cite, arg].some(s => String(s || '').toLowerCase().includes(q))) return;
      // a card counts toward a facet's numbers if it passes every other facet's filter
      for (const k of Object.keys(facets)) if (Object.keys(want).every(j => j === k || !want[j] || want[j] === v[j])) facets[k][v[k]] = (facets[k][v[k]] || 0) + 1;
      if (Object.keys(want).every(j => !want[j] || want[j] === v[j])) out.push({ type: 'card', file, name: f.name, ci, tag: c.tag, cite: c.cite, author: c.author, block: c.block, hat: c.hat, pocket: c.pocket, pos: c.pos, side, year, read: cardRead(c.text).slice(0, 600), mtime: f.mtime });
    });
  }
  const top = (m, n, byKey) => Object.entries(m).sort((a, b) => byKey ? String(b[0]).localeCompare(String(a[0])) : b[1] - a[1]).slice(0, n);
  out.sort((a, b) => b.mtime - a.mtime);
  return { facets: { side: top(facets.side, 3), kind: top(facets.kind, 12), year: top(facets.year, 40, true), author: top(facets.author, 60), arg: top(facets.arg, 80) }, total: out.length, results: out.slice(page * 60, page * 60 + 60), page };
}
const inSearchFolders = f => searchFolders().some(r => insideDir(r, f));
// A folder picker from the system, so you don't have to type a path.
function pickFolder(prompt = 'Choose a folder for Podium to search') {
  prompt = String(prompt).replace(/["\\`$]/g, '');
  return new Promise(ok => {
    const done = (err, out) => ok(err ? null : String(out).trim().replace(/[\/\\]$/, '') || null);
    if (process.platform === 'darwin') execFile('osascript', ['-e', `POSIX path of (choose folder with prompt "${prompt}")`], { timeout: 300000 }, done);
    else if (process.platform === 'win32') execFile('powershell', ['-NoProfile', '-STA', '-Command', `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = "${prompt}"; if ($d.ShowDialog() -eq "OK") { $d.SelectedPath }`], { timeout: 300000, windowsHide: true }, done);
    else execFile('zenity', ['--file-selection', '--directory', '--title=' + prompt], { timeout: 300000 }, done);
  });
}

/* ---------------- Live transcripts: a speech-to-text model that runs on this computer (no Claude, nothing uploaded) ----------------
   Installed once, on request: the transformers.js runtime (from npm) and the Whisper tiny English model (from Hugging Face),
   about 65 MB, kept in data/stt. After that it works offline. */
const STT_DIR = path.join(DATA, 'stt');
const STT_PKG = 'https://registry.npmjs.org/@huggingface/transformers/-/transformers-3.8.1.tgz';
const STT_RUNTIME = ['transformers.min.js', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm'];
const STT_MODEL = 'onnx-community/whisper-tiny.en';
const STT_HF = process.env.STT_HF || 'https://huggingface.co';
const STT_FILES = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];
let STTJOB = null;
const sttModelFile = rel => path.join(STT_DIR, 'models', ...rel.split('/'));
const sttReady = () => STT_RUNTIME.every(f => fs.existsSync(path.join(STT_DIR, f))) && STT_FILES.every(f => fs.existsSync(sttModelFile(STT_MODEL + '/' + f)));
function sttStatus() { return { ready: sttReady(), busy: !!(STTJOB && !STTJOB.done), pct: STTJOB ? STTJOB.pct : 0, step: STTJOB ? STTJOB.step : '', error: STTJOB && STTJOB.error || '' }; }
// Pull named files out of a .tgz without any library: gunzip, then walk the 512-byte tar headers.
function sttUntar(tgz, want) {
  const buf = require('zlib').gunzipSync(tgz), out = {};
  for (let o = 0; o + 512 <= buf.length;) {
    const h = buf.subarray(o, o + 512); if (!h[0]) break;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const name = (str(345, 500) ? str(345, 500) + '/' : '') + str(0, 100), size = parseInt(str(124, 136).trim(), 8) || 0;
    const base = name.replace(/^package\/dist\//, '');
    if (name.startsWith('package/dist/') && want.includes(base)) out[base] = buf.subarray(o + 512, o + 512 + size);
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}
async function sttFetch(u, onBytes) {
  const r = await fetch(u, { headers: { 'User-Agent': CL_UA() }, signal: AbortSignal.timeout(600000) });
  if (!r.ok) { const e = new Error((u.startsWith(STT_HF) ? 'Hugging Face' : 'npm') + ' answered ' + r.status); e.code = r.status; throw e; }
  const parts = []; const rd = r.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(Buffer.from(value)); onBytes && onBytes(value.length); }
  return Buffer.concat(parts);
}
function sttWrite(f, buf) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', buf); fs.renameSync(f + '.tmp', f); }
async function sttInstall() {
  if (STTJOB && !STTJOB.done) return;
  const job = STTJOB = { pct: 0, step: 'Getting the speech engine', done: false, error: '' };
  const TOTAL = 65e6; let got = 0; const tick = n => { got += n; job.pct = Math.min(99, Math.round(got / TOTAL * 100)); };
  try {
    if (!STT_RUNTIME.every(f => fs.existsSync(path.join(STT_DIR, f)))) {
      const files = sttUntar(await sttFetch(STT_PKG, tick), STT_RUNTIME);
      for (const f of STT_RUNTIME) { if (!files[f]) throw new Error('the speech engine download was missing ' + f); sttWrite(path.join(STT_DIR, f), files[f]); }
    } else got += 11e6;
    job.step = 'Getting the speech model';
    for (const f of STT_FILES) {
      const dest = sttModelFile(STT_MODEL + '/' + f);
      if (!fs.existsSync(dest)) sttWrite(dest, await sttFetch(`${STT_HF}/${STT_MODEL}/resolve/main/${f}`, tick));
    }
    job.pct = 100; job.step = 'Ready';
  } catch (e) { job.error = e.message || String(e); }
  job.done = true;
}
const STT_TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.json': 'application/json', '.onnx': 'application/octet-stream' };
// /stt/<runtime file> and /stt/models/<model>/<file>. A model file not downloaded yet is fetched once from Hugging Face and kept.
async function sttServe(req, res, u) {
  let rel; try { rel = decodeURIComponent(u.pathname.slice(5)); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
  if (!/^[\w./-]+$/.test(rel) || rel.split('/').some(x => x === '..' || x === '.' || !x)) return send(res, 400, 'Bad request', 'text/plain');
  const type = STT_TYPES[path.extname(rel)] || 'application/octet-stream';
  let f;
  if (rel.startsWith('models/')) {
    const m = rel.slice(7); if (!m.startsWith(STT_MODEL + '/')) return send(res, 404, 'Not found', 'text/plain');
    f = sttModelFile(m);
    if (!fs.existsSync(f)) {
      try { sttWrite(f, await sttFetch(`${STT_HF}/${STT_MODEL}/resolve/main/${m.slice(STT_MODEL.length + 1)}`)); }
      catch (e) { return send(res, e.code === 404 ? 404 : 502, 'Not found', 'text/plain'); }
    }
  } else { if (!STT_RUNTIME.includes(rel)) return send(res, 404, 'Not found', 'text/plain'); f = path.join(STT_DIR, rel); }
  fs.readFile(f, (err, buf) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, buf, type, { 'Cache-Control': 'max-age=86400' }));
}
async function sttApi(req, res, p, m) {
  if (p === '/api/stt/status' && m === 'GET') return send(res, 200, sttStatus());
  if (p === '/api/stt/install' && m === 'POST') { sttInstall(); return send(res, 200, sttStatus()); }
  return send(res, 404, { error: 'Not found' });
}

/* ---------------- speech recordings (Drills > Record) ---------------- */
// Recordings are made in the page (camera and mic, or mic only) and saved straight to a folder on this computer:
// Movies/Podium Recordings on a Mac, Videos/Podium Recordings on Windows, or a folder you choose. Nothing is uploaded.
const REC_CONF = path.join(DATA, 'recorder.json');
const REC_EXT = ['.mp4', '.webm', '.m4a', '.ogg', '.mov'];
const REC_MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.mov': 'video/quicktime' };
// Podium's own folder, Documents/Podium, with Drills (Drills → Record), Recordings (practice rounds) and Flows. Each page
// can point its part somewhere else.
const PODIUM_HOME = () => homeP('Documents', 'Podium');
const recDefault = () => path.join(PODIUM_HOME(), 'Drills');
const roundDefault = () => path.join(PODIUM_HOME(), 'Recordings');
const OLD_REC = () => homeP(process.platform === 'darwin' ? 'Movies' : 'Videos', 'Podium Recordings');
// Once: drill recordings from before the Podium folder move into Documents/Podium/Drills (same names, so notes and marks
// stay attached). If they can't be moved, Drills keeps using the old folder.
function recMigrate() {
  const conf = readJSON(REC_CONF, {}) || {};
  if (conf.moved || conf.dir) return;
  conf.moved = 1;
  try {
    const old = OLD_REC(), files = fs.existsSync(old) ? fs.readdirSync(old).filter(n => !n.startsWith('.') && REC_EXT.includes(path.extname(n).toLowerCase())) : [];
    if (files.length) { fs.mkdirSync(recDefault(), { recursive: true }); for (const n of files) if (!fs.existsSync(path.join(recDefault(), n))) fs.renameSync(path.join(old, n), path.join(recDefault(), n)); }
  } catch { conf.dir = OLD_REC(); }
  writeJSON(REC_CONF, conf);
}
const recDir = () => { const d = (readJSON(REC_CONF, {}) || {}).dir; return d && path.isAbsolute(d) ? d : recDefault(); };
const roundDir = () => { const d = (readJSON(REC_CONF, {}) || {}).roundDir; return d && path.isAbsolute(d) ? d : roundDefault(); };
const recDirFor = kind => kind === 'round' ? roundDir() : recDir();
const recSafe = n => path.basename(String(n || '')).replace(/[^\w .,()'\-]+/g, '_').replace(/^\.+/, '').slice(0, 140).trim();
// The team folder: a folder you and your partner share through Dropbox, Google Drive or OneDrive. Recordings you
// share are copied into it; your cloud app moves the file, team sync (team.js) tells your partner what it is.
const recTeamDir = () => { const d = (readJSON(REC_CONF, {}) || {}).teamDir; return d && path.isAbsolute(d) ? d : ''; };
function recFile(name, team) {
  const n = recSafe(name);
  if (!n || !REC_EXT.includes(path.extname(n).toLowerCase())) return null;
  // a recording lives in the Drills folder or the practice round Recordings folder
  const dirs = team ? [recTeamDir()] : [recDir(), roundDir()];
  for (const dir of dirs.filter(Boolean)) { const f = path.join(dir, n); if (path.dirname(f) === dir && fs.existsSync(f)) return f; }
  const f = dirs[0] && path.join(dirs[0], n);
  return f && path.dirname(f) === dirs[0] ? f : null;
}
function recList(team) {
  const dir = team ? recTeamDir() : recDir(); let items = [];
  if (!dir) return { dir: '', items };
  // a recording that was cut off (Podium closed or crashed while recording) is kept as a recovered recording
  if (!team) try {
    for (const n of fs.readdirSync(dir)) {
      const mm = /^\.rec-[a-z0-9]+\.(\w+)\.part$/.exec(n); if (!mm) continue;
      const f = path.join(dir, n), st = fs.statSync(f); if (Date.now() - st.mtimeMs < 120e3) continue; // still being recorded
      if (!st.size) { fs.rmSync(f, { force: true }); continue; }
      const d = new Date(st.mtimeMs), pad = x => String(x).padStart(2, '0');
      let to = `Recovered ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} at ${d.getHours() % 12 || 12}.${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}.${mm[1]}`;
      for (let i = 2; fs.existsSync(path.join(dir, to)); i++) to = to.replace(/( \(\d+\))?(\.\w+)$/, ` (${i})$2`);
      fs.renameSync(f, path.join(dir, to));
    }
  } catch { }
  // deleted recordings wait a day in .deleted (for Undo), then go for good
  try { const bin = path.join(dir, '.deleted'); for (const n of fs.readdirSync(bin)) { const f = path.join(bin, n); if (Date.now() - fs.statSync(f).mtimeMs > 864e5) fs.rmSync(f, { force: true }); } } catch { }
  const read = (d, round) => { try { return fs.readdirSync(d).filter(n => REC_EXT.includes(path.extname(n).toLowerCase()) && !n.startsWith('.'))
      .map(n => { try { const st = fs.statSync(path.join(d, n)); return st.isFile() ? { name: n, size: st.size, at: st.mtimeMs, audio: /\.(m4a|ogg)$/i.test(n), ...(round ? { round: true } : {}) } : null; } catch { return null; } })
      .filter(Boolean); } catch { return []; } };
  items = read(dir, false);
  if (!team && path.resolve(roundDir()) !== path.resolve(dir)) { const have = new Set(items.map(x => x.name)); items.push(...read(roundDir(), true).filter(x => !have.has(x.name))); }
  items.sort((a, b) => b.at - a.at);
  return team ? { dir, same: path.resolve(dir) === path.resolve(recDir()), items } : { dir, custom: dir !== recDefault(), roundDir: roundDir(), roundCustom: roundDir() !== roundDefault(), home: PODIUM_HOME(), items };
}
function recReveal(f, isDir) {
  if (process.platform === 'darwin') execFile('open', isDir ? [f] : ['-R', f]);
  else if (process.platform === 'win32') execFile('explorer', isDir ? [f] : ['/select,', f]);
  else execFile('xdg-open', [isDir ? f : path.dirname(f)]);
}
async function recApi(req, res, u, p, m) {
  recMigrate();
  if (p === '/api/rec/list' && m === 'GET') return send(res, 200, recList());
  if (p === '/api/rec/team' && m === 'GET') return send(res, 200, recList(true));
  if (p === '/api/rec/team-folder' && m === 'POST') {
    const b = await readBody(req), conf = readJSON(REC_CONF, {}) || {};
    if (b.reset) { delete conf.teamDir; writeJSON(REC_CONF, conf); return send(res, 200, recList(true)); }
    const d = await pickFolder('Choose the folder you share with your partner (in Dropbox, Google Drive or OneDrive)');
    if (!d) return send(res, 200, { cancelled: true });
    writeJSON(REC_CONF, { ...conf, teamDir: path.resolve(d) });
    return send(res, 200, recList(true));
  }
  if (p === '/api/rec/team-share' && m === 'POST') {
    // copy one of your recordings into the team folder (nothing to copy if your recordings already save there)
    const b = await readBody(req), from = recFile(b.name), dir = recTeamDir();
    if (!dir) return send(res, 200, { error: 'Choose a team folder first' });
    if (!from || !fs.existsSync(from)) return send(res, 200, { error: 'That recording isn’t there any more' });
    if (path.dirname(from) === path.resolve(dir)) return send(res, 200, { ok: true, name: path.basename(from) });
    let n = path.basename(from); const ext = path.extname(n), base = n.slice(0, -ext.length);
    for (let i = 2; fs.existsSync(path.join(dir, n)); i++) {
      try { if (fs.statSync(path.join(dir, n)).size === fs.statSync(from).size) return send(res, 200, { ok: true, name: n }); } catch { } // already copied
      n = `${base} (${i})${ext}`;
    }
    const tmp = path.join(dir, '.' + n + '.part');
    try { await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.copyFile(from, tmp); await fs.promises.rename(tmp, path.join(dir, n)); }
    catch (e) { fs.rm(tmp, { force: true }, () => { }); return send(res, 200, { error: 'Couldn’t copy it to the team folder: ' + e.message }); }
    return send(res, 200, { ok: true, name: n });
  }
  if (p === '/api/rec/team-unshare' && m === 'POST') {
    // take the copy out of the team folder (into its hidden .deleted folder); your own recording stays where it is
    const dir = recTeamDir(), f = recFile((await readBody(req)).name, true);
    if (!dir || !f || !fs.existsSync(f)) return send(res, 200, { ok: true });
    if (path.resolve(dir) === path.resolve(recDir())) return send(res, 200, { ok: true }); // the team folder is your recordings folder: leave the file alone
    try { const bin = path.join(dir, '.deleted'); fs.mkdirSync(bin, { recursive: true }); const to = path.join(bin, path.basename(f)); fs.rmSync(to, { force: true }); fs.renameSync(f, to); } catch (e) { return send(res, 200, { error: e.message }); }
    return send(res, 200, { ok: true });
  }
  if (p === '/api/rec/file' && m === 'GET') {
    const f = recFile(u.searchParams.get('name'), u.searchParams.get('team') === '1');
    let st; try { st = f && fs.statSync(f); } catch { }
    if (!st || !st.isFile()) return send(res, 404, { error: 'Not found' });
    // Range requests, so the player can seek
    const type = REC_MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', size = st.size;
    const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', ...SEC_HEADERS };
    if (r && size && (r[1] !== '' || r[2] !== '')) {
      // an open-ended range gets 4 MB at a time, so each answer ends and frees its connection (the player asks for more)
      let a = r[1] === '' ? size - +r[2] : +r[1], b = r[1] !== '' && r[2] !== '' ? +r[2] : r[1] !== '' ? Math.min(size - 1, +r[1] + 4 * 1024 * 1024 - 1) : size - 1;
      a = Math.max(0, a); b = Math.min(size - 1, b);
      if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${size}`, ...SEC_HEADERS }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
      return fs.createReadStream(f, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Length': size });
    return fs.createReadStream(f).pipe(res);
  }
  // Saving while you record: each second of the recording is added to a hidden .part file, and Stop gives it its name.
  // If Podium closes or crashes mid-recording, the part is kept and shows up as a recovered recording.
  if (p === '/api/rec/part' && m === 'POST') {
    const id = String(u.searchParams.get('id') || ''), ext = String(u.searchParams.get('ext') || '').toLowerCase();
    if (!/^[a-z0-9]{8,32}$/.test(id) || !REC_EXT.includes('.' + ext)) return send(res, 400, { error: 'Bad recording' });
    const dir = recDirFor(u.searchParams.get('kind')); try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return send(res, 200, { error: 'Couldn’t make the folder ' + dir + ': ' + e.message }); }
    const f = path.join(dir, `.rec-${id}.${ext}.part`);
    try { const st = fs.existsSync(f) && fs.statSync(f); if (st && st.size > 4e9) return send(res, 200, { error: 'That recording is over 4 GB' }); } catch { }
    return new Promise(done => {
      const out = fs.createWriteStream(f, { flags: 'a' }); let over = false;
      const fail = msg => { if (over) return; over = true; out.destroy(); send(res, 200, { error: msg }); done(); };
      req.on('error', () => fail('Part of the recording didn’t arrive')); req.on('aborted', () => fail('Part of the recording didn’t arrive'));
      out.on('error', e => fail('Couldn’t save: ' + e.message));
      out.on('finish', () => { if (over) return; over = true; let size = 0; try { size = fs.statSync(f).size; } catch { } send(res, 200, { ok: true, size }); done(); });
      req.pipe(out);
    });
  }
  if (p === '/api/rec/finish' && m === 'POST') {
    const b = await readBody(req), id = String(b.id || ''), ext = String(b.ext || '').toLowerCase(), dir = recDirFor(b.kind);
    if (!/^[a-z0-9]{8,32}$/.test(id) || !REC_EXT.includes('.' + ext)) return send(res, 400, { error: 'Bad recording' });
    const part = path.join(dir, `.rec-${id}.${ext}.part`);
    let size = 0; try { size = fs.statSync(part).size; } catch { return send(res, 200, { error: 'The recording’s file isn’t there' }); }
    if (!size) { fs.rm(part, { force: true }, () => { }); return send(res, 200, { error: 'The recording was empty' }); }
    let n = recSafe(b.name); if (!n || path.extname(n).toLowerCase() !== '.' + ext) n = 'Speech.' + ext;
    const e2 = path.extname(n), base = n.slice(0, -e2.length);
    for (let i = 2; fs.existsSync(path.join(dir, n)); i++) n = `${base} (${i})${e2}`;
    try { fs.renameSync(part, path.join(dir, n)); } catch (e) { return send(res, 200, { error: 'Couldn’t save: ' + e.message }); }
    return send(res, 200, { ok: true, name: n, dir, size });
  }
  if (p === '/api/rec/save' && m === 'POST') {
    // the body is the recording itself, streamed to disk
    const dir = recDirFor(u.searchParams.get('kind')); let n = recSafe(u.searchParams.get('name'));
    if (!n || !REC_EXT.includes(path.extname(n).toLowerCase())) return send(res, 400, { error: 'Bad file name' });
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return send(res, 200, { error: 'Couldn’t make the folder ' + dir + ': ' + e.message }); }
    const ext = path.extname(n), base = n.slice(0, -ext.length);
    for (let i = 2; fs.existsSync(path.join(dir, n)); i++) n = `${base} (${i})${ext}`;
    const f = path.join(dir, n), tmp = path.join(dir, '.' + n + '.part');
    let size = 0, tooBig = false;
    const out = fs.createWriteStream(tmp);
    req.on('data', c => { size += c.length; if (size > 4e9 && !tooBig) { tooBig = true; req.unpipe(out); out.end(); } });
    return new Promise(done => {
      let over = false;
      const fail = msg => { if (over) return; over = true; out.destroy(); fs.rm(tmp, { force: true }, () => { }); send(res, 200, { error: msg }); done(); };
      req.on('error', () => fail('The recording didn’t finish saving'));
      req.on('aborted', () => fail('The recording didn’t finish saving'));
      out.on('error', e => fail('Couldn’t save: ' + e.message));
      out.on('finish', () => {
        if (tooBig || !size) return fail(tooBig ? 'That recording is over 4 GB' : 'The recording was empty');
        try { fs.renameSync(tmp, f); } catch (e) { return fail('Couldn’t save: ' + e.message); }
        over = true; send(res, 200, { ok: true, name: n, dir, size }); done();
      });
      req.pipe(out);
    });
  }
  if (p === '/api/rec/delete' && m === 'POST') {
    // into a hidden .deleted folder first, so the page can offer Undo
    const f = recFile((await readBody(req)).name);
    if (!f || !fs.existsSync(f)) return send(res, 200, { error: 'That recording isn’t there any more' });
    const bin = path.join(path.dirname(f), '.deleted');
    try { fs.mkdirSync(bin, { recursive: true }); const to = path.join(bin, path.basename(f)); fs.rmSync(to, { force: true }); fs.renameSync(f, to); const t = new Date(); fs.utimesSync(to, t, t); } catch (e) { return send(res, 200, { error: e.message }); }
    return send(res, 200, { ok: true });
  }
  if (p === '/api/rec/undelete' && m === 'POST') {
    const n = recSafe((await readBody(req)).name), dir = [recDir(), roundDir()].find(d => n && fs.existsSync(path.join(d, '.deleted', n)));
    const f = dir && path.join(dir, n), from = dir && path.join(dir, '.deleted', n);
    if (!from || path.dirname(f) !== dir || fs.existsSync(f)) return send(res, 200, { error: 'Couldn’t put it back' });
    try { fs.renameSync(from, f); } catch (e) { return send(res, 200, { error: e.message }); }
    return send(res, 200, { ok: true });
  }
  if (p === '/api/rec/rename' && m === 'POST') {
    const b = await readBody(req), f = recFile(b.name);
    if (!f || !fs.existsSync(f)) return send(res, 200, { error: 'That recording isn’t there any more' });
    const nn = recSafe(String(b.to || '').replace(/[.\s]+$/, ''));
    const to = nn && recFile(nn + path.extname(f));
    if (!to) return send(res, 200, { error: 'That name won’t work' });
    if (to !== f && fs.existsSync(to)) return send(res, 200, { error: 'A recording with that name already exists' });
    try { fs.renameSync(f, to); } catch (e) { return send(res, 200, { error: e.message }); }
    return send(res, 200, { ok: true, name: path.basename(to) });
  }
  if (p === '/api/rec/reveal' && m === 'POST') {
    const b = await readBody(req), dir = recDir();
    if (b.team) { const td = recTeamDir(); if (!td) return send(res, 200, { error: 'No team folder yet' }); const f = b.name && recFile(b.name, true); if (f && fs.existsSync(f)) recReveal(f); else recReveal(td, true); return send(res, 200, { ok: true }); }
    if (b.name) { const f = recFile(b.name); if (!f || !fs.existsSync(f)) return send(res, 200, { error: 'That recording isn’t there any more' }); recReveal(f); }
    else { try { fs.mkdirSync(dir, { recursive: true }); } catch { } recReveal(dir, true); }
    return send(res, 200, { ok: true });
  }
  if (p === '/api/rec/reset-permission' && m === 'POST') {
    // macOS remembers a "no" for the camera or mic; this forgets it for Podium only, so the next try asks again.
    if (process.platform !== 'darwin') return send(res, 200, { error: 'Only on a Mac' });
    const run = svc => new Promise(ok => execFile('tccutil', ['reset', svc, 'io.github.parkerhuynh.podium'], { timeout: 10000 }, err => ok(!err)));
    const [cam, mic] = [await run('Camera'), await run('Microphone')];
    return send(res, 200, cam || mic ? { ok: true } : { error: 'macOS wouldn’t reset it. Turn Podium on in System Settings › Privacy & Security instead.' });
  }
  if (p === '/api/rec/folder' && m === 'POST') {
    const b = await readBody(req);
    const conf = readJSON(REC_CONF, {}) || {};
    const key = b.kind === 'round' ? 'roundDir' : 'dir';
    if (b.reset) { delete conf[key]; writeJSON(REC_CONF, conf); return send(res, 200, recList()); }
    const d = await pickFolder(b.kind === 'round' ? 'Choose a folder for your practice round recordings' : 'Choose a folder for your speech recordings');
    if (!d) return send(res, 200, { cancelled: true });
    writeJSON(REC_CONF, { ...conf, [key]: path.resolve(d) });
    return send(res, 200, recList());
  }
  return send(res, 404, { error: 'Not found' });
}

/* ---------------- research map from a file, filled in by Claude ---------------- */
// Claude reads the file (Word, PDF, text, an article) and answers with the argument structure as JSON.
// It may only read files; the page lays the boxes out.
const MAP_PROMPT = `Read the file at FILE and map its arguments for a debate research board.
Answer with JSON only, no other text, in this shape:
{"title": "short board name", "nodes": [{"id": "n1", "parent": null, "type": "topic", "title": "...", "body": "..."}]}
Rules:
- One root node (parent null, type "topic"): the file's main subject or position.
- Every other node has the id of its parent. Group claims under the argument they support; answers go under what they answer.
- type is one of: topic (a position or main heading), aff (an affirmative argument), neg (a negative argument), card (a piece of evidence), question (an open question or something to research), note (anything else).
- SIDE
- title: the claim, as a debater would tag it, at most 90 characters.
- body: 1 to 3 sentences: the warrant, or for evidence the author, year and the key line, quoted exactly.
- url: the source link if the file gives one, else "".
- Between 8 and 45 nodes. Keep the file's own order.`;
async function mapAutofill(req, res) {
  const b = await readBody(req);
  const st = readJSON(STATE_FILE, {}), s = st.settings || {};
  const claude = findClaude();
  if (!claude) return send(res, 200, { error: 'Claude Code isn’t set up yet. Use the Engine tab’s setup, or read the file without the Engine.' });
  const dir = engineDir(s.engineDir || '');
  const file = path.join(dir, String(b.rel || ''));
  if (!insideDir(dir, file) || !fs.existsSync(file)) return send(res, 400, { error: 'The file didn’t upload' });
  const side = b.side === 'aff' ? 'The file is affirmative material: use aff for its arguments and neg for answers to them.' : b.side === 'neg' ? 'The file is negative material: use neg for its arguments and aff for answers to them.' : 'Decide each argument’s side from the file.';
  const prompt = MAP_PROMPT.replace('FILE', JSON.stringify(path.relative(dir, file))).replace('- SIDE', '- ' + side);
  const args = ['-p', '--output-format', 'json', '--permission-mode', 'acceptEdits', '--allowedTools', 'Read', '--max-turns', '8'];
  const model = /^[a-z0-9.-]{2,40}$/i.test(String(b.model || '')) ? b.model : (s.engineModel || '');
  if (model) args.push('--model', model);
  const env = { ...process.env, CLAUDE_CODE_ENTRYPOINT: process.env.CLAUDE_CODE_ENTRYPOINT || 'podium' };
  let real = claude; try { real = fs.realpathSync(claude); } catch { }
  if (process.platform !== 'win32') env.PATH = [...new Set([path.dirname(claude), path.dirname(real), path.dirname(process.execPath), '/opt/homebrew/bin', '/usr/local/bin', homeP('.local', 'bin'), '/usr/bin', '/bin', ...(env.PATH || '').split(':')])].filter(Boolean).join(':');
  const win = process.platform === 'win32' && /\.(cmd|bat)$/i.test(claude);
  const child = spawn(win ? `"${claude}"` : claude, win ? args.map(a => `"${a.replace(/"/g, '""')}"`) : args, { cwd: dir, env, shell: win, windowsHide: true });
  let out = '', errTxt = '', done = false;
  const finish = (code, body) => { if (done) return; done = true; clearTimeout(kill); send(res, code, body); };
  const kill = setTimeout(() => { try { child.kill(); } catch { } finish(200, { error: 'Claude took too long. Try a shorter file, or read it without the Engine.' }); }, 4 * 60 * 1000);
  res.on('close', () => { if (!done) try { child.kill(); } catch { } });
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { errTxt = (errTxt + d).slice(-2000); });
  child.on('error', e => finish(200, { error: e.message }));
  child.on('close', () => {
    let r = null; try { r = JSON.parse(out); } catch { }
    if (!r) return finish(200, { error: /log ?in|auth/i.test(errTxt + out) ? 'Claude Code isn’t signed in. Use Sign in on the Engine tab.' : 'Claude didn’t answer. ' + (errTxt || out).slice(0, 300) });
    if (r.is_error) return finish(200, { error: String(r.result || 'Claude stopped with an error').slice(0, 400) });
    const text = String(r.result || ''), m = text.match(/\{[\s\S]*\}/);
    let map = null; try { map = JSON.parse(m ? m[0] : text); } catch { }
    if (!map || !Array.isArray(map.nodes) || !map.nodes.length) return finish(200, { error: 'Claude’s answer wasn’t a map. Try again, or read the file without the Engine.' });
    finish(200, { ok: true, title: String(map.title || '').slice(0, 80), nodes: map.nodes.slice(0, 80), cost: r.total_cost_usd });
  });
  child.stdin.end(prompt);
}

/* ---------------- Engine setup, one button per step ---------------- */
// Each step runs a fixed command in the background. The page polls /api/engine/status (its setup field) to show its progress.
const setupJobs = {};
const PLUGIN_REPO = 'https://github.com/parkerhuynh/Debate-Engine.git';
const PLUGIN_DIR = homeP('Documents', 'Debate-Engine');
function setupState() {
  const out = {};
  for (const [k, j] of Object.entries(setupJobs)) out[k] = { running: j.running, ok: j.ok, error: j.error, url: j.url, note: j.note, log: j.log.slice(-1500) };
  return out;
}
function runJob(step, cmd, args, opts = {}) {
  const j = setupJobs[step] = { running: true, ok: false, error: null, url: null, note: opts.note || null, log: '' };
  let child;
  try { child = spawn(cmd, args, { cwd: os.homedir(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(opts.env || {}) } }); }
  catch (e) { Object.assign(j, { running: false, error: e.message }); return j; }
  const add = b => { j.log = (j.log + String(b)).slice(-20000); const m = j.log.match(/https:\/\/claude\.(?:ai|com)\/oauth\/authorize\S+/); if (m) j.url = m[0]; };
  child.stdout.on('data', add); child.stderr.on('data', add);
  const kill = setTimeout(() => { try { child.kill(); } catch { } j.error = 'It took too long, so Podium stopped it.'; }, opts.timeout || 10 * 60 * 1000);
  child.on('error', e => { j.error = e.message; });
  child.on('close', code => {
    clearTimeout(kill); j.running = false; j.ok = code === 0 && !j.error;
    if (!j.ok && !j.error) j.error = (opts.why && opts.why(j.log)) || `It stopped with an error (code ${code}).`;
    claudePath = null; signedCache = null; pythonOk = null; // check everything again
    if (opts.done) try { opts.done(j); } catch { }
  });
  return j;
}
// Opens Terminal (or PowerShell) with a command already typed, for the steps that need you to answer questions.
function openTerminalWith(cmdline) {
  if (process.platform === 'darwin') {
    const esc = s => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    execFile('osascript', ['-e', `tell application "Terminal" to do script "${esc(cmdline)}"`, '-e', 'tell application "Terminal" to activate']);
  } else if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '""', 'powershell', '-NoExit', '-Command', cmdline], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  } else {
    for (const t of [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['xterm', '-e']]) { try { spawn(t[0], [...t.slice(1), 'bash', '-lc', cmdline + '; exec bash'], { detached: true, stdio: 'ignore' }).unref(); return; } catch { } }
  }
}
function engineSetup(step) {
  const win = process.platform === 'win32', mac = process.platform === 'darwin';
  if (setupJobs[step] && setupJobs[step].running) return { ok: true, running: true };
  const q = s => `'${s.replace(/'/g, `'\\''`)}'`;
  if (step === 'claude') {
    // Anthropic's official installer for Claude Code (the same command as on claude.com).
    if (win) runJob(step, 'powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex']);
    else runJob(step, '/bin/bash', ['-c', 'set -o pipefail; curl -fsSL https://claude.ai/install.sh | bash'], { why: log => /curl: \(\d+\)/.test(log) ? 'Couldn’t download the installer from claude.ai. Check your internet and try again.' : null });
    return { ok: true };
  }
  if (step === 'login') {
    const claude = findClaude(); if (!claude) return { error: 'Install Claude Code first.' };
    // Opens your browser to sign in. When you finish there, Claude Code saves the sign-in and this step ticks.
    runJob(step, claude, ['auth', 'login', '--claudeai'], { timeout: 10 * 60 * 1000 });
    return { ok: true };
  }
  if (step === 'login-terminal') { const claude = findClaude(); if (!claude) return { error: 'Install Claude Code first.' }; openTerminalWith(win ? `& '${claude}' auth login` : `${q(claude)} auth login`); return { ok: true }; }
  if (step === 'python') {
    if (mac) {
      // Apple's own installer window. It returns at once; the step ticks when the tools are in.
      try { execFileSync('xcode-select', ['--install'], { stdio: 'ignore', timeout: 10000 }); } catch { }
      setupJobs[step] = { running: false, ok: true, note: 'Apple’s installer window is open (it can hide behind Podium: press ⌘Tab). Click Install, then Agree. It takes a few minutes.', log: '' };
      return { ok: true };
    }
    if (win) { runJob(step, 'winget', ['install', '-e', '--id', 'Python.Python.3.12', '--scope', 'user', '--accept-source-agreements', '--accept-package-agreements'], { why: () => 'Couldn’t install Python automatically. Get it from python.org (tick “Add python.exe to PATH”).' }); return { ok: true }; }
    return { error: 'Install Python 3 with your system’s package manager.' };
  }
  if (step === 'plugin') {
    if (isEnginePlugin(PLUGIN_DIR)) { setupJobs[step] = { running: false, ok: true, log: '' }; return { ok: true }; }
    if (fs.existsSync(PLUGIN_DIR) && fs.readdirSync(PLUGIN_DIR).length) return { error: `${tilde('~/Documents/Debate-Engine')} already exists but isn’t the plugin. Move it, then try again.` };
    fs.mkdirSync(path.dirname(PLUGIN_DIR), { recursive: true });
    // The repository is private, so this works when your computer can already sign in to GitHub. If not, the page offers Claude Code.
    runJob(step, 'git', ['clone', '--depth', '1', PLUGIN_REPO, PLUGIN_DIR], {
      env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }, timeout: 5 * 60 * 1000,
      why: log => /could not read Username|Authentication failed|not found|terminal prompts disabled|403|denied/i.test(log) ? 'needs-github' : null,
      done: j => { if (!j.ok) try { fs.rmSync(PLUGIN_DIR, { recursive: true, force: true }); } catch { } },
    });
    return { ok: true };
  }
  if (step === 'plugin-terminal') {
    const claude = findClaude(); if (!claude) return { error: 'Install Claude Code first.' };
    const ask = 'Clone parkerhuynh/Debate-Engine into ~/Documents/Debate-Engine. Help me sign in to GitHub if needed.';
    openTerminalWith(win ? `& '${claude}' "${ask}"` : `${q(claude)} ${q(ask)}`); return { ok: true };
  }
  return { error: 'Unknown step' };
}
// The engine builds Word files with Python. On a Mac that comes with Apple's Command Line Tools.
let pythonOk = null;
async function hasPython() {
  if (pythonOk) return true;
  const r = process.platform === 'darwin' ? await runOk('xcode-select', ['-p'], 5000) : await runOk(process.platform === 'win32' ? 'where' : 'which', [process.platform === 'win32' ? 'python' : 'python3'], 5000);
  return r.ok ? (pythonOk = true) : false;
}
async function engineSend(req, res) {
  const b = await readBody(req);
  const st = readJSON(STATE_FILE, {}), s = st.settings || {};
  const claude = findClaude();
  if (!claude) return send(res, 200, { error: 'no-claude' });
  const eng = findEngine(s.enginePath || '');
  const dir = engineDir(s.engineDir || '');
  const text = String(b.text || '').slice(0, 100000);
  if (!text.trim()) return send(res, 400, { error: 'empty' });
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', 'acceptEdits',
    '--allowedTools', ...ENGINE_TOOLS, '--append-system-prompt-file', enginePromptFile()];
  if (eng && !eng.installed) args.push('--plugin-dir', eng.dir);
  if (eng) args.push('--add-dir', eng.dir);
  // Every turn forks, so each reply's session id is a fixed snapshot a later edit can branch from.
  if (b.session && /^[0-9a-f-]{36}$/i.test(b.session)) args.push('--resume', b.session, '--fork-session');
  if (b.model && /^[a-z0-9.-]{2,40}$/i.test(b.model)) args.push('--model', b.model);
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  const out = o => { try { res.write(JSON.stringify(o) + '\n'); } catch { } };
  if (!docxReady) { out({ type: 'tool', name: 'Setup', detail: 'Checking the Word-file library (python-docx)' }); await ensureDocx(); }
  const started = Date.now();
  const env = { ...process.env, CLAUDE_CODE_ENTRYPOINT: process.env.CLAUDE_CODE_ENTRYPOINT || 'podium' };
  // Started from the Dock or at login, Podium has a short PATH; Claude Code (and the engine's python3) need node and friends.
  let real = claude; try { real = fs.realpathSync(claude); } catch { }
  if (process.platform !== 'win32') env.PATH = [...new Set([path.dirname(claude), path.dirname(real), path.dirname(process.execPath),
    '/opt/homebrew/bin', '/usr/local/bin', homeP('.local', 'bin'), '/usr/bin', '/bin', ...(env.PATH || '').split(':')])].filter(Boolean).join(':');
  const win = process.platform === 'win32' && /\.(cmd|bat)$/i.test(claude);
  const child = spawn(win ? `"${claude}"` : claude, win ? args.map(a => `"${a.replace(/"/g, '""')}"`) : args, { cwd: dir, env, shell: win, windowsHide: true });
  const id = b.runId || String(child.pid);
  engineRuns.set(id, child);
  child.stdin.end(text);
  let buf = '', sawDelta = false, err = '', result = null;
  child.stdout.on('data', c => {
    buf += c; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.parent_tool_use_id) continue; // work inside a helper agent
      if (e.type === 'system' && e.subtype === 'init') out({ type: 'session', id: e.session_id });
      else if (e.type === 'stream_event' && e.event) {
        const ev = e.event;
        if (ev.type === 'message_start') sawDelta = false;
        if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') { sawDelta = true; out({ type: 'text', text: ev.delta.text }); }
        if (ev.type === 'content_block_start' && ev.content_block && ev.content_block.type === 'text') out({ type: 'block' });
      } else if (e.type === 'assistant' && e.message) {
        for (const blk of e.message.content || []) {
          if (blk.type === 'text' && !sawDelta) out({ type: 'text', text: blk.text });
          if (blk.type === 'tool_use') out({ type: 'tool', name: blk.name, detail: toolDetail(blk.name, blk.input || {}) });
        }
      } else if (e.type === 'rate_limit_event' && e.rate_limit_info) {
        const lim = engineLimits(e.rate_limit_info); if (lim) out({ type: 'limits', ...lim });
      } else if (e.type === 'result') result = e;
    }
  });
  child.stderr.on('data', c => { err = (err + c).slice(-4000); });
  child.on('error', e => { err += e.message; });
  child.on('close', code => {
    engineRuns.delete(id);
    const files = listNewFiles(dir, started);
    const u = (result && result.usage) || {}, model = result && result.modelUsage ? Object.keys(result.modelUsage)[0] : '';
    const tokens = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0);
    const denied = [...new Set(((result && result.permission_denials) || []).map(d => d.tool_name + (d.tool_input && d.tool_input.command ? ': ' + String(d.tool_input.command).slice(0, 100) : d.tool_input && d.tool_input.file_path ? ': ' + path.basename(String(d.tool_input.file_path)) : '')))].slice(0, 8);
    if (denied.length) console.log('  Engine was refused: ' + denied.join(' | '));
    if (result && !result.is_error) out({ type: 'done', session: result.session_id, cost: result.total_cost_usd, tokens, output: u.output_tokens || 0, model, files, denied });
    else {
      const msg = (result && (result.result || (result.errors || []).join(' '))) || err.trim().split('\n').slice(-3).join(' ') || `Claude Code stopped (code ${code})`;
      console.log('  Engine error: ' + msg + (err ? '\n  ' + err.trim().slice(-1500) : ''));
      out({ type: 'error', message: /log ?in|logged in|authenticat|\/login/i.test(msg) ? 'Claude Code isn’t signed in. Open Terminal, run claude, and sign in once.' : msg, stopped: child.killed, session: result && result.session_id, files });
    }
    res.end();
  });
  res.on('close', () => { if (!res.writableEnded && child.exitCode == null) child.kill('SIGTERM'); });
}
// Your Claude plan's limits, as Claude Code reports them with each reply: the 5-hour window and the week.
const USAGE_FILE = path.join(DATA, 'engine-usage.json');
function engineLimits(info) {
  const w = info.unifiedWindows || {};
  const pick = k => w[k] && typeof w[k].utilization === 'number' ? { used: w[k].utilization, resetsAt: w[k].resetsAt ? w[k].resetsAt * 1000 : null, status: w[k].status } : null;
  const lim = { five: pick('five_hour'), week: pick('seven_day'), status: info.status, at: Date.now() };
  if (!lim.five && !lim.week && info.resetsAt) lim.five = { used: null, resetsAt: info.resetsAt * 1000, status: info.status };
  if (!lim.five && !lim.week) return null;
  try { fs.writeFileSync(USAGE_FILE, JSON.stringify(lim)); } catch { }
  return lim;
}
// The skill writes .docx files with python-docx. Install it for the user if it's missing.
let docxReady = false;
function ensureDocx() {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  const run = (args, ms) => new Promise(ok => execFile(py, args, { timeout: ms, windowsHide: true }, err => ok(!err)));
  return (async () => {
    if (await run(['-c', 'import docx'], 15000)) return (docxReady = true);
    for (const extra of [['--user'], ['--user', '--break-system-packages'], []]) {
      if (await run(['-m', 'pip', 'install', '--quiet', ...extra, 'python-docx'], 180000) && await run(['-c', 'import docx'], 15000)) return (docxReady = true);
    }
    return false;
  })();
}
function toolDetail(name, i) {
  const short = s => String(s || '').replace(/\s+/g, ' ').slice(0, 120);
  if (name === 'WebSearch') return short(i.query);
  if (name === 'WebFetch') return short(i.url);
  if (name === 'Read' || name === 'Write' || name === 'Edit') return short(path.basename(String(i.file_path || '')));
  if (name === 'Bash') return short(i.description || i.command);
  if (name === 'Skill') return short(i.skill || i.command);
  if (name === 'Grep' || name === 'Glob') return short(i.pattern);
  return '';
}

/* ---------------- open as an app window ---------------- */
function openApp() {
  const url = `${ORIGIN}/?k=${KEY}`;
  const fallback = () => exec(process.platform === 'darwin' ? `open "${url}"` : process.platform === 'win32' ? `start "" "${url}"` : `xdg-open "${url}"`);
  if (process.platform === 'darwin') {
    const newWindow = () => exec(`open -na "Google Chrome" --args --app="${url}"`, err => err && fallback());
    // Installed as its own app: open that. It brings back the Podium window if one is already open.
    const shim = macShim();
    if (shim) return exec(`open ${shq(shim)}`, err => err && newWindow());
    // Otherwise bring an open Podium window to the front instead of opening another one.
    const script = `if application "Google Chrome" is running then
  tell application "Google Chrome"
    repeat with w in windows
      try
        if (URL of active tab of w) starts with "${url}" then
          set index of w to 1
          activate
          return "found"
        end if
      end try
    end repeat
  end tell
end if
return "none"`;
    execFile('osascript', ['-e', script], { timeout: 6000 }, (err, out) => { if (err || String(out).trim() !== 'found') newWindow(); });
  } else if (process.platform === 'win32') {
    const pf = [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const exe = pf.map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')).find(fs.existsSync)
      || pf.map(d => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(fs.existsSync);
    exe ? exec(`"${exe}" --app="${url}"`) : fallback();
  } else {
    exec(`google-chrome --app="${url}" || chromium --app="${url}"`, err => err && fallback());
  }
}

let listenTries = 0, takeoverTried = false, takingOver = false;
server.on('error', e => {
  if (takingOver && e.code === 'EADDRINUSE') return; // handled by the retry below
  if (e.code === 'EADDRINUSE' && process.argv.includes('--restarted') && listenTries++ < 40) {
    return setTimeout(() => server.listen(PORT, HOST), 250); // the old copy is still shutting down
  }
  if (e.code === 'EADDRINUSE' && !takeoverTried) {
    // Another copy is running. If it's a different version or folder (say, an older install still open in the background), ask it to quit and take over.
    takeoverTried = true;
    return (async () => {
      let other = null;
      try { other = await (await fetch(ORIGIN + '/api/update-check', { signal: AbortSignal.timeout(4000) })).json(); } catch { }
      if (other && (other.current !== PKG.version || (other.root && other.root !== ROOT))) {
        console.log(`  An older Podium (${other.current || '?'}) is running. Replacing it…`);
        try { await fetch(ORIGIN + '/api/quit', { method: 'POST', headers: { Origin: ORIGIN }, signal: AbortSignal.timeout(4000) }); } catch { }
        takingOver = true;
        let n = 0; const again = () => { server.once('error', err => { if (err.code === 'EADDRINUSE' && n++ < 30) setTimeout(again, 250); else { takingOver = false; server.emit('error', err); } }); server.listen(PORT, HOST); };
        server.once('listening', () => { takingOver = false; });
        return setTimeout(again, 300);
      }
      server.emit('error', e);
    })();
  }
  if (e.code === 'EADDRINUSE') {
    console.log(`Podium is already running at ${ORIGIN}`);
    if (process.argv.includes('--open') && !DESKTOP) openApp();
    setTimeout(() => process.exit(0), 500);
  } else { console.error(e); process.exit(1); }
});

// Inside the desktop app, the old way of starting Podium (a login item that runs a downloaded folder's server,
// and the script app in ~/Applications) would start a second Podium that fights this one for the port.
// Turn those off. The data was already copied over by the app on its first launch.
function retireOldLauncher() {
  if (process.platform !== 'darwin') return;
  try {
    if (fs.existsSync(LOGIN_AGENT)) {
      try { execFileSync('launchctl', ['bootout', `gui/${process.getuid()}`, LOGIN_AGENT], { stdio: 'ignore' }); } catch { }
      fs.rmSync(LOGIN_AGENT, { force: true });
    }
  } catch { }
  for (const app of [MAC_APP, OLD_MAC_APP]) {
    try {
      const exe = path.join(app, 'Contents', 'MacOS', fs.existsSync(path.join(app, 'Contents', 'MacOS', 'Podium')) ? 'Podium' : 'Debate Desk');
      // only the small script app Podium made itself, never anything else with that name
      if (fs.existsSync(exe) && fs.statSync(exe).size < 20000 && /server\.js/.test(fs.readFileSync(exe, 'utf8'))) fs.rmSync(app, { recursive: true, force: true });
    } catch { }
  }
}

function start() {
  server.listen(PORT, HOST, () => {
    console.log(`\n  Podium ${PKG.version} is running → ${DESKTOP ? ORIGIN : ORIGIN + "/?k=" + KEY}`); // the desktop app logs this to server.log, which people share: no key there
    if (SELFTEST) return; // a trial start: no app shortcuts, no browser window
    // Running fine a minute after an update: it's a keeper, so the desktop app shouldn't roll it back.
    if (fs.existsSync(UPDATE_MARK)) setTimeout(() => { try { fs.rmSync(UPDATE_MARK, { force: true }); } catch { } }, 60000).unref();
    console.log(`  Google Calendar: ${creds() ? (readJSON(TOKEN_FILE, null) ? 'connected' : 'ready to connect') : 'not set up (see README.md)'}`);
    if (DESKTOP) return retireOldLauncher();
    console.log('  Leave this window open while you use the app. Ctrl+C to quit.\n');
    if (process.platform === 'darwin' && hasMacApp()) {
      try { installMacApp(); } catch { } // keeps the app pointing at this folder
      // Pin it to the Dock once for installs made before this was automatic. If you remove it later, it stays removed.
      if (!fs.existsSync(DOCK_MARK)) try { addToDock(); } catch { }
    }
    if (process.argv.includes('--open')) openApp();
  });
}

// On launch, install a newer version from GitHub first (unless turned off in Settings).
if (SEARCH_THREAD) searchThreadMain();
else (async () => {
  const quick = process.argv.includes('--restarted') || process.env.DD_NO_AUTOUPDATE;
  if (!quick && autoUpdateOn()) {
    try {
      const v = await latestVersion();
      if (v && newer(v, PKG.version)) {
        console.log(`  Updating Podium ${PKG.version} → ${v}…`);
        await applyUpdate();
        console.log('  Updated. Podium is restarting in the background; you can close this window.');
        return relaunch(process.argv.includes('--open'));
      }
    } catch (e) { console.log('  (Skipped the update check: ' + e.message + ')'); }
  }
  start();
})();
