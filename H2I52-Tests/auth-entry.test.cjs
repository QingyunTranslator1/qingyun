'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {finishLogin}=require('../H2I52-Auth/handoff.cjs');
const authDir=path.resolve(__dirname,'../H2I52-Auth');
const read=name=>fs.readFileSync(path.join(authDir,name),'utf8');

function runBootstrap(t,{mode='local',cancel=false,smoke=false}={}) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'qy52-bootstrap-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const paths={appData:root,temp:root};
  const events=[];
  const app={
    getPath:key=>paths[key],setPath:(key,value)=>{paths[key]=value;},
    setAppLogsPath:dir=>paths.logs=dir,setName(){},requestSingleInstanceLock:()=>true,
    exit:code=>events.push('exit'+code)
  };
  const env=smoke?{GITHUB_ACTIONS:'true',QINGYUN_H2I49_SMOKE:'1'}:{};
  const mockRequire=key=>{
    switch(key) {
      case 'electron':return {app,BrowserWindow:{},dialog:{showErrorBox:()=>events.push('error')}};
      case './identity.cjs':return {loadMode:()=>({mode:'local'})};
      case 'node:child_process':return {spawnSync:(_exe,_args,options)=>{
        events.push('login');
        if(!cancel)finishLogin(path.join(root,'QingyunEmployees'),options.env.QY52_LOGIN_NONCE,
          {key:'b'.repeat(64),mode,label:'employee'});
        return {status:0};
      }};
      case './active.cjs':return {install:session=>events.push(session.summary().label)};
      case '../../bundles/main.js':
        assert.equal(paths.userData,paths.sessionData);
        assert.equal(paths.userData,path.join(paths.appData,'QingyunSignalPilot','pilot-primary'));
        assert.notEqual(paths.appData,root);
        events.push('signal');
        return {};
      default:return key.startsWith('./')?require(path.join(authDir,key)):require(key);
    }
  };
  vm.runInNewContext(read('bootstrap.cjs'),{require:mockRequire,process:{env},__dirname:authDir});
  return {events,paths,root};
}
test('Signal is loaded only after the employee root is bound',t=>{
  const result=runBootstrap(t);
  assert.deepEqual(result.events,['login','employee','signal']);
  assert.ok(result.paths.appData.startsWith(path.join(result.root,'QingyunEmployees','employees-v1')));
});
test('cancel and mode mismatch never enter the Signal bundle',t=>{
  assert.deepEqual(runBootstrap(t,{cancel:true}).events,['login','exit0']);
  assert.deepEqual(runBootstrap(t,{mode:'firebase'}).events,['login','error','exit1']);
});
test('CI smoke has a fresh disposable workspace and cannot select a saved employee',t=>{
  const {events,paths,root}=runBootstrap(t,{smoke:true});
  assert.deepEqual(events,['CI','signal']);
  assert.ok(paths.appData.startsWith(path.join(root,'qy52-isolated-')));
  assert.ok(!fs.existsSync(path.join(root,'QingyunEmployees')));
});
for (const mode of ['firebase','local']) {
  test('login form mode, error handling and password clearing '+mode,async()=>{
    const nodes=new Map([...read('auth.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{value:''}]));
    const element=id=>nodes.get(id);
    const calls=[];
    const employee={mode:async()=>mode,submit:async(action,name)=>{
      calls.push([action,name]);return {ok:false,message:'拒绝'};
    }};
    vm.runInNewContext(read('login.js'),{window:{employee},document:{getElementById:element}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(element('toggle').hidden,mode==='firebase');
    if(mode==='local')element('toggle').onclick();
    element('password').value='test-only-blank';
    element('name').value='demo@example.com';
    await element('form').onsubmit({preventDefault(){}});
    assert.deepEqual(calls,[[mode==='local'?'register':'login','demo@example.com']]);
    assert.equal(element('password').value,'');
    assert.equal(element('message').textContent,'拒绝');
    assert.equal(element('submit').disabled,false);
  });
}
test('cloud signup switches to verification and returns to login without keeping password',async()=>{
  const nodes=new Map([...read('auth.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{value:''}]));
  const el=id=>nodes.get(id),calls=[];
  const employee={mode:async()=>'firebase',submit:async(cmd,email,pw)=>{
    calls.push([cmd,email,pw]);
    return cmd==='register'?{ok:false,registered:true,mailSent:true}:{ok:false,message:'已重发'};
  }};
  vm.runInNewContext(read('login.js'),{window:{employee},document:{getElementById:el}});
  await new Promise(setImmediate);
  el('name').value='saved@example.org';
  el('signup').onclick();
  assert.equal(el('name').value,'');
  assert.equal(calls.length,0);
  assert.equal(el('title').textContent,'注册青云账号');
  assert.equal(el('choices').hidden,true);
  el('name').value='sample@example.org';
  el('username').value='Demo';
  el('password').value='123456';
  await el('form').onsubmit({preventDefault(){}});
  assert.equal(el('form').hidden,true);
  assert.equal(el('verification').hidden,false);
  assert.equal(el('password').value,'');
  await el('verifyAgain').onclick();
  assert.deepEqual(calls[1],['resend','sample@example.org','']);
  assert.equal(el('verifyStatus').textContent,'已重发');
  el('verifiedLogin').onclick();
  assert.equal(el('form').hidden,false);
  assert.equal(el('verification').hidden,true);
  assert.equal(el('name').value,'sample@example.org');
});
