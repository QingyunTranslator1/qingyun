'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {EventEmitter}=require('node:events');
const {createGuard}=require('../H2I53/core/account-guard.cjs');
const {UnifiedWorkspace}=require('../H2I52-Workspace/workspace.cjs');
const {createAccountProfileRegistry}=require('../H2I52-Base49/account-profile-registry.cjs');
const {createAccountSqlRouter}=require('../H2I52-Base49/account-sql-router.cjs');
function setup(t,timeout=1000){
  const rootDir=fs.mkdtempSync(path.join(os.tmpdir(),'qy53-'));
  t.after(()=>fs.rmSync(rootDir,{recursive:true,force:true}));
  const ipc=new EventEmitter();
  const w=new UnifiedWorkspace(rootDir);
  w.switchPlatform('signal');
  const profiles=()=>createAccountProfileRegistry({rootDir,legacyProfilePath:path.join(rootDir,'pilot-primary'),
    safeStorage:{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()}});
  const reg=profiles();
  const rows=Array.from({length:4},(_,i)=>{
    const p=reg.createAccount('card'+i);
    const id=w.restoreSignalAccount(p.label,p.id);
    const view=Object.assign(new EventEmitter(),{id:i+1,isDestroyed:()=>false,send(){this.sent=(this.sent||0)+1;},
      session:{flushStorageData(){this.flushed=true;},cookies:{flushStore:async()=>{}}}});
    const aci='synthetic-'+i;
    const items={uuid_id:aci+'.2',chromiumRegistrationDone:'',chromiumRegistrationDoneEver:''};
    const sql={sqlRead:async (name,k)=>{
      assert.equal(name,'getItemById');
      assert.ok(['uuid_id','chromiumRegistrationDone','chromiumRegistrationDoneEver','number_id'].includes(k));
      return Object.hasOwn(items,k)?{value:items[k]}:undefined;
    },sqlWrite:()=>assert.fail('guard must not mutate login state')};
    return {id,p,aci,view,sql,items};
  });
  const guard=createGuard({ipc,changed:(...args)=>w.diagnostic(...args),timeout});
  return {ipc,w,rows,guard,profiles};
}
test('four cards: two equal identities with different device suffixes and two missing associations',async t=>{
  const {w,rows,guard}=setup(t);
  const [a,b,c,d]=rows;
  b.items.uuid_id=a.aci+'.6';
  for (const item of [c,d]) for (const k of Object.keys(item.items)) delete item.items[k];
  const results=await Promise.allSettled(rows.map(r=>guard.inspect(r.id,r.sql)));
  assert.equal(results.filter(r=>r.status==='rejected').length,1);
  assert.deepEqual(w.snapshot().accounts.map(a=>a.loginCheck),['DUPLICATE','DUPLICATE','EMPTY','EMPTY']);
  assert.deepEqual(w.snapshot().accounts.map(a=>a.loginBlocked),[true,true,false,false]);
  assert.throws(()=>guard.assertAllowed(a.id),/DUPLICATE/);
  assert.doesNotMatch(JSON.stringify(w.snapshot()),/synthetic-/);
  w.updateAccountProfile(a.id,{displayName:'stale'});
  assert.equal(w.getAccount(a.id).displayName,undefined);
});
test('four accounts restore by persistent ID, independent of labels and startup order',async t=>{
  const {rows,guard,profiles}=setup(t);
  const router=createAccountSqlRouter();
  const reopened=profiles().list();
  for (const i of [3,1,0,2]){
    const {id,p,view,sql,aci}=rows[i];
    assert.deepEqual(p,reopened[i]);
    await guard.inspect(id,sql);
    guard.bind(p,view,sql);
    router.bind(view.id,id,sql,p.kind);
    assert.ok(guard.confirm(view,aci,true,true));
    assert.equal(guard.status(id),'VERIFIED');
  }
  for(let i=0;i<100;i++){
    const {id,view,sql}=rows[i%4];
    assert.equal(router.resolveEntry(view.id).accountId,id);
    assert.equal(router.resolve(view.id),sql);
    guard.verify(id,view,sql);
  }
});
test('missing registration marker, historical unlink and missing self cannot be reported as verified',async t=>{
  const {rows:[a,b,c],guard}=setup(t);
  delete a.items.uuid_id;
  await assert.rejects(guard.inspect(a.id,a.sql),/INCOMPLETE/);
  delete b.items.uuid_id;delete b.items.chromiumRegistrationDone;
  await assert.rejects(guard.inspect(b.id,b.sql),/UNLINKED/);
  await guard.inspect(c.id,c.sql);guard.bind(c.p,c.view,c.sql);
  assert.equal(guard.confirm(c.view,c.aci,true,false),false);
  assert.equal(guard.status(c.id),'SELF_MISSING');
});
test('identity from a stale renderer or a different account is rejected',async t=>{
  const {rows:[a,b],guard}=setup(t);
  await guard.inspect(a.id,a.sql);guard.bind(a.p,a.view,a.sql);
  guard.unbind(a.id,a.view);
  assert.equal(guard.confirm(a.view,a.aci,true,true),false);
  guard.bind(a.p,b.view,a.sql);
  guard.unbind(a.id,a.view);
  assert.equal(guard.confirm(b.view,b.aci,true,true),false);
  assert.equal(guard.status(a.id),'IDENTITY_CHANGED');
});
for (const field of ['session','sql','profilePath','view']) {
  test('cannot share '+field+' across two cards',t=>{
    const {rows:[a,b],guard}=setup(t);
    guard.bind(a.p,a.view,a.sql);
    if (field==='profilePath') b.p={...b.p,profilePath:a.p.profilePath};
    else if (field==='session') b.view.session=a.view.session;
    else b[field]=a[field];
    assert.throws(()=>guard.bind(b.p,b.view,b.sql),/ROUTE/);
  });
}
test('out of order replies only close their own renderer and flush one session each',async t=>{
  const {ipc,rows,guard}=setup(t);
  const stops=rows.map(({view})=>guard.stop(view));
  assert.equal(guard.stop(rows[0].view),stops[0]);
  ipc.emit('now-ready-for-shutdown',{sender:{}});
  for (const n of [2,1,3,0]){
    ipc.emit('now-ready-for-shutdown',{sender:rows[n].view});
    await stops[n];
    assert.equal(rows[n].view.session.flushed,true);
    if(n) assert.equal(rows[0].view.session.flushed,undefined);
  }
  assert.equal(ipc.listenerCount('now-ready-for-shutdown'),0);
  assert.ok(rows.every(r=>r.view.sent===1));
});
test('shutdown timeout is reported and listener removed',async t=>{
  const {ipc,guard,rows:[a]}=setup(t,5);
  guard.bind(a.p,a.view,a.sql);
  await guard.stop(a.view);
  assert.equal(guard.status(a.id),'FLUSH');
  assert.equal(ipc.listenerCount('now-ready-for-shutdown'),0);
});
test('preflight checks all four slots, leaves missing DB absent, and closes only temporary handles',async t=>{
  const {rows,guard}=setup(t);
  const [a,b,c,d]=rows;
  a.items.number_id='synthetic-number.1';b.items.number_id='synthetic-number.2';
  for(const key of Object.keys(rows[2].items)) delete rows[2].items[key];
  const dbFile=r=>path.join(r.p.profilePath,'sql','db.sqlite');
  for (const r of [a,b,c]) {
    fs.mkdirSync(path.dirname(dbFile(r)));
    fs.writeFileSync(dbFile(r),'synthetic');
  }
  const closed=[];
  const job=guard.scan(rows.map(r=>r.p),async p=>{
    if(p===d.p) assert.fail('created missing DB');
    return rows.find(r=>r.p===p).sql;
  },async db=>closed.push(db));
  assert.ok(guard.busy());
  await assert.rejects(guard.scan([],async()=>{},async()=>{}),/BUSY/);
  await job;
  assert.deepEqual(closed,[b.sql,c.sql]);
  assert.equal(guard.status(a.id),'DUPLICATE');
  assert.equal(guard.status(b.id),'DUPLICATE');
  assert.equal(guard.status(c.id),'EMPTY');
  assert.equal(guard.status(d.id),'MISSING');
  assert.equal(fs.existsSync(dbFile(d)),false);
  assert.equal(guard.busy(),false);
});
