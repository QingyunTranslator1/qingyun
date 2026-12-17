/* Per-Windows-user encrypted DeepL key; deliberately separate from chat exports. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {validateKey,validBase}=require('./deepl-translator.cjs');
const FILE='safetranslate-deepl-key-v1.json';
function createDeepLKeyStore({safeStorage,directory,platform=process.platform,filesystem=fs}){
  if(!['win32','darwin'].includes(platform)||!safeStorage?.isEncryptionAvailable?.()||
     !safeStorage.encryptString||!safeStorage.decryptString)throw Error('需要 Windows/macOS 系统加密才能保存 DeepL 密钥');
  if(typeof directory!=='string'||!directory)throw Error('缺少本机数据目录');
  const filename=path.join(directory,FILE);
  function load(){
    if(!filesystem.existsSync(filename))return null;
    if(filesystem.statSync(filename).size>4096)throw Error('DeepL 加密配置损坏');
    const json=JSON.parse(filesystem.readFileSync(filename,'utf8'));
    if(json?.v!==1||typeof json.encrypted!=='string'||json.encrypted.length>3500||!/^[a-zA-Z0-9+/]+={0,2}$/.test(json.encrypted))throw Error('DeepL 配置格式无效');
    const state=JSON.parse(safeStorage.decryptString(Buffer.from(json.encrypted,'base64')));
    return {key:validateKey(state.key),base:validBase(state.base)};
  }
  function save(data){
    const state={key:validateKey(data?.key),base:validBase(data?.base)};
    const encrypted=safeStorage.encryptString(JSON.stringify(state)).toString('base64');
    const folder=path.dirname(filename);filesystem.mkdirSync(folder,{recursive:true,mode:0o700});
    const temp=filename+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';
    try{
      filesystem.writeFileSync(temp,JSON.stringify({v:1,encrypted}),{encoding:'utf8',mode:0o600,flag:'wx'});
      filesystem.renameSync(temp,filename);
    }catch(e){try{filesystem.rmSync(temp,{force:true});}catch(_){}throw e;}
    return true;
  }
  function clear(){if(filesystem.existsSync(filename))filesystem.unlinkSync(filename);return true;}
  return Object.freeze({load,save,clear});
}
module.exports={FILE,createDeepLKeyStore};
