'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const file=base=>path.join(base,'login','qy56-signin.bin');
function forget(base){fs.rmSync(file(base),{force:true});}
// Only the login process opens this record. Never put a password or ID token on disk.
function vault(base,projectId,storage){
  function read(){
    try{
      const data=JSON.parse(storage.decryptString(fs.readFileSync(file(base))));
      if(data.projectId===projectId&&typeof data.email==='string')return data;
    }catch{}
    return {};
  }
  function save(email,uid,refreshToken,options={}){
    if(options.account===false){forget(base);return}
    const remember=options.remember===true||options.auto===true;
    if(!storage.isEncryptionAvailable())throw Error('系统加密不可用，请取消记住账号后登录。');
    const data={projectId,email,uid,auto:options.auto===true};
    if(remember){
      if(!refreshToken)throw Error('未取得登录凭证，请重新登录。');
      data.refreshToken=refreshToken;
    }
    const dest=file(base),tmp=dest+'.'+randomUUID();
    try{
      fs.writeFileSync(tmp,storage.encryptString(JSON.stringify(data)),{mode:0o600,flag:'wx'});
      fs.renameSync(tmp,dest);
    }finally{fs.rmSync(tmp,{force:true})}
  }
  function summary(){
    const data=read();
    return {email:data.email||'',remember:!!data.refreshToken,auto:!!data.refreshToken&&data.auto===true};
  }
  async function resume(api,email){
    const saved=read();
    if(!saved.refreshToken||saved.email!==email)throw Error('请重新输入密码。');
    const session=await api.refreshSession(saved.refreshToken);
    const user=await api.lookup(session.idToken);
    if(!user.verified||user.disabled||user.uid!==saved.uid||user.email.toLowerCase()!==email)
      throw Error('身份验证失败，请重新输入密码。');
    return {session,uid:user.uid,displayName:user.displayName||''};
  }
  return {save,summary,resume,clear:()=>forget(base)};
}
module.exports={vault,forget};
