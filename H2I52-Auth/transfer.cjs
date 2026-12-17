'use strict';
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
function key(raw){
  if(typeof raw!=='string'||!/^[0-9a-f]{64}$/.test(raw))throw Error('Invalid handoff key');
  return Buffer.from(raw,'hex');
}
function aad(nonce,identity){
  return Buffer.from(JSON.stringify([nonce,identity.mode,identity.key,identity.label]));
}
function seal(raw,nonce,identity,session){
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',key(raw),iv);
  c.setAAD(aad(nonce,identity));
  const body=Buffer.concat([c.update(JSON.stringify(session),'utf8'),c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64');
}
function open(raw,nonce,identity,sealed){
  const packet=Buffer.from(sealed,'base64');
  const d=createDecipheriv('aes-256-gcm',key(raw),packet.subarray(0,12));
  d.setAAD(aad(nonce,identity));
  d.setAuthTag(packet.subarray(12,28));
  const s=JSON.parse(Buffer.concat([d.update(packet.subarray(28)),d.final()]).toString('utf8'));
  if(!s||![s.idToken,s.refreshToken].every(v=>typeof v==='string'&&v.length))throw Error('Missing credentials');
  return s;
}
module.exports={seal,open};
