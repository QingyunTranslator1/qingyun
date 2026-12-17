/* Unified, privacy-preserving provider quota adapters.
 * Only official metering APIs can provide an actual remaining-character count.
 * No messages, login credentials, cookies, or quota responses are persisted.
 */
'use strict';
const crypto = require('node:crypto');
const {validateKey,validBase} = require('./deepl-translator.cjs');

const PROVIDERS=Object.freeze(['deepl','google','local']);
const TTL_MS=180_000;
const MIN_REFRESH_MS=15_000;
function validProvider(name){return PROVIDERS.includes(name);}
function asAmount(x){return Number.isSafeInteger(x)&&x>=0?x:null;}
function fingerprint(profile){return crypto.createHash('sha256').update(profile.base+'\0'+profile.key).digest('hex');}
function info(provider,status,message){return {provider,status,remaining:null,used:null,limit:null,unit:'characters',checkedAt:null,message};}
function normalizeDeepLUsage(data,now=Date.now()){
  const used=asAmount(data?.character_count),limit=asAmount(data?.character_limit);
  if(used===null)throw new Error('DeepL 用量响应缺少有效的已用字符数');
  if(limit===null||limit===0){
    return {provider:'deepl',status:'unmetered',used,limit:null,remaining:null,unit:'characters',checkedAt:now,
      message:'DeepL 返回了已用字符数，但没有可计算的额度上限。'};
  }
  return {provider:'deepl',status:'metered',used,limit,remaining:Math.max(0,limit-used),unit:'characters',checkedAt:now,
    message:'DeepL 官方用量 · 当前计费周期；上限可能包含费用控制设置。'};
}
async function readDeepLUsage(profile,fetcher=fetch,now=Date.now()){
  const key=validateKey(profile?.key),base=validBase(profile?.base);
  let response;
  try{
    response=await fetcher(base+'/v2/usage',{
      method:'GET',headers:{Authorization:'DeepL-Auth-Key '+key},
      signal:AbortSignal.timeout(10000),redirect:'error'
    });
  }catch(_){throw new Error('无法连接 DeepL 用量接口，请检查网络');}
  if(!response?.ok){
    const code=Number(response?.status)||0;
    if(code===401||code===403)throw new Error('DeepL 授权验证失败（HTTP '+code+'）');
    if(code===429)throw new Error('DeepL 用量查询太频繁，请稍后重试');
    throw new Error('DeepL 用量查询失败（HTTP '+code+'）');
  }
  let json;
  try{json=await response.json();}catch(_){throw new Error('DeepL 用量数据格式无效');}
  return normalizeDeepLUsage(json,now);
}
function createQuotaService({getDeepL,hasGoogle,fetcher=fetch,clock=()=>Date.now()}={}){
  if(typeof getDeepL!=='function'||typeof hasGoogle!=='function')throw new Error('缺少安全的额度适配器');
  let cached=null,cacheKey=null,askedAt=0,pending=null;
  function invalidate(){cached=null;cacheKey=null;askedAt=0;pending=null;}
  async function read(provider='deepl',force=false){
    if(!validProvider(provider)||typeof force!=='boolean')throw new Error('不支持的额度服务商');
    if(provider==='local')return info('local','local','本地翻译不调用云端翻译服务，云端字符额度不适用。');
    if(provider==='google')return info('google',hasGoogle()?'unsupported':'not-configured',
      hasGoogle()?'Google Cloud Translation 没有可直接通过此 API Key 查询的统一剩余字符数；请查看 Cloud Console 项目配额。':'尚未配置 Google Cloud API Key。');
    let profile;
    try{profile=getDeepL();}catch(_){return info('deepl','error','读取 DeepL 本机加密配置失败');}
    if(!profile)return info('deepl','not-configured','尚未配置 DeepL API Key；无法查询用量。');
    let key;
    try{key=fingerprint({key:validateKey(profile.key),base:validBase(profile.base)});}
    catch(_){return info('deepl','error','DeepL 本机配置格式无效');}
    const now=clock();
    if(cacheKey===key&&pending)return pending;
    if(cacheKey===key&&cached && (now-askedAt<(force?MIN_REFRESH_MS:TTL_MS)))return {...cached};
    cacheKey=key;askedAt=now;
    const task=(async()=>{
      try{return await readDeepLUsage(profile,fetcher,clock());}
      catch(e){return info('deepl','error',e instanceof Error?e.message:'DeepL 用量读取失败');}
    })();
    pending=task;
    try{
      const result=await task;
      if(cacheKey===key)cached=result;
      return {...result};
    }finally{if(pending===task)pending=null;}
  }
  return Object.freeze({read,invalidate});
}
module.exports={PROVIDERS,TTL_MS,MIN_REFRESH_MS,validProvider,normalizeDeepLUsage,readDeepLUsage,createQuotaService};
