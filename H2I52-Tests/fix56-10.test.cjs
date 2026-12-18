'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {createActivity}=require('../H2I53/core/activity.cjs');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const tick=()=>new Promise(setImmediate);
test('Fix10 username field appears for registration only, login and resume never send it',async()=>{
  const nodes=new Map([...read('H2I52-Auth/auth.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{value:''}]));
  const el=id=>nodes.get(id),calls=[];
  const employee={mode:async()=>'firebase',saved:async()=>({email:'demo@example.org',remember:true}),
    submit:async(cmd,email,pw,opts)=>{calls.push([cmd,opts]);return {ok:false};}};
  vm.runInNewContext(read('H2I52-Auth/login.js'),{window:{employee},document:{getElementById:el}});
  await tick();
  const submit=()=>el('form').onsubmit({preventDefault(){}});
  assert.equal(el('usernameFields').hidden,true);
  el('username').value='should not pass';await submit();
  assert.equal(calls[0][0],'resume');
  assert.ok(!('displayName' in calls[0][1]));
  el('password').value='test-only';await submit();
  assert.equal(calls[1][0],'login');
  assert.ok(!('displayName' in calls[1][1]));
  el('signup').onclick();
  assert.equal(el('usernameFields').hidden,false);
  assert.equal(el('username').required,true);
  el('name').value='other@example.org';el('password').value='test-only';
  await submit();assert.equal(calls.length,2);
  el('username').value=' 🌱 ';await submit();
  assert.equal(calls[2][1].displayName,'🌱');
  el('signup').onclick();
  assert.equal(el('usernameFields').hidden,true);
  assert.equal(el('username').value,'');
});
test('Fix10 registration uses one signup with username, even when verification mail fails',async()=>{
  const calls=[];
  const api=require('../H2I52-Auth/firebase-auth.cjs').createFirebaseAuth({
    apiKey:'AIza'+'z'.repeat(30),fetchImpl:async(url,opts)=>{
      calls.push([url.split('accounts:')[1].split('?')[0],JSON.parse(opts.body)]);
      if(url.includes('sendOobCode'))throw Error('offline');
      return Response.json({idToken:'test',localId:'account-123'});
    }
  });
  const result=await api.register('demo@example.org','test-only','🍀');
  assert.equal(result.mailSent,false);
  assert.equal(result.displayName,'🍀');
  assert.deepEqual(calls.map(x=>x[0]),['signUp','sendOobCode']);
  assert.equal(calls[0][1].displayName,'🍀');
  assert.equal(api.updateProfile,undefined);
});

function wa(t,{sidebar=false,hidden=false,failSave=false,detach=false}={}){
  const timers=[],events={},calls=[],jpeg='data:image/jpeg;base64,QUJD';
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'qy10-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const sender=new EventEmitter();
  const opts={directory:dir,locked:()=>false,changed(){},alert(){},storage:{
    encryptString:v=>Buffer.from(v),decryptString:b=>b.toString(),isEncryptionAvailable:()=>true},
    accounts:()=>['first','second'].map(id=>({id,platformId:'whatsapp'}))};
  const activity=createActivity(opts);
  const card=()=>createActivity(opts).snapshot()[0].profile;
  function rect(x,y,w){return {left:x,top:y,width:w,height:w,right:x+w,bottom:y+w}}
  const node=(s,box,props={})=>({textContent:s,innerText:s,childElementCount:0,isConnected:true,
    childNodes:s?[{nodeType:3,nodeValue:s}]:[],matches:()=>false,closest:()=>null,contains:()=>false,
    getClientRects:()=>[box],getBoundingClientRect:()=>box,getAttribute:()=>'',querySelector:()=>null,
    querySelectorAll:()=>[],style:{},...props});
  const about=node('About',rect(88,244,18)),until=node('Until I change it',rect(88,293,18));
  const name=node('姓名',rect(88,354,20)),value=node('🌱',rect(88,395,22));
  const fields=[about,until,name,value];
  const parent=node('',rect(68,218,300),{querySelectorAll:q=>q.startsWith('h1')?fields:[]});
  name.parentElement=parent;
  const box=sidebar?rect(16,274,22):rect(155,36,120);
  const overlay=node('',box);
  const surface=node('',box,{style:{borderRadius:'50%'},contains:n=>n===overlay||n===img});
  const img=node('',box,{src:'blob:profile',parentElement:surface,style:{borderRadius:'50%'},
    matches:s=>s.includes('img'),closest:q=>q.includes('role="listitem"')&&sidebar?surface:null});
  const control=node('',box,{querySelectorAll:q=>q.startsWith('img,')?[img]:[],closest:q=>q.includes('role="listitem"')?surface:null});
  const foreign=node('',box,{src:'blob:contact',closest:q=>q.includes('#main')?{}:null});
  const doc={hidden,body:{append(){}},querySelectorAll:q=>q.startsWith('h1')?(sidebar?[]:fields):
    q.startsWith('img,')?[foreign,img]:q.startsWith('[data-testid="menu-bar-profile"')&&sidebar?[control]:[],
    elementFromPoint:()=>overlay,createElement:()=>({style:{},remove(){},getContext:()=>({
      drawImage:n=>{assert.equal(n,img);throw Error('tainted');}})})};
  const ipcRenderer={on:(k,v)=>events[k]=v,invoke:async(k,r)=>{
    calls.push([k,r]);
    if(k==='qy55:web'){
      if(detach)img.isConnected=false;
      return jpeg;
    }
    if(r.profile?.avatarDataUrl&&failSave){failSave=false;return false;}
    return activity.report('whatsapp','first',sender,r);
  }};
  vm.runInNewContext(read('H2I53/ui/activity-web.js'),{document:doc,innerWidth:900,innerHeight:700,
    setInterval:fn=>timers.push(fn),setTimeout(){},clearTimeout(){},window:{addEventListener:(k,v)=>events[k]=v},ipcRenderer});
  return {async sample(){timers[1]();await tick()},calls,card,jpeg,events,activity,img,overlay};
}
test('Fix10 separate profile header with a transparent overlay captures only the self avatar',async t=>{
  const w=wa(t);
  await w.sample();
  assert.equal(w.card().avatarDataUrl,w.jpeg);
  assert.equal(w.card().displayName,'🌱');
  assert.equal(w.activity.snapshot()[1].profile.avatarDataUrl,undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(w.calls.find(([k])=>k==='qy55:web')[1])),
    {action:'ownAvatar',x:155,y:36,size:120});
});
test('Fix10 22px navigation photo works despite listitem wrapping, retries failed save',async t=>{
  const w=wa(t,{sidebar:true,failSave:true});
  await w.sample();assert.equal(w.card().avatarDataUrl,undefined);
  await w.sample();assert.equal(w.card().avatarDataUrl,w.jpeg);
  await w.sample();assert.equal(w.calls.filter(([k])=>k==='qy55:web').length,2);
});
test('Fix10 detached or hidden self photo is not accepted',async t=>{
  for(const options of [{detach:true},{hidden:true}]){
    const w=wa(t,options);await w.sample();assert.equal(w.card().avatarDataUrl,undefined);
  }
});
test('Fix10 explicit avatar pick can replace only the manual avatar',async t=>{
  const w=wa(t);
  w.activity.edit({platform:'whatsapp',id:'first',value:{displayName:'Manual',avatarDataUrl:'data:image/jpeg;base64,QUJE'}});
  await w.sample();
  assert.notEqual(w.card().avatarDataUrl,w.jpeg);
  w.events['qy55:pick-avatar']();
  const e={target:w.img,clientX:180,clientY:60,preventDefault(){},stopImmediatePropagation(){}};
  w.events.click(e);await tick();
  assert.notEqual(w.card().avatarDataUrl,w.jpeg);
  w.events.click({...e,isTrusted:true});await tick();
  assert.equal(w.card().avatarDataUrl,w.jpeg);
  assert.equal(w.card().displayName,'Manual');
});
