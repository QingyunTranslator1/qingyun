'use strict';
const {app,BrowserWindow,ipcMain,dialog}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {loadMode,createIdentityService}=require('./identity.cjs');
const {finishLogin}=require('./handoff.cjs');
exports.openLogin=function openLogin(base,nonce,transferKey) {
  const config=loadMode(__dirname);
  let session,uid,displayName,busy=false;
  const auth=createIdentityService({base,config,onSession:(s,id,profile)=>{session=s;uid=id;displayName=profile}});
  const local=createIdentityService({base,config:{mode:'local'}});
  const url=pathToFileURL(path.join(__dirname,'auth.html')).href;
  let finished=false;
  app.whenReady().then(async()=>{
    const cloud=config.mode==='firebase';
    const vault=require('./remember.cjs').vault(base,config.projectId,require('electron').safeStorage);
    const api=cloud?require('./firebase-auth.cjs').createFirebaseAuth(config):null;
    const area=require('electron').screen.getPrimaryDisplay().workAreaSize;
    const win=new BrowserWindow({
      title:'青云翻译器 · 员工登录',width:Math.min(504,area.width-20),height:Math.min(690,area.height-48),useContentSize:true,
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
    ipcMain.handle('qy56:saved',event=>allowed(event)&&cloud?vault.summary():{});
    ipcMain.handle('qy52:login',async(event,action,name,password,options={})=>{
      if(busy||typeof name!=='string'||typeof password!=='string')return {ok:false};
      if (!allowed(event)) return {ok:false};
      busy=true;
      try {
        const email=name.trim().toLowerCase();
        if(cloud&&action==='forget'){vault.clear();return {ok:true}}
        if(cloud&&action==='change'){
          await api.changePassword(email,password,options.next);
          vault.clear();
          return {ok:true};
        }
        if(cloud&&action==='register'){
          if(!options.displayName?.trim())throw Error('请填写用户名。');
          const r=await api.register(email,password,options.displayName);
          return {ok:false,registered:true,profileSaved:r.profileSaved,mailSent:r.mailSent,message:r.mailSent?'注册成功，请点击邮箱验证链接后登录。':'注册成功，验证邮件发送失败，请点击重发验证。'};
        }
        if(config.mode==='firebase'&&['reset','resend'].includes(action)){
          if(action==='reset')await api.resetPassword(name);
          else await api.resendFor(email,password);
          return {ok:false,message:'请查收邮件，包括垃圾邮件文件夹。'};
        }
        let identity;
        if(cloud&&action==='resume'){
          ({session,uid,displayName}=await vault.resume(api,email));
          identity={mode:'firebase',key:require('./cloud-workspace.cjs').scopeHash(config.projectId,uid),label:email};
        }else identity=action==='localLogin'?await local.submit('login',name,password):await auth.submit(action,name,password);
        if (!allowed(event)) return {ok:false};
        if(identity.mode==='firebase'){
          const resolved=await require('./username.cjs').resolveName({
            api,email,uid,session,displayName,requested:options.displayName
          });
          if(!allowed(event))return {ok:false};
          identity={...identity,label:resolved.label};
          session=resolved.session;
          const sealed=require('./transfer.cjs').seal(transferKey,nonce,identity,session);
          vault.save(email,uid,session.refreshToken,options);
          finishLogin(base,nonce,identity,sealed);
          transferKey=session=null;
        }else {if(cloud)vault.clear();finishLogin(base,nonce,identity)}
        finished=true;
        win.hide();
        setImmediate(()=>app.exit(0));
        return {ok:true};
      } catch (error) {
        if(action==='resume'&&!options.displayName){
          try{vault.clear()}catch{}
          return {ok:false,message:'无法恢复登录，请检查网络并重新输入密码。'};
        }
        const message=String(error.message);
        return {ok:false,message:/^[\u3400-\u9fff]/u.test(message)?message:'登录未完成，请检查账号或本机权限。'};
      }finally{busy=false}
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
