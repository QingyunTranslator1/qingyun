'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createService}=require('../H2I53/core/service.cjs');
const {install}=require('../H2I53/core/main.cjs');
const {translatedDecision,initialDecision}=require('../H2I53/core/send-policy.cjs');
const key='A'.repeat(28);
const deep={action:'enable',engine:'deepl',key,consent:true};
const row={chat:'c',id:'1',text:'Good morning',direction:'incoming',generation:1};
const draft={...row,text:'早上好',direction:'draft'};
const live=()=>true;
const storage={
  isEncryptionAvailable:live,
  encryptString:value=>Buffer.from(value,'utf16le'),
  decryptString:bytes=>bytes.toString('utf16le')
};
function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qy53-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  return dir;
}
function fixture(t, directory=temp(t)) {
  const f={calls:[],directory,locked:false,reply:'早上好',events:0};
  const fetcher=async(url,options)=>{
    if (url.endsWith('/usage')) return Response.json({character_limit:200,character_count:31});
    const body=JSON.parse(options.body);
    f.calls.push(body);
    if (f.wait) await f.wait;
    if (f.error) throw Error('offline');
    if (body.q) return Response.json({data:{translations:[{translatedText:f.reply}]}});
    return Response.json({translations:body.text.map(()=>({text:f.reply}))});
  };
  f.api=createService({storage,directory,platform:'win32',fetcher,locked:()=>f.locked,changed:()=>f.events++});
  f.enable=async()=>f.api.settings(deep);
  f.translate=(r=row,id='a',current=live)=>f.api.translate(id,r,current);
  return f;
}
test('53 A default off, explicit consent and trusted active account required',async t=>{
  const f=fixture(t);
  await assert.rejects(f.translate());
  await assert.rejects(f.api.settings({...deep,consent:false}));
  await f.enable();
  await assert.rejects(f.translate(row,'a',()=>false));
  await assert.rejects(f.translate({...row,generation:0}));
  await assert.rejects(f.translate({...row,text:'x'.repeat(4001)}));
  assert.equal(f.calls.length,0);
});
test('53 A encrypted key opt-in, quota, revocation and no implicit authorization after restart',async t=>{
  const f=fixture(t);
  const enabled=await f.api.settings({...deep,remember:true});
  assert.deepEqual(enabled,{engine:'deepl',generation:1});
  assert.equal((await f.api.settings({action:'quota'})).remaining,169);
  const next=fixture(t,f.directory);
  assert.equal(next.api.status().engine,'off');
  await next.api.settings({...deep,key:''});
  await next.api.settings({action:'off'});
  await assert.rejects(next.api.settings({...deep,key:''}));
  await assert.rejects(next.translate());
});
test('53 A inactive view, subframe and spoofed owner cannot use settings or translate',async t=>{
  const ipc={};
  const safe={url:'file:///test/background.html'};
  const sender={mainFrame:safe,getURL:()=>safe.url,isDestroyed:()=>false,send:()=>{}};
  const owner={id:'a',view:{webContents:sender}};
  const dir=temp(t);
  const {notify}=install({ipcMain:{handle:(name,fn)=>ipc[name]=fn},safeStorage:storage,app:{getPath:()=>dir}},()=>false,()=>false,()=>owner);
  const event={sender,senderFrame:safe};
  assert.equal((await ipc['qy53:settings'](event,deep)).error,true);
  assert.equal((await ipc['qy53:signal'](event,{action:'state'})).active,true);
  notify(sender);
  for (const spoof of [{...event,sender:{...sender}},{...event,senderFrame:{...safe}}]) {
    assert.equal((await ipc['qy53:signal'](spoof,{action:'state',id:'a'})).active,false);
  }
  assert.equal((await ipc['qy53:signal'](event,{action:'confirm',revision:0})).error,true);
});
test('53 A deduplicate concurrent requests, never replay unknown outcomes after restart',async t=>{
  const f=fixture(t);
  await f.enable();
  f.error=true;
  const answers=await Promise.all([f.translate(),f.translate({...row,chat:'b'})]);
  assert.ok(answers.every(x=>x.uncertain));assert.equal(f.calls.length,1);
  const g=fixture(t,f.directory);
  await g.enable();
  assert.ok((await g.translate()).uncertain);
  assert.equal(g.calls.length,0);
  assert.equal((await g.translate({...row,retry:true})).text,'早上好');
  assert.equal(g.calls.length,1);
});
test('53 A switching accounts or logging out drops delayed results',async t=>{
  for (const cancel of ['switch','logout','revoke']) {
    const f=fixture(t);await f.enable();
    const gate=Promise.withResolvers();
    f.wait=gate.promise;
    let selected=true;
    const result=f.translate(row,'a',()=>selected);
    if (cancel==='logout') f.locked=true;
    if (cancel==='switch') selected=false;
    if (cancel==='revoke') await f.api.settings({action:'off'});
    gate.resolve();
    await assert.rejects(result);
    assert.equal(f.calls.length,1);
  }
});
test('53 B isolated history survives restart and source edits invalidate the old version',async t=>{
  const f=fixture(t);await f.enable();
  assert.equal((await f.translate()).text,'早上好');
  const g=fixture(t,f.directory);await g.enable();
  assert.equal((await g.translate()).text,'早上好');
  assert.equal(g.calls.length,0);
  g.reply='另一条';
  assert.equal((await g.translate({...row,text:'different'})).text,'另一条');
  await g.translate(row,'second');
  assert.equal(g.calls.length,2);
  const h=fixture(t);await h.enable();await h.translate();assert.equal(h.calls.length,1);
  for (const file of fs.readdirSync(f.directory,{recursive:true})) {
    const p=path.join(f.directory,file);
    if (!fs.statSync(p).isDirectory()) assert.doesNotMatch(fs.readFileSync(p,'utf8'),/Good morning|早上好/);
  }
});
test('53 B Chinese-only messages and emoji stay local',async t=>{
  const f=fixture(t);await f.enable();
  for (const text of ['你好','☀️','12345']) assert.ok((await f.translate({...row,text})).skip);
  assert.equal(f.calls.length,0);
});
test('53 C DeepL Chinese draft becomes preview only and preserves line breaks',async t=>{
  const f=fixture(t);await f.enable();f.reply='Morning';
  const r=await f.translate({...draft,text:'你好\n你好'});
  assert.equal(r.text,'Morning\nMorning');
  assert.equal(f.calls[0].target_lang,'EN-US');
  assert.equal(f.calls[0].source_lang,'ZH');
  assert.equal(translatedDecision(r.text,{}),'preview');
  assert.equal(initialDecision('Good morning',{}),'send-original');
});
test('53 C reject residual Chinese and excessive output',async t=>{
  const f=fixture(t);await f.enable();
  assert.ok((await f.translate(draft)).blocked);
  f.reply='y'.repeat(4001);
  assert.ok((await f.translate({...draft,text:'晚上好'})).blocked);
});
test('53 C Google session uses independent results and correct direction',async t=>{
  const f=fixture(t);await f.enable();await f.translate();
  await f.api.settings({...deep,engine:'google'});
  await f.translate({...row,generation:2});
  assert.equal(f.calls[1].target,'zh-CN');
  f.reply='Morning';
  assert.equal((await f.translate({...draft,generation:2})).text,'Morning');
  assert.equal(f.calls[2].source,'zh-CN');assert.equal(f.calls[2].target,'en');
});

test('WA Fix07 protected Hello supports one explicit retry and then reuses the paid result',async t=>{
  const f=fixture(t);
  await f.enable();
  const text={...row,text:'Hello',direction:'outgoing'};
  const translate=opts=>f.translate({...text,...opts},'wa/account');
  f.error=true;
  assert.equal((await translate()).uncertain,true);
  f.error=false;
  assert.deepEqual(await translate(),{uncertain:true,protected:true});
  assert.equal(f.calls.length,1);
  f.reply='你好';
  assert.equal((await translate({retry:true})).text,'你好');
  assert.equal((await translate({id:'new',direction:'incoming'})).text,'你好');
  assert.equal(f.calls.length,2);
});
