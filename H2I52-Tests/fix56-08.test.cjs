'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const {stripTypeScriptTypes}=require('node:module');
const {createActivity,registerWindows}=require('../H2I53/core/activity.cjs');
const {createService}=require('../H2I53/core/service.cjs');
const {compact,split,translateWeb}=require('../H2I53/core/long-text.cjs');
const storage={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v,'utf16le'),
  decryptString:b=>b.toString('utf16le')};
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qy08-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('Fix08 long plain drafts, English signature, interrupted jobs and partial results',async()=>{
  const text=('句。'.repeat(500)+'\r\n \n\n').repeat(5)+'Example';
  assert.equal(compact('a\r\nb\r\n \n \n\nc'),'a\nb\n\nc');
  assert.ok(split('好'.repeat(1099)+'𠮷文',1100).every(p=>p.piece.isWellFormed()));
  const req={text,direction:'draft'};
  let calls=0;
  const answer=await translateWeb(req,()=>true,async part=>{
    assert.ok(part.text.length<=1100);
    return {text:'Part '+(++calls)};
  });
  assert.equal(answer.text,'Part 1\n\nPart 2\n\nPart 3\n\nPart 4\n\nPart 5\n\nExample');
  calls=0;
  const fail=await translateWeb(req,()=>true,async()=>++calls===3?{uncertain:true}:{text:'ok'});
  assert.deepEqual(fail,{uncertain:true});
  assert.equal(calls,3);
  assert.deepEqual(await translateWeb(req,()=>false,()=>assert.fail()),{inactive:true});
  assert.deepEqual(await translateWeb({...req,text:'字'.repeat(12001)},()=>true,()=>assert.fail()),{blocked:true});
});
test('Fix08 explicit retry after failed segment reuses prior work and never retries automatically',async t=>{
  const calls=[];
  let fail=true;
  const old=globalThis.qy56Cloud;
  globalThis.qy56Cloud={translate:async(text,from,to)=>{
    calls.push([text[0],from,to]);
    if(text[0]==='乙'&&fail)throw Object.assign(Error(),{code:'PLATFORM_PAUSED_OR_LIMIT'});
    if(text[0]==='丙'&&from==='zh')throw Object.assign(Error(),{code:'ALREADY_PAID_CONTENT'});
    return 'English';
  }};
  t.after(()=>{globalThis.qy56Cloud=old;});
  const service=createService({directory:temp(t),storage,locked:()=>false});
  const req={text:'甲'.repeat(950)+'\n\n'+'乙'.repeat(900),direction:'draft',generation:0,id:'draft',chat:'a'};
  const run=(request,owner='wa/1')=>translateWeb(request,()=>true,part=>service.translate(owner,part,()=>true));
  assert.match((await run(req)).reason,/额度/);
  assert.equal(calls.length,2);
  fail=false;
  assert.equal((await run(req)).text,'English\n\nEnglish');
  assert.equal((await run(req,'wa/2')).text,'English\n\nEnglish');
  assert.equal(calls.length,3);
  assert.equal((await run({...req,text:'丙'})).duplicate,true);
  assert.equal(calls.length,4);
  assert.equal((await run({...req,text:'丙',retry:true})).text,'English');
  assert.deepEqual(calls.at(-1),['丙','auto','en']);
});
test('Fix08 account badges are isolated, startup silent, new alerts coalesced, lock and close safe',t=>{
  const directory=temp(t);
  const accounts=()=>['whatsapp','signal'].map(platformId=>({platformId,id:'same',label:platformId}));
  let locked=false,clock=0;
  const out=[];
  const make=()=>createActivity({directory,storage,locked:()=>locked,accounts,now:()=>clock,
    changed(){},alert:(...args)=>out.push(args)});
  const activity=make();
  const a=new EventEmitter(),b=new EventEmitter();
  const wa=data=>activity.report('whatsapp','same',a,data);
  const signal=data=>activity.report('signal','same',b,data);
  wa({unread:5});signal({unread:0});
  assert.equal(out.length,0);
  wa({unread:6});wa({unread:7});signal({unread:1});
  assert.equal(out.length,1);
  signal({fresh:true});
  assert.deepEqual(out,[['whatsapp','whatsapp'],['signal','signal']]);
  assert.deepEqual(activity.snapshot().map(x=>x.unread),[7,1]);
  wa({unread:0});
  clock=3000;
  locked=true;
  wa({unread:9});
  assert.deepEqual(activity.snapshot(),[]);
  locked=false;
  b.emit('destroyed');
  assert.deepEqual(activity.snapshot().map(x=>x.unread),[0,0]);
  assert.equal(out.length,2);
  wa({profile:{displayName:'Own',phoneNumber:'+12025550101',avatarDataUrl:'https://example.invalid'}});
  assert.equal(activity.edit({platform:'whatsapp',id:'same',value:{displayName:'Local'}}).ok,true);
  assert.equal(activity.edit({platform:'whatsapp',id:'other',value:{}}).error,true);
  assert.deepEqual(make().snapshot().map(x=>x.profile),[{displayName:'Local',phoneNumber:'+12025550101'},{}]);
  wa({profile:{phoneNumber:'+12025550102'}});
  assert.deepEqual(make().snapshot()[0].profile,{phoneNumber:'+12025550102'});
});
test('Fix08 Windows shortcut only updates its own target',t=>{
  const dir=temp(t),menu=path.join(dir,'Microsoft','Windows','Start Menu','Programs');
  fs.mkdirSync(menu,{recursive:true});
  let link;
  const shell={readShortcutLink:()=>link,writeShortcutLink(file,operation,props){
    fs.writeFileSync(file,'');link=props;return true;
  }};
  const run=()=>registerWindows({setAppUserModelId(){}},shell,dir,'app.exe');
  assert.equal(run(),true);
  link.target='previous.exe';
  assert.equal(run(),true);
  assert.equal(link.target,'app.exe');
  link.appUserModelId='other';
  assert.equal(run(),false);
});
test('Fix08 WhatsApp title, repeated messages in one chat and clear',()=>{
  const sent=[],timers=[];
  let amount=0;
  const badge={closest:()=>row,getAttribute:()=>amount+' unread messages'};
  const row={querySelector:()=>null};
  const list={querySelectorAll:()=>amount?[badge]:[]};
  const document={getElementById:()=>list,title:'WhatsApp'};
  vm.runInNewContext(fs.readFileSync(require.resolve('../H2I53/ui/activity-web.js'),'utf8'),{
    document,setInterval:fn=>timers.push(fn),ipcRenderer:{invoke:async(_,obj)=>sent.push(obj)}
  });
  const sample=timers[0];
  sample();amount=1;document.title='(1) WhatsApp';sample();amount=2;sample();sample();
  amount=0;document.title='WhatsApp';sample();
  assert.deepEqual(sent.map(x=>[x.unread,x.fresh]),[[0,false],[1,false],[1,true],[0,false]]);
});
test('Signal uses self selector and native unread counts without IPC chat data',async()=>{
  const sent=[],events={};
  let sample,unreadCount=2;
  const window={reduxStore:{getState:()=>({app:{hasInitialLoadCompleted:true}})},
    setInterval:fn=>{sample=fn;},addEventListener:(type,fn)=>{events[type]=fn;}};
  vm.runInNewContext(stripTypeScriptTypes(fs.readFileSync(path.join(__dirname,'../H2I53/ui/activity-signal.ts'),'utf8')),{
    window,CustomEvent,Registration:{isDone:()=>true},itemStorage:{user:{getAci:()=>'self'}},
    ReadStatus:{Unread:1},qyMessageById:async id=>({attributes:{id,type:'incoming',conversationId:'correct',readStatus:1}}),
    qyOwnAccount:()=>({id:'private',serviceId:'self',isMe:true,e164:'+12025550101',profileName:'Example'}),
    qyUnreadStats:()=>({unreadCount}),ipcRenderer:{invoke:async(_,data)=>sent.push(data)}
  });
  sample();sample();unreadCount=0;sample();
  events['qy56-signal-message']({body:'private'});
  for(const conversationId of ['other','correct','correct']){
    events['qy56-signal-message'](new CustomEvent('qy56-signal-message',{detail:{messageId:'private',conversationId}}));
    await new Promise(setImmediate);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(sent)),[{accountAci:'self',unread:2},
    {accountAci:'self',profile:{displayName:'Example',phoneNumber:'+12025550101'}},
    {accountAci:'self',unread:0},{accountAci:'self',incoming:true}]);
});
test('Fix08 WhatsApp verifies actual Lexical paragraphs despite doubled innerText and refuses a truncated paste',async()=>{
  const events={},sent=[],requests=[];
  let truncate=false;
  const plain='Example,\n\n'+'中'.repeat(4300)+'\n\nSigned';
  const english='Example,\n\n'+'Word '.repeat(950).trim()+'\n\nSigned';
  const box={contains:()=>true,querySelector:()=>null,focus(){},dispatchEvent(e){
    setDraft(truncate?e.data.slice(0,200):e.data);
  }};
  function setDraft(text){
    box.childNodes=text.split('\n').map(line=>({nodeName:'P',childNodes:line?
      [{nodeType:3,nodeValue:line}]:[{nodeName:'BR'}]}));
    box.innerText=text.replaceAll('\n','\n\n');
  }
  const button={click:()=>sent.push(box.innerText),getAttribute:()=>null};
  const header={querySelector:()=>({title:'Example'})};
  const document={hasFocus:()=>true,addEventListener(){},body:{append(){}},getElementById:()=>null,
    querySelectorAll:()=>[],querySelector:q=>q.includes('contenteditable')?box:
      q.includes('data-icon')?{closest:()=>button}:q==='#main header'?header:null,
    createElement:()=>({style:{},remove(){},append(){},select(){}}),
    createRange:()=>({selectNodeContents(){}})};
  const ipcRenderer={on(){},invoke:async(_,req)=>{
    if(req.action==='state')return {active:true,shown:true,engine:'deepl',rules:{draft:true},generation:0,revision:1};
    if(req.action==='confirm')return {ok:true};
    requests.push(req.text);
    return {text:english.replaceAll('\n\n','\r\n\r\n\r\n\r\n')};
  }};
  vm.runInNewContext(fs.readFileSync(require.resolve('../H2I53/core/web-preload.cjs'),'utf8'),{
    window:{addEventListener:(type,fn)=>{events[type]=fn;}},document,process:{isMainFrame:true},
    require:()=>({ipcRenderer}),location:{origin:'https://web.whatsapp.com'},
    DataTransfer:class{setData(_,value){this.value=value;}},
    ClipboardEvent:class{constructor(_,opts){this.data=opts.clipboardData.value;}},
    setInterval(){},setTimeout(){},requestAnimationFrame:fn=>fn(),
    getSelection:()=>({removeAllRanges(){},addRange(){}})});
  await new Promise(setImmediate);
  for(const shorten of [false,true]){
    truncate=shorten;
    setDraft(plain);
    await events.keydown({type:'keydown',isTrusted:true,key:'Enter',target:box,preventDefault(){},stopImmediatePropagation(){}});
  }
  assert.deepEqual(requests,[plain,plain]);
  assert.deepEqual(sent,[english.replaceAll('\n','\n\n')]);
});
