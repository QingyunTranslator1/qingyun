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

test('reopen with real registry, separate platform groups, empty groups and two stopped profiles', t => {
  const dir = temp(t);
  const {w,add} = open(dir);
  const a = w.createGroup('A'), b = w.createGroup('B');
  w.createGroup('空组');
  const first = add('test-label-one',a), second = add('test-label-two',b);
  w.updateAccountProfile(first, {phoneNumber:'+123456789',displayName:'private name'});
  w.startAccount(first);
  w.switchPlatform('whatsapp');
  const wa = w.createGroup('A');
  const stub = w.createAccount('WA',wa);
  const saved = fs.readFileSync(path.join(dir,FILE),'utf8');
  assert.doesNotMatch(saved,/test-label|private name|123456789|encryptedSqlKey|running|avatarDataUrl/);
  const {w: next} = open(dir);
  assert.deepEqual(next.snapshot().groups.map(i=>i.name),['默认分组','A','B','空组']);
  assert.equal(next.getAccount(first).groupId,a);
  assert.equal(next.getAccount(second).groupId,b);
  assert.equal(next.snapshot().runningCount,0);
  next.switchPlatform('whatsapp');
  assert.equal(next.getAccount(stub).groupId,wa);
  assert.notEqual(wa,a);
  assert.throws(()=>next.startAccount(stub),/NOT_CONNECTED/);
});

test('existing registry and owner untouched on first open, unknown mappings default', t=>{
  const dir = temp(t);
  const original = open(dir).registry.createAccount('original');
  const files = ['signal-accounts.json','pilot-primary/qingyun-signal-profile-owner.json'];
  const snapshot = () => files.map(f=>fs.readFileSync(path.join(dir,f)));
  const before = snapshot();
  const {w} = open(dir);
  assert.equal(w.getAccount(original.id).groupId,'default');
  assert.equal(fs.existsSync(path.join(dir,FILE)),false);
  w.createGroup('新组');
  assert.deepEqual(snapshot(),before);
});

test('malformed or future group data is preserved read-only and does not hide accounts', t=>{
  const dir = temp(t);
  const {id} = open(dir).registry.createAccount('original');
  for (const data of ['{', '{"version":2}', '{"version":1,"signal":{"groups":[{"id":"bad"}],"members":[]}}']) {
    fs.writeFileSync(path.join(dir,FILE),data);
    const {w,add} = open(dir);
    assert.equal(w.snapshot().groupReadOnly,true);
    assert.equal(w.getAccount(id).groupId,'default');
    assert.throws(()=>w.createGroup('G'), /READ_ONLY/);
    assert.throws(()=>add('X','default'), /READ_ONLY/);
    assert.equal(w.snapshot().groups.length,1);
    assert.equal(fs.readFileSync(path.join(dir,FILE),'utf8'),data);
  }
});

test('write failure does not create a profile or phantom card', t=>{
  const dir = temp(t);
  const {w,add,registry} = open(dir);
  const g = w.createGroup('test');
  fs.renameSync(path.join(dir,FILE),path.join(dir,'prior'));
  fs.mkdirSync(path.join(dir,FILE));
  assert.throws(()=>add('test',g), /WRITE_FAILED/);
  assert.equal(registry.list().length,0);
  assert.throws(()=>w.createGroup('phantom'),/WRITE_FAILED/);
  assert.equal(w.snapshot().groups.length,2);
  w.switchPlatform('whatsapp');
  assert.throws(()=>w.createAccount('stub'),/WRITE_FAILED/);
  assert.equal(w.snapshot().totalAccountCount,0);
  assert.equal(fs.readdirSync(dir).filter(f=>f.endsWith('.tmp')).length,0);
});

test('failed creation leaves no visible account and unused reservation is pruned', t=>{
  const dir = temp(t);
  const {w}=open(dir);
  const group = w.createGroup('group');
  assert.throws(()=>w.addSignalAccount('test',group,()=>{
    w.allocateProfileId();
    throw Error('profile failed');
  }),/profile failed/);
  const next=open(dir).w;
  assert.equal(next.snapshot().accountCount,0);
  next.createGroup('again');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,FILE))).signal.members,[]);
});
