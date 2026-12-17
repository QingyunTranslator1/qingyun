'use strict';
const path=require('node:path');
const {createService}=require('./service.cjs');

function install({ipcMain,safeStorage,app},locked,trustedShell,active,accounts=()=>[]) {
  let revision=0;
  const prefs=require('./preferences.cjs').preferences(path.join(app.getPath('appData'),'qy55'),safeStorage);
  const web=require('./whatsapp.cjs').create({locked,accounts});
  const service=createService({
    directory:path.join(app.getPath('appData'),'qy53'),
    storage:safeStorage,locked,changed:()=>notify(active()?.view.webContents)
  });
  function state(platform='signal',id=active()?.id) {
    return {...service.status(),revision,active:true,rules:prefs.read(platform,id)};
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
      if(request?.action==='openWeb') return await web.open(request.id,event.sender);
      if(request?.action==='layoutWeb') return web.layout(request.id,request.bounds,event.sender);
      if(request?.action==='closeWeb') return web.close(request.id);
      if(request?.action==='rules'||request?.action==='saveRules') {
        const {scope}=request;
        const list=accounts();
        if(!['all','signal','whatsapp'].includes(scope)&&!list.some(a=>a.platformId+'/'+a.id===scope)) return {error:true};
        if(request.action==='saveRules') {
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
      const sending=request.action==='confirm'||request.direction==='draft';
      const current=()=>request.revision===revision && web.identify(event)===id &&
        web.shown(id) && (!sending||web.focused(id));
      if(!current()) return {inactive:true};
      if(request.action==='confirm') return {ok:service.status().engine!=='off'};
      if(request.action!=='translate'||waState(id).rules[request.direction]!==true) return {skip:true};
      return await service.translate('wa/'+id,request,current);
    } catch { return {error:true}; }
  });
  return {notify};
}
module.exports={install};
