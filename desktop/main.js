// desktop shell: one full-screen window running the game
const { app, BrowserWindow, Menu, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// on laptops with two graphics chips use the fast one, and never throttle the game loop
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
// a game has no use for background downloads
app.commandLine.appendSwitch('disable-component-update');

let win = null;
function open() {
  Menu.setApplicationMenu(null);
  session.defaultSession.setSpellCheckerEnabled(false);
  win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 960, minHeight: 540, show: false, fullscreen: true,
    backgroundColor: '#05070b', title: 'Sebaq', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.loadFile(path.join(__dirname, 'sebaq.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    // photos from photo mode go straight into Pictures/Sebaq, with no save dialog over the game
    session.defaultSession.on('will-download', (event, item) => {
      try {
        const dir = path.join(app.getPath('pictures'), 'Sebaq');
        fs.mkdirSync(dir, { recursive: true });
        item.setSavePath(path.join(dir, path.basename(item.getFilename())));
      } catch { /* no Pictures folder: Electron asks where to save */ }
    });
    open();
  });
  // lap records and ghosts are in web storage: write it to disk before leaving
  app.on('before-quit', () => session.defaultSession.flushStorageData());
  app.on('window-all-closed', () => app.quit());
}
