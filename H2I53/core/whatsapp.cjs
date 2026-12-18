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
  const views=new Map();
  let host,visible;
  function detach(){
    if(visible && !host.isDestroyed())host.contentView.removeChildView(visible);
    if(visible&&!visible.webContents.isDestroyed())visible.webContents.send('qy55:visible',false);
    visible=undefined;
  }
  function close(id){
    const view=views.get(id);
    if(view){
      if(view===visible)detach();
      views.delete(id);
      if(!view.webContents.isDestroyed())view.webContents.close();
    }
    return {ok:true};
  }
  function layout(id,bounds,sender){
    if(!host||host.isDestroyed()||sender!==host.webContents)return {ok:false};
    const view=views.get(id);
    if(visible!==view||!bounds||locked())detach();
    if(!view||!bounds||locked())return {ok:false};
    const [width,height]=host.getContentSize();
    const scale=sender.getZoomFactor();
    const x=Math.ceil(bounds.x*scale),y=Math.ceil(bounds.y*scale);
    const w=Math.min(width-x,Math.floor(bounds.width*scale));
    const h=Math.min(height-y,Math.floor(bounds.height*scale));
    if(![x,y,w,h].every(Number.isSafeInteger)||x<1||y<1||w<1||h<1){
      detach();return {ok:false};
    }
    view.setBounds({x,y,width:w,height:h});
    if(!visible){
      host.contentView.addChildView(view);
      visible=view;
      view.webContents.send('qy55:visible',true);
    }
    return {ok:true};
  }
  function identify({sender,senderFrame}) {
    if(locked()||sender.isDestroyed()||!senderFrame||senderFrame!==sender.mainFrame||
       !allowed(senderFrame.url)||!allowed(sender.getURL())) return;
    for(const [id,v] of views) if(v.webContents===sender) return id;
  }
  async function open(id,sender) {
    const account=accounts().find(a=>a.platformId==='whatsapp'&&a.id===id);
    if(!account||locked()||!/^[a-f0-9-]{36}$/i.test(id)) throw Error('account');
    const runtime=electron||require('electron');
    const owner=runtime.BrowserWindow.fromWebContents(sender);
    if(!owner||owner.webContents!==sender||(host&&host!==owner))throw Error('host');
    if(!host){
      host=owner;
      function cleanup(){
        for(const key of [...views.keys()])close(key);
      }
      host.once('closed',()=>{cleanup();host=undefined;});
      sender.on('did-start-navigation',(_e,_url,inPlace,main)=>{if(main&&!inPlace)cleanup();});
      sender.on('render-process-gone',cleanup);
    }
    const existing=views.get(id)?.webContents;
    if(existing)return failures.has(existing)?load(existing):{ok:true};
    const session=accountSession(runtime,id);
    const view=new runtime.WebContentsView({webPreferences:{session,
        sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,
        preload:path.join(__dirname,'web-preload.cjs')}});
    const wc=view.webContents;
    wc.setBackgroundThrottling?.(false);
    views.set(id,view);
    wc.once('destroyed',()=>{
      if(views.get(id)===view)views.delete(id);
      if(visible===view)detach();
    });
    wc.on('render-process-gone',()=>failures.set(wc,0));
    const agent=browserAgent(electron?.chromeVersion||process.versions.chrome);
    wc.session.setUserAgent(agent);
    wc.setUserAgent(agent);
    wc.on('did-navigate',(_event,url,status)=>{
      if(!allowed(url)||wc.isDestroyed())return;
      if(status>=400)failures.set(wc,status);
      else failures.delete(wc);

    });
    wc.on('dom-ready',async()=>{
      if(wc.isDestroyed()||failures.has(wc)||!allowed(wc.getURL()))return;
      let result;
      try{result=await wc.executeJavaScriptInIsolatedWorld(1001,[{code:'('+probe.toString()+')()'}]);}
      catch{result='CHECK';}
      if(wc.isDestroyed()||failures.has(wc)||!allowed(wc.getURL()))return;
      const code=['OK','TIMEOUT','READ','CHECK','UnknownError','QuotaExceededError','SecurityError','AbortError'].includes(result)?result:'ERROR';
      if(code!=='OK')console.warn('WhatsApp IDB',code);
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
    return load(wc);
  }
  async function load(wc) {
    failures.delete(wc);
    try {
      await wc.loadURL(origin+'/');
      if(wc.isDestroyed()||locked())return {ok:false,cancelled:true};
      return failures.has(wc)?{ok:false,status:failures.get(wc)}:{ok:true};
    } catch {
      if(wc.isDestroyed())return {ok:false,cancelled:true};
      failures.set(wc,0);
      return {ok:false};
    }
  }
  function notify(state) {
    for(const [id,w] of views) if(!w.webContents.isDestroyed()&&allowed(w.webContents.getURL()))
      w.webContents.send('qy55:state',locked()?{active:false}:state(id));
  }
  const shown=id=>Boolean(visible&&views.get(id)===visible&&!host.isDestroyed()&&host.isVisible()&&!host.isMinimized());
  function pickAvatar(id){
    const wc=views.get(id)?.webContents;
    if(locked()||!shown(id)||!wc||wc.isDestroyed()||!allowed(wc.getURL()))return {ok:false};
    wc.send('qy55:pick-avatar');
    return {ok:true};
  }
  async function ownAvatar(id,{x,y,size}){
    if(locked()||!shown(id)||![x,y,size].every(Number.isSafeInteger)||x<0||y<0||size<18||size>300)return;
    const view=views.get(id),wc=view.webContents;
    const bounds=view.getBounds(),scale=wc.getZoomFactor();
    const left=Math.round(x*scale),top=Math.round(y*scale),width=Math.round(size*scale);
    if(!Number.isFinite(scale)||scale<=0||width<12||width>480||left+width>bounds.width||top+width>bounds.height)return;
    const photo=await wc.capturePage({x:left,y:top,width,height:width});
    if(!shown(id)||locked()||view!==views.get(id)||photo.isEmpty())return;
    const bytes=photo.resize({width:88,height:88,quality:'best'}).toJPEG(82);
    if(bytes.length>32&&bytes.length<17500)return 'data:image/jpeg;base64,'+bytes.toString('base64');
  }
  return {open,layout,close,identify,notify,shown,ownAvatar,pickAvatar,focused:id=>Boolean(visible&&views.get(id)===visible&&visible.webContents.isFocused())};
}
module.exports={create,allowed,browserAgent};
