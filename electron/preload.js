// The bridge between Podium's page and the app: asking the computer for the camera and microphone, and
// signing in to openCaselist on its website, and
// switching the app's icon, and the window's zoom. The page can do these things, nothing else.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('podiumApp', {
  media: {
    status: () => ipcRenderer.invoke('podium:media-status'),
    ask: kinds => ipcRenderer.invoke('podium:media-ask', kinds),
  },
  // Bring Podium's window back, from the floating call window.
  show: () => ipcRenderer.send('podium:show'),
  // Sign in to openCaselist on its own website in a small window; answers the sign-in token, or null if closed.
  caselist: { signIn: () => ipcRenderer.invoke('podium:caselist-signin') },
  // Settings > Look > Logo: switch the Dock (Mac) or taskbar (Windows) icon between 'classic' and 'blue'.
  icon: { set: kind => ipcRenderer.invoke('podium:set-icon', kind) },
  // The window's zoom (⌘− / ⌘=): read it, or set it (1 = 100%), for the zoom bubble.
  zoom: { get: () => ipcRenderer.invoke('podium:zoom'), set: f => ipcRenderer.invoke('podium:zoom', f) },
});
