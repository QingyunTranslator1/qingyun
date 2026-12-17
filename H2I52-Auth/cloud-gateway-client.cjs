/* Qingyun shared-DeepL gateway client (single shared pool). Only Electron main may hold Firebase tokens.
 * The packaged app never contains the administrator's DeepL API key.
 * An HTTP timeout is ambiguous: NEVER automatically retry paid translations.
 */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const MAX_TEXT=4000;
function isWorkerUrl(raw){
  if(typeof raw!=='string'||raw.length>300)return false;
  let url;try{url=new URL(raw);}catch(_){return false;}
  return url.protocol==='https:'&&/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(url.hostname)&&
    !url.username&&!url.password&&!url.port&&url.pathname==='/'&&!url.search&&!url.hash;
}
function readGatewayConfig(root){
  const file=path.join(root,'gateway-config.json');
  if(!fs.existsSync(file))return Object.freeze({enabled:false});
  let json;try{json=JSON.parse(fs.readFileSync(file,'utf8'));}catch(_){throw Error('网关配置 JSON 无效。');}
  if(json?.enabled!==true)return Object.freeze({enabled:false});
  if(!isWorkerUrl(json.url))throw Error('网关必须使用正式的 HTTPS *.workers.dev 地址。');
  return Object.freeze({enabled:true,url:new URL(json.url).origin});
}
function validateText(text){return typeof text==='string'&&!!text.trim()&&Array.from(text).length<=MAX_TEXT;}
function validUuid(id){return typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);}
const REMOTE_CODES={
  PLATFORM_PAUSED_OR_LIMIT:'青云共享字符池余额不足或管理员已暂停付费翻译。',
  DUPLICATE_REQUEST:'此翻译请求已经提交过。为防重复扣费，不会自动重试。',
  ALREADY_PAID_CONTENT:'这段文字此前已经在同一个青云账号下提交翻译。为避免第二次扣费，云端已拦截；若本机译文缓存丢失，请勿再次强制提交。',
  DEEPL_OUTCOME_UNKNOWN:'DeepL 响应不明确，字符额度暂时预留；为防重复扣费不会自动重试。',
  METERING_UNCERTAIN:'DeepL 结果或字符账本尚未确认，为防重复计费已暂停重试。',
  UNAUTHORIZED:'云端身份已失效，请重新登录青云翻译器。',USER_DISABLED:'此账号已被暂停使用。',
  GATEWAY_UNCONFIGURED:'共享翻译网关尚未完成部署。',QUOTA_STORAGE_ERROR:'云端额度数据库不可用，已停止付费翻译。',
  SERVICE_UNAVAILABLE:'云端翻译服务不可用，请稍后再试。',FORBIDDEN:'你没有管理员权限。'
};
function createCloudGatewayClient({url,getAccessToken,fetchImpl=fetch,timeoutMs=26000}){
  if(!isWorkerUrl(url)||typeof getAccessToken!=='function'||typeof fetchImpl!=='function')throw Error('共享网关配置无效');
  const base=new URL(url).origin;
  async function request(route,method='GET',body=null){
    const token=await getAccessToken();
    if(typeof token!=='string'||!token)throw Error('请先登录已验证邮箱的青云账号');
    let result,json;
    try{
      result=await fetchImpl(base+route,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(timeoutMs),redirect:'error'});
      json=await result.json();
    }catch(_){throw Error('网关连接失败或超时，若翻译已提交则可能已经计费；请勿反复重试。');}
    if(!json||typeof json!=='object')throw Error('共享网关响应不正确，无法继续。');
    if(!result.ok||json.ok!==true){
      const message=REMOTE_CODES[json.code]||String(json.message||'云端请求失败').slice(0,150);
      const err=new Error(message);err.code=json.code||'GATEWAY_ERROR';err.status=result.status;throw err;
    }
    return json;
  }
  async function quota(){
    const json=await request('/v1/me');
    const q=json.quota;
    if(!q||q.provider!=='deepl'||q.scope!=='shared-platform'||!['metered','unallocated'].includes(q.status)||
       !Number.isSafeInteger(q.used)||!Number.isSafeInteger(q.limit)||!Number.isSafeInteger(q.remaining))throw Error('云端额度数据无效');
    return {...q,isAdmin:json.isAdmin===true};
  }
  async function translate(text,source='auto',target='zh',requestId=crypto.randomUUID()){
    if(!validateText(text)||!validUuid(requestId))throw Error('翻译参数无效（最多4000字符）');
    const r=await request('/v1/translate','POST',{requestId,text,source,target,cacheEpoch:2});
    if(typeof r.text!=='string'||!r.text.trim()||r.text.length>16000)throw Error('云端译文不完整，已停止');
    return r.text;
  }
  async function adminUsers(){return request('/v1/admin/users');}
  async function setPlatform(limit,paused){
    if(!Number.isSafeInteger(limit)||limit<0||limit>1_000_000_000||typeof paused!=='boolean')throw Error('平台额度无效');
    return request('/v1/admin/platform','POST',{limit,paused});
  }
  async function setUserStatus(uid,disabled){
    if(typeof uid!=='string'||!/^[A-Za-z0-9_-]{6,128}$/.test(uid)||typeof disabled!=='boolean')throw Error('用户状态无效');
    return request('/v1/admin/user-status','POST',{uid,disabled});
  }
  return Object.freeze({quota,translate,adminUsers,setPlatform,setUserStatus});
}
module.exports={isWorkerUrl,readGatewayConfig,createCloudGatewayClient,validateText,validUuid};
