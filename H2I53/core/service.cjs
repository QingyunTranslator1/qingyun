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

function createService({directory,storage,platform=process.platform,fetcher=globalThis.fetch,locked,accounts=()=>[],legacyLookup=()=>null,changed}) {
  const cloud=globalThis.qy56Cloud;
  const journal = createJournal(path.join(directory,'records'),storage);
  let keys, profile, engine = cloud?'deepl':'off', generation = 0, setup = 0;
  const pending = new Map();
  // A previous empty reservation is not a translation. Allow a fresh WA
  // request but never issue a paid request on every DOM scan after a failure.
  const failedWA=new Map();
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
    if (!outgoing && !req.voice && !/[A-Za-z]/.test(text)) return {skip:true};
    const from=outgoing?'zh':'auto', to=outgoing?'en':'zh';
    const legacyKey=scope=>digest('signal',scope,engine,from,to,text);
    const content=legacyKey(owner);
    // appData is bound to one employee. Only exact cloud WA text in the same language direction can be reused.
    const webDraft=outgoing&&owner.startsWith('wa/');
    const shared=cloud&&engine==='deepl'&&owner.startsWith('wa/');
    const key=shared?digest('wa-cloud-v1',engine,from,to,text):content;
    const row=digest('bubble',owner,chat,id,direction,content);
    const history=!outgoing&&owner.startsWith('wa/')?digest('wa-history-v1',owner,chat,id,direction,text):null;
    const saved=history&&journal.read(history);
    const cached=outgoing?null:saved||journal.read(row);
    let result=cached || journal.read(content);
    if(shared&&!result){
      const common=journal.read(key);
      if(common!==null)result=common;
      if(!result)for(const account of accounts()){
        if(account.platformId!=='whatsapp'||owner==='wa/'+account.id)continue;
        const previous=journal.read(legacyKey('wa/'+account.id));
        if(previous){result=previous;break}
        if(previous==='')result='';
      }
    }
    if(shared&&!outgoing&&!result)result=legacyLookup(text)||result;
    if (!result) {
      let task=pending.get(key);
      if (!task) {
        if(result===''&&retry!==true&&!webDraft){
          if(!history)return {uncertain:true};
          const previous=failedWA.get(key);
          if(previous)return previous;
        }
        if (pending.size>=2) return {busy:true};
        journal.write(key,'');
        task=(async()=>{
          let value;
          if(engine==='deepl'&&cloud){
            try{value=await cloud.translate(text,from,to)}
            catch(error){
              if(webDraft&&retry===true&&error?.code==='ALREADY_PAID_CONTENT'&&live()){
                // Only after the user explicitly resubmits the same failed draft.
                value=await cloud.translate(text,'auto','en');
              }else{
                // The shared gateway has no result store. For English messages only,
                // request a metered EN -> ZH translation after a definitive duplicate.
                // Never retry timeouts, quota refusals or uncertain provider responses.
                if(error?.code!=='ALREADY_PAID_CONTENT'||!live()||(!shared&&!req.voice)||
                   outgoing||!/[a-z]/i.test(text)||/[\p{Script=Han}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Myanmar}]/u.test(text))throw error;
                value=await cloud.translate(text,'en','zh');
              }
            }
          }else if(engine==='deepl')value=await deep.translateDeepL(text,profile,from,to,fetcher);
          else value=await google.translateGoogle(text,profile,outgoing?'zh-CN':'auto',outgoing?'en':'zh-CN',fetcher);
          if(typeof value!=='string'||!value.trim())throw Error('empty translation');
          journal.write(key,value);
          return value;
        })();
        pending.set(key,task);
        const clear=()=>pending.delete(key);
        void task.then(clear,clear);
      }
      try { result=await task; } catch (err) {
        if(history||webDraft){
          const messages=new Map([
            ['ALREADY_PAID_CONTENT',webDraft?'网关未返回旧译文，再次发送可重新翻译，可能计费':'网关未返回历史译文'],
            ['DEEPL_OUTCOME_UNKNOWN','DeepL 响应超时或不完整，请稍后重试，可能计费'],
            ['METERING_UNCERTAIN','额度尚未确认，请稍后再试'],
            ['DEEPL_REJECTED','DeepL 拒绝了请求，请核对额度或稍后再试'],
            ['SERVICE_UNAVAILABLE','云端翻译暂不可用'],
            ['QUOTA_STORAGE_ERROR','共享额度服务暂不可用'],
            ['PLATFORM_PAUSED_OR_LIMIT','共享额度不足或已暂停'],
            ['UNAUTHORIZED','登录已过期，请重新登录'],
            ['DUPLICATE_REQUEST','云端拦截了重复请求'],
            ['USER_DISABLED','云端账号已停用']
          ]);
          const failed={uncertain:true,reason:messages.get(err?.code)||'翻译服务未返回结果'};
          if(webDraft&&err?.code==='ALREADY_PAID_CONTENT')failed.duplicate=true;
          if(history)failedWA.set(key,failed);
          return failed;
        }
        return {uncertain:true};
      }
    }
    if (!live()) fail('翻译已取消');
    if(webDraft){
      if(result.length>16000||policy.hasChinese(result))return {blocked:true};
    }else if (outgoing && policy.translatedDecision(result,{blockChinese:true,sendPreviewOn:true})!=='preview') {
      return {blocked:true};
    }
    if(history)failedWA.delete(key);
    if(shared&&result&&journal.read(key)!==result)journal.write(key,result);
    if(history&&!saved)journal.write(history,result);
    if (!outgoing && !cached) journal.write(row,result);
    return {text:result};
  }
  return {status,settings,translate};
}
module.exports={createService,createJournal};
