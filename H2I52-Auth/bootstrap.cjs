'use strict';
const {app,BrowserWindow,dialog} = require('electron');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const {bindEmployee,setDirectory,createSession}=require('./session.cjs');
const {waitForLogin}=require('./handoff.cjs');
const {loadMode}=require('./identity.cjs');

function start() {
  const base=path.join(app.getPath('appData'),'QingyunEmployees');
  app.setName('青云翻译器');
  const nonce=process.env.QY52_LOGIN_NONCE;
  delete process.env.QY52_LOGIN_NONCE;
  if (nonce) {
    setDirectory(app,'userData',path.join(base,'login'));
    setDirectory(app,'sessionData',path.join(base,'login'));
    require('./login-main.cjs').openLogin(base,nonce);
    return;
  }
  const smoke=process.env.GITHUB_ACTIONS==='true' && process.env.QINGYUN_H2I49_SMOKE==='1';
  let identity;
  let root=base;
  if (smoke) {
    // Always choose a new throwaway directory. This path cannot open a real workspace.
    root=fs.mkdtempSync(path.join(app.getPath('temp'),'qy52-isolated-'));
    identity={mode:'local',label:'CI',key:require('node:crypto').randomBytes(32).toString('hex')};
  } else {
    setDirectory(app,'userData',path.join(base,'launcher'));
    if (!app.requestSingleInstanceLock()) return app.exit(0);
    const mode=loadMode(__dirname).mode;
    // Signal registers privileged protocols before app.ready. Keep its entry
    // synchronous and give the login window a separate Electron event loop.
    identity=waitForLogin(base,challenge=>spawnSync(process.execPath,[],{
      env:{...process.env,QY52_LOGIN_NONCE:challenge},stdio:'ignore'
    }));
    if (!identity) return app.exit(0);
    if (identity.mode!==mode) throw Error('登录模式发生变化。');
  }
  bindEmployee(app,root,identity);
  require('./active.cjs').install(createSession(identity,app,BrowserWindow));
  require('../../bundles/main.js');
}
try { start(); } catch {
  dialog.showErrorBox('青云翻译器 H2I.53 Fix03','无法安全打开员工工作区。请检查登录配置和目录权限，原有数据已保留。');
  app.exit(1);
}
