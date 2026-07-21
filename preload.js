const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  loadProfiles: () => ipcRenderer.invoke('load-profiles'),
  saveProfiles: (profiles) => ipcRenderer.invoke('save-profiles', profiles),
  runQueue: (jobs) => ipcRenderer.invoke('run-queue', jobs),
  stopQueue: () => ipcRenderer.invoke('stop-queue'),
  onQueueEvent: (callback) => ipcRenderer.on('queue-event', (_event, data) => callback(data))
});
