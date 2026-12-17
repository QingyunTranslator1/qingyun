'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('employee',Object.freeze({
  mode:()=>ipcRenderer.invoke('qy52:mode'),
  submit:(action,name,password)=>ipcRenderer.invoke('qy52:login',action,name,password)
}));
