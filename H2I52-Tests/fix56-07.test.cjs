'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const {displayStore,defaults}=require('../H2I53/core/display.cjs');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const storage={isEncryptionAvailable:()=>true,encryptString:x=>Buffer.from(x),decryptString:x=>x.toString()};
const settle=()=>new Promise(setImmediate);

test('Fix07 display is per employee, independent of synchronized rules and persists across restarts',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'qy07-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const open=id=>displayStore(path.join(root,id),storage);
  const a=open('alice'),next=defaults();
  next.signal.size=26;next.whatsapp.ink='#00ccff';next.theme='#1324AD';
  a.save(next);
  next.whatsapp.ink='#00CCFF';
  assert.deepEqual(open('alice').read(),next);
  assert.deepEqual(open('bob').read(),defaults());
  for(const size of [11,27,13.5,'14px'])assert.throws(()=>a.save({...next,signal:{...next.signal,size}}));
  assert.throws(()=>a.save({...next,theme:'url(remote)'}));
  assert.throws(()=>a.save({...next,whatsapp:{...next.whatsapp,ink:'red'}}));
  assert.deepEqual(a.read(),next);
});

test('Fix07 preview, custom colors, switching, reset and saving without re-translation',async()=>{
  const elements=new Map(),actions=[];
  const item=()=>({style:{setProperty(k,v){this[k]=v}},dataset:{},children:[],events:{},
    setAttribute(k,v){this[k]=v},addEventListener(k,v){this.events[k]=v},append(b){this.children.push(b)}});
  const html=read('H2I52-Workspace/index.html');
  for(const m of html.matchAll(/id="([^"]+)"/g)){
    assert.ok(!elements.has(m[1]),m[1]);
    elements.set(m[1],item());
  }
  const el=id=>elements.get(id);
  el('display-panel').hidden=true;
  el('qy-dialog').dataset.platform='signal';
  let saved=defaults();
  const document={getElementById:el,documentElement:item(),createElement:item};
  const window={qingyunWorkspace:{translation:async req=>{
    actions.push(req.action);
    if(req.value)saved=structuredClone(req.value);
    return {value:saved,defaults:defaults()};
  }}};
  vm.runInNewContext(read('H2I52-Workspace/display.js'),{window,document,structuredClone});
  await settle();
  el('display-tab').onclick();
  assert.equal(el('display-signal')['aria-pressed'],'true');
  el('show-audio').onclick();
  assert.equal(el('sample-transcript').hidden,false);
  el('ink-code').value='F9AEDD';el('ink-code').oninput();
  assert.equal(el('sample-result').style.color,'#F9AEDD');
  el('bubble-size').oninput({target:{value:'23'}});
  el('display-wa').onclick();
  assert.equal(el('sample-result').style.fontSize,'15px');
  el('paper-picker').value='#abcdef';el('paper-picker').oninput();
  assert.equal(el('sample-result').style.backgroundColor,'#ABCDEF');
  el('display-reset').onclick();
  el('accent-options').children[1].onclick();
  assert.equal(saved.theme,defaults().theme);
  el('theme-code').value='#12';el('theme-code').oninput();
  assert.equal(el('display-save').disabled,true);
  el('theme-code').value='#095145';el('theme-code').oninput();
  await el('display-save').onclick();
  assert.equal(saved.theme,'#095145');
  assert.equal(saved.signal.size,23);
  assert.equal(saved.signal.ink,'#F9AEDD');
  assert.deepEqual(saved.whatsapp,defaults().whatsapp);
  assert.deepEqual(actions,['display','display']);
  assert.equal(document.documentElement.style['--accent'],'#095145');
});
test('Fix07 Signal CSS updates independently of translation state and zero line-height parent',()=>{
  const source=read('H2I53/ui/qy53.dom.tsx');
  const fragment=source.slice(source.indexOf('type State ='),source.indexOf('// Queue visible')).replaceAll('export ','');
  const style={setProperty(k,v){this[k]=v}};
  const ctx={document:{documentElement:{style}}};
  vm.runInNewContext(stripTypeScriptTypes(fragment)+'\nglobalThis.watch=subscribe;',ctx);
  let count=0;
  ctx.watch(()=>count++);
  const state={revision:3,active:true,display:defaults().signal};
  ctx.qy53State(state);
  ctx.qy53State({...state,display:{...state.display,size:21}});
  ctx.qy53State({...state,revision:2});
  assert.equal(style['--qy-size'],'21px');
  assert.equal(count,1);
  const voice=read('H2I53/ui/voice-signal.tsx');
  assert.ok((voice.match(/lineHeight:1\.6/g)||[]).length>=3);
  assert.match(voice,/value\.slice\(split\+1\)/);
});
test('Fix07 WA updates both existing text and speech colors with no additional IPC translation',async()=>{
  const style={setProperty(k,v){this[k]=v}},events={},requests=[];
  const ipcRenderer={on:(key,fn)=>events[key]=fn,invoke:async(_,req)=>{requests.push(req.action);return {}}};
  const document={documentElement:{style},querySelectorAll:()=>[],addEventListener(){}};
  vm.runInNewContext(read('H2I53/core/web-preload.cjs'),{
    document,window:{addEventListener(){}},require:()=>({ipcRenderer}),location:{origin:'https://web.whatsapp.com'},
    setInterval(){},process:{isMainFrame:true}
  });
  await settle();
  const state={rules:{},revision:5,active:true,shown:false,display:defaults().whatsapp};
  events['qy55:state']({},state);
  events['qy55:state']({},{...state,display:{ink:'#119977',paper:'#FFFFFF',size:18}});
  assert.equal(style['--qy-paper'],'#FFFFFF');
  assert.equal(style['--qy-size'],'18px');
  assert.deepEqual(requests,['state']);
  for(const p of ['core/web-preload.cjs','ui/voice-web.js']){
    assert.match(read('H2I53/'+p),/var\(--qy-ink/);
  }
});
