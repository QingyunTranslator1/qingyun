/* Distinct Windows-local workspaces. The former SafeTranslate location is NEVER moved.
 * A legacy workspace may be bound once, exclusively, after the local owner password.
 * New cloud users have separate DPAPI stores AND persistent Chromium partitions.
 */
'use strict';
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const OWNER_FILE='qingyun-cloud-legacy-owner-v1.enc';
function validUid(uid){return typeof uid==='string'&&/^[A-Za-z0-9_-]{6,128}$/.test(uid);}
function scopeHash(projectId,uid){
  if(!validUid(uid)||typeof projectId!=='string'||!/^[a-z][a-z0-9-]{3,62}$/.test(projectId))throw Error('云端账号标识无效。');
  return crypto.createHash('sha256').update(projectId+'\0'+uid).digest('hex');
}
function workspaceFor({legacyDirectory,projectId,uid,isLegacy}){
  const hash=scopeHash(projectId,uid);
  return Object.freeze({uid,hash,legacy:!!isLegacy,
    directory:isLegacy?legacyDirectory:path.join(legacyDirectory,'qingyun-cloud-users',hash),
    translatorPartition:isLegacy?'persist:safe-translate-v06-local-translation':'persist:qy-v080-translation-'+hash.slice(0,32),
    waPartitionPrefix:isLegacy?'persist:safe-translate-v06-wa-slot-':'persist:qy-v080-wa-'+hash.slice(0,32)+'-slot-'});
}
function createLegacyOwnerLink({legacyDirectory,safeStorage,filesystem=fs}){
  if(!safeStorage?.isEncryptionAvailable?.()||typeof safeStorage.encryptString!=='function'||typeof safeStorage.decryptString!=='function')throw Error('系统加密不可用，无法绑定旧数据。');
  const file=path.join(legacyDirectory,OWNER_FILE);
  function owner(){
    if(!filesystem.existsSync(file))return null;
    if(filesystem.statSync(file).size>4096)throw Error('旧数据绑定记录无效，请先备份。');
    let x,record;
    try{x=JSON.parse(filesystem.readFileSync(file,'utf8'));
      if(x?.v!==1||typeof x.encrypted!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(x.encrypted))throw Error('Invalid envelope');
      record=JSON.parse(safeStorage.decryptString(Buffer.from(x.encrypted,'base64')));
    }catch(_){throw Error('旧数据绑定信息无法解密，请保留数据并停止操作。');}
    if(record?.v!==1||!validUid(record.uid)||typeof record.projectId!=='string')throw Error('旧数据绑定信息格式异常。');
    return record;
  }
  function linked(projectId,uid){const record=owner();return !!record&&record.projectId===projectId&&record.uid===uid;}
  function claim({projectId,uid,username,password,localAuth}){
    scopeHash(projectId,uid);
    const record=owner();
    if(record){
      if(record.projectId===projectId&&record.uid===uid)return true;
      throw Error('这台电脑的旧版数据已绑定其他云端账号，不允许重复绑定。');
    }
    // Local pilot password is verified BEFORE changing any binding. No old file is moved.
    localAuth.login(username,password);
    const body=JSON.stringify({v:1,projectId,uid,linkedAt:new Date().toISOString()});
    const ciphertext=safeStorage.encryptString(body).toString('base64');
    const temp=file+'.'+crypto.randomBytes(6).toString('hex')+'.new';
    try{
      filesystem.writeFileSync(temp,JSON.stringify({v:1,encrypted:ciphertext}),{flag:'wx',mode:0o600});
      // Exclusive creation prevents overwriting or racing to rebind across app instances.
      filesystem.linkSync(temp,file);
    }finally{try{filesystem.unlinkSync(temp);}catch(_){}}
    return true;
  }
  return Object.freeze({owner,linked,claim});
}
module.exports={scopeHash,workspaceFor,createLegacyOwnerLink,validUid,OWNER_FILE};
