'use strict';
// Only a fixed, sender-checked workspace API crosses into the local shell.
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (name, ...args) =>
  ipcRenderer.invoke('h2i45:' + name, ...args);

contextBridge.exposeInMainWorld('qingyunWorkspace', Object.freeze({
  snapshot: () => invoke('snapshot'),
  switchPlatform: id => invoke('switch-platform', id),
  createGroup: name => invoke('create-group', name),
  createAccount: name => invoke('create-account', name),
  selectAccount: id => invoke('select-account', id),
  startAccount: id => invoke('start-account', id),
  stopAccount: id => invoke('stop-account', id)
}));
