'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('innerTalk', {
  invoke: (method, args) => ipcRenderer.invoke('innertalk:invoke', method, args || {}),
  platform: process.platform,
});
