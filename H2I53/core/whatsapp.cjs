'use strict';
const path=require('node:path');
const origin='https://web.whatsapp.com';
function allowed(url) {
  try { return new URL(url).origin===origin; } catch { return false; }
}
function create({locked,accounts}) {
  const windows=new Map();
  function identify({sender,senderFrame}) {
    if(locked()||sender.isDestroyed()||!senderFrame||senderFrame!==sender.mainFrame||
       !allowed(senderFrame.url)||!allowed(sender.getURL())) return;
    for(const [id,w] of windows) if(!w.isDestroyed()&&w.webContents===sender) return id;
  }
  async function open(id) {
    const account=accounts().find(a=>a.platformId==='whatsapp'&&a.id===id);
    if(!account||locked()||!/^[a-f0-9-]{36}$/i.test(id)) throw Error('account');
    const existing=windows.get(id);
    if(existing){existing.show();existing.focus();return {ok:true};}
    const {BrowserWindow}=require('electron');
    const win=new BrowserWindow({width:1100,height:800,title:'WhatsApp · '+account.label,
      autoHideMenuBar:true,webPreferences:{partition:'persist:qy55-'+id,
        sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,
        preload:path.join(__dirname,'web-preload.cjs')}});
    windows.set(id,win);
    win.once('closed',()=>windows.delete(id));
    win.on('page-title-updated',e=>e.preventDefault());
    const wc=win.webContents;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    for(const name of ['will-navigate','will-redirect']) wc.on(name,(e,url)=>{if(!allowed(url))e.preventDefault();});
    wc.session.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));
    wc.session.setPermissionCheckHandler(()=>false);
    try {await win.loadURL(origin+'/');return {ok:true};}
    catch {if(!win.isDestroyed())win.destroy();throw Error('load');}
  }
  function notify(state) {
    for(const [id,w] of windows) if(!w.isDestroyed()&&allowed(w.webContents.getURL()))
      w.webContents.send('qy55:state',locked()?{active:false}:state(id));
  }
  return {open,identify,notify,focused:id=>windows.get(id)?.isFocused()};
}
module.exports={create,allowed};
