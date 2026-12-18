/* Local, offline Whisper audio processing. WhatsApp voice audio never leaves the device.
 * v0.7.32: bounded long recordings are transcribed as <=45 second Whisper tasks.
 */
'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const MAX_SECONDS=600;
const MAX_AUDIO_BYTES=44+MAX_SECONDS*32000;
const CHUNK_SECONDS=45;
const OVERLAP_SECONDS=.75;
const MAX_TRANSCRIPT_CHARS=20000;
function validateWave(buf){
  if(!Buffer.isBuffer(buf)||buf.length<44||buf.length>MAX_AUDIO_BYTES)throw Error('录音文件超出 10 分钟的本机处理限制。');
  if(buf.toString('ascii',0,4)!=='RIFF'||buf.toString('ascii',8,12)!=='WAVE'||buf.toString('ascii',12,16)!=='fmt ')
    throw Error('录音不是 PCM WAV 格式。');
  if(buf.readUInt16LE(20)!==1||buf.readUInt16LE(22)!==1||buf.readUInt32LE(24)!==16000||buf.readUInt16LE(34)!==16)
    throw Error('请使用单声道、16 kHz、16 位 PCM WAV。');
  const declared=buf.readUInt32LE(40);
  if(buf.toString('ascii',36,40)!=='data'||declared+44!==buf.length||declared<8000||declared>MAX_SECONDS*32000)
    throw Error('录音时长不符合 0.25～600 秒的支持范围。');
  return declared/32000;
}
function status(root,platform=process.platform){
  const folder=path.join(root,'voice-engine');
  const exe=path.join(folder,platform==='darwin'?'whisper-cli':'whisper-cli.exe');
  const model=path.join(folder,'ggml-base.bin');
  const ok=fs.existsSync(exe)&&fs.existsSync(model)&&fs.statSync(exe).isFile()&&fs.statSync(model).isFile()&&fs.statSync(model).size>50_000_000&&(platform!=='darwin'||(fs.statSync(exe).mode&0o111)!==0);
  return {ready:!!ok,folder,exe,model,message:ok?'本机语音识别引擎已就绪':'未找到适用于本机架构的 Whisper 引擎或模型，或引擎缺少运行权限；离线语音功能暂不可用。'};
}
function chunkWindows(total){
  const parts=[];
  let start=0;
  while(start<total-.01){
    const end=Math.min(total,start+CHUNK_SECONDS);
    parts.push({start,end});
    if(end>=total-.01)break;
    start=end-OVERLAP_SECONDS;
  }
  return parts;
}
function sliceWave(wav,start,end){
  const samplesStart=Math.floor(start*16000),samplesEnd=Math.min(Math.floor(end*16000),wav.readUInt32LE(40)/2);
  const bytes=(samplesEnd-samplesStart)*2;
  const out=Buffer.allocUnsafe(44+bytes);
  wav.copy(out,0,0,44);
  out.writeUInt32LE(36+bytes,4);out.writeUInt32LE(bytes,40);
  wav.copy(out,44,44+samplesStart*2,44+samplesEnd*2);
  validateWave(out);
  return out;
}
function mergeParts(parts){
  if(!parts.length)return '';
  let combined=parts[0].trim();
  for(const part of parts.slice(1)){
    let next=part.trim();
    const oldWords=combined.match(/[^\s]+/g)||[],newWords=next.match(/[^\s]+/g)||[];
    for(let n=Math.min(12,oldWords.length,newWords.length);n>0;n--){
      const left=oldWords.slice(-n).join(' ').toLocaleLowerCase().replace(/[.,!?。！？，]/g,'');
      const right=newWords.slice(0,n).join(' ').toLocaleLowerCase().replace(/[.,!?。！？，]/g,'');
      if(left===right){next=newWords.slice(n).join(' ');break;}
    }
    if(next)combined+=(combined?'\n':'')+next;
  }
  return combined.trim();
}
// MSVC whisper.cpp v1.9.5 parses -m as a narrow argv string, then assumes UTF-8.
// Windows passes argv in the active ANSI code page; an absolute Chinese model path
// can therefore throw a C++ conversion exception (0xC0000409).  The CLI already
// starts correctly through CreateProcessW with a Unicode working directory.
// Resolve the co-located model by its ASCII basename *from that directory*.
// Never move the model, copy WhatsApp audio into the install directory, or alter
// the existing user profile/cache directories.
function whisperInvocation(config,wavFile,prefix,platform=process.platform){
  const cwd=path.dirname(config.exe);
  let model=config.model;
  if(platform==='win32'){
    if(path.resolve(path.dirname(config.model)).toLowerCase()!==path.resolve(cwd).toLowerCase())
      throw Error('Whisper model must be beside the Windows CLI.');
    model=path.basename(config.model);
    if(!/^[a-z0-9_.-]+$/i.test(model))throw Error('Windows Whisper model filename is not ASCII-safe.');
  }
  return {exe:config.exe,
    argv:['-m',model,'-f',wavFile,'-of',prefix,'-otxt','-nt','-l','auto','-t','4'],
    spawnOptions:{cwd,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe'],env:{...process.env}}};
}
async function runWhisperChunk(wavFile,prefix,config,options,seconds){
  const invocation=whisperInvocation(config,wavFile,prefix,options.platform||process.platform);
  const spawnFn=options.spawnFn||spawn;
  const proc=spawnFn(invocation.exe,invocation.argv,invocation.spawnOptions);
  let stderr='';
  await new Promise((resolve,reject)=>{
    let settled=false;
    const done=(error)=>{if(settled)return;settled=true;clearTimeout(deadline);error?reject(error):resolve();};
    const timeoutMs=Math.min(180000,Math.max(90000,Math.ceil(seconds*2800)));
    const deadline=setTimeout(()=>{try{proc.kill();}catch(_){}done(Error('Whisper 分段识别超时，请检查计算机负载或缩短语音。'));},timeoutMs);
    proc.stdout?.on('data',()=>{});
    proc.stderr?.on('data',chunk=>{if(stderr.length<4096)stderr+=chunk.toString().slice(0,512);});
    proc.once('error',err=>done(Error('本机语音识别程序无法启动：'+err.code)));
    proc.once('close',code=>done(code===0?null:Error('本机语音识别失败（退出码 '+code+'）。'+stderr.slice(-200))));
  });
  const resultFile=prefix+'.txt';
  if(!fs.existsSync(resultFile))throw Error('本机引擎没有生成转写结果。');
  return fs.readFileSync(resultFile,'utf8').trim();
}
async function transcribeWav(wav,root,options={}){
  const duration=validateWave(wav);
  const config=status(root);
  if(!config.ready)throw Error(config.message);
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'st-voice-'));
  const windows=chunkWindows(duration),texts=[];
  try{
    for(let i=0;i<windows.length;i++){
      const range=windows[i];
      const wavFile=path.join(folder,'chunk-'+i+'.wav'),prefix=path.join(folder,'result-'+i);
      fs.writeFileSync(wavFile,sliceWave(wav,range.start,range.end),{flag:'wx',mode:0o600});
      try{texts.push(await runWhisperChunk(wavFile,prefix,config,options,range.end-range.start));}
      finally{try{fs.rmSync(wavFile,{force:true});}catch(_){}}
      if(typeof options.onProgress==='function')await options.onProgress(i+1,windows.length);
    }
    const transcript=mergeParts(texts);
    if(!transcript)throw Error('未识别到可用的人声内容。');
    if(transcript.length>MAX_TRANSCRIPT_CHARS)throw Error('转写文字超过本机存储限制；请拆分原始语音后处理。');
    return {transcript,duration,segments:windows.length,engine:'whisper.cpp (offline)'};
  }finally{try{fs.rmSync(folder,{recursive:true,force:true});}catch(_){}}
}
module.exports={validateWave,status,transcribeWav,whisperInvocation,chunkWindows,sliceWave,mergeParts,MAX_AUDIO_BYTES,MAX_SECONDS,CHUNK_SECONDS,MAX_TRANSCRIPT_CHARS};
