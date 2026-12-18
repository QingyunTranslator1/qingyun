/* Firebase REST client. Login persistence is handled by remember.cjs. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const API='https://identitytoolkit.googleapis.com/v1/';
const TOKEN_API='https://securetoken.googleapis.com/v1/';
const ERRORS=Object.freeze({
  EMAIL_EXISTS:'邮箱已经注册，请直接登录。',INVALID_EMAIL:'邮箱格式不正确。',
  EMAIL_NOT_FOUND:'邮箱或密码不正确。',INVALID_PASSWORD:'邮箱或密码不正确。',
  INVALID_LOGIN_CREDENTIALS:'邮箱或密码不正确。',USER_DISABLED:'此账号已被停用。',
  TOO_MANY_ATTEMPTS_TRY_LATER:'尝试过于频繁，请稍后再试。',OPERATION_NOT_ALLOWED:'尚未在 Firebase 启用邮箱密码注册。',
  WEAK_PASSWORD:'密码不符合 Firebase 安全要求，请使用更长且更复杂的密码。',
  INVALID_ID_TOKEN:'登录会话已过期，请重新登录。',TOKEN_EXPIRED:'登录会话已过期，请重新登录。',
  PROJECT_NUMBER_MISMATCH:'Firebase 配置与项目不匹配。'
});
function validEmail(email){return typeof email==='string'&&email.length<=254&&email.length>=5&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);}
function validPassword(password){return typeof password==='string'&&password.length>=6&&password.length<=128&&!/[\u0000-\u001f]/.test(password);}
function validDisplayName(name){
  if(typeof name!=='string')return false;
  const trimmed=name.trim();
  return trimmed.length<=128&&trimmed.isWellFormed()&&
    !/[@\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(trimmed)&&
    /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(trimmed)&&
    Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(trimmed)).length<=32;
}
function readFirebaseConfig(root){
  const filename=path.join(root,'firebase-config.json');
  if(!fs.existsSync(filename))return Object.freeze({enabled:false});
  let x;try{x=JSON.parse(fs.readFileSync(filename,'utf8'));}catch(_){throw Error('Firebase 项目配置无法读取；请检查 firebase-config.json。');}
  if(x.enabled!==true)return Object.freeze({enabled:false});
  if(typeof x.apiKey!=='string'||!/^AIza[A-Za-z0-9_-]{20,}$/.test(x.apiKey)||
     typeof x.projectId!=='string'||!(/^[a-z][a-z0-9-]{3,62}$/).test(x.projectId))
    throw Error('Firebase 云端配置不完整，请填写真实的项目 Web API Key 和 Project ID。');
  return Object.freeze({enabled:true,apiKey:x.apiKey,projectId:x.projectId});
}
function friendlyError(payload, status){
  const raw=String(payload?.error?.message||'').split(':')[0].trim();
  const value=ERRORS[raw]||((status===429)?'请求过于频繁，请稍后再试。':
    (status===400?'账号请求被拒绝，请检查注册信息或项目设置。':'云端服务暂不可用，请稍后重试。'));
  return Error(value);
}
function createFirebaseAuth({apiKey,fetchImpl=globalThis.fetch,timeoutMs=12000}){
  if(!/^AIza[A-Za-z0-9_-]{20,}$/.test(apiKey||''))throw Error('Firebase Web API Key 未配置');
  if(typeof fetchImpl!=='function')throw Error('当前运行环境不支持 HTTPS 请求');
  async function request(kind, payload,form=false){
    const url=(kind==='refresh'?TOKEN_API+'token':API+'accounts:'+kind)+'?key='+encodeURIComponent(apiKey);
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeoutMs);
    let response,body;
    try{
      response=await fetchImpl(url,{method:'POST',headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'},
        body:form?new URLSearchParams(payload).toString():JSON.stringify(payload),signal:controller.signal,redirect:'error'});
      body=await response.json();
    }catch(e){if(e?.name==='AbortError')throw Error('连接 Firebase 超时，请检查网络。');throw Error('无法连接 Firebase，请检查网络或代理。');}
    finally{clearTimeout(timer);}
    if(!response.ok)throw friendlyError(body,response.status);
    return body;
  }
  async function lookup(idToken){
    const info=await request('lookup',{idToken});
    const u=Array.isArray(info.users)?info.users[0]:null;
    if(!u||typeof u.localId!=='string'||!u.localId)throw Error('无法验证云端账号，请重新登录。');
    return{uid:u.localId,email:u.email||'',displayName:typeof u.displayName==='string'?u.displayName:'',verified:u.emailVerified===true,disabled:u.disabled===true};
  }
  async function login(email,password){
    if(!validEmail(email)||typeof password!=='string'||!password)throw Error('请输入邮箱和密码。');
    const result=await request('signInWithPassword',{email:email.trim().toLowerCase(),password,returnSecureToken:true});
    const info=await lookup(result.idToken);
    if(info.uid!==result.localId||info.disabled)throw Error('账号身份验证失败。');
    return{...info,idToken:result.idToken,refreshToken:result.refreshToken};
  }
  let pendingVerification;
  async function register(email,password,displayName=''){
    if(!validEmail(email))throw Error('请输入有效的邮箱地址。');
    if(!validPassword(password))throw Error('密码至少 6 位、最多 128 位。');
    if(displayName!==''&&!validDisplayName(displayName))throw Error('用户名需为 1–32 个字符，支持汉字、字母、数字和表情，请勿填写邮箱。');
    const result=await request('signUp',{email:email.trim().toLowerCase(),password,returnSecureToken:true});
    let profileSaved=!displayName,token=result.idToken;
    if(displayName){
      try{const profile=await request('update',{idToken:result.idToken,displayName:displayName.trim(),returnSecureToken:true});
        if(profile.localId!==result.localId)throw Error('identity mismatch');
        token=profile.idToken||token;profileSaved=true;
      }catch(_){profileSaved=false;} // Registration already exists; do not retry signup.
    }
    pendingVerification={email:email.trim().toLowerCase(),token,until:Date.now()+600000};
    const recent=pendingVerification;
    setTimeout(()=>{if(pendingVerification===recent)pendingVerification=undefined},600000).unref();
    let mailSent=true;
    try{await request('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:token});}
    catch(_){mailSent=false;}
    return displayName?{email:result.email||email,mailSent,profileSaved}: {email:result.email||email,mailSent};
  }
  async function updateProfile(idToken,displayName){
    if(!validDisplayName(displayName))throw Error('用户名需为 1–32 个字符，支持汉字、字母、数字和表情，请勿填写邮箱。');
    if(typeof idToken!=='string'||!idToken)throw Error('请先登录云端账号。');
    const r=await request('update',{idToken,displayName:displayName.trim(),returnSecureToken:true});
    if(typeof r.localId!=='string'||!r.localId)throw Error('更新资料身份验证失败。');
    return {uid:r.localId,displayName:r.displayName||displayName.trim(),idToken:r.idToken||idToken,refreshToken:r.refreshToken||null};
  }
  async function resendVerification(idToken){await request('sendOobCode',{requestType:'VERIFY_EMAIL',idToken});return true;}
  async function changePassword(email,current,next){
    if(!validPassword(next)||next===current)throw Error('新密码须与原密码不同，长度 6 至 128 位。');
    const fresh=await login(email,current);
    const updated=await request('update',{idToken:fresh.idToken,password:next,returnSecureToken:true});
    if(updated.localId!==fresh.uid)throw Error('请重新验证账号。');
  }
  async function resetPassword(email){
    if(!validEmail(email))throw Error('请输入有效的邮箱地址。');
    try{await request('sendOobCode',{requestType:'PASSWORD_RESET',email:email.trim().toLowerCase()});}
    catch(e){if(!/邮箱或密码不正确|账号请求被拒绝/.test(e.message))throw e;}
    return true;
  }
  async function refreshSession(refreshToken){
    if(typeof refreshToken!=='string'||!refreshToken)throw Error('无法刷新已过期的会话。');
    const result=await request('refresh',{grant_type:'refresh_token',refresh_token:refreshToken},true);
    if(typeof result.id_token!=='string'||!result.id_token)throw Error('Firebase 刷新令牌失败');
    return {idToken:result.id_token,refreshToken:result.refresh_token||refreshToken};
  }
  async function refresh(refreshToken){return (await refreshSession(refreshToken)).idToken;}
  return Object.freeze({async resendFor(email,password){
    const recent=pendingVerification;
    if(recent?.email===email&&recent.until>Date.now())return resendVerification(recent.token);
    if(!password)throw Error('请先输入该邮箱的密码，再重发验证邮件。');
    return resendVerification((await login(email,password)).idToken);
  },changePassword,login,register,lookup,updateProfile,resendVerification,resetPassword,refresh,refreshSession});
}
module.exports={createFirebaseAuth,readFirebaseConfig,validEmail,validPassword,validDisplayName};
