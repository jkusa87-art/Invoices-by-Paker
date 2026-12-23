const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('paker', { wolaj: (nazwa, ...arg) => ipcRenderer.invoke('wolaj', nazwa, arg) });
contextBridge.exposeInMainWorld('pakerFolder', (a) => ipcRenderer.invoke('paker-folder', a));
