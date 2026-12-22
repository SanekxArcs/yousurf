const { contextBridge, ipcRenderer } = require('electron');

// See src/ui/host.ts.
if (location.hostname === 'music.youtube.com') {
  const version = ipcRenderer.sendSync('version');
  contextBridge.exposeInMainWorld('YouSurfHost', {
    version: () => version,
    game: (open) => ipcRenderer.send('game', !!open),
  });
}
