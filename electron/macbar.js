// The Mac menu bar item, its drop-down panel and the Dock icon extras. The page sends what to show
// (public/macbar.js); this draws it. The panel itself is public/macbar.html, so it updates with the rest of Podium.
const ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACQAAAAkCAYAAADhAJiYAAACmUlEQVR4AeyYSahOYRjHUZKxkCyRoWS2oKQoG2FFWYgSGcqQKQtDhljJlKQkyrCQYkMWFGUnhbBAiYXIVCLjgt/v5tzeznfPOe93vi/dezu353efdzjnef/nOe993tPt1qWd/VSCil7I/8xQH8SMgdmwAqZAjTVLUE8ij4JZsBR2wkm4Do/hM3wB2445N41+jcUI6s5dI2AmLIFtcAKuwgP4CN/gKdyEM7AXzILZMCv96Cf2g8ZzeA01lifIwG+54ycY4Bb+LOyH1TAXJsAACO0dnXtwGY7AdtgI62ADLAKzeQlfY3mCHnL1YOgKiX2nYSZu4E/DIVDgHvw+OAhm6St+HKwE5w/jj4ECF+MzLU/Qee7yyRbgl8M5MEuKmkh7GWwCM7ALvwM2gxnw9Y6k3QvS9ic9EPbzBH3gQp/I1LsH3D9zGFPMIHyefWLyPlyBoxBteYLCIOFrc9x9cpeG++AAfi3Mg7FgVgbiJ8N88C8O12rpWK0TNmIFeW2CQtxbUxlYCFvhOFyDJ+ArxZWzMoLKrRR5VyWoKFGdLkM9eOJhMB3c4FZi/+ou0LdmWUTf0I622AyFxWw00R+BtcZz6QXtO3ARrMhb8Elx9IjoTT+0MFY43tKOFdRy8b9fffHWm/74euwXF7+CZ5BpsYLyiplPbKH05LcW+WmxmxU97cPK7usdyrhfC7i2LVaQi6YjrGfA/eNCFspJ9K3Wq/Aetqfwfvt4SHsM0S22WEFtZcgN+5IlfkPTLFZQ0xYsClQJqjJUlIGi+Q65h4oeqqnzVYaK0pmVoSHceDtgDe20+ZkRXpOeL9XPEuQ/BmYQMWE47bSNZyCZ19Nt3LIEeXp7QNZD42qIkCXoPXN+QtQDtzRuWYIaj1wywl8AAAD//9jwTO8AAAAGSURBVAMAHuR6SXKfW/YAAAAASUVORK5CYII=';

const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const short = m => m < 60 ? m + 'm' : Math.floor(m / 60) + 'h';
// minutes to the next round, or null if there's no time or it isn't within the next 12 hours
function minsTo(next, now) {
  const m = next && next.at && !next.done ? Math.ceil((new Date(next.at).getTime() - now) / 60000) : NaN;
  return m > 0 && m <= 720 ? m : null;
}
// What the menu bar, the badge and the progress bar say right now. A running timer wins over the countdown.
function view(st, now) {
  const p = st.prefs || {}, t = st.timer, m = minsTo(st.next, now), run = !!(t && t.running);
  const title = p.bar !== 'count' ? '' : run ? mmss(t.left) : m != null ? `${String(st.next.name).replace(/^round\s*/i, 'R')} · ${short(m)}` : '';
  return {
    bar: p.bar !== 'off' || p.inDock === false, // never leave no way back to Podium
    inDock: p.inDock !== false,
    title,
    badge: p.dock !== false && m != null && m <= 60 ? m + 'm' : '',
    progress: p.dock !== false && run && t.total ? Math.min(1, Math.max(0, 1 - t.left / t.total)) : -1,
    head: m != null ? `${st.next.name} in ${m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + m % 60 + ' min'}` : '',
  };
}

function setup({ electron, origin, preload, getWin, ours }) {
  const { app, Tray, Menu, BrowserWindow, ipcMain, nativeImage, screen } = electron;
  let tray = null, panel = null, st = { prefs: { bar: 'off', dock: false, inDock: true } }, menuKey = '', hiddenAt = 0;
  const show = () => { const w = getWin(); if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } };
  // timer buttons act quietly; everything else brings Podium forward
  function command(c) {
    const w = getWin(); if (!w) return;
    if (!['go', 'reset', 'prepA', 'prepN', 'hidebar'].includes(c)) { show(); if (panel) panel.hide(); }
    if (c !== 'open') w.webContents.send('podium:mac-command', c);
  }
  const menu = () => {
    const v = view(st, Date.now()), t = st.timer;
    return [
      ...(v.head ? [{ label: v.head, enabled: false }, { type: 'separator' }] : []),
      { label: 'Open Podium', click: () => command('open') },
      ...(st.next ? [{ label: 'Open my round', click: () => command('day') }] : []),
      { label: 'Start a drill', click: () => command('drill') },
      { label: 'New flow', click: () => command('newflow') },
      ...(st.hasFlow ? [{ label: t && t.running ? 'Pause the timer' : 'Start the speech timer', click: () => command(t && t.running && t.kind !== 'speech' ? 'prep' + t.kind : 'go') }] : []),
      ...(st.prefs.bar === 'count' ? [{ type: 'separator' }, { label: 'Hide the countdown', click: () => command('hidebar') }] : []),
    ];
  };
  function togglePanel() {
    if (panel && panel.isVisible()) return panel.hide();
    if (Date.now() - hiddenAt < 300) return; // the same click just closed it (blur came first)
    if (!panel || panel.isDestroyed()) {
      panel = new BrowserWindow({ width: 330, height: 420, show: false, frame: false, resizable: false, movable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
        webPreferences: { contextIsolation: true, sandbox: true, preload } });
      panel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
      panel.on('blur', () => { hiddenAt = Date.now(); panel.hide(); });
      panel.webContents.on('will-navigate', e => e.preventDefault());
      panel.webContents.on('did-finish-load', () => panel.webContents.send('podium:mac-state', st));
      panel.loadURL(origin + '/macbar.html');
    } else panel.webContents.send('podium:mac-state', st);
    const b = tray.getBounds(), a = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea, w = panel.getBounds().width;
    panel.setPosition(Math.round(Math.max(a.x + 8, Math.min(a.x + a.width - w - 8, b.x + b.width / 2 - w / 2))), Math.round(a.y + 4));
    panel.show();
  }
  function paint() {
    const v = view(st, Date.now());
    if (v.bar && !tray) {
      const img = nativeImage.createFromBuffer(Buffer.from(ICON.split(',')[1], 'base64'), { scaleFactor: 2 }); img.setTemplateImage(true);
      tray = new Tray(img);
      tray.on('click', togglePanel);
      tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate([...menu(), { type: 'separator' }, { role: 'quit' }])));
    } else if (!v.bar && tray) { tray.destroy(); tray = null; if (panel) panel.hide(); }
    if (tray) tray.setTitle(v.title, { fontType: 'monospacedDigit' });
    if (!app.dock) return;
    if (v.inDock !== app.dock.isVisible()) {
      const w = getWin(), was = w && w.isVisible();
      if (v.inDock) app.dock.show(); else app.dock.hide();
      if (was) setTimeout(show, 200); // macOS drops the window behind others when the Dock icon changes
    }
    app.dock.setBadge(v.badge);
    const w = getWin(); if (w) w.setProgressBar(v.progress);
    const key = JSON.stringify([v.head, !!st.next, st.hasFlow, st.timer && st.timer.running, st.prefs.bar]);
    if (key !== menuKey) { menuKey = key; app.dock.setMenu(Menu.buildFromTemplate(menu())); }
  }
  const from = e => ours(e.senderFrame && e.senderFrame.url);
  ipcMain.on('podium:mac-update', (e, next) => {
    const w = getWin(); if (!from(e) || !w || e.sender !== w.webContents || !next || typeof next !== 'object') return;
    st = { ...next, prefs: next.prefs || {} };
    w.webContents.setBackgroundThrottling(!(st.timer && st.timer.running)); // a hidden window's timer must keep ticking
    paint();
    if (panel && !panel.isDestroyed() && panel.isVisible()) panel.webContents.send('podium:mac-state', st);
  });
  ipcMain.on('podium:mac-command', (e, c) => { if (from(e) && typeof c === 'string') command(c); });
  ipcMain.on('podium:mac-height', (e, h) => { if (from(e) && panel && e.sender === panel.webContents && h > 50 && h < 900) panel.setContentSize(330, Math.ceil(h)); });
  setInterval(() => { if (tray || st.prefs.dock) paint(); }, 15000).unref(); // the countdown moves even if the page is asleep
}
module.exports = { setup, view };
