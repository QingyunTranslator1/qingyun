'use strict';
const {createHash}=require('node:crypto');
const digest=(...v)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const configId=digest('voice-config-v1');
const offline=require('./voice-engine.cjs');
const path=require('node:path');
function runtime(){
  const roots=[process.resourcesPath,path.dirname(process.execPath)].filter(Boolean);
  for(const root of roots){
    try{if(offline.status(root).ready)return root}catch{}
  }
}
let busy=false;

function create(directory,storage){
  const records=require('./service.cjs').createJournal(directory,storage);
  const read=()=>JSON.parse(records.read(configId)||'{"mode":"local"}');
  function settings(req){
    const old=read();
    if(req.mode!==undefined){
      if(!['local','online'].includes(req.mode))return {error:true};
      const key=req.mode==='online'?String(req.key||old.key||'').trim():'';
      if(req.mode==='online'&&(!/^[!-~]{10,400}$/.test(key)||!req.consent))return {error:true};
      records.write(configId,JSON.stringify({mode:req.mode,key}));
    }
    const mode=read().mode;
    return mode==='local'&&runtime()?{mode,bundled:true}:{mode};
  }
  async function handle(owner,req,current,translate){
    if(!current()||typeof req.id!=='string'||!req.id||req.id.length>256)return {};
    const id=digest('voice-result',owner,req.id);
    const saved=records.read(id);
    if(saved)return {text:saved};
    if(req.action==='voiceRead')return {};
    const result=await recognize(req,current,translate,read());
    if(!current())return {};
    if(result.text&&!result.error)records.write(id,result.text);
    return result;
  }
  return {settings,handle};
}

async function recognize(req,current,translate,config={mode:'local'}){
  if(busy)return {error:true,text:'正在识别另一条语音，请稍后再试'};
  if(!current()||!(req.audio instanceof Uint8Array)||!req.audio.length||req.audio.length>16000000)return {};
  busy=true;
  const online=config.mode==='online';
  try{
    const root=online?null:runtime();
    let text;
    if(root){
      try{
        text=(await offline.transcribeWav(Buffer.from(req.audio),root,{onProgress:()=>{if(!current())throw Error('cancelled')}})).transcript.trim();
      }catch{return current()?{error:true,text:'未能识别这条语音，请确认录音清晰'}:{}}
    }else{
    const port=Number(process.env.QY_WHISPER_PORT||8000);
    if(!online&&(!Number.isInteger(port)||port<1||port>65535))throw Error();
    const cpp=!online&&process.env.QY_WHISPER_API==='cpp';
    const form=new FormData();
    form.append('file',new Blob([req.audio],{type:'audio/wav'}),'voice.wav');
    if(!cpp)form.append('model',online?'whisper-1':process.env.QY_WHISPER_MODEL||'whisper-1');
    form.append('response_format','json');
    const url=online?'https://api.openai.com/v1/audio/transcriptions':
      'http://127.0.0.1:'+port+(cpp?'/inference':'/v1/audio/transcriptions');
    const response=await fetch(url,{method:'POST',body:form,redirect:'error',
      headers:online?{Authorization:'Bearer '+config.key}:{},signal:AbortSignal.timeout(90000)});
    if(!response.ok)throw Error();
    text=(await response.json()).text?.trim();
    }
    if(!current())return {};
    if(!text||text.length>4000)return {error:true,text:'未听清语音或识别文字过长'};
    if(!/[a-z]/i.test(text)&&/\p{Script=Han}/u.test(text))return {text};
    const result=await translate({generation:req.generation,direction:'incoming',id:req.id||'audio',chat:'voice',text,voice:true}).catch(()=>null);
    if(!current())return {};
    if(!result?.text)return {error:true,text:text+'\n'+(result?.reason||'译文暂不可用，请检查翻译服务')};
    return {text:text===result.text?text:text+'\n'+result.text};
  }catch{return {error:true,text:online?'在线识别失败，请检查 OpenAI 密钥、额度和网络':'未找到内置引擎，请完整解压程序和 resources 文件夹'}}
  finally{busy=false}
}
module.exports={create,recognize};
