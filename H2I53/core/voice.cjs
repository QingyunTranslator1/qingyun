'use strict';
let busy=false;
async function recognize(req,current,translate){
  if(busy)return {text:'正在识别另一条语音，请稍后重试'};
  if(!current()||!(req.audio instanceof Uint8Array)||!req.audio.length||req.audio.length>16000000)return {};
  busy=true;
  try{
    const port=Number(process.env.QY_WHISPER_PORT||8000);
    if(!Number.isInteger(port)||port<1||port>65535)return {};
    const cpp=process.env.QY_WHISPER_API==='cpp';
    const form=new FormData();
    form.append('file',new Blob([req.audio],{type:'audio/wav'}),'voice.wav');
    if(!cpp)form.append('model',process.env.QY_WHISPER_MODEL||'whisper-1');
    form.append('response_format','json');
    const response=await fetch('http://127.0.0.1:'+port+(cpp?'/inference':'/v1/audio/transcriptions'),
      {method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(90000)});
    if(!response.ok)throw Error();
    const text=(await response.json()).text?.trim();
    if(!current()||!text||text.length>4000)return {};
    if(!/[a-z]/i.test(text))return {text};
    const result=await translate({generation:req.generation,direction:'incoming',id:'audio',chat:'voice',text}).catch(()=>null);
    return current()?{text:text+'\n'+(result?.text||'译文暂不可用')}:{};
  }catch{return {text:'请检查本机 Whisper 服务、端口和模型设置'}}
  finally{busy=false}
}
module.exports={recognize};
