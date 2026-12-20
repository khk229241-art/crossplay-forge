const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('crossplay', { start: () => ipcRenderer.invoke('server:start'), stop: () => ipcRenderer.invoke('server:stop'), status: () => ipcRenderer.invoke('server:status'), analyzeMods: () => ipcRenderer.invoke('mods:analyze') });
