'use strict';
const path=require('node:path');
const origin='https://web.whatsapp.com';
function allowed(url) {
  try { return new URL(url).origin===origin; } catch { return false; }
}
// Keep the exact Chromium build while removing Electron's product token.
function browserAgent(version) {
  const build=/^(\d+\.\d+\.\d+\.\d+)/.exec(version)?.[1];
  if(!build) throw Error('Chromium version unavailable');
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '+
    '(KHTML, like Gecko) Chrome/'+build+' Safari/537.36';
}
// Keep the old partition intact. A partially initialized LevelDB must not
// be copied into the new profile.
function accountSession({app,session},id) {
  const fs=require('node:fs');
  const primary=path.resolve(app.getPath('userData'));
  const base=path.resolve(primary,'../../../../..');
  const [,mode,key]=path.relative(base,primary).split(path.sep);
  if(!['local','firebase'].includes(mode)||!/^[a-f0-9]{64}$/.test(key)||
     primary!==path.join(base,'employees-v1',mode,key,'QingyunSignalPilot','pilot-primary'))
    throw Error('WA_SCOPE');
  const digest=require('node:crypto').createHash('sha256')
    .update(JSON.stringify([mode,key,id.toLowerCase()])).digest('hex').slice(0,32);
  const root=path.join(base,'WA55'),dir=path.join(root,digest);
  for(const folder of [root,dir]){
    try { fs.mkdirSync(folder,{mode:0o700}); } catch(e){ if(e.code!=='EEXIST')throw e; }
    const stat=fs.lstatSync(folder);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('WA_PATH');
  }
  const isolated=session.fromPath(dir);
  if(isolated===session.defaultSession||!isolated.storagePath||
     path.resolve(isolated.storagePath)!==dir)throw Error('WA_SESSION');
  return isolated;
}
function probe(){
  return new Promise(resolve=>{
    let db,done=false;
    const finish=result=>{
      if(done)return;
      done=true;
      clearTimeout(timer);
      db?.close();
      resolve(result);
    };
    const timer=setTimeout(()=>finish('TIMEOUT'),8000);
    const req=indexedDB.open('qy55-storage-check',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('check');
    req.onerror=()=>finish(req.error?.name);
    req.onsuccess=()=>{
      db=req.result;
      if(done)return db.close();
      try{
        const tx=db.transaction('check','readwrite'),store=tx.objectStore('check');
        tx.onabort=()=>finish(tx.error?.name);
        store.put(1,'test');
        const read=store.get('test');
        store.delete('test');
        tx.oncomplete=()=>finish(read.result===1?'OK':'READ');
      }catch(e){finish(e.name);}
    };
  });
}
function create({locked,accounts,electron}) {
  const failures=new WeakMap();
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
    if(existing){
      existing.show();existing.focus();
      if(!failures.has(existing))return {ok:true};
      return load(existing);
    }
    const runtime=electron||require('electron');
    const {BrowserWindow}=runtime;
    const session=accountSession(runtime,id);
    const win=new BrowserWindow({width:1100,height:800,title:'WhatsApp · '+account.label,
      autoHideMenuBar:true,webPreferences:{session,
        sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,
        preload:path.join(__dirname,'web-preload.cjs')}});
    windows.set(id,win);
    win.once('closed',()=>windows.delete(id));
    win.on('page-title-updated',e=>e.preventDefault());
    const wc=win.webContents;
    const agent=browserAgent(electron?.chromeVersion||process.versions.chrome);
    wc.session.setUserAgent(agent);
    wc.setUserAgent(agent);
    wc.on('did-navigate',(_event,url,status)=>{
      if(!allowed(url)||win.isDestroyed())return;
      if(status>=400)failures.set(win,status);
      else failures.delete(win);
      win.setTitle('WhatsApp · '+account.label+' · Fix03'+(status>=400?' · HTTP '+status:''));
    });
    wc.on('dom-ready',async()=>{
      if(win.isDestroyed()||failures.has(win)||!allowed(wc.getURL()))return;
      let result;
      try{result=await wc.executeJavaScriptInIsolatedWorld(1001,[{code:'('+probe.toString()+')()'}]);}
      catch{result='CHECK';}
      if(win.isDestroyed()||failures.has(win)||!allowed(wc.getURL()))return;
      const code=['OK','TIMEOUT','READ','CHECK','UnknownError','QuotaExceededError','SecurityError','AbortError'].includes(result)?result:'ERROR';
      win.setTitle('WhatsApp · '+account.label+' · Fix03 · IDB '+code);
    });
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    for(const name of ['will-navigate','will-redirect']) wc.on(name,(e,url)=>{if(!allowed(url))e.preventDefault();});
    // WhatsApp Web requests persistent storage for its local message database.
    // Grant only this storage-retention permission to the exact first-party origin.
    // All unrelated browser permissions remain denied.
    wc.session.setPermissionCheckHandler((_contents,permission,requestingOrigin)=>
      permission==='persistent-storage'&&allowed(requestingOrigin));
    wc.session.setPermissionRequestHandler((_contents,permission,callback,details)=>
      callback(permission==='persistent-storage'&&allowed(details?.requestingUrl)));
    return load(win);
  }
  async function load(win) {
    failures.delete(win);
    try {
      await win.loadURL(origin+'/');
      if(win.isDestroyed()||locked())return {ok:false};
      return failures.has(win)?{ok:false,status:failures.get(win)}:{ok:true};
    } catch {
      if(!win.isDestroyed()){
        failures.set(win,0);
        win.setTitle('WhatsApp · Fix03 · 加载失败，请回工作台重新打开');
      }
      return {ok:false};
    }
  }
  function notify(state) {
    for(const [id,w] of windows) if(!w.isDestroyed()&&allowed(w.webContents.getURL()))
      w.webContents.send('qy55:state',locked()?{active:false}:state(id));
  }
  return {open,identify,notify,focused:id=>windows.get(id)?.isFocused()};
}
module.exports={create,allowed,browserAgent};

