'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { UnifiedWorkspace } = require('../H2I52-Workspace/workspace.cjs');
function setup() {
  const w = new UnifiedWorkspace();
  w.switchPlatform('signal');
  const a=w.createAccount('A'), b=w.createAccount('B');
  w.selectAccount(a);
  const attached=[];
  const gate=Promise.withResolvers();
  const change=(id,start=true)=>w.changeRunning(id,start,()=>gate.promise, x=>attached.push(x));
  return {w,a,b,gate,change,attached};
}
test('switch to WhatsApp during start, retain Signal state without taking focus',async()=>{
  const {w,a,gate,change,attached}=setup();
  const start=change(a);
  const screen=w.switchPlatform('whatsapp');
  gate.resolve();
  const result=await start;
  assert.ok(result.sequence>screen.sequence);
  assert.equal(result.activePlatformId,'whatsapp');
  assert.equal(result.activePlatformRunningCount,0);
  assert.equal(w.isRunning(a,'signal'),true);
  assert.deepEqual(attached,[]);
});
test('closing account cannot reattach during rapid platform switches',async()=>{
  const {w,a,b,gate,change}=setup();
  w.startAccount(a); w.startAccount(b);
  const done=change(a,false);
  for(let i=0;i<100;i++) {
    w.switchPlatform('whatsapp');w.switchPlatform('signal');
    assert.equal(w.isRunning(a),false);
    assert.equal(w.isRunning(b),true);
  }
  w.switchPlatform('whatsapp');
  gate.resolve(); await done;
  assert.equal(w.isRunning(a,'signal'),false);
  assert.equal(w.isRunning(b,'signal'),true);
});
test('two starts completing in reverse order attach only the newly selected account',async()=>{
  const {w,a,b,gate,change,attached}=setup();
  const first=change(a);
  w.selectAccount(b);
  await w.changeRunning(b,true,async()=>{},id=>attached.push(id));
  gate.resolve(); await first;
  assert.deepEqual(attached,[b]);
  assert.equal(w.snapshot().runningCount,2);
});
test('Escape while starting leaves account running without reopening the chat',async()=>{
  const {w,a,gate,change,attached}=setup();
  const done=change(a); w.backToList(); gate.resolve(); await done;
  assert.deepEqual(attached,[]);
  assert.equal(w.isRunning(a),true);
});
test('rejected double click and startup failure both allow retry',async()=>{
  const {w,a,gate,change}=setup();
  const done=change(a);
  await assert.rejects(change(a),/BUSY/);
  gate.reject(Error('failed')); await assert.rejects(done,/failed/);
  assert.equal(w.isRunning(a),false);
  await w.changeRunning(a,true,async()=>{},()=>{});
  assert.equal(w.isRunning(a),true);
});
test('stop failure retains close control for retry',async()=>{
  const {w,a,gate,change}=setup();
  w.startAccount(a);
  const done=change(a,false);
  gate.reject(Error('failed')); await assert.rejects(done,/failed/);
  assert.equal(w.snapshot().accounts[0].running,true);
  await w.changeRunning(a,false,async()=>{},()=>{});
  assert.equal(w.isRunning(a),false);
});
