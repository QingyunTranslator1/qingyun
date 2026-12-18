'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {validDisplayName}=require('./firebase-auth.cjs');
const {scopeHash}=require('./cloud-workspace.cjs');

// Stored separately from the optional remember-login record. Never use the
// display name as a key, credential, or authorization decision.
function bindings(base,projectId,storage){
  function readOrBind(uid,email,displayName){
    const key=scopeHash(projectId,uid);
    const dir=path.join(base,'login','names-v1');
    const dest=path.join(dir,key+'.bin');
    const label=validDisplayName(displayName)?displayName.trim():email.split('@')[0]||'青云用户';
    if(!storage.isEncryptionAvailable())return label;
    try{
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      if(!fs.existsSync(dest)){
        const row=storage.encryptString(JSON.stringify({key,label}));
        try{fs.writeFileSync(dest,row,{flag:'wx',mode:0o600});return label}
        catch(e){if(e.code!=='EEXIST')throw e;}
      }
      const saved=JSON.parse(storage.decryptString(fs.readFileSync(dest)));
      if(saved.key===key&&typeof saved.label==='string'&&saved.label.trim())return saved.label;
    }catch{/* Cloud identity is still valid if the Windows user or storage changed. */}
    return label;
  }
  return {readOrBind};
}
module.exports={bindings};
