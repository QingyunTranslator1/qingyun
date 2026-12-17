'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../H2I53/core/web-preload.cjs'),'utf8');

test('WhatsApp history, draft and send safety',async()=>{
  const events={},sent=[],translated=[];
  let focused=false,change=false;
  const title={textContent:'Alice'};
  const box={innerText:'你好',contains:()=>true,querySelector:()=>null,focus(){}};
  const button={getAttribute:()=>null,contains:t=>t===button,click:()=>sent.push(box.innerText)};
  const rows=['incoming','outgoing'].map(direction=>{
    const body={innerText:'Hello',isConnected:true,getClientRects:()=>[{}],
      getBoundingClientRect:()=>({top:10,bottom:40}),after:el=>translated.push([direction,el.textContent])};
    return {matches:()=>direction==='incoming',closest:()=>({dataset:{id:direction}}),
      querySelector:q=>q==='[data-qy55]'?null:body};
  });
  const document={
    hasFocus:()=>focused,hidden:false,addEventListener(){},body:{append(){}},
    querySelectorAll:q=>q.includes('message-in')?rows:[],
    querySelector:q=>q.includes('contenteditable')?box:q.includes('data-icon')?{closest:()=>button}:
      q==='#main header'?{querySelector:()=>title}:null,
    createElement:()=>({dataset:{},style:{},remove(){}}),
    createRange:()=>({selectNodeContents(){}}),
    execCommand:(_cmd,_show,text)=>{box.innerText=text;return true;}
  };
  const ipcRenderer={on:(key,fn)=>events[key]=fn,invoke:async(_,req)=>{
    if(req.action==='state')return {active:true,shown:true,engine:'off',revision:0,rules:{}};
    if(req.action==='confirm')return {ok:true};
    if(change)title.textContent='Bob';
    return {text:req.direction==='draft'?'Hi':'你好'};
  }};
  vm.runInNewContext(source,{document,process:{isMainFrame:true},location:{origin:'https://web.whatsapp.com'},
    require:()=>({ipcRenderer}),window:{addEventListener:(key,fn)=>events[key]=fn},
    innerHeight:500,setInterval(){},setTimeout(){},requestAnimationFrame:fn=>fn(),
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
  assert.equal(await send('keydown','Hello'),false);
  assert.equal(await send('keydown','你好'),true);
  assert.equal(await send('click','你好'),true);
  change=true;
  await send('keydown','你好');
  assert.deepEqual(sent,['Hi','Hi']);
  assert.equal(box.innerText,'你好');
});
