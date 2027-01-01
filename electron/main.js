// Podium as a real desktop app (Electron). No Node.js install and no Terminal needed.
//
// The app carries a copy of Podium's code (server.js, public/, package.json). On first launch it copies that
// into a folder it can write to (Application Support on a Mac, AppData on Windows), so Podium's own
// auto-updater keeps working there exactly as before. Your data lives in that folder's data/ subfolder.
// If you used Podium before from a downloaded folder, your data is copied over the first time.
//
// The server runs as a separate background process, using the Node.js that's built into the app
// (ELECTRON_RUN_AS_NODE), and the window shows http://127.0.0.1:4317.
const { app, BrowserWindow, shell, session, Menu, dialog, systemPreferences, ipcMain, nativeImage } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const { spawn, execFileSync } = require('child_process');
const net = require('net');

const PORT = 4317, ORIGIN = `http://127.0.0.1:${PORT}`;
const BUNDLED = app.isPackaged ? path.join(process.resourcesPath, 'app-code') : path.join(__dirname, '..');
const HOME_DIR = process.env.PODIUM_HOME || path.join(app.getPath('appData'), 'Podium');
const APP_DIR = path.join(HOME_DIR, 'app');
let win = null, server = null, quitting = false;
// podium://practice/ABC123 links (calendar invites for practice rounds, the website's join page) open that room
let pendingLink = '';
const linkHash = u => { const m = /^podium:\/\/practice\/([A-Za-z0-9-]{3,12})/.exec(String(u || '')); return m ? 'practice=' + m[1].replace(/-/g, '').toUpperCase() : ''; };
function openLink(u) {
  const h = linkHash(u); if (!h) return;
  if (win && !win.isDestroyed() && !win.webContents.isLoading()) { win.webContents.executeJavaScript(`location.hash=${JSON.stringify(h)}`).catch(() => { }); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  else pendingLink = h;
}
if (process.defaultApp) app.setAsDefaultProtocolClient('podium', process.execPath, [path.resolve(process.argv[1] || '.')]); else app.setAsDefaultProtocolClient('podium');
app.on('open-url', (e, u) => { e.preventDefault(); openLink(u); }); // macOS
pendingLink = linkHash(process.argv.find(a => a.startsWith('podium://'))); // Windows: the link comes as an argument

// The server's secret key (data/local-key) goes in the first address the window opens; the server swaps it for a cookie.
const homeURL = () => { try { const k = fs.readFileSync(path.join(APP_DIR, 'data', 'local-key'), 'utf8').trim(); if (/^[a-f0-9]{64}$/.test(k)) return ORIGIN + '/?k=' + k; } catch { } return ORIGIN + '/'; };
const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const version = dir => (readJSON(path.join(dir, 'package.json')) || {}).version || '0.0.0';
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

// Where an older, downloaded-folder Podium kept its data, if there was one.
function oldInstall() {
  const home = os.homedir(), tries = [];
  // the login item and the Applications launcher both remember the folder
  const plist = path.join(home, 'Library', 'LaunchAgents', 'local.podium.server.plist');
  const launcher = path.join(home, 'Applications', 'Podium.app', 'Contents', 'MacOS', 'Podium');
  for (const f of [plist, launcher]) {
    try { const m = fs.readFileSync(f, 'utf8').match(/(\/[^"<>\n]*?)\/(?:server\.js|start\.command|Contents\/MacOS)/g) || []; for (const x of m) tries.push(x.replace(/\/(server\.js|start\.command|Contents\/MacOS)$/, '')); } catch { }
    try { const m = fs.readFileSync(f, 'utf8').match(/cd ["']?([^"'\n]+)["']?/); if (m) tries.push(m[1]); } catch { }
  }
  for (const base of ['', 'Documents', 'Desktop', 'Downloads', 'Developer', 'GitHub']) {
    for (const name of ['debate-desk', 'Podium', 'podium', 'Podium-main', 'debate-desk-main', 'Debate Desk']) tries.push(path.join(home, base, name));
  }
  return tries.find(d => d && !d.startsWith(HOME_DIR) && fs.existsSync(path.join(d, 'data', 'state.json')) && fs.existsSync(path.join(d, 'server.js'))) || null;
}

// Put Podium's code where it can update itself, and bring over old data the first time.
function prepare() {
  fs.mkdirSync(APP_DIR, { recursive: true });
  const fresh = !fs.existsSync(path.join(APP_DIR, 'server.js'));
  if (fresh || newer(version(BUNDLED), version(APP_DIR))) {
    for (const f of ['server.js', 'package.json', 'README.md', 'public']) {
      const src = path.join(BUNDLED, f); if (fs.existsSync(src)) fs.cpSync(src, path.join(APP_DIR, f), { recursive: true, force: true });
    }
    // an older update's kept copy would roll back past this installer's version
    for (const f of ['.previous', path.join('data', 'update-pending.json')]) try { fs.rmSync(path.join(APP_DIR, f), { recursive: true, force: true }); } catch { }
  }
  if (!fs.existsSync(path.join(APP_DIR, 'data', 'state.json'))) {
    const old = oldInstall();
    if (old) {
      fs.cpSync(path.join(old, 'data'), path.join(APP_DIR, 'data'), { recursive: true, force: false, errorOnExist: false });
      for (const f of ['google-credentials.json']) if (fs.existsSync(path.join(old, f))) fs.copyFileSync(path.join(old, f), path.join(APP_DIR, f));
      fs.writeFileSync(path.join(APP_DIR, 'data', 'imported-from.txt'), old + '\n');
    }
  }
}

function ping() {
  return new Promise(ok => {
    const rq = http.get(ORIGIN + '/api/update-check?local=1', { timeout: 1500 }, r => { let b = ''; r.on('data', c => b += c); r.on('end', () => { try { ok(JSON.parse(b)); } catch { ok(null); } }); });
    rq.on('timeout', () => rq.destroy()); rq.on('error', () => ok(null));
  });
}
// Is something already listening on Podium's port?
function portBusy() {
  return new Promise(ok => {
    const t = net.createServer().once('error', e => ok(e.code === 'EADDRINUSE')).once('listening', () => t.close(() => ok(false)));
    t.listen(PORT, '127.0.0.1');
  });
}
// A Podium server that holds the port but doesn't answer (stuck) would stop this one from starting.
// Find what's listening on the port and end it, but only if it's a Podium server (its command runs server.js).
function endStuckServer() {
  const pids = [];
  try {
    if (process.platform === 'win32') {
      for (const l of execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)) {
        const m = l.trim().split(/\s+/); if (m[1] && m[1].endsWith(':' + PORT) && /LISTEN/i.test(m[3] || '')) pids.push(m[4]);
      }
    } else {
      pids.push(...execFileSync('lsof', ['-nP', `-iTCP:${PORT}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).split(/\s+/).filter(Boolean));
    }
  } catch { }
  let ended = 0;
  for (const pid of new Set(pids)) {
    if (!/^\d+$/.test(pid) || +pid === process.pid) continue;
    let cmd = '';
    try {
      cmd = process.platform === 'win32'
        ? execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], { encoding: 'utf8', windowsHide: true })
        : execFileSync('ps', ['-o', 'command=', '-p', pid], { encoding: 'utf8' });
    } catch { }
    if (!/server\.js/.test(cmd)) continue; // not Podium: leave it alone
    try { process.kill(+pid, 'SIGKILL'); ended++; } catch { }
  }
  return ended;
}
function startServer() {
  const log = fs.openSync(path.join(HOME_DIR, 'server.log'), 'a');
  const child = server = spawn(process.execPath, [path.join(APP_DIR, 'server.js')], {
    cwd: APP_DIR, detached: true, stdio: ['ignore', log, log], windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PODIUM_SHELL: 'electron', PODIUM_KEYED: '1' },
  });
  server.unref();
  // A server that quits with an error (not a normal quit, and not handing over to an updated copy) is started again.
  child.on('exit', (code, sig) => { // a crash (out of memory, say) ends with a signal and no code
    if ((code || sig) && !quitting && server === child) { note(`server stopped (${sig || 'exit ' + code})`); revive('it stopped'); }
  });
}

const note = msg => { try { fs.appendFileSync(path.join(HOME_DIR, 'app.log'), new Date().toISOString() + ' ' + msg + '\n'); } catch { } };
// The server keeps your work on disk; if it stops answering, start it again. If a new version of Podium's code keeps
// crashing in the minutes after an update, put the version before it back (the updater keeps it in app/.previous).
const UPDATE_MARK = path.join(APP_DIR, 'data', 'update-pending.json'), PREV = path.join(APP_DIR, '.previous');
let reviving = false, restarts = [];
function rollBackCode() {
  const v = fs.readFileSync(path.join(PREV, 'VERSION'), 'utf8').trim();
  for (const name of fs.readdirSync(PREV)) {
    if (name === 'VERSION') continue;
    fs.rmSync(path.join(APP_DIR, name), { recursive: true, force: true });
    fs.renameSync(path.join(PREV, name), path.join(APP_DIR, name));
  }
  fs.rmSync(PREV, { recursive: true, force: true }); fs.rmSync(UPDATE_MARK, { force: true });
  return v;
}
async function revive(why) {
  if (reviving || quitting) return;
  reviving = true;
  try {
    restarts = restarts.filter(t => Date.now() - t < 5 * 60000); restarts.push(Date.now());
    note(`restarting the server: ${why} (${restarts.length} in 5 min)`);
    if (restarts.length >= 2 && fs.existsSync(UPDATE_MARK) && fs.existsSync(path.join(PREV, 'VERSION'))) {
      try { note('rolled back to ' + rollBackCode() + ' after the update kept crashing'); } catch (e) { note('rollback failed: ' + e.message); }
    }
    if (restarts.length > 5) { // something's badly wrong: stop trying and say so
      dialog.showErrorBox('Podium keeps stopping', `Quit Podium and open it again. What happened is noted in ${path.join(HOME_DIR, 'server.log')} and ${path.join(APP_DIR, 'data', 'crash.log')}.`);
      return;
    }
    if (await portBusy()) { endStuckServer(); const t0 = Date.now(); while (await portBusy() && Date.now() - t0 < 3000) await new Promise(r => setTimeout(r, 200)); }
    startServer();
    if (await waitForServer(30000) && win && !win.isDestroyed()) {
      // the page saves again by itself; reload it only if it never loaded (it showed an error instead)
      const alive = await win.webContents.executeJavaScript("typeof flush === 'function' ? (pending && flush(), true) : false").catch(() => false);
      if (!alive) win.loadURL(homeURL());
    }
  } finally { reviving = false; }
}
function watchServer() {
  let misses = 0;
  setInterval(async () => {
    if (quitting || reviving) return;
    misses = (await ping()) ? 0 : misses + 1;
    if (misses >= 6) { misses = 0; revive('it stopped answering'); } // a minute: long enough for an update's restart or a long folder scan
  }, 10000).unref();
}
async function waitForServer(ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const r = await ping(); if (r && r.current) return r; await new Promise(r => setTimeout(r, 300)); }
  return null;
}

// The small call window that floats while Podium is minimized: no title bar, bottom right of the screen Podium is on.
function callWindow() {
  const a = require('electron').screen.getDisplayMatching(win.getBounds()).workArea;
  return { width: 320, height: 320, minWidth: 220, minHeight: 180, x: a.x + a.width - 336, y: a.y + a.height - 336, frame: false, alwaysOnTop: true,
    maximizable: false, fullscreenable: false, backgroundColor: '#202124', webPreferences: { contextIsolation: true, sandbox: true } };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 900, minHeight: 600, show: false, title: 'Podium',
    backgroundColor: '#ffffff', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') },
  });
  win.once('ready-to-show', () => win.show());
  // tells the page this app can ask for the camera and mic (older Mac builds can't, and macOS would close them)
  win.webContents.setUserAgent(win.webContents.getUserAgent() + ' PodiumMedia/1');
  win.loadURL(homeURL() + (pendingLink ? '#' + pendingLink : '')); pendingLink = '';
  // Links to the web open in your browser; Podium's own pop-outs (the timer) open as app windows.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === ORIGIN + '/callpopout.html') return { action: 'allow', overrideBrowserWindowOptions: callWindow() };
    if (url.startsWith(ORIGIN)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, alwaysOnTop: /popout|timer/i.test(url), webPreferences: { contextIsolation: true, sandbox: true } } };
    shell.openExternal(url); return { action: 'deny' };
  });
  // The call window stays above other apps, full-screen ones too.
  win.webContents.on('did-create-window', (child, { url }) => {
    if (url !== ORIGIN + '/callpopout.html') return;
    child.setAlwaysOnTop(true, 'floating');
    child.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ORIGIN)) return;
    // Google sign-in for Calendar goes through Podium's server and comes back; anything else opens in the browser.
    if (/^https:\/\/accounts\.google\.com\//.test(url)) return;
    e.preventDefault(); shell.openExternal(url);
  });
  // If the page itself crashes (out of memory, a graphics fault), note why in app.log and load it again, so the window
  // never sits blank or gone while Podium keeps running in the background.
  let crashes = [];
  win.webContents.on('render-process-gone', (e, d) => {
    note('page stopped: ' + (d && d.reason) + ' (exit ' + (d && d.exitCode) + ')');
    if (quitting || !d || d.reason === 'clean-exit') return;
    crashes = crashes.filter(t => Date.now() - t < 60000); crashes.push(Date.now());
    if (crashes.length > 3) { dialog.showErrorBox('Podium keeps crashing', `Quit Podium (⌘Q) and open it again. What happened is noted in ${path.join(HOME_DIR, 'app.log')}.`); return; }
    if (!win.isDestroyed()) { win.loadURL(homeURL()); win.show(); }
  });
  win.on('unresponsive', () => {
    note('page not responding');
    dialog.showMessageBox(win, { type: 'warning', message: 'Podium isn’t responding', detail: 'Wait a little, or reload the page. Your saved work stays.', buttons: ['Wait', 'Reload'], defaultId: 0, cancelId: 0 })
      .then(r => { if (r.response === 1 && !win.isDestroyed()) win.webContents.forcefullyCrashRenderer(); }).catch(() => { }); // the handler above loads it again
  });
  win.on('close', e => { if (process.platform === 'darwin' && !quitting) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; });
}

function menu() {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : [{ label: 'File', submenu: [{ role: 'quit' }] }]),
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'Podium on GitHub', click: () => shell.openExternal('https://github.com/parkerhuynh/Podium') }, { label: 'Show Podium’s folder', click: () => shell.openPath(APP_DIR) }] },
  ]));
}

// Opening Podium while it's already running brings that window forward. If the one running is an older
// version (say you just installed an update without quitting), it hands over: it quits and opens the new one.
if (!app.requestSingleInstanceLock({ v: app.getVersion(), exec: process.execPath })) app.quit();
else {
  app.on('second-instance', (e, argv, cwd, data) => {
    if (data && data.v && data.exec && newer(data.v, app.getVersion())) { app.relaunch({ execPath: data.exec, args: [] }); quitting = true; return app.quit(); }
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    const link = (argv || []).find(a => String(a).startsWith('podium://')); if (link) openLink(link);
  });
  app.whenReady().then(async () => {
    app.setName('Podium');
    menu();
    const ours = u => String(u || '').startsWith(ORIGIN);
    // The Record tab asks for the camera and mic itself (a click), so macOS shows its prompt, and can see if it's turned off.
    const mediaStatus = () => {
      const st = k => { try { return systemPreferences.getMediaAccessStatus(k); } catch { return 'unknown'; } };
      return { platform: process.platform, version: app.getVersion(), camera: st('camera'), microphone: st('microphone') };
    };
    // Settings > Look > Logo. The Dock icon goes back to the installed one when Podium quits; the page sets it again on start.
    ipcMain.handle('podium:set-icon', (e, kind) => {
      if (!ours(e.senderFrame && e.senderFrame.url)) return false;
      const file = kind === 'blue' ? 'icon-blue-512.png' : 'icon-512.png';
      const img = [APP_DIR, BUNDLED].map(d => nativeImage.createFromPath(path.join(d, 'public', file))).find(i => !i.isEmpty());
      if (!img) return false;
      if (process.platform === 'darwin') { if (app.dock) app.dock.setIcon(img); }
      else if (win && !win.isDestroyed()) win.setIcon(img);
      return true;
    });
    if (process.platform === 'darwin') require('./macbar').setup({ electron: require('electron'), origin: ORIGIN, preload: path.join(__dirname, 'preload.js'), getWin: () => win, ours });
    // the call window's "back to the round": a minimized window can't bring itself back from the page
    ipcMain.on('podium:show', e => { if (ours(e.senderFrame && e.senderFrame.url) && win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
    ipcMain.handle('podium:zoom', (e, f) => {
      if (!ours(e.senderFrame && e.senderFrame.url)) return 1;
      if (typeof f === 'number' && f >= 0.25 && f <= 5) e.sender.setZoomFactor(f);
      return e.sender.getZoomFactor();
    });
    ipcMain.handle('podium:media-status', e => ours(e.senderFrame && e.senderFrame.url) ? mediaStatus() : null);
    // openCaselist sign-in through its own website, in a small window of its own (a separate, throwaway
    // session, so nothing of Podium's is shared with the site). When the site sets its sign-in cookie,
    // the token goes back to Podium's page and the window closes.
    let clWin = null;
    ipcMain.handle('podium:caselist-signin', e => {
      if (!ours(e.senderFrame && e.senderFrame.url)) return null;
      if (clWin && !clWin.isDestroyed()) { clWin.focus(); return null; }
      return new Promise(resolve => {
        const ses = session.fromPartition('opencaselist-' + Date.now());
        clWin = new BrowserWindow({ width: 520, height: 720, parent: win || undefined, title: 'Sign in to openCaselist', autoHideMenuBar: true,
          webPreferences: { session: ses, contextIsolation: true, sandbox: true, nodeIntegration: false } });
        let done = false;
        const finish = tok => { if (done) return; done = true; resolve(tok || null); if (clWin && !clWin.isDestroyed()) clWin.close(); clWin = null; };
        const isTok = c => c && c.name === 'caselist_token' && /(^|\.)opencaselist\.com$/.test(String(c.domain || '').replace(/^\./, '')) && c.value;
        ses.cookies.on('changed', (ev, c, cause, removed) => { if (!removed && isTok(c)) finish(c.value); });
        // and look after each page load too, in case the cookie was set before the listener saw it
        const look = () => ses.cookies.get({ name: 'caselist_token' }).then(cs => { const c = cs.find(isTok); if (c) finish(c.value); }).catch(() => { });
        clWin.webContents.on('did-navigate', look); clWin.webContents.on('did-navigate-in-page', look); clWin.webContents.on('did-finish-load', look);
        clWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
        clWin.on('closed', () => finish(null));
        clWin.loadURL('https://opencaselist.com/login');
      });
    });
    ipcMain.handle('podium:media-ask', async (e, kinds) => {
      if (!ours(e.senderFrame && e.senderFrame.url)) return null;
      if (process.platform === 'darwin') {
        for (const k of (Array.isArray(kinds) ? kinds : []).filter(k => k === 'camera' || k === 'microphone')) {
          try { if (systemPreferences.getMediaAccessStatus(k) === 'not-determined') await systemPreferences.askForMediaAccess(k); } catch { }
        }
      }
      return mediaStatus();
    });
    // the flow's ~ and Cmd/Ctrl+Shift+V read the clipboard; the speech timer can beep.
    // Drills > Record uses the camera and mic. Only Podium's own page gets them; on a Mac, macOS asks you the first time.
    session.defaultSession.setPermissionRequestHandler(async (wc, perm, cb, details) => {
      if (perm === 'media') {
        if (!ours(details && (details.requestingUrl || details.securityOrigin)) && !ours(wc.getURL())) return cb(false);
        if (process.platform === 'darwin') {
          const types = (details && details.mediaTypes && details.mediaTypes.length) ? details.mediaTypes : ['audio', 'video'];
          try {
            for (const t of types) { const kind = t === 'video' ? 'camera' : 'microphone'; if (systemPreferences.getMediaAccessStatus(kind) !== 'granted' && !(await systemPreferences.askForMediaAccess(kind))) return cb(false); }
          } catch { return cb(false); }
        }
        return cb(true);
      }
      cb(['clipboard-read', 'clipboard-sanitized-write', 'notifications'].includes(perm));
    });
    session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ['clipboard-read', 'clipboard-sanitized-write', 'notifications'].includes(perm) || (perm === 'media' && ours(origin)));
    try { prepare(); } catch (e) { dialog.showErrorBox('Podium couldn’t set up its folder', String(e && e.message || e)); }
    // A Podium may already be running (an older install's background server, or this app's from before).
    // If it's a different version or folder, the new server asks it to quit and takes over.
    let running = await ping();
    // Nothing answered but the port is taken: give a busy server a few seconds, then end a stuck Podium.
    if (!running && await portBusy()) {
      running = await waitForServer(4000);
      if (!running) { endStuckServer(); const t0 = Date.now(); while (await portBusy() && Date.now() - t0 < 3000) await new Promise(r => setTimeout(r, 200)); }
    }
    if (!running || running.root !== APP_DIR || newer(version(APP_DIR), running.current)) startServer();
    const ok = await waitForServer(90000); // the first start may download an update first
    if (!ok) {
      dialog.showErrorBox('Podium didn’t start', `Its log is at ${path.join(HOME_DIR, 'server.log')}. Try opening Podium again.`);
      return app.quit();
    }
    createWindow();
    watchServer();
  });
  app.on('activate', () => { if (win) win.show(); else if (app.isReady()) createWindow(); });
  app.on('before-quit', () => {
    quitting = true;
    // Stop the background server too, so quitting Podium really quits it.
    try { const rq = http.request(ORIGIN + '/api/quit', { method: 'POST', headers: { Origin: ORIGIN }, timeout: 1500 }); rq.on('error', () => { }); rq.end(); } catch { }
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
