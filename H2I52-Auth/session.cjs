'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {employeeRoot,validate} = require('./identity.cjs');

function setDirectory(app,key,directory) {
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  app.setPath(key,directory);
  if (path.resolve(app.getPath(key)) !== path.resolve(directory)) throw Error('工作区路径设置失败');
}

function bindEmployee(app,base,identity) {
  const employee=employeeRoot(base,identity);
  const primary=path.join(employee,'QingyunSignalPilot','pilot-primary');
  // The upstream configuration, Chromium partitions and Signal profile registry
  // all resolve these paths synchronously when the original bundle loads.
  setDirectory(app,'appData',employee);
  setDirectory(app,'userData',primary);
  setDirectory(app,'sessionData',primary);
  setDirectory(app,'crashDumps',path.join(employee,'crashes'));
  app.setAppLogsPath(path.join(employee,'logs'));
  return primary;
}

function createSession(identity, app, BrowserWindow,clearLogin=()=>{}) {
  const {mode,label}=validate(identity);
  let locked=false;
  function conceal(win) {
    if (win.isDestroyed()) return;
    win.on('show',()=>{ if (!win.isDestroyed()) win.hide(); });
    win.hide();
  }
  async function logout(stop) {
    if (locked) return;
    clearLogin();
    locked=true;
    app.on('browser-window-created',(_event,win)=>conceal(win));
    BrowserWindow.getAllWindows().forEach(conceal);
    // No in-process reassignment of SQL, settings, tray or native sessions.
    try {
      const results=await stop();
      if (!results.some(x=>x.status === 'rejected')) app.relaunch({args:[]});
    } finally {
      app.quit();
    }
  }
  return {summary:()=>locked ? null : {mode,label}, locked:()=>locked, logout};
}
module.exports={setDirectory,bindEmployee,createSession};
