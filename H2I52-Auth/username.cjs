'use strict';
const {validDisplayName}=require('./firebase-auth.cjs');
// Called only after email verification and UID matching, including on resume.
// The email remains the login credential and UID remains the workspace key.
async function resolveName({api,email,uid,session,displayName,requested}){
  const name=typeof requested==='string'?requested.trim().normalize('NFC'):'';
  if(name&&!validDisplayName(name))throw Error('用户名需要 1–32 个字符，支持文字和表情，请勿填写邮箱。');
  if(name&&name!==displayName){
    const updated=await api.updateProfile(session.idToken,name);
    if(updated.uid!==uid||updated.displayName!==name)throw Error('用户名保存未确认，请重新登录。');
    session={idToken:updated.idToken||session.idToken,refreshToken:updated.refreshToken||session.refreshToken};
  }
  const label=name||(validDisplayName(displayName)?displayName.trim():email.split('@')[0]||'青云用户');
  return {session,label};
}
module.exports={resolveName};
