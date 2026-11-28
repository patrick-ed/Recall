const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  load: () => ipcRenderer.invoke('load'),
  save: (json) => ipcRenderer.invoke('save', json),
  saveSync: (json) => ipcRenderer.sendSync('save-sync', json),
  openTextFile: (kind) => ipcRenderer.invoke('open-text-file', kind),
  saveTextFile: (name, text, kind) => ipcRenderer.invoke('save-text-file', name, text, kind),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action)),
});
