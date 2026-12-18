'use strict';
// Read-only v0.8.9 translation recovery. Never open an unbound legacy profile.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const hash=value=>createHash('sha256').update(value).digest('hex');
function legacyReader(employee,storage){
  const none=()=>null;
  if(!employee||!storage)return none;
  const scope=path.basename(employee);
  const base=path.resolve(employee,'../../../..');
  if(!/^[a-f0-9]{64}$/.test(scope)||
     path.resolve(employee)!==path.join(base,'QingyunEmployees','employees-v1','firebase',scope))return none;
  const legacy=path.join(base,'SafeTranslate Pilot');
  const roots=[path.join(legacy,'qingyun-cloud-users',scope)];
  try{
    const file=path.join(legacy,'qingyun-cloud-legacy-owner-v1.enc');
    if(fs.statSync(file).size<=4096){
      const env=JSON.parse(fs.readFileSync(file,'utf8'));
      const record=JSON.parse(storage.decryptString(Buffer.from(env.encrypted,'base64')));
      if(env.v===1&&record.v===1&&typeof record.uid==='string'&&typeof record.projectId==='string'&&
         hash(record.projectId+'\0'+record.uid)===scope)roots.push(legacy);
    }
  }catch{/* Missing or unverifiable ownership excludes the original root. */}
  const buckets=new Map();
  function bucket(prefix){
    if(buckets.has(prefix))return buckets.get(prefix);
    const entries=new Map();
    for(const root of roots){
      const file=path.join(root,'safetranslate-content-reuse-v2','content-'+prefix+'.jsonl');
      try{
        if(fs.statSync(file).size>8*1024*1024)continue;
        for(const line of fs.readFileSync(file,'utf8').split('\n')){
          if(!line||line.length>100000)continue;
          try{
            const env=JSON.parse(line);
            if(env.v!==1||typeof env.e!=='string')continue;
            const item=JSON.parse(storage.decryptString(Buffer.from(env.e,'base64')));
            if(item.v!==1||!/^[a-f0-9]{64}$/.test(item.key)||!item.key.startsWith(prefix))continue;
            if(item.translation===null)entries.delete(item.key);
            else if(typeof item.translation==='string'&&item.translation.trim()&&item.translation.length<=16000)
              entries.set(item.key,item.translation);
          }catch{/* Skip corrupt or incomplete records without touching disk. */}
        }
      }catch{/* No usable cache in this workspace. */}
    }
    if(buckets.size>=16)buckets.delete(buckets.keys().next().value);
    buckets.set(prefix,entries);
    return entries;
  }
  return text=>{
    for(const source of ['AUTO','EN']){
      const key=hash(JSON.stringify([source,'ZH',text]));
      const value=bucket(key.slice(0,2)).get(key);
      if(value)return value;
    }
    return null;
  };
}
module.exports={legacyReader};
