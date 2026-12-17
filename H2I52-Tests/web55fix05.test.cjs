'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../H2I53/core/web-preload.cjs'),'utf8');

test('WhatsApp history, draft and send safety',async()=>{
  const events={},sent=[],translated=[];
  let focused=false,change=false,acceptPaste=false,rejectWrite=false;
  const panels=[];
  let tick,protectedMode=false,retries=0,requests=0,retryButton;
  class DataTransfer{setData(_,value){this.value=value;}}
  class ClipboardEvent{constructor(_,opts){this.data=opts.clipboardData;}}
  const title={textContent:'Alice'};
  const box={dispatchEvent:e=>{if(acceptPaste)box.innerText=e.data.value;},innerText:'你好',contains:()=>true,querySelector:()=>null,focus(){}};
  const button={getAttribute:()=>null,contains:t=>t===button,click:()=>sent.push(box.innerText)};
  const rows=['incoming','outgoing'].map(direction=>{
    const body={innerText:'Hello',isConnected:true,getClientRects:()=>[{}],
      getBoundingClientRect:()=>({top:10,bottom:40}),after:el=>{el.isConnected=true;if(el.field)retryButton=el.field;else translated.push([direction,el.textContent]);}};
    return {matches:()=>true,closest:q=>q!=='[data-id]'||direction==='incoming'?null:{dataset:{id:'true_123'}},
      
      querySelector:q=>q==='[data-qy55]'?null:body};
  });
  const document={
    hasFocus:()=>focused,hidden:true,addEventListener(){},body:{append(el){panels.push(el);}},getElementById:()=>null,
    querySelectorAll:q=>q.includes('message-in')?rows:[],
    querySelector:q=>q.includes('contenteditable')?box:q.includes('data-icon')?{closest:()=>button}:
      q==='#main header'?{querySelector:()=>title}:null,
    createElement:()=>({dataset:{},style:{},remove(){},append(field){this.field=field;},select(){}}),
    createRange:()=>({selectNodeContents(){}}),
    execCommand:(_cmd,_show,text)=>{if(!rejectWrite)box.innerText=text;return true;}
  };
  const ipcRenderer={on:(key,fn)=>events[key]=fn,invoke:async(_,req)=>{
    if(req.action==='state')return {active:true,shown:true,engine:'off',revision:0,rules:{}};
    if(req.action==='confirm')return {ok:true};
    if(protectedMode){
      requests++;
      if(req.retry)retries++;
      else if(req.direction==='outgoing')return {uncertain:true,protected:true};
    }
    if(change)title.textContent='Bob';
    return {text:req.direction==='draft'?'Hi':'你好'};
  }};
  vm.runInNewContext(source,{document,DataTransfer,ClipboardEvent,process:{isMainFrame:true},location:{origin:'https://web.whatsapp.com'},
    require:()=>({ipcRenderer}),window:{addEventListener:(key,fn)=>events[key]=fn},
    innerHeight:500,setInterval(fn){tick=fn;},setTimeout(){},requestAnimationFrame:fn=>fn(),
    getSelection:()=>({removeAllRanges(){},addRange(){}})});
  await new Promise(setImmediate);
  events['qy55:state']({}, {active:true,shown:true,engine:'google',revision:1,generation:1,
    rules:{incoming:true,outgoing:true,draft:true}});
  await new Promise(setImmediate);
  assert.deepEqual(translated,[['incoming','你好'],['outgoing','你好']]);
  focused=true;
  async function send(type,text){
    box.innerText=text;
    let blocked=false;
    await events[type]({type,isTrusted:true,key:'Enter',target:type==='click'?button:box,
      preventDefault(){blocked=true;},stopImmediatePropagation(){}});
    return blocked;
  }
  protectedMode=true;
  events['qy55:state']({}, {active:true,shown:true,engine:'google',revision:2,generation:1,
    rules:{incoming:true,outgoing:true,draft:true}});
  await new Promise(setImmediate);
  tick();
  await new Promise(setImmediate);
  assert.equal(requests,2);
  assert.match(retryButton.textContent,/重试/);
  assert.doesNotMatch(retryButton.textContent,/计费保护/);
  retryButton.onclick({isTrusted:true,preventDefault(){},stopPropagation(){}});
  await new Promise(setImmediate);
  assert.equal(retries,1);
  assert.equal(requests,3);
  protectedMode=false;
  assert.equal(await send('keydown','Hello'),false);
  assert.equal(await send('keydown','你好'),true);
  assert.equal(await send('click','你好'),true);
  events['qy55:state']({}, {active:true,shown:true,engine:'google',revision:3,generation:1,
    rules:{incoming:true,outgoing:true,draft:true,preview:true}});
  rejectWrite=true;
  await send('click','早上好');
  assert.equal(box.innerText,'早上好');
  assert.equal(panels.at(-1).field.value,'Hi');
  acceptPaste=true;
  await send('keydown','早上好');
  assert.equal(box.innerText,'Hi');
  assert.match(panels.at(-1).textContent,/英文已填入/);
  change=true;
  await send('keydown','你好');
  assert.deepEqual(sent,['Hi','Hi']);
  assert.equal(box.innerText,'你好');
});

test('Fix08 five English bubbles without direction metadata respect display permissions',async()=>{
  const events={},requests=[],rendered=[],badges=[];
  let marks=false;
  const rows=Array.from({length:5},(_,index)=>{
    const body={innerText:'Hello '+index,isConnected:true,getClientRects:()=>[{}],
      getBoundingClientRect:()=>({top:10,bottom:40}),
      after:el=>{el.isConnected=true;rendered.push(el.textContent);}};
    return {matches:()=>false,closest:()=>null,querySelector:q=>{
      if(q.includes('msg-check'))return marks&&index===0?{}:null;
      return q.includes('selectable-text')?body:null;
    }};
  });
  const document={addEventListener(){},body:{append:el=>badges.push(el)},
    querySelectorAll:q=>q.includes('data-pre-plain-text')?rows:[],
    querySelector:q=>q.includes('contenteditable')?{}:null,
    createElement:()=>({dataset:{},style:{},remove(){}})};
  const ipcRenderer={on:(key,fn)=>events[key]=fn,invoke:async(_,req)=>{
    if(req.action==='state')return {};
    requests.push(req);
    return {text:'你好'};
  }};
  vm.runInNewContext(source,{document,process:{isMainFrame:true},location:{origin:'https://web.whatsapp.com'},
    require:()=>({ipcRenderer}),window:{addEventListener(){}},innerHeight:600,setInterval(){}});
  async function rules(revision,incoming,outgoing){
    events['qy55:state']({}, {active:true,shown:true,engine:'deepl',revision,generation:1,rules:{incoming,outgoing}});
    await new Promise(setImmediate);
  }
  await rules(1,true,true);
  assert.equal(requests.length,5);
  assert.equal(rendered.length,5);
  assert.match(badges.at(-1).textContent,/英文 5 · 已译 5/);
  await rules(2,false,true);
  await rules(3,true,false);
  await rules(4,false,false);
  assert.equal(requests.length,5);
  marks=true;
  await rules(5,false,true);
  assert.equal(requests.length,6);
  assert.equal(requests.at(-1).direction,'outgoing');
  await rules(6,true,false);
  assert.equal(requests.length,6);
});
