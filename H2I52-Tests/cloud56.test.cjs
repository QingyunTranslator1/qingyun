'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {connect}=require('../H2I52-Auth/cloud56.cjs');
const {createService}=require('../H2I53/core/service.cjs');
const {preferences}=require('../H2I53/core/preferences.cjs');
const url='https://test.example.workers.dev';
const storage={isEncryptionAvailable:()=>true,encryptString:x=>Buffer.from(x),decryptString:x=>x.toString()};
const temp=t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qy56-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
};
test('Shared DeepL uses bearer, quota and local duplicate cache without personal key',async t=>{
 let calls=0;
 globalThis.qy56Cloud=connect({idToken:'test'},null,async(route,init)=>{
  assert.equal(init.headers.Authorization,'Bearer test');
  if(route.endsWith('/me'))return Response.json({ok:true,quota:{scope:'shared-platform',provider:'deepl',status:'metered',remaining:40,used:10,limit:50}});
  assert.equal(route,url+'/v1/translate');
  assert.equal(JSON.parse(init.body).target,'zh');
  calls++;
  return Response.json({ok:true,text:'你好'});
 },url);
 t.after(()=>delete globalThis.qy56Cloud);
 const s=createService({directory:temp(t),storage,locked:()=>false,changed:()=>{}});
 await s.settings({action:'enable',engine:'deepl',consent:true});
 assert.equal((await s.settings({action:'quota'})).remaining,40);
 for(let i=0;i<2;i++)assert.equal((await s.translate('wa/a',{direction:'incoming',id:'1',chat:'x',generation:1,text:'Hello'},()=>true)).text,'你好');
 assert.equal(calls,1);
});
test('Only global/platform switches cross devices and revision survives restart',t=>{
 const dir=temp(t),p=preferences(dir,storage),r={incoming:false,outgoing:true,draft:true,preview:false};
 p.update('whatsapp/a',r);
 p.restore({signal:r},3);
 assert.deepEqual(p.snapshot(),{signal:r});
 assert.equal(p.read('whatsapp','a').incoming,false);
 assert.throws(()=>p.restore({token:r},4));
 assert.equal(preferences(dir,storage).version(),3);
});
test('Sync conflict fails without retry',async()=>{
 let count=0;
 const c=connect({idToken:'a'},null,async()=>{count++;return Response.json({},{status:409})},url);
 await assert.rejects(c.sync({version:2,rules:{}}),/conflict/);
 assert.equal(count,1);
});
test('Concurrent token expiry refreshes once',async t=>{
 t.mock.timers.enable({apis:['Date'],now:100});
 let count=0;
 const c=connect({idToken:'old',refreshToken:'r'},{refreshSession:async()=>{count++;return {idToken:'new'}}},async(_,init)=>{
  assert.equal(init.headers.Authorization,'Bearer new');
  return Response.json({version:0,rules:{}});
 },url);
 t.mock.timers.tick(3600000);
 await Promise.all([c.sync(),c.sync()]);
 assert.equal(count,1);
});
