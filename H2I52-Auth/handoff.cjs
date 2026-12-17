'use strict';
const path=require('node:path');
const fs=require('node:fs');
const {randomBytes}=require('node:crypto');
const {validate}=require('./identity.cjs');

// Only the waiting parent chooses the nonce. Never take a profile path from UI.
function resultFile(base,nonce) {
  if (!/^[a-f0-9]{64}$/.test(nonce)) throw Error('无效会话');
  return path.join(base,'sign-in',nonce+'.json');
}
function waitForLogin(base, launch,receive) {
  const nonce=randomBytes(32).toString('hex');
  const file=resultFile(base,nonce);
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  try {
    const result=launch(nonce);
    if (result.error || result.status !== 0) throw Error('登录窗口未正常结束');
    if (!fs.existsSync(file)) return null;
    const raw=JSON.parse(fs.readFileSync(file,'utf8'));
    const identity=validate(raw);
    if(identity.mode==='firebase')receive?.(raw.sealed,nonce);
    return identity;
  } finally {
    fs.rmSync(file,{force:true});
  }
}
function finishLogin(base,nonce,identity,sealed) {
  fs.writeFileSync(resultFile(base,nonce),JSON.stringify({...validate(identity),sealed}),{mode:0o600,flag:'wx'});
}
module.exports={waitForLogin,finishLogin};
