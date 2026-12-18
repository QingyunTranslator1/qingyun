'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const {resolveName}=require('../H2I52-Auth/username.cjs');
const {createGuard}=require('../H2I53/core/account-guard.cjs');
const {registerWindows,cleanProfile}=require('../H2I53/core/activity.cjs');
function temp(t){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'qy09-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('Fix09 email sign-in preserves UID and uses the cloud name on resume',async()=>{
  const who={uid:'a',email:'example@example.org',session:{idToken:'first',refreshToken:'old'}};
  assert.equal((await resolveName(who)).label,'example');
  const api={updateProfile:async(token,name)=>{
    assert.equal(token,'first');
    return {uid:'a',displayName:name,idToken:'second',refreshToken:'new'};
  }};
  const result=await resolveName({...who,api,requested:'🍀'});
  assert.deepEqual(result,{label:'🍀',session:{idToken:'second',refreshToken:'new'}});
  assert.equal((await resolveName({...who,displayName:'张三',requested:''})).label,'张三');
  await assert.rejects(resolveName({...who,requested:who.email}),/用户名/);
  await assert.rejects(resolveName({...who,api,uid:'b',requested:'username'}),/未确认/);
});
test('Fix09 one profile lookup supports manual login and auto login without leaking the email as a name',async t=>{
  const {createIdentityService}=require('../H2I52-Auth/identity.cjs');
  const {vault}=require('../H2I52-Auth/remember.cjs');
  const base=temp(t),email='demo@example.com';
  const user={localId:'account-1234',email,displayName:'Example 🌱',emailVerified:true};
  let display;
  const auth=createIdentityService({base,config:{mode:'firebase',apiKey:'AIza'+'X'.repeat(32),projectId:'demo-project'},
    fetchImpl:async url=>Response.json(url.includes('lookup')?{users:[user]}:{localId:user.localId,idToken:'test',refreshToken:'test'}),
    onSession:(_session,_uid,name)=>{display=name;}});
  const id=await auth.submit('login',email,'test-only');
  assert.equal(display,user.displayName);
  const v=vault(base,'demo-project',{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()});
  fs.mkdirSync(path.join(base,'login'));
  v.save(email,user.localId,'test',{auto:true});
  const resumed=await v.resume({refreshSession:async()=>({idToken:'mock'}),lookup:async()=>({
    verified:true,uid:user.localId,email,displayName:user.displayName
  })},email);
  assert.equal(resumed.displayName,display);
  assert.equal(v.summary().email,email);
  user.displayName='Different';
  assert.equal((await auth.submit('login',email,'test-only')).key,id.key);
});
test('Fix09 notification identity only accepts a live view bound to its own verified Signal account',async t=>{
  const guard=createGuard({ipc:new EventEmitter(),changed(){}});
  const view={id:10,session:{},isDestroyed:()=>false};
  const sql={sqlRead:async(_name,key)=>({value:({uuid_id:'self.2',chromiumRegistrationDone:''})[key]})};
  await guard.inspect('card',sql);
  guard.bind({id:'card',profilePath:temp(t)},view,sql);
  assert.equal(guard.owns('card',view,'desktop'),false);
  assert.equal(guard.owns('card',{...view},'self'),false);
  assert.equal(guard.owns('other',view,'self'),false);
  assert.equal(guard.owns('card',view,'self'),true);
  guard.unbind('card',view);
  assert.equal(guard.owns('card',view,'self'),false);
});
test('Fix09 start menu replaces a managed old shortcut even at same path, leaves other apps alone',t=>{
  const dir=temp(t),menu=path.join(dir,'Microsoft','Windows','Start Menu','Programs');
  fs.mkdirSync(menu,{recursive:true});
  const file=path.join(menu,'青云翻译器.lnk');
  fs.writeFileSync(file,'');
  let link={appUserModelId:'com.qingyun.translator',toastActivatorClsid:'e84ec46d-8c23-42f1-9ea3-f126f3cf958b',target:'test.exe'};
  const shell={readShortcutLink:()=>link,writeShortcutLink:(where,op,value)=>{
    assert.equal(where,file);assert.equal(op,'replace');link=value;return true;
  }};
  const register=()=>registerWindows({setAppUserModelId(){}},shell,dir,'test.exe');
  assert.equal(register(),true);
  assert.equal(link.description,'青云翻译器');
  assert.equal(link.appUserModelId,'com.qingyun.translator.desktop');
  link.appUserModelId='other';
  assert.equal(register(),false);
});
test('Fix09 WA self profile with About, Name, emoji image, avatar with alt and no phone field',async()=>{
  const source=fs.readFileSync(require.resolve('../H2I53/ui/activity-web.js'),'utf8');
  const timers=[],out=[];
  const node=(s,props={})=>({textContent:s,innerText:s,childElementCount:0,
    childNodes:s?[{nodeType:3,nodeValue:s}]:[],getAttribute:()=>'',matches:()=>false,
    closest:()=>null,getClientRects:()=>[1],getBoundingClientRect:()=>({width:16,height:16}),...props});
  const about=node('About'),until=node('Until I change it'),name=node('姓名');
  const emoji=node('',{getAttribute:k=>k==='alt'?'🍀':'',matches:q=>q.includes('img')});
  const value=node('',{childElementCount:1,childNodes:[emoji]});
  const img=node('',{getAttribute:k=>k==='alt'?'Profile photo':'',complete:true,src:'blob:fixture',
    getBoundingClientRect:()=>({width:120,height:120})});
  const all=[img,about,until,name,value,emoji];
  name.parentElement=node('',{querySelector:()=>null,querySelectorAll:q=>q.startsWith('img,')?[img,emoji]:all});
  const document={querySelectorAll:q=>q.startsWith('h1')?all:[],
    createElement:()=>({getContext:()=>({drawImage(source){assert.equal(source,img)}}),toDataURL:()=> 'data:image/jpeg;base64,AABB'})};
  vm.runInNewContext(source,{document,setInterval:fn=>timers.push(fn),ipcRenderer:{invoke:async(_,r)=>out.push(r)},
    localStorage:{getItem:k=>k==='pushname'?'"old"':'"123456@lid"'}});
  timers[1]();
  await new Promise(setImmediate);
  assert.equal(out[0].profile.displayName,'🍀');
  assert.equal(out[0].profile.phoneNumber,'');
  assert.equal(cleanProfile(out[1].profile).avatarDataUrl,'data:image/jpeg;base64,AABB');
  all.length=0;
  timers[1]();await new Promise(setImmediate);
  assert.equal(out.length,2);
});
