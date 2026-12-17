'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { UnifiedWorkspace } = require('../H2I52-Workspace/workspace.cjs');
const { FILE } = require('../H2I52-Workspace/group-store.cjs');
const { createAccountProfileRegistry } = require('../H2I52-Base49/account-profile-registry.cjs');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qy51-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  return dir;
}
function open(dir) {
  const w = new UnifiedWorkspace(dir);
  const registry = createAccountProfileRegistry({
    rootDir: dir, legacyProfilePath: path.join(dir,'pilot-primary'),
    randomUUID: () => w.allocateProfileId(),
    safeStorage: {isEncryptionAvailable:()=>true, encryptString: x => Buffer.from(x), decryptString: x => x.toString()}
  });
  for (const p of registry.list()) w.restoreSignalAccount(p.label,p.id);
  w.switchPlatform('signal');
  return {w, registry, add: (name,group) => w.addSignalAccount(name, group, registry.createAccount)};
}
const {createGuard}=require('../H2I53/core/account-guard.cjs');
function fixture(t) {
  const dir=temp(t);
  const {w,registry:r,add}=open(dir);
  const g=w.createGroup('A');
  const ids=['a','b','c','d'].map(name=>add(name,g));
  const guard=createGuard({changed:(...args)=>w.diagnostic(...args)});
  w.profileHistory=r.history;
  const run=(id,action,value,confirm)=>w.manage(r,guard,{id,action,value,confirm});
  return {dir,w,r,ids,g,run,guard};
}
for (const i of [0,1]) test('reset paused account '+i+', reopen, restore without altering peers',async t=>{
  const {dir,w,r,ids,g,run,guard}=fixture(t);
  const id=ids[i];
  const original=r.getAccount(id);
  const marker=path.join(original.profilePath,'sample');
  fs.writeFileSync(marker,'original');
  const db={sqlRead:async (method,k)=>({value:k==='uuid_id'?'test.1':''})};
  await guard.inspect(ids[0],db);
  await assert.rejects(guard.inspect(ids[1],db),/DUPLICATE/);
  assert.ok(w.getAccount(id).loginBlocked);
  const next=run(id,'reset').accounts[i];
  assert.notEqual(next.id,id);
  assert.equal(next.groupId,g);
  assert.ok(!guard.denied(ids[1-i]));
  assert.equal(r.getAccount(next.id).kind,'isolated');
  assert.equal(r.getSqlKey(next.id).length,64);
  assert.equal(fs.readFileSync(marker,'utf8'),'original');
  const fresh=open(dir);
  assert.equal(fresh.w.getAccount(next.id).groupId,g);
  assert.throws(()=>run(ids[2],'restore',id),/ARCHIVE/);
  fresh.w.manage(fresh.registry,guard,{id:next.id,action:'restore',value:id});
  assert.deepEqual(open(dir).registry.list().map(a=>a.id),ids);
  assert.equal(open(dir).w.getAccount(id).groupId,g);
  assert.equal(open(dir).registry.history()[0].id,next.id);
});
test('rename and move persist, block changes during use and require deletion confirmation',t=>{
  const {dir,w,ids,run}=fixture(t);
  const id=ids[1];
  w.startAccount(ids[0]);
  assert.throws(()=>run(id,'reset'),/BUSY/);
  w.stopAccount(ids[0]);
  run(id,'rename','新备注');
  run(id,'move','default');
  assert.equal(open(dir).w.getAccount(id).groupId,'default');
  assert.throws(()=>run(id,'delete',null,'b'),/CONFIRM/);
  assert.equal(run(id,'delete',null,'新备注').accounts.length,3);
  assert.equal(open(dir).registry.history()[0].successor,null);
  run(null,'restore',id);
  assert.equal(open(dir).w.getAccount(id).label,'新备注');
});
test('failed group reservation keeps previous registry and profiles intact',t=>{
  const {dir,w,ids,run}=fixture(t);
  w.saveGroups=()=>{throw Error('FULL')};
  assert.throws(()=>run(ids[0],'reset'),/FULL/);
  assert.deepEqual(open(dir).registry.list().map(a=>a.id),ids);
  assert.equal(fs.readdirSync(path.join(dir,'accounts')).length,3);
});
test('multiple rotations and deletion preserve backup ownership through restart',t=>{
  const {dir,ids,run}=fixture(t);
  const second=run(ids[0],'reset').accounts[0];
  const third=run(second.id,'reset').accounts[0];
  run(third.id,'delete',null,'a');
  assert.equal(open(dir).registry.history().length,3);
  run(null,'restore',third.id);
  run(third.id,'restore',ids[0]);
  assert.equal(open(dir).registry.list().at(-1).kind,'legacy');
});
test('unstarted replacement tolerates preflight without creating a database',async t=>{
  const {guard,r,run,ids}=fixture(t);
  const next=run(ids[0],'reset').accounts[0];
  await guard.scan([r.getAccount(next.id)],()=>{throw Error('unexpected open')},()=>{});
  assert.equal(guard.status(next.id),'EMPTY');
});
