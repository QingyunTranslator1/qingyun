'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (name, ...args) =>
  ipcRenderer.invoke('h2i45:' + name, ...args);

contextBridge.exposeInMainWorld('qingyunWorkspace', Object.freeze({
  translation: request => ipcRenderer.invoke('qy53:settings',request),
  onActivity: callback => { ipcRenderer.on('qy56:activity-changed',()=>callback()); },
  manageAccount: request => invoke('manage-account',request),
  checkAssociations: () => invoke('check-associations'),
  employee: () => invoke('employee'),
  logout: () => invoke('logout'),
  snapshot: () => invoke('snapshot'),
  switchPlatform: id => invoke('switch-platform', id),
  createGroup: name => invoke('create-group', name),
  createAccount: (name, groupId) => invoke('create-account', name, groupId),
  backToWorkspace: () => invoke('back-to-workspace'),
  selectAccount: id => invoke('select-account', id),
  startAccount: id => invoke('start-account', id),
  stopAccount: id => invoke('stop-account', id),
  onAccountProfileUpdated: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = () => callback();
    ipcRenderer.on('h2i50:account-profile-updated', listener);
    return () => ipcRenderer.removeListener('h2i50:account-profile-updated', listener);
  }
}));
