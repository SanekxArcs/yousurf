// YouTube Music in a window, with the game (yousurf.js, built from src/app/entry.ts) added to its page.
const { app, BrowserWindow, Menu, ipcMain, powerSaveBlocker, shell } = require('electron');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const HOME = 'https://music.youtube.com/';
const game = readFileSync(join(__dirname, 'yousurf.js'), 'utf8');
let win = null;
let awake = 0;

/** YouTube and the Google sign-in stay in the window, everything else opens in the browser. */
function ours(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  return /(^|\.)(youtube|google)\.com$/.test(u.hostname) || u.hostname.startsWith('accounts.google.');
}

function outside(url) {
  if (/^https?:/.test(url)) shell.openExternal(url);
}

function stayAwake(on) {
  if (on === !!awake) return;
  if (on) awake = powerSaveBlocker.start('prevent-display-sleep') + 1;
  else {
    powerSaveBlocker.stop(awake - 1);
    awake = 0;
  }
}

function open() {
  win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 480,
    minHeight: 480,
    backgroundColor: '#000000',
    icon: join(__dirname, 'icon.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      autoplayPolicy: 'no-user-gesture-required',
      // The music is timed by the page: it must keep going behind other windows.
      backgroundThrottling: false,
    },
  });
  const page = win.webContents;
  page.on('did-start-navigation', (e) => e.isMainFrame && !e.isSameDocument && stayAwake(false));
  page.on('did-finish-load', () => {
    if (new URL(page.getURL()).hostname === 'music.youtube.com') page.executeJavaScript(game + '\n;0').catch((e) => console.error(e));
  });
  page.on('will-navigate', (e) => {
    if (ours(e.url)) return;
    e.preventDefault();
    outside(e.url);
  });
  page.setWindowOpenHandler(({ url }) => {
    if (ours(url) && !/^https:\/\/(www\.)?youtube\.com\//.test(url)) page.loadURL(url);
    else outside(url);
    return { action: 'deny' };
  });
  page.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F11') win.setFullScreen(!win.isFullScreen());
    else if (k.alt && k.key === 'ArrowLeft') page.navigationHistory.goBack();
    else if (k.key === 'F5') page.reload();
    else return;
    e.preventDefault();
  });
  // Only what the player needs: full screen. No camera, microphone, place or notifications.
  page.session.setPermissionRequestHandler((_, what, done) => done(what === 'fullscreen'));
  win.on('closed', () => (win = null));
  page.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  ipcMain.on('version', (e) => (e.returnValue = app.getVersion()));
  ipcMain.on('game', (_, on) => stayAwake(on));
  // Windows and Linux: no menu bar. macOS keeps its usual one, copy and paste depend on it.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  app.whenReady().then(open);
  app.on('activate', () => !win && open());
  app.on('window-all-closed', () => app.quit());
}
