'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {vault}=require('../H2I52-Auth/remember.cjs');
const {createFirebaseAuth}=require('../H2I52-Auth/firebase-auth.cjs');
const {createSession}=require('../H2I52-Auth/session.cjs');
const {policy}=require('../H2I53/core/close-policy.cjs');
const {createService}=require('../H2I53/core/service.cjs');
const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s,'utf16le'),decryptString:b=>b.toString('utf16le')};
const email='demo@example.com',uid='demo0001',token='mock-refresh';
function temp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qy-fix02-'));
 fs.mkdirSync(path.join(dir,'login'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
test('A defaults to email only, no secret returned to renderer',t=>{
 const dir=temp(t),v=vault(dir,'foo',storage);
 v.save(email,uid,token);
 assert.deepEqual(v.summary(),{email,remember:false,auto:false});
 v.save(email,uid,token,{remember:true});
 assert.deepEqual(v.summary(),{email,remember:true,auto:false});
 assert.equal(vault(dir,'other',storage).summary().email,'');
 v.save(email,uid,token,{account:false});
 assert.equal(v.summary().email,'');
});
test('A fails closed if system encryption is unavailable',t=>{
 const dir=temp(t);
 assert.throws(()=>vault(dir,'foo',{isEncryptionAvailable:()=>false}).save(email,uid,token,{auto:true}));
 assert.equal(fs.readdirSync(path.join(dir,'login')).length,0);
});
test('Resume checks email, UID, disabled state and verification on every restart',async t=>{
 const dir=temp(t),v=vault(dir,'foo',storage);
 v.save(email,uid,token,{auto:true});
 const restored=vault(dir,'foo',storage);
 assert.equal(restored.summary().auto,true);
 const api={refreshSession:async r=>{assert.equal(r,token);return {idToken:'test'}},lookup:async()=>({uid,email,verified:true})};
 assert.equal((await restored.resume(api,email)).uid,uid);
 await assert.rejects(restored.resume(api,'wrong@example.com'));
 for(const bad of [{disabled:true},{verified:false},{uid:'other000'},{email:'other@example.com'}]){
   await assert.rejects(restored.resume({...api,lookup:async()=>({...await api.lookup(),...bad})},email));
 }
});
test('Logout clears saved credentials before relaunch',async t=>{
 const v=vault(temp(t),'foo',storage);
 v.save(email,uid,token,{auto:true});
 let relaunched=false;
 const app={on(){},quit(){},relaunch(){assert.equal(v.summary().auto,false);relaunched=true}};
 await createSession({mode:'firebase',label:email,key:'1'.repeat(64)},app,{getAllWindows:()=>[]},v.clear).logout(async()=>[]);
 assert.ok(relaunched);
});
test('Password change verifies current password before updating and validates length',async()=>{
 const calls=[];
 const api=createFirebaseAuth({apiKey:'AIza'+'a'.repeat(30),fetchImpl:async(url,opt)=>{
   const cmd=url.split('accounts:')[1].split('?')[0];
   calls.push(cmd);
   if(cmd==='lookup')return Response.json({users:[{localId:uid,email,emailVerified:true}]});
   if(cmd==='update')assert.equal(JSON.parse(opt.body).idToken,'fresh');
   return Response.json({localId:uid,idToken:'fresh'});
 }});
 await assert.rejects(api.changePassword(email,'current','short'));
 await api.changePassword(email,'current','new-password123');
 assert.deepEqual(calls,['signInWithPassword','lookup','update']);
});
test('B shared DeepL starts on each cloud login only, switching off stays off until next login',async t=>{
 const directory=temp(t);
 const start=()=>createService({directory,storage,platform:'win32',changed(){},locked:()=>false});
 assert.equal(start().status().engine,'off');
 globalThis.qy56Cloud={quota:async()=>({remaining:700,used:300})};
 t.after(()=>delete globalThis.qy56Cloud);
 const service=start();
 assert.equal(service.status().engine,'deepl');
 assert.equal((await service.settings({action:'quota'})).remaining,700);
 await service.settings({action:'off'});
 assert.equal(service.status().engine,'off');
 assert.equal(start().status().engine,'deepl');
});
test('C asks initially, cancel is harmless, tray and quit are remembered per employee',async t=>{
 const dir=temp(t),app={getPath:()=>dir},p=policy(app);
 const pick=(response,checkboxChecked=true)=>({showMessageBox:async()=>({response,checkboxChecked})});
 assert.equal(p.read(),'ask');
 assert.equal(await p.decide(pick(2),null,true),'cancel');
 assert.equal(await p.decide(pick(1,false),null,true),'quit');
 assert.equal(p.read(),'ask');
 assert.equal(await p.decide(pick(0),null,true),'tray');
 assert.equal(await policy(app).decide(null,null,true),'tray');
 assert.equal(await p.decide(pick(1),null,false),'cancel');
 p.save('quit');
 assert.equal(await policy(app).decide(null,null,true),'quit');
 assert.equal(policy({getPath:()=>temp(t)}).read(),'ask');
 assert.throws(()=>p.save('hide'));
});
