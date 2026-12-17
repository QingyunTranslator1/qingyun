'use strict';
const {createJournal}=require('./service.cjs');
const {createHash}=require('node:crypto');
const defaults={incoming:true,outgoing:true,draft:true,preview:false};
function preferences(directory,storage) {
  const io=createJournal(directory,storage);
  const key=createHash('sha256').update('translation-settings-v1').digest('hex');
  let data;
  function read(platform,id) {
    data??=JSON.parse(io.read(key)||'{}');
    return {...defaults,...data.all,...data[platform],...data[platform+'/'+id]};
  }
  function update(scope,value) {
    read();
    if(!/^(all|(?:signal|whatsapp)(?:\/[\w.-]{1,200})?)$/.test(scope)) throw Error('scope');
    const next={...data};
    if(value===null) delete next[scope];
    else {
      next[scope]={};
      for(const k of Object.keys(defaults)) {
        if(typeof value[k]!=='boolean') throw Error('setting');
        next[scope][k]=value[k];
      }
    }
    io.write(key,JSON.stringify(next));
    data=next;
  }
  function describe(scope) {
    const [platform,id]=scope.split('/');
    return {rules:read(platform,id),custom:Object.hasOwn(data,scope)};
  }
  return {read,update,describe};
}
module.exports={preferences};
