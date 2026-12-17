'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createDeepLKeyStore } = require('./deepl-credentials.cjs');
const deep = require('./deepl-translator.cjs');
const google = require('./google-translator.cjs');
const policy = require('./send-policy.cjs');
const {createQuotaService} = require('./translation-quota.cjs');
const digest = (...fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex');
const validId = s => typeof s === 'string' && s.length > 0 && s.length <= 256;
const fail = message => { throw new Error(message); };

// Only opaque identifiers and OS-encrypted values reach disk. A reservation
// survives a crash or an ambiguous response and prevents automatic re-billing.
function createJournal(directory, storage) {
  function file(id) {
    if (!/^[a-f0-9]{64}$/.test(id)) fail('无效缓存');
    return path.join(directory, id.slice(0,2), id.slice(2));
  }
  function read(id) {
    const name = file(id);
    if (!fs.existsSync(name)) return null;
    if (!storage.isEncryptionAvailable() || fs.statSync(name).size > 128000) fail('缓存不可读');
    const row = JSON.parse(storage.decryptString(fs.readFileSync(name)));
    if (row.id !== id || typeof row.value !== 'string') fail('缓存异常');
    return row.value;
  }
  function write(id,value) {
    if (!storage.isEncryptionAvailable()) fail('本机加密不可用');
    const name = file(id);
    fs.mkdirSync(path.dirname(name),{recursive:true,mode:0o700});
    const tmp = path.join(path.dirname(name), randomUUID()+'.tmp');
    try {
      fs.writeFileSync(tmp,storage.encryptString(JSON.stringify({id,value})),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,name);
    } finally { fs.rmSync(tmp,{force:true}); }
  }
  return {read,write};
}

function createService({directory,storage,platform=process.platform,fetcher=globalThis.fetch,locked,changed}) {
  const cloud=globalThis.qy56Cloud;
  const journal = createJournal(path.join(directory,'records'),storage);
  let keys, profile, engine = cloud?'deepl':'off', generation = 0, setup = 0;
  const pending = new Map();
  const quota = createQuotaService({getDeepL:()=>engine==='deepl'?profile:null,hasGoogle:()=>engine==='google',fetcher});
  function keyStore() {
    return keys ??= createDeepLKeyStore({directory,safeStorage:storage,platform});
  }
  function status() { return {engine,generation,...(cloud?{shared:true}:{})}; }
  function switchTo(next,value) {
    generation++;
    engine=next;
    profile=value;
    quota.invalidate();
    changed();
    return status();
  }
  async function settings(req) {
    if (locked()) fail('已退出');
    if (req?.action==='status') return status();
    if (req?.action==='quota') {
      if (engine!=='deepl') return status();
      const at=generation;
      const data=cloud?await cloud.quota():await quota.read('deepl',true);
      if (at!==generation || locked()) fail('设置已变更');
      return {...status(),remaining:data.remaining,used:data.used};
    }
    if (req?.action==='off') {
      setup++;
      switchTo('off',null);
      keyStore().clear();
      return status();
    }
    if (req?.action!=='enable'||req.consent!==true||!['deepl','google'].includes(req.engine)) fail('请先授权');
    const attempt=++setup;
    if (!storage.isEncryptionAvailable()) fail('本机加密不可用');
    if (req.engine==='google') {
      const config=google.validateConfig({key:req.key});
      keyStore().clear();
      return switchTo('google',config);
    }
    if(cloud){
      await cloud.quota();
      if(locked()||attempt!==setup)fail('操作已取消');
      return switchTo('deepl',null);
    }
    const key=deep.validateKey(req.key || keyStore().load()?.key);
    const {base}=await deep.testKey(key,fetcher);
    if (locked() || attempt!==setup) fail('操作已取消');
    const config={key,base};
    if (req.remember===true) keyStore().save(config);
    else keyStore().clear();
    return switchTo('deepl',config);
  }
  // One active visible-message job per view, up to two jobs including sends.
  async function translate(owner,req,current) {
    const {text,chat,id,direction,generation:at,retry}=req;
    const outgoing=direction==='draft';
    const live=()=>!locked() && current() && at===generation && engine!=='off';
    if (!live() || !validId(owner) || !validId(chat) || !validId(id) ||
        !['incoming','outgoing','draft'].includes(direction) ||
        typeof text!=='string'||!text.trim()||text.length>4000) fail('请求不可用');
    if (outgoing && policy.initialDecision(text,{sendEngine:engine})!=='translate-before-send') fail('无需翻译');
    if (!outgoing && !/[A-Za-z]/.test(text)) return {skip:true};
    const from=outgoing?'zh':'auto', to=outgoing?'en':'zh';
    const content=digest('signal',owner,engine,from,to,text);
    const row=digest('bubble',owner,chat,id,direction,content);
    const history=!outgoing&&owner.startsWith('wa/')?digest('wa-history-v1',owner,chat,id,direction,text):null;
    const saved=history&&journal.read(history);
    const cached=outgoing?null:saved||journal.read(row);
    let result=cached || journal.read(content);
    if (!result) {
      let task=pending.get(content);
      if (!task) {
        if (result==='' && retry!==true) return owner.startsWith('wa/')&&!outgoing
          ?{uncertain:true,protected:true}:{uncertain:true};
        if (pending.size>=2) return {busy:true};
        journal.write(content,'');
        task=(async()=>{
          const value=engine==='deepl'
            ?(cloud?await cloud.translate(text,from,to):await deep.translateDeepL(text,profile,from,to,fetcher))
            :await google.translateGoogle(text,profile,outgoing?'zh-CN':'auto',outgoing?'en':'zh-CN',fetcher);
          journal.write(content,value);
          return value;
        })();
        pending.set(content,task);
        const clear=()=>pending.delete(content);
        void task.then(clear,clear);
      }
      try { result=await task; } catch { return {uncertain:true}; }
    }
    if (!live()) fail('翻译已取消');
    if (outgoing && policy.translatedDecision(result,{blockChinese:true,sendPreviewOn:true})!=='preview') {
      return {blocked:true};
    }
    if(history&&!saved)journal.write(history,result);
    if (!outgoing && !cached) journal.write(row,result);
    return {text:result};
  }
  return {status,settings,translate};
}
module.exports={createService,createJournal};
