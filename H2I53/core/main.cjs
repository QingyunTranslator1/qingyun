'use strict';
const path=require('node:path');
const {createService}=require('./service.cjs');

function install({ipcMain,safeStorage,app},locked,trustedShell,active,accounts=()=>[]) {
  let revision=0,syncBusy=false;
  const appearance=require('./display.cjs').displayStore(path.join(app.getPath('appData'),'qy55'),safeStorage);
  const prefs=require('./preferences.cjs').preferences(path.join(app.getPath('appData'),'qy55'),safeStorage);
  const web=require('./whatsapp.cjs').create({locked,accounts});
  const {createActivity,systemAlert}=require('./activity.cjs');
  let shell;
  let registered=false;
  const bindings=new WeakMap();
  function watchSignal(id,contents,owns){bindings.set(contents,{id,owns});}
  const activity=createActivity({
    directory:path.join(app.getPath('appData'),'qy55','cards'),storage:safeStorage,locked,accounts,
    changed:()=>{if(shell&&!shell.isDestroyed())shell.send('qy56:activity-changed')},
    alert:(platform,label)=>systemAlert(platform,label,shell,locked)
  });
  ipcMain.handle('qy56:activity',(event,data)=>{
    try{
      const {sender,senderFrame}=event;
      if(locked()||sender.isDestroyed()||!senderFrame||senderFrame!==sender.mainFrame)return;
      const route=bindings.get(sender);
      if(route){
        const url=new URL(senderFrame.url);
        if(sender.getURL()!==senderFrame.url||url.protocol!=='file:'||
           !url.pathname.endsWith('/background.html')||!route.owns(data?.accountAci))return false;
        activity.report('signal',route.id,sender,{profile:data.profile,unread:data.unread,fresh:data.incoming===true});
        return true;
      }else{
        const wa=web.identify(event);
        if(wa){
          if(data?.picked===true&&!web.shown(wa))return false;
          return activity.report('whatsapp',wa,sender,data);
        }
      }
    }catch{/* Ignore detached frames. */}
  });
  const voice=require('./voice.cjs').create(path.join(app.getPath('appData'),'qy53','voice'),safeStorage);
  const service=createService({
    directory:path.join(app.getPath('appData'),'qy53'),
    legacyLookup:require('./legacy-wa.cjs').legacyReader(app.getPath('appData'),safeStorage),
    storage:safeStorage,locked,accounts,changed:()=>notify(active()?.view.webContents)
  });
  function state(platform='signal',id=active()?.id) {
    return {...service.status(),revision,active:true,display:appearance.read()[platform],rules:prefs.read(platform,id)};
  }
  const waState=id=>({...state('whatsapp',id),shown:web.shown(id)});
  function notify(contents,off=false) {
    revision++;
    web.notify(waState);
    if (!contents || contents.isDestroyed()) return;
    contents.send('qy53:state',off?{revision,active:false}:state());
  }
  ipcMain.handle('qy53:settings',async(event,request)=>{
    try {
      if (!trustedShell(event) || locked()) return {error:true};
      if(request?.action==='activity'){
        shell=event.sender;
        if(!registered&&app.isPackaged&&process.platform==='win32'&&process.env.QINGYUN_H2I49_SMOKE!=='1'){
          registered=true;
          try{
            require('./activity.cjs').registerWindows(app,require('electron').shell,process.env.APPDATA,process.execPath);
          }catch{/* Still attempt the OS notification and taskbar fallback. */}
        }
        return {cards:activity.snapshot()};
      }
      if(request?.action==='testNotification')return {ok:systemAlert(null,null,event.sender,locked)};
      if(request?.action==='pickWebAvatar')return web.pickAvatar(request.id);
      if(request?.action==='editProfile')return activity.edit(request);
      if(request?.action==='display'){
        if(request.value!==undefined){
          appearance.save(request.value);
          // Pure style change. Do not invalidate translation or draft requests.
          web.notify(waState);
          const contents=active()?.view.webContents;
          if(contents&&!contents.isDestroyed())contents.send('qy53:state',state());
        }
        return {value:appearance.read(),defaults:appearance.defaults()};
      }
      if(request?.action==='voiceSettings')return voice.settings(request);
      if(request?.action==='closing'){
        const policy=require('./close-policy.cjs').policy(app);
        return {value:request.value===undefined?policy.read():policy.save(request.value)};
      }
      if(['pull','push'].includes(request?.action)){
        const cloud=globalThis.qy56Cloud;
        if(!cloud||syncBusy)return {error:true};
        syncBusy=true;
        try{
          const before=JSON.stringify(prefs.snapshot());
          const pull=request.action==='pull';
          const r=await cloud.sync(pull?undefined:{version:prefs.version(),rules:prefs.snapshot()});
          if(locked()||before!==JSON.stringify(prefs.snapshot()))return {error:true,conflict:true};
          if(pull&&r.version===0)return {empty:true};
          prefs.restore(pull?r.rules:prefs.snapshot(),r.version);
          if(pull)notify(active()?.view.webContents);
          return {ok:true};
        }catch(e){return {error:true,conflict:e.message==='conflict'}}
        finally{syncBusy=false}
      }
      if(request?.action==='openWeb') return await web.open(request.id,event.sender);
      if(request?.action==='layoutWeb') return web.layout(request.id,request.bounds,event.sender);
      if(request?.action==='closeWeb') return web.close(request.id);
      if(request?.action==='rules'||request?.action==='saveRules') {
        const {scope}=request;
        const list=accounts();
        if(!['all','signal','whatsapp'].includes(scope)&&!list.some(a=>a.platformId+'/'+a.id===scope)) return {error:true};
        if(request.action==='saveRules') {
          if(syncBusy)return {error:true};
          prefs.update(scope,request.value);
          notify(active()?.view.webContents);
        }
        return {...prefs.describe(scope),list:list.map(({platformId,id,label})=>({platformId,id,label}))};
      }
      return await service.settings(request);
    } catch {
      return {error:true,...service.status()};
    }
  });
  ipcMain.handle('qy53:signal',async(event,request)=>{
    try {
      const owner=active();
      const {sender,senderFrame}=event;
      const at=revision;
      const current=()=>{
        const now=active();
        return !locked() && at===revision && owner && now?.id===owner.id &&
          now.view===owner.view && now.view.webContents===sender && !sender.isDestroyed() &&
          senderFrame===sender.mainFrame && senderFrame.url===sender.getURL() &&
          new URL(senderFrame.url).protocol==='file:' && new URL(senderFrame.url).pathname.endsWith('/background.html');
      };
      if (!current()) return {revision,active:false};
      if (request?.action==='state') return state();
      if (request?.revision!==revision) return {error:true};
      if(request.action==='voice'||request.action==='voiceRead'){
        const scope=owner.id;
        return await voice.handle(scope,request,current,r=>service.translate(scope,r,current));
      }
      if (request.action==='confirm') return {ok:service.status().engine!=='off' && current()};
      if (request.action!=='translate') return {error:true};
      if(state().rules[request.direction]!==true) return {skip:true};
      return await service.translate(owner.id,request,current);
    } catch { return {error:true}; }
  });
  ipcMain.handle('qy55:web',async(event,request)=>{
    try {
      const id=web.identify(event);
      if(!id) return {error:true};
      if(request.action==='state') return waState(id);
      if(request.action==='ownAvatar'){
        const url=await web.ownAvatar(id,request);
        return web.identify(event)===id&&web.shown(id)?url:null;
      }
      const sending=request.action==='confirm'||request.direction==='draft';
      const current=()=>request.revision===revision && web.identify(event)===id &&
        web.shown(id) && (!sending||web.focused(id));
      if(!current()) return {inactive:true};
      if(request.action==='voice'||request.action==='voiceRead'){
        const scope='wa/'+id;
        return await voice.handle(scope,request,current,r=>service.translate(scope,r,current));
      }
      if(request.action==='confirm') return {ok:service.status().engine!=='off'};
      if(request.action!=='translate'||waState(id).rules[request.direction]!==true) return {skip:true};
      return await require('./long-text.cjs').translateWeb(request,current,
        part=>service.translate('wa/'+id,part,current));
    } catch { return {error:true}; }
  });
  return {notify,watchSignal};
}
module.exports={install};
