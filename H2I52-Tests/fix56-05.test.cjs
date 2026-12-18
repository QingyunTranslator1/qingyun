'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createService,createJournal}=require('../H2I53/core/service.cjs');
const {createHash}=require('node:crypto');
const storage={isEncryptionAvailable:()=>true,encryptString:x=>Buffer.from(x),decryptString:x=>x.toString()};
function dir(t){
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'qy05-'));
 t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 return d;
}
test('Fix05 WA empty Fix04 record retranslated once across two accounts and restored on restart',async t=>{
 const directory=dir(t),journal=createJournal(path.join(directory,'records'),storage);
 const text='How are you?';
 journal.write(createHash('sha256').update(JSON.stringify(['wa-cloud-v1','deepl','auto','zh',text])).digest('hex'),'');
 let calls=0;
 globalThis.qy56Cloud={translate:async()=>{calls++;return '你好吗？'}};
 t.after(()=>delete globalThis.qy56Cloud);
 const start=()=>createService({directory,storage,locked:()=>false});
 const service=start();
 const translate=(s,owner,dir)=>s.translate(owner,{text,direction:dir,chat:'a',id:'x',generation:0},()=>true);
 const results=await Promise.all([translate(service,'wa/1','incoming'),translate(service,'wa/2','outgoing')]);
 assert.deepEqual(results,[{text:'你好吗？'},{text:'你好吗？'}]);
 assert.equal((await translate(start(),'wa/2','outgoing')).text,'你好吗？');
 assert.equal(calls,1);
});
test('Fix05 server refusal is not resubmitted on each scan',async t=>{
 let calls=0;
 globalThis.qy56Cloud={translate:async()=>{calls++;throw Object.assign(Error(),{code:'ALREADY_PAID_CONTENT'})}};
 t.after(()=>delete globalThis.qy56Cloud);
 const s=createService({directory:dir(t),storage,locked:()=>false});
 for(let i=0;i<5;i++)assert.match((await s.translate('wa/1',{text:'Test',direction:'incoming',chat:'a',id:'x',generation:0},()=>true)).reason,/网关/);
 assert.equal(calls,2); // One auto request and one explicitly English translation, never five scans.
});
test('Fix05 online audio is opt-in, key private and voice results scoped to owner and message',async t=>{
 const service=require('../H2I53/core/voice.cjs').create(dir(t),storage);
 assert.deepEqual(service.settings({}),{mode:'local'});
 assert.equal(service.settings({mode:'online',key:'test-only-token'}).error,true);
 assert.deepEqual(service.settings({mode:'online',consent:true,key:'test-only-token'}),{mode:'online'});
 const mock=t.mock.method(globalThis,'fetch',async(url,o)=>{
   assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');
   assert.equal(o.headers.Authorization,'Bearer test-only-token');
   assert.equal(o.redirect,'error');
   return Response.json({text:'Hello'});
 });
 const req={action:'voice',id:'id1',audio:new Uint8Array(100)};
 const view=(id,action)=>service.handle(id,{...req,action},()=>true,async()=>({text:'你好'}));
 assert.deepEqual(await view('wa/first','voiceRead'),{});
 assert.equal(mock.mock.callCount(),0);
 assert.equal((await view('wa/first','voice')).text,'Hello\n你好');
 assert.equal((await view('wa/first','voiceRead')).text,'Hello\n你好');
 assert.deepEqual(await view('wa/second','voiceRead'),{});
 assert.deepEqual(await view('signal','voiceRead'),{});
 assert.equal(mock.mock.callCount(),1);
 assert.deepEqual(service.settings({mode:'local'}),{mode:'local'});
 assert.equal(service.settings({mode:'online',consent:true}).error,true);
});
test('Fix05 inline controls never require a manual file selection',()=>{
 const read=file=>fs.readFileSync(path.join(__dirname,'../H2I53/ui',file),'utf8');
 const signal=read('voice-signal.tsx'),web=read('voice-web.js');
 assert.match(signal,/QyVoice/);
 assert.match(web,/attachVoice/);
 for(const source of [web,signal]){
   assert.match(source,/翻译/);
   assert.match(source,/voiceRead/);
   assert.doesNotMatch(source,/type=.file|position:fixed/);
 }
});
test('Fix05 WA selected voice only, message node reassigned while waiting cannot show stale result',async()=>{
 const vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../H2I53/ui/voice-web.js'),'utf8');
 const element=()=>({isConnected:true,dataset:{},style:{},setAttribute(){},append(...children){this.children=children},remove(){this.isConnected=false}});
 const rows=['first','second'].map(id=>({...element(),dataset:{id},closest:()=>true,
  querySelector(selector){
    if(selector==='audio')return {src:'blob:https://web.whatsapp.com/'+id};
    if(selector.startsWith('audio,'))return {};
    return null;
  }}));
 let tick,resolve;
 const calls=[];
 const context={document:{querySelectorAll:()=>rows,createElement:element},setInterval:fn=>tick=fn,
  qyVoiceBytes:async src=>{calls.push(src);return new Uint8Array(4)},
  ipcRenderer:{invoke:async(_,req)=>{
    if(req.action==='state')return {active:true,shown:true,engine:'deepl',revision:1};
    if(req.action==='voiceRead')return {};
    calls.push(req.id);
    return new Promise(r=>{resolve=r});
  }}};
 vm.runInNewContext(source,context);
 tick();await new Promise(setImmediate);
 const controls=rows.map(r=>r.children[0].children);
 const click=i=>controls[i][0].onclick({isTrusted:true,preventDefault(){},stopPropagation(){}});
 const first=click(1);await new Promise(setImmediate);
 resolve({text:'Translated'});await first;
 assert.deepEqual(calls,['blob:https://web.whatsapp.com/second','second']);
 assert.equal(controls[1][1].textContent,'Translated');
 assert.equal(controls[0][1].textContent,undefined);
 const second=click(0);await new Promise(setImmediate);
 rows[0].dataset.id='third';
 resolve({text:'Stale'});await second;
 assert.notEqual(controls[0][1].textContent,'Stale');
});
