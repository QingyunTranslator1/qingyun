'use strict';
const {createHash}=require('node:crypto');
const {createJournal}=require('./service.cjs');
const key=createHash('sha256').update('qy56-bubble-display-v1').digest('hex');
const defaults=()=>({
  theme:'#5C54DB',
  themeMode:'system',
  whatsapp:{ink:'#ADFAE0',paper:'#123D35',size:15},
  signal:{ink:'#D6E6FF',paper:'#21334F',size:15}
});
function color(value){
  if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))throw Error('display color');
  return value.toUpperCase();
}
function normalize(data){
  function platform({ink,paper,size}){
    if(!Number.isInteger(size)||size<12||size>26)throw Error('display size');
    return {ink:color(ink),paper:color(paper),size};
  }
  const themeMode=['light','dark','system'].includes(data.themeMode)?data.themeMode:'system';
  return {theme:color(data.theme),themeMode,whatsapp:platform(data.whatsapp),signal:platform(data.signal)};
}
function displayStore(directory,storage){
  const io=createJournal(directory,storage);
  let data;
  function read(){
    if(!data){
      try{data=normalize(JSON.parse(io.read(key)))}catch{data=defaults()}
    }
    return data;
  }
  function save(value){
    const clean=normalize(value);
    io.write(key,JSON.stringify(clean));
    data=clean;
  }
  return {read,save,defaults};
}
module.exports={displayStore,normalize,defaults};
