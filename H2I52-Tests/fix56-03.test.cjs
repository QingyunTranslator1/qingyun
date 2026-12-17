'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
test('six-character cloud registration and same-email resend',async()=>{
  const mail='sample@example.org',calls=[];
  const api=require('../H2I52-Auth/firebase-auth.cjs').createFirebaseAuth({
    apiKey:'AIza'+'x'.repeat(30),fetchImpl:async(url,opts)=>{
      calls.push(JSON.parse(opts.body));
      return {ok:true,json:async()=>({idToken:'test-only'})};
    }
  });
  await assert.rejects(api.register(mail,'12345'));
  await api.register(mail,'123456');
  await api.resendFor(mail,'');
  await assert.rejects(api.resendFor('other@example.org',''));
  assert.equal(calls.length,3);
  assert.deepEqual(calls[2],{requestType:'VERIFY_EMAIL',idToken:'test-only'});
});
test('local transcription uses loopback and passes only text to translator',async t=>{
  const {recognize}=require('../H2I53/core/voice.cjs');
  const fetchMock=t.mock.method(globalThis,'fetch',async url=>{
    assert.match(url,/^http:\/\/127\.0\.0\.1:/);
    return {ok:true,json:async()=>({text:'Hello'})};
  });
  const req={audio:new Uint8Array(48)};
  await recognize(req,()=>false);
  assert.equal(fetchMock.mock.callCount(),0);
  const out=await recognize(req,()=>true,async r=>{
    assert.equal(r.audio,undefined);
    assert.equal(r.text,'Hello');
    return {text:'你好'};
  });
  assert.equal(out.text,'Hello\n你好');
});
test('Fix04 voice launcher opens before any playback and allows a file fallback',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../H2I53/ui/voice.ts'),'utf8');
 const elements=[];
 const document={createElement:()=>({style:{},append(...items){this.children=items}}),
   body:{append:item=>elements.push(item)},addEventListener(){},querySelectorAll:()=>[]};
 vm.runInNewContext(require('node:module').stripTypeScriptTypes(source)+'\nconnectVoice(async()=>({}));',{document});
 assert.equal(elements[0].textContent,'语音翻译');
 elements[0].onclick({isTrusted:true});
 assert.equal(elements[1].children[1].textContent,'选择已保存的语音');
});
