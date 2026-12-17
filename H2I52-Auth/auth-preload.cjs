'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('employee',Object.freeze({
  mode:()=>ipcRenderer.invoke('qy52:mode'),
  saved:()=>ipcRenderer.invoke('qy56:saved'),
  submit:(action,name,password,options)=>ipcRenderer.invoke('qy52:login',action,name,password,options)
}));
