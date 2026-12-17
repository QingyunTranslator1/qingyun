'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {preferences}=require('../H2I53/core/preferences.cjs');
const {allowed}=require('../H2I53/core/whatsapp.cjs');
test('55 settings inherit, override, persist and reset without affecting sibling accounts',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qy55-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const open=()=>preferences(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()});
  const p=open(),defaults={incoming:true,outgoing:true,draft:true,preview:false};
  assert.deepEqual(p.read('signal','a'),defaults);
  p.update('all',{...defaults,preview:true});
  p.update('whatsapp',{...defaults,draft:false});
  p.update('whatsapp/a',{...defaults,outgoing:false});
  const q=open();
  assert.equal(q.read('signal','a').preview,true);
  assert.equal(q.read('whatsapp','a').outgoing,false);
  assert.equal(q.read('whatsapp','b').draft,false);
  q.update('whatsapp/a',null);
  assert.deepEqual(q.read('whatsapp','a'),q.read('whatsapp','b'));
  assert.throws(()=>q.update('all',{draft:'yes'}));
});
test('55 WhatsApp only accepts the expected origin',()=>{
  assert.ok(allowed('https://web.whatsapp.com/'));
  for(const url of ['https://web.whatsapp.com.invalid/','http://web.whatsapp.com/','file:///','about:blank'])
    assert.equal(allowed(url),false);
});
