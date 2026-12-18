'use strict';
const {app,BrowserWindow,dialog} = require('electron');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const {bindEmployee,setDirectory,createSession}=require('./session.cjs');
const {waitForLogin}=require('./handoff.cjs');
const {loadMode}=require('./identity.cjs');

let stage='启动登录窗口';
function start() {
  let transferKey=process.env.QY56_TRANSFER_KEY;
  delete process.env.QY56_TRANSFER_KEY;
  const base=path.join(app.getPath('appData'),'QingyunEmployees');
  app.setName('青云翻译器');
  const nonce=process.env.QY52_LOGIN_NONCE;
  delete process.env.QY52_LOGIN_NONCE;
  if (nonce) {
    setDirectory(app,'userData',path.join(base,'login'));
    setDirectory(app,'sessionData',path.join(base,'login'));
    require('./login-main.cjs').openLogin(base,nonce,transferKey);
    return;
  }
  const smoke=process.env.GITHUB_ACTIONS==='true' && process.env.QINGYUN_H2I49_SMOKE==='1';
  let identity,packet;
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
    transferKey=require('node:crypto').randomBytes(32).toString('hex');
    identity=waitForLogin(base,challenge=>spawnSync(process.execPath,[],{
      env:{...process.env,QY52_LOGIN_NONCE:challenge,QY56_TRANSFER_KEY:transferKey},stdio:'ignore'
    }),(sealed,nonce)=>{packet={sealed,nonce}});
    if (!identity) return app.exit(0);
    if (identity.mode!==mode && !(mode==='firebase'&&identity.mode==='local')) throw Error('登录模式发生变化。');
  }
  stage="打开员工目录";
  bindEmployee(app,root,identity);
  if(identity.mode==='firebase'){
    stage='验证登录交接信息';
    const session=require('./transfer.cjs').open(transferKey,packet.nonce,identity,packet.sealed);
    transferKey=packet=null;
    stage='读取云端配置，请检查程序旁的 gateway-config.json 和 firebase-config.json';
    const auth=require('./firebase-auth.cjs').createFirebaseAuth(loadMode(__dirname));
    const cloud=require('./cloud56.cjs').connect(session,auth);
    globalThis.qy56Cloud={quota:cloud.quota,translate:cloud.translate,sync:cloud.sync};
  }
  stage='加载主工作区';
  require('./active.cjs').install(createSession(identity,app,BrowserWindow,()=>require("./remember.cjs").forget(base)));
  require('../../bundles/main.js');
}
try { start(); } catch {
  dialog.showErrorBox('青云翻译器 H2I.56 Fix07','启动失败 · '+stage+'。原有数据已保留。');
  app.exit(1);
}
