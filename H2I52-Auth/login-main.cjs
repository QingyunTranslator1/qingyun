'use strict';
const {app,BrowserWindow,ipcMain,dialog}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {loadMode,createIdentityService}=require('./identity.cjs');
const {finishLogin}=require('./handoff.cjs');
exports.openLogin=function openLogin(base,nonce) {
  const config=loadMode(__dirname);
  const auth=createIdentityService({base,config});
  const url=pathToFileURL(path.join(__dirname,'auth.html')).href;
  let finished=false;
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({
      title:'青云翻译器 · 员工登录',width:480,height:628,useContentSize:true,
      resizable:false,autoHideMenuBar:true,show:false,backgroundColor:'#f4f5fc',
      webPreferences:{preload:path.join(__dirname,'auth-preload.cjs'),
        partition:'qy52-login',sandbox:true,contextIsolation:true,nodeIntegration:false,
        devTools:false,spellcheck:false}
    });
    const web=win.webContents;
    web.session.setPermissionRequestHandler((_wc,_name,cb)=>cb(false));
    web.setWindowOpenHandler(()=>({action:'deny'}));
    web.on('will-navigate',event=>event.preventDefault());
    const allowed=event=>!finished && !win.isDestroyed() && !web.isDestroyed() &&
      event.sender===web && event.senderFrame===web.mainFrame &&
      web.getURL()===url && event.senderFrame?.url===url;
    ipcMain.handle('qy52:mode',event=>allowed(event)?config.mode:null);
    ipcMain.handle('qy52:login',async(event,action,name,password)=>{
      if (!allowed(event)) return {ok:false};
      try {
        const identity=await auth.submit(action,name,password);
        if (!allowed(event)) return {ok:false};
        finishLogin(base,nonce,identity);
        finished=true;
        win.hide();
        setImmediate(()=>app.exit(0));
        return {ok:true};
      } catch (error) {
        const message=String(error.message);
        return {ok:false,message:/^[\u3400-\u9fff]/u.test(message)?message:'登录未完成，请检查账号或本机权限。'};
      }
    });
    win.on('closed',()=>{finished=true;app.exit(0);});
    web.on('render-process-gone',()=>app.exit(1));
    await win.loadURL(url);
    win.show();
  }).catch(()=>{
    dialog.showErrorBox('青云翻译器','登录窗口无法打开，请检查安装文件。');
    app.exit(1);
  });
};
