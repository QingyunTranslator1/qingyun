'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {EventEmitter}=require('node:events');
const {loadMode,employeeRoot,createIdentityService}=require('../H2I52-Auth/identity.cjs');
const {bindEmployee,createSession}=require('../H2I52-Auth/session.cjs');
const {waitForLogin,finishLogin}=require('../H2I52-Auth/handoff.cjs');
const {UnifiedWorkspace}=require('../H2I52-Workspace/workspace.cjs');
const {createAccountProfileRegistry}=require('../H2I52-Base49/account-profile-registry.cjs');
function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'H2I52-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
const pass='test-pass-123';
const local=base=>createIdentityService({base,config:{mode:'local'}});
const identity={mode:'local',key:'2'.repeat(64),label:'employee'};
function cloud(base,custom={},projectId='demo-01') {
  const config={mode:'firebase',apiKey:'AIza'+'x'.repeat(24),projectId};
  const fetchImpl=async url=>{
    const result=url.includes('signInWithPassword')?
      {localId:'demo-user',idToken:'unused-id',refreshToken:'unused-refresh'}:
      {users:[{localId:'demo-user',email:'test@example.com',emailVerified:true,...custom}]};
    return {ok:true,json:async()=>result};
  };
  return createIdentityService({base,config,fetchImpl});
}
function setup(base,id) {
  const paths={};
  const app={setPath:(k,v)=>paths[k]=v,getPath:k=>paths[k],setAppLogsPath:v=>paths.logs=v};
  const primary=bindEmployee(app,base,id);
  const rootDir=path.join(paths.appData,'QingyunSignalPilot');
  const w=new UnifiedWorkspace(rootDir);
  const registry=createAccountProfileRegistry({
    rootDir,legacyProfilePath:primary,randomUUID:()=>w.allocateProfileId(),
    safeStorage:{isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v),decryptString:v=>v.toString()}
  });
  for(const p of registry.list())w.restoreSignalAccount(p.label,p.id);
  w.switchPlatform('signal');
  return {w,registry,paths};
}

test('local users keep independent profiles, groups, session data and history across logins',async t=>{
  const root=temp(t), base=path.join(root,'QingyunEmployees');
  const legacy=path.join(root,'QingyunSignalPilot');
  fs.mkdirSync(legacy);
  fs.writeFileSync(path.join(legacy,'signal-accounts.json'),'untouched');
  const a=await local(base).submit('register','员工A',pass);
  const b=await local(base).submit('register','员工B',pass);
  const one=setup(base,a);
  const g=one.w.createGroup('only A');
  const id=one.w.addSignalAccount('Account A',g,one.registry.createAccount);
  one.w.addSignalAccount('A second',g,one.registry.createAccount);
  fs.writeFileSync(path.join(one.paths.userData,'history.stub'),'history A');
  const two=setup(base,b);
  assert.deepEqual(two.registry.list(),[]);
  assert.equal(two.w.snapshot().groups.length,1);
  assert.equal(fs.existsSync(path.join(two.paths.userData,'history.stub')),false);
  for(const k of ['appData','userData','sessionData','crashDumps','logs'])assert.notEqual(one.paths[k],two.paths[k]);
  const back=setup(base,await local(base).submit('login','员工a',pass));
  assert.equal(back.w.getAccount(id).groupId,g);
  assert.equal(back.w.snapshot().accountCount,2);
  assert.equal(fs.readFileSync(path.join(back.paths.userData,'history.stub'),'utf8'),'history A');
  assert.equal(fs.readFileSync(path.join(legacy,'signal-accounts.json'),'utf8'),'untouched');
});
test('local registration does not overwrite passwords or reuse a deleted identity',async t=>{
  const base=temp(t),auth=local(base);
  const a=await auth.submit('register','tester',pass);
  await assert.rejects(auth.submit('register','TESTER',pass));
  await assert.rejects(auth.submit('login','tester','wrong-pass123'));
  await assert.rejects(auth.submit('register','../tester',pass));
  const dir=path.join(base,'local-owners');
  const file=path.join(dir,fs.readdirSync(dir)[0],'safetranslate-local-owner-v1.json');
  assert.ok(!fs.readFileSync(file,'utf8').includes(pass));
  fs.renameSync(file,file+'.old');
  const b=await local(base).submit('register','tester',pass);
  assert.notEqual(a.key,b.key);
});
test('login configuration is explicit and never silently falls back', t=>{
  const dir=temp(t);
  const file=path.join(dir,'firebase-config.json');
  assert.throws(()=>loadMode(dir));
  for(const data of ['{}','{','{"enabled":true}','{"enabled":false}']) {
    fs.writeFileSync(file,data);assert.throws(()=>loadMode(dir));
  }
  fs.writeFileSync(file,'{"enabled":false,"offlinePilot":true}');
  assert.equal(loadMode(dir).mode,'local');
});
test('verified UID scoped to Firebase project, no passwords or tokens returned',async t=>{
  const dir=temp(t);
  const login=service=>service.submit('login','test@example.com',pass);
  const a=await login(cloud(dir)),b=await login(cloud(dir,{},'demo-02'));
  assert.deepEqual(Object.keys(a).sort(),['key','label','mode']);
  assert.notEqual(a.key,b.key);
  assert.notEqual(employeeRoot(dir,a),employeeRoot(dir,{...a,mode:'local'}));
  assert.throws(()=>employeeRoot(dir,{...a,key:'../escape'}));
  assert.deepEqual(fs.readdirSync(dir),[]);
});
test('disabled, unverified and mismatched employees cannot open the workspace',async t=>{
  const dir=temp(t);
  for(const fields of [{disabled:true},{emailVerified:false},{localId:'other-uid'},{email:'other@example.com'}]){
    await assert.rejects(cloud(dir,fields).submit('login','test@example.com',pass));
  }
  await assert.rejects(cloud(dir).submit('register','test@example.com',pass));
  assert.deepEqual(fs.readdirSync(dir),[]);
});
test('login result is single-use, strictly validated and cleaned on cancel or exit failure', t=>{
  const dir=temp(t);
  assert.equal(waitForLogin(dir,()=>({status:0})),null);
  const id=waitForLogin(dir,nonce=>{
    finishLogin(dir,nonce,{...identity,password:pass,refreshToken:'test'});
    assert.throws(()=>finishLogin(dir,nonce,identity));
    return {status:0};
  });
  assert.deepEqual(id,identity);
  assert.throws(()=>waitForLogin(dir,nonce=>{finishLogin(dir,nonce,identity);return {status:1};}));
  assert.throws(()=>finishLogin(dir,'../bad',identity));
  assert.deepEqual(fs.readdirSync(path.join(dir,'sign-in')),[]);
});
test('logout immediately locks UI, hides all windows, waits for close and relaunches once',async()=>{
  const app=new EventEmitter(),order=[];
  app.quit=()=>order.push('quit');
  app.relaunch=()=>order.push('relaunch');
  const win=Object.assign(new EventEmitter(),{hide:()=>order.push('hide'),isDestroyed:()=>false});
  const session=createSession(identity,app,{getAllWindows:()=>[win]});
  assert.deepEqual(session.summary(),{mode:'local',label:identity.label});
  const gate=Promise.withResolvers();
  const done=session.logout(()=>gate.promise);
  assert.equal(session.locked(),true);
  assert.equal(session.summary(),null);
  await session.logout(()=>assert.fail());
  app.emit('browser-window-created',{},win);
  assert.deepEqual(order,['hide','hide']);
  gate.resolve([{status:'fulfilled'}]);await done;
  assert.deepEqual(order,['hide','hide','relaunch','quit']);
});
test('failed close does not immediately open a new employee session',async()=>{
  let quit=false;
  const session=createSession(identity,{on(){},relaunch:()=>assert.fail(),quit:()=>{quit=true;}},{getAllWindows:()=>[]});
  await session.logout(async()=>[{status:'rejected'}]);
  assert.equal(quit,true);
  assert.equal(session.locked(),true);
});
