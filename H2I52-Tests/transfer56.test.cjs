'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {seal,open}=require('../H2I52-Auth/transfer.cjs');
const {finishLogin,waitForLogin}=require('../H2I52-Auth/handoff.cjs');
const identity={mode:'firebase',key:'1'.repeat(64),label:'demo@example.com'};
const session={idToken:'test-only-token',refreshToken:'test-only-refresh'};
const secret='a'.repeat(64);
test('One login transfers tokens independently of Chromium profile keys and cleans up',t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'qy56-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 let packet;
 const who=waitForLogin(base,nonce=>{
   finishLogin(base,nonce,identity,seal(secret,nonce,identity,session));
   const raw=fs.readFileSync(path.join(base,'sign-in',nonce+'.json'),'utf8');
   assert.ok(!raw.includes(secret)&&!raw.includes('test-only'));
   return {status:0};
 },(sealed,nonce)=>packet={sealed,nonce});
 assert.deepEqual(open(secret,packet.nonce,who,packet.sealed),session);
 assert.deepEqual(fs.readdirSync(path.join(base,'sign-in')),[]);
});
test('Reject wrong launch key, nonce, employee and tampering',()=>{
 const blob=seal(secret,'nonce',identity,session);
 assert.throws(()=>open('b'.repeat(64),'nonce',identity,blob));
 assert.throws(()=>open(secret,'other',identity,blob));
 assert.throws(()=>open(secret,'nonce',{...identity,label:'other'},blob));
 const bytes=Buffer.from(blob,'base64');bytes[30]^=1;
 assert.throws(()=>open(secret,'nonce',identity,bytes.toString('base64')));
});
test('Firebase bootstrap installs cloud before loading Signal and shows gateway errors',t=>{
 const dir=path.resolve(__dirname,'../H2I52-Auth');
 for(const broken of [true,false]){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'qy56-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const paths={appData:base},events=[];
  const app={setName(){},getPath:k=>paths[k],setPath:(k,v)=>paths[k]=v,setAppLogsPath(){},requestSingleInstanceLock:()=>true,exit:code=>events.push(code)};
  const context={__dirname:dir,process:{env:{}},require(k){
   if(k==='electron')return {app,dialog:{showErrorBox:(_,msg)=>events.push(msg)}};
   if(k==='./identity.cjs')return {loadMode:()=>({mode:'firebase',apiKey:'AIza'+'X'.repeat(30)})};
   if(k==='node:child_process')return {spawnSync:(_,args,{env})=>{
     const n=env.QY52_LOGIN_NONCE;
     finishLogin(path.join(base,'QingyunEmployees'),n,identity,seal(env.QY56_TRANSFER_KEY,n,identity,session));
     return {status:0};
   }};
   if(k==='./cloud56.cjs')return {connect(s){
     assert.deepEqual(s,session);
     if(broken)throw Error('gateway');
     return {quota:()=>42};
   }};
   if(k==='./active.cjs')return {install(){}};
   if(k==='../../bundles/main.js'){events.push(context.qy56Cloud.quota());return {}}
   return require(k.startsWith('./')?path.join(dir,k):k);
  }};
  require('node:vm').runInNewContext(fs.readFileSync(path.join(dir,'bootstrap.cjs'),'utf8'),context);
  if(broken){assert.match(events[0],/gateway-config/);assert.equal(events[1],1)}
  else assert.deepEqual(events,[42]);
 }
});
