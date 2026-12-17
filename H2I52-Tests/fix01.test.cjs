'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const {prepareStorage,watch} = require('../H2I52-Auth/fix01.cjs');
const part = 'persist:qingyun-signal-8a4673d9-1622-4b6a-bbfa-64978f98afed';
function scope(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'qyfix-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  return (key='a',mode='local')=>path.join(base,'employees-v1',mode,key.repeat(64),'QingyunSignalPilot','pilot-primary');
}
test('Fix01 short stable independent storage for each account and employee',t=>{
  const user = scope(t);
  const dir = prepareStorage(user(),part);
  assert.equal(prepareStorage(user(),part),dir);
  assert.ok(dir.length < user().length);
  assert.equal(new Set([dir, prepareStorage(user(),part.slice(0,-1)+'c'),
    prepareStorage(user('b'),part),prepareStorage(user('a','firebase'),part)]).size,4);
  assert.throws(()=>prepareStorage(user(),'default'),/INVALID_SESSION/);
  assert.throws(()=>prepareStorage(user(),'persist:qingyun-signal-../x'),/INVALID_SESSION/);
  assert.throws(()=>prepareStorage(path.dirname(user()),part),/INVALID_SESSION/);
});
test('Fix01 copies a previous partition once and never overwrites either copy',t=>{
  const primary=scope(t)();
  const legacy=path.join(primary,'Partitions',part.slice(8),'IndexedDB');
  fs.mkdirSync(legacy,{recursive:true});
  fs.writeFileSync(path.join(legacy,'db'),'legacy');
  const dir=prepareStorage(primary,part);
  const file=path.join(dir,'IndexedDB','db');
  assert.equal(fs.readFileSync(file,'utf8'),'legacy');
  fs.writeFileSync(file,'current');
  assert.equal(dir,prepareStorage(primary,part));
  assert.equal(fs.readFileSync(file,'utf8'),'current');
  assert.equal(fs.readFileSync(path.join(legacy,'db'),'utf8'),'legacy');
});
test('Fix01 copy failure leaves original intact and allows retry',t=>{
  const primary=scope(t)();
  const legacy=path.join(primary,'Partitions',part.slice(8));
  fs.mkdirSync(legacy,{recursive:true});
  fs.writeFileSync(path.join(legacy,'original'),'old');
  const copy=t.mock.method(fs,'cpSync',()=>{throw Error('copy failed');});
  assert.throws(()=>prepareStorage(primary,part),/copy failed/);
  copy.mock.restore();
  assert.ok(fs.existsSync(path.join(prepareStorage(primary,part),'original')));
});
test('Fix01 reports stalled splash without reading or replacing a ready page',async()=>{
  const host = new EventEmitter();
  const logs=[];
  const message = {};
  let checks=0;
  const view = (id,splash)=>Object.assign(new EventEmitter(),{id,isDestroyed:()=>false,
    executeJavaScript:script=>vm.runInNewContext(script,{
      document:{querySelector:()=>splash},
      indexedDB:{databases:()=>{checks++;return Promise.reject(Error('private detail'));}},
      setTimeout:()=>{}
    })
  });
  const blocked=view(2,{isConnected:true,querySelector:()=>message});
  const closed=view(3,true);
  for(const v of [blocked,closed,view(1,null)]) watch(host,v,true,line=>logs.push(line),1);
  closed.emit('destroyed');
  host.emit('minimize');
  let prevented=false;
  blocked.emit('content-bounds-updated',{preventDefault:()=>{prevented=true;}});
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(checks,1);
  assert.equal(prevented,true);
  assert.match(message.textContent,/QY52-IDB/);
  assert.deepEqual(logs,['[QY52-Fix01] host minimize','[QY52-Fix01] isolated view=2 IDB']);
});
