'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {createService}=require('../H2I53/core/service.cjs');
const {createCloudGatewayClient}=require('../H2I52-Auth/cloud-gateway-client.cjs');
const {legacyReader}=require('../H2I53/core/legacy-wa.cjs');
const hash=s=>createHash('sha256').update(s).digest('hex');
const storage={isEncryptionAvailable:()=>true,encryptString:x=>Buffer.from(x),decryptString:x=>x.toString()};
function temp(t){
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'qy06-'));
  t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
  return d;
}
function gateway(t,respond){
  globalThis.qy56Cloud=createCloudGatewayClient({url:'https://stub.test.workers.dev',getAccessToken:async()=>'fake',
    fetchImpl:async(url,init)=>respond(JSON.parse(init.body))});
  t.after(()=>delete globalThis.qy56Cloud);
}
const row={id:'test',chat:'chat',text:'Hello',generation:0,direction:'incoming'};
test('Fix06 auto duplicate: explicit English request, encrypted restart and sibling reuse',async t=>{
  const requests=[],directory=temp(t);
  gateway(t,data=>{
    requests.push(data);
    return data.source==='auto'?Response.json({ok:false,code:'ALREADY_PAID_CONTENT'},{status:409}):
      Response.json({ok:true,text:'你好'});
  });
  const start=()=>createService({directory,storage,locked:()=>false});
  const s=start();
  const results=await Promise.all(['wa/first','wa/second'].map(id=>s.translate(id,row,()=>true)));
  assert.deepEqual(results,[{text:'你好'},{text:'你好'}]);
  assert.deepEqual(await start().translate('wa/second',{...row,direction:'outgoing'},()=>true),{text:'你好'});
  assert.deepEqual(requests.map(r=>[r.source,r.target,r.text,r.cacheEpoch]),[['auto','zh','Hello',2],['en','zh','Hello',2]]);
  assert.notEqual(requests[0].requestId,requests[1].requestId);
});
test('Fix06 only a duplicate content reply can request paid English recovery',async t=>{
  let count=0;
  gateway(t,()=>{count++;return Response.json({ok:false,code:'METERING_UNCERTAIN'},{status:503})});
  const s=createService({directory:temp(t),storage,locked:()=>false});
  assert.ok((await s.translate('wa/two',row,()=>true)).uncertain);
  assert.equal(count,1);
});
test('Fix06 read-only 0.8.9 legacy lookup requires matching Firebase identity',t=>{
  const base=temp(t),scope=hash('demo-project\0sampleuid');
  const legacy=path.join(base,'SafeTranslate Pilot');
  const key=hash(JSON.stringify(['AUTO','ZH','Hello']));
  const lookup=who=>legacyReader(path.join(base,'QingyunEmployees','employees-v1','firebase',who),storage);
  function write(dir){
    const folder=path.join(dir,'safetranslate-content-reuse-v2');
    fs.mkdirSync(folder,{recursive:true});
    const p=path.join(folder,'content-'+key.slice(0,2)+'.jsonl');
    fs.writeFileSync(p,JSON.stringify({v:1,e:Buffer.from(JSON.stringify({v:1,key,translation:'你好'})).toString('base64')})+'\npartial');
    return p;
  }
  const file=write(legacy);
  assert.equal(lookup(scope)('Hello'),null);
  fs.writeFileSync(path.join(legacy,'qingyun-cloud-legacy-owner-v1.enc'),JSON.stringify({
    v:1,encrypted:Buffer.from(JSON.stringify({v:1,projectId:'demo-project',uid:'sampleuid'})).toString('base64')}));
  assert.equal(lookup(scope)('Hello'),'你好');
  assert.equal(lookup('3'.repeat(64))('Hello'),null);
  assert.ok(fs.readFileSync(file,'utf8').endsWith('partial'));
  write(path.join(legacy,'qingyun-cloud-users','4'.repeat(64)));
  assert.equal(lookup('4'.repeat(64))('Hello'),'你好');
});
test('Fix06 bundled CLI takes priority over HTTP and sends only transcript for translation',async t=>{
  const engine=require('../H2I53/core/voice-engine.cjs');
  t.mock.method(engine,'status',()=>({ready:true}));
  t.mock.method(engine,'transcribeWav',async wav=>{assert.ok(Buffer.isBuffer(wav));return {transcript:'Hello'}});
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected audio upload')});
  const r=await require('../H2I53/core/voice.cjs').recognize({id:'voice1',audio:new Uint8Array(100)},()=>true,async req=>{
    assert.equal(req.text,'Hello');assert.equal(req.audio,undefined);
    return {text:'你好'};
  });
  assert.equal(r.text,'Hello\n你好');
  assert.equal(mock.mock.callCount(),0);
});
