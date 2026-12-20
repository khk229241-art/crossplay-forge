const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('serverLogs', { subscribe: (callback) => ipcRenderer.on('server:log', (_event, message) => callback(message)) });
contextBridge.exposeInMainWorld('crossplay', { start: () => ipcRenderer.invoke('server:start'), stop: () => ipcRenderer.invoke('server:stop'), status: () => ipcRenderer.invoke('server:status'), analyzeMods: () => ipcRenderer.invoke('mods:analyze') });
