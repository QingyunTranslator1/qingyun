/* Local pilot authentication: one Windows-user-bound account. Not cloud team identity. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const NAME='safetranslate-local-owner-v1.json';
const KDF={N:32768,r:8,p:1,maxmem:64*1024*1024};
function validUser(u){return typeof u==='string'&&u.length>=3&&u.length<=32&&/^[\p{L}\p{N}_.-]+$/u.test(u);}
function validPassword(p){return typeof p==='string'&&p.length>=10&&p.length<=128&&!/[\u0000-\u001f]/.test(p);}
function saveAtomic(file,body){const temp=file+'.'+process.pid+'.new';try{fs.writeFileSync(temp,body,{flag:'wx',mode:0o600});fs.renameSync(temp,file);}finally{try{fs.unlinkSync(temp);}catch(_){}}}
function createLocalAuth(directory){
  const file=path.join(directory,NAME);let failed=0,blockedUntil=0;
  fs.mkdirSync(directory,{recursive:true});
  function getRecord(){if(!fs.existsSync(file))return null;let record;try{record=JSON.parse(fs.readFileSync(file,'utf8'));}catch(_){throw Error('本机登录数据库损坏；请保留原文件并联系管理员。');}
    if(record?.version!==1||!validUser(record.username)||!/^[0-9a-f]{32}$/.test(record.salt||'')||!/^[0-9a-f]{128}$/.test(record.hash||''))throw Error('本机登录信息格式无效；请先备份。');return record;}
  function state(){const record=getRecord();return{registered:!!record,username:record?.username||null,mode:'local-pilot'};}
  function register(username,password){username=typeof username==='string'?username.trim():username;
    if(getRecord())throw Error('此本机测试账号已经存在，请直接登录。');
    if(!validUser(username))throw Error('账号需要 3–32 个汉字、字母、数字、下划线、点或短横线。');
    if(!validPassword(password))throw Error('密码至少 10 位、最多 128 位，不能包含控制字符。');
    const salt=crypto.randomBytes(16).toString('hex');const hash=crypto.scryptSync(password,Buffer.from(salt,'hex'),64,KDF).toString('hex');
    const record={version:1,username,salt,hash,createdAt:new Date().toISOString()};saveAtomic(file,JSON.stringify(record));return{username};
  }
  function login(username,password){
    if(Date.now()<blockedUntil)throw Error('尝试次数过多，请稍后再试。');
    const record=getRecord();if(!record)throw Error('尚未注册本机测试账号。');
    const salt=Buffer.from(record.salt,'hex');const attempt=crypto.scryptSync(typeof password==='string'?password:'',salt,64,KDF);
    const validName=typeof username==='string'&&username===record.username;
    if(!validName||!crypto.timingSafeEqual(attempt,Buffer.from(record.hash,'hex'))){failed++;if(failed>=5){blockedUntil=Date.now()+60000;failed=0;}throw Error('账号或密码不正确。');}
    failed=0;blockedUntil=0;return{username:record.username,ownerId:record.salt};
  }
  return{state,register,login};
}
module.exports={createLocalAuth,validUser,validPassword};
