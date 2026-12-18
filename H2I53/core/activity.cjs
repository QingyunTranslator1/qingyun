'use strict';
const {createHash}=require('node:crypto');
const {createJournal}=require('./service.cjs');

function cleanProfile(input){
  const clean={};
  const name=input?.displayName,phone=input?.phoneNumber,picture=input?.avatarDataUrl;
  if(typeof name==='string'&&name.trim()&&name.length<=128&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name))
    clean.displayName=name.trim();
  if(typeof phone==='string'&&/^\+?[\d ().-]{5,30}$/.test(phone)&&/^[0-9]{5,15}$/.test(phone.replace(/\D/g,'')))
    clean.phoneNumber=phone.trim();
  if(typeof picture==='string'&&picture.length<=24000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(picture))
    clean.avatarDataUrl=picture;
  return clean;
}
function createActivity({directory,storage,locked,accounts,changed,alert,now=Date.now}){
  const disk=createJournal(directory,storage);
  const cards=new Map();
  const find=(platform,id)=>accounts().find(a=>a.platformId===platform&&a.id===id&&!a.loginBlocked);
  function card(platform,id){
    const key=createHash('sha256').update(JSON.stringify([platform,id])).digest('hex');
    if(!cards.has(key)){
      let saved;
      try{saved=JSON.parse(disk.read(key))}catch{}
      cards.set(key,{key,auto:cleanProfile(saved?.auto),manual:cleanProfile(saved?.manual)});
    }
    return cards.get(key);
  }
  function save(c,auto,manual){
    if(JSON.stringify([auto,manual])===JSON.stringify([c.auto,c.manual]))return false;
    disk.write(c.key,JSON.stringify({auto,manual}));
    Object.assign(c,{auto,manual});
    return true;
  }
  function edit({platform,id,value}){
    if(locked()||!find(platform,id))return {error:true};
    const c=card(platform,id),manual=cleanProfile(value);
    for(const field of ['displayName','phoneNumber','avatarDataUrl'])
      if(value?.[field]&&!manual[field])return {error:true};
    if(save(c,c.auto,manual))changed();
    return {ok:true};
  }
  function snapshot(){
    if(locked())return [];
    return accounts().filter(a=>!a.loginBlocked).map(({platformId:platform,id})=>{
      const c=card(platform,id);
      return {platform,id,unread:c.unread||0,profile:{...c.auto,...c.manual},manual:c.manual};
    });
  }
  function report(platform,id,sender,data){
    if(locked())return;
    const account=find(platform,id);
    if(!account)return;
    const c=card(platform,id);
    if(c.sender!==sender){
      c.sender=sender;
      c.unread=undefined;
      c.lastAlert=undefined;
      sender.once('destroyed',()=>{
        if(c.sender!==sender)return;
        c.sender=undefined;
        c.unread=undefined;
        if(!locked())changed();
      });
    }
    const count=data?.unread;
    const known=Number.isSafeInteger(count)&&count>=0&&count<=10000000;
    const was=c.unread;
    const fresh=data?.fresh===true||(platform==='whatsapp'&&known&&was!==undefined&&count>was);
    if(known)c.unread=data.signedOut?undefined:count;
    let saved=true,dirty=known&&was!==count;
    if(data?.profile||data?.signedOut){
      const next=cleanProfile(data.profile);
      const different=next.phoneNumber&&c.auto.phoneNumber&&
        next.phoneNumber.replace(/\D/g,'')!==c.auto.phoneNumber.replace(/\D/g,'');
      const reset=different||data.signedOut===true;
      try{
        const manual=reset?{}:{...c.manual};
        if(platform==='whatsapp'&&data.picked===true&&next.avatarDataUrl)delete manual.avatarDataUrl;
        if(data.profile?.avatarDataUrl&&!next.avatarDataUrl)saved=false;
        if(save(c,reset?next:{...c.auto,...next},manual))dirty=true;
      }catch{saved=false;}
    }
    if(dirty)changed();
    if(fresh&&(c.lastAlert===undefined||now()-c.lastAlert>=2500)){
      c.lastAlert=now();
      alert(platform,account.label);
    }
    return saved;
  }
  return {edit,snapshot,report};
}
// Portable Windows builds have no installer to register a toast shortcut.
function registerWindows(app,shell,roaming,exe){
  const fs=require('node:fs'),path=require('node:path');
  const appUserModelId='com.qingyun.translator.desktop';
  const toastActivatorClsid='e84ec46d-8c23-42f1-9ea3-f126f3cf958b';
  app.setAppUserModelId(appUserModelId);
  const menu=path.join(roaming,'Microsoft','Windows','Start Menu','Programs');
  const file=path.join(menu,'青云翻译器.lnk');
  if(!fs.existsSync(menu))return false;
  const existing=fs.existsSync(file);
  if(existing){
    const link=shell.readShortcutLink(file);
    if(![appUserModelId,'com.qingyun.translator'].includes(link.appUserModelId)||link.toastActivatorClsid?.toLowerCase().replace(/[{}]/g,'')!==toastActivatorClsid)
      return false;
    if(link.target===exe&&link.appUserModelId===appUserModelId)return true;
  }
  return shell.writeShortcutLink(file,existing?'replace':'create',{
    appUserModelId,toastActivatorClsid,target:exe,cwd:path.dirname(exe),description:'青云翻译器'
  });
}
function systemAlert(platform,label,host,locked){
  const {Notification,BrowserWindow}=require('electron');
  const window=host&&!host.isDestroyed()?BrowserWindow.fromWebContents(host):null;
  const flash=()=>{
    if(!locked()&&window&&!window.isDestroyed()&&!window.isFocused()){
      window.flashFrame(true);
      window.once('focus',()=>{if(!window.isDestroyed())window.flashFrame(false)});
    }
  };
  if(!Notification.isSupported()){flash();return false;}
  const title=platform?'青云翻译器 · '+(platform==='whatsapp'?'WhatsApp':'Signal'):'青云翻译器';
  const toast=new Notification({title,body:platform?label+' 收到新消息':'测试通知 · 新消息提醒已开启'});
  toast.on('failed',flash);
  toast.on('click',()=>{
    if(locked()||!window||window.isDestroyed())return;
    if(window.isMinimized())window.restore();
    window.show();
    window.focus();
  });
  toast.show();
  return true;
}
module.exports={createActivity,systemAlert,cleanProfile,registerWindows};
