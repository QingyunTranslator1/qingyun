'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const {install}=require('../H2I53/core/verification.cjs');
const url='https://signalcaptchas.org/challenge/generate.html';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup() {
  const ipc=new EventEmitter();
  const f={current:1,opens:[],notice:[],logs:[],locked:false};
  f.handler=install({ipc,active:id=>f.current===id,live:()=>!f.locked,
    notice:x=>f.notice.push(x),record:x=>f.logs.push(x),
    open:async x=>{f.opens.push(x);if(f.fail)throw Error('offline');}});
  f.views=[1,2,3,4].map(id=>{
    const view=Object.assign(new EventEmitter(),{id,mainFrame:{},responses:[],
      isDestroyed:()=>false,getURL:()=>'file:///signal/background.html',
      setWindowOpenHandler:fn=>{view.popup=fn;},
      send:(channel,obj)=>{assert.equal(channel,'challenge:response');view.responses.push(obj);},
      request:(seq=0,senderFrame=view.mainFrame)=>ipc.emit('challenge:request',{sender:view,senderFrame},{seq}),
      click:(target=url)=>{
        let cancelled=false;
        view.emit('will-navigate',{preventDefault(){cancelled=true;}},target);
        assert.equal(cancelled,true);
      }});
    f.handler.attach(id,view);
    return view;
  });
  return f;
}
test('official navigation stays outside the view, reply belongs only to origin after switching',()=>{
  const f=setup(),[a,b]=f.views;
  for(const v of f.views)v.request();
  a.click();f.current=2;b.click();
  assert.deepEqual(f.opens,[url]);
  assert.equal(f.notice.length,1);
  f.handler.handleCaptcha('example');
  f.handler.handleCaptcha('repeat');
  assert.deepEqual(f.views.map(v=>v.responses.length),[1,0,0,0]);
  assert.equal(a.responses[0].seq,0);
  assert.ok(!JSON.stringify(f.logs).includes('example'));
  assert.equal(b.popup({url}).action,'deny');
  f.handler.handleCaptcha('example');
  assert.equal(b.responses.length,0);
  f.handler.handleCaptcha('next');
  assert.equal(b.responses.length,1);
});
test('cancelled navigation does not invalidate the original request',()=>{
  const f=setup(),[a]=f.views;
  a.request();
  a.emit('did-start-navigation',{},url,false,true);
  let stopped=false;
  a.emit('will-navigate',{url,preventDefault(){stopped=true;}});
  assert.ok(stopped);
  assert.deepEqual(f.opens,[url]);
  a.emit('did-navigate');
  f.handler.handleCaptcha('obsolete');
  assert.equal(a.responses.length,0);
});
test('failed browser dispatch is contained and allows a new click',async()=>{
  const f=setup(),[a]=f.views;
  f.fail=true;a.request();a.click();await tick();
  assert.ok(f.logs.includes('browser-failed'));
  f.fail=false;a.click();await tick();
  f.handler.handleCaptcha('result');
  assert.equal(a.responses.length,1);
});
test('subframes, inactive accounts, missing requests and unsafe schemes never launch verification',()=>{
  const f=setup(),[a,b]=f.views;
  a.request(0,{});a.click();b.request();b.click();
  a.click('file:///local');a.click('javascript:void(0)');
  a.click(url+'?bad');
  assert.equal(f.opens.length,0);
});
for(const mode of ['destroyed','reloaded','locked','crashed'])test('ignore stale return after '+mode,()=>{
  const f=setup(),[a,b]=f.views;
  a.request();a.click();
  if(mode==='destroyed')a.emit('destroyed');
  if(mode==='reloaded')a.mainFrame={};
  if(mode==='locked')f.locked=true;
  if(mode==='crashed')a.emit('render-process-gone',{}, {reason:'crashed',exitCode:2});
  f.current=2;b.request();b.click();
  f.handler.handleCaptcha('old');
  assert.equal(a.responses.length+b.responses.length,0);
});
// Run the production hook with simulated React refs and Signal editor. Only
// replace JSX rendering, never the send, cancel, or draft validation logic.
const source=fs.readFileSync(path.join(__dirname,'../H2I53/ui/qy53.dom.tsx'),'utf8');
function composer(raw=source) {
  const ui=raw.replaceAll('\r\n','\n');
  const code=(ui.slice(ui.indexOf('type State ='),ui.indexOf('// Queue visible'))+
    ui.slice(ui.indexOf('type Draft='))).replaceAll('export ','')
    .replace(/  const status=.*?;\n/,'  const status=note;\n');
  const f={text:'你好',version:0,now:1000,chat:'one',sent:[],requests:0,answer:{text:'Hi'}};
  let index,slots=[],deps=[],cleanup;
  const context={
    Date:{now:()=>f.now},useSyncExternalStore:(_,get)=>get(),
    useRef:value=>slots[index++]??={current:value},
    useState:value=>{const n=index++;if(!(n in slots))slots[n]=value;return [slots[n],x=>{slots[n]=x;}];},
    useLayoutEffect:(fn,next)=>{
      if(next.some((x,i)=>x!==deps[i])){cleanup?.();cleanup=fn();deps=next;}
    }
  };
  vm.runInNewContext(stripTypeScriptTypes(code),context);
  const api={focus(){},qyDraft:()=>({text:f.text,version:f.version,plain:true}),
    setContents:text=>{f.version++;f.text=text;f.hook.changed(text);},
    submit:()=>{const v=f.hook.guard(f.text,false);if(v)f.sent.push(v);}};
  context.qy53Connect(async r=>{
    if(r.action==='confirm')return {ok:true};
    f.requests++;return f.answer;
  });
  f.render=()=>{index=0;f.hook=context.useQy53Send(f.chat,'',{current:api});};
  f.switchAccount=(revision,rules)=>{context.qy53State({revision,rules,active:true,generation:1,engine:'deepl'});f.render();};
  f.switchAccount(1);
  f.send=api.submit;f.edit=api.setContents;
  return f;
}
test('first submit writes editable English, second submits once through native path',async()=>{
  const f=composer();f.send();f.send();await tick();
  assert.equal(f.requests,1);assert.equal(f.text,'Hi');assert.deepEqual(f.sent,[]);
  f.send();await tick();assert.deepEqual(f.sent,[]);
  f.now+=500;f.edit('Hello!');f.render();f.send();f.send();await tick();
  assert.deepEqual(f.sent,['Hello!']);
});
test('escape restores Chinese even after English edits; ordinary English passes through',async()=>{
  const f=composer();f.send();await tick();f.edit('Hello');
  assert.equal(f.hook.restore(),true);assert.equal(f.text,'你好');
  f.edit('Hello');f.send();assert.deepEqual(f.sent,['Hello']);
});
test('late translation never replaces a changed draft, new chat or account',async()=>{
  for(const change of [f=>f.edit('改动'),f=>{f.chat='two';f.render();},f=>f.switchAccount(2),f=>f.hook.restore()]){
    const f=composer();f.send();change(f);const expected=f.text;await tick();
    assert.equal(f.text,expected);assert.deepEqual(f.sent,[]);
  }
});
test('edits or account change during confirmation cancel submission',async()=>{
  for(const change of [f=>f.edit('Different'),f=>f.switchAccount(2),f=>{f.chat='two';f.render();}]){
    const f=composer();f.send();await tick();f.now+=500;f.send();change(f);await tick();
    assert.deepEqual(f.sent,[]);
  }
});
test('translation failure and unsafe output keep source unsent',async()=>{
  for(const answer of [{uncertain:true},{blocked:true},{text:'中文'},{text:''}]){
    const f=composer();f.answer=answer;f.send();await tick();
    assert.equal(f.text,'你好');assert.deepEqual(f.sent,[]);
  }
});

test('editor harness accepts Windows CRLF and Unix LF checkouts',async()=>{
  for (const ending of ['\r\n','\n']) {
    const f=composer(source.replace(/\r?\n/g,ending));
    f.send();await tick();
    assert.equal(f.text,'Hi');
    assert.deepEqual(f.sent,[]);
  }
});
test('55 auto sends translated text once, bypasses English and cancels stale drafts',async()=>{
  const f=composer();
  f.switchAccount(2,{draft:true,preview:false});
  f.send();f.send();await tick();
  assert.deepEqual(f.sent,['Hi']);
  f.edit('Nice');f.send();
  assert.deepEqual(f.sent,['Hi','Nice']);
  assert.equal(f.requests,1);
  f.edit('你好');f.send();f.edit('再见');await tick();
  assert.deepEqual(f.sent,['Hi','Nice']);
  f.switchAccount(3,{draft:false});f.send();
  assert.equal(f.sent.at(-1),'再见');
});
