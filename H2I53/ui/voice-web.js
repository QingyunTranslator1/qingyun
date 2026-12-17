// Installed in the isolated WhatsApp preload, next to qyVoiceBytes.
const voiceIPC=req=>ipcRenderer.invoke('qy55:web',req);
const voiceRows=new WeakMap();
const voicePlay='[data-icon="audio-play"],[data-icon="ptt-play"],[data-icon="audio-play-filled"],[data-testid="audio-play"],[aria-label*="Play voice" i],[aria-label*="播放语音"]';
const voicePause='[data-icon="audio-pause"],[data-icon="ptt-pause"],[data-icon="audio-pause-filled"],[data-testid="audio-pause"],[aria-label*="Pause voice" i],[aria-label*="暂停语音"]';
const markers='audio,[data-testid="audio-player"],[data-testid="ptt"],[data-icon="audio-download"],'+voicePlay+','+voicePause;
const activeVoice=new Map();
let acquiring=false;
// A row can use a detached native Audio player. Listen only during the
// selected row's play action, restore immediately and reject unrelated audio.
function startSelectedAudio(messageId,play,pause){
  const row=document.querySelector('#main [data-id="'+CSS.escape(messageId)+'"]');
  const control=row?.querySelector(play);
  if(!row||!control)return '';
  return new Promise(resolve=>{
    const prototype=HTMLMediaElement.prototype;
    const original=prototype.play;
    let finished=false,timer;
    function finish(url){
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      if(prototype.play===observe)prototype.play=original;
      resolve(url);
    }
    function observe(...args){
      const pending=original.apply(this,args);
      if(this instanceof HTMLAudioElement){
        const audio=this;
        void Promise.resolve(pending).then(()=>{
          const verify=()=>{
            if(finished||!row.isConnected||row.dataset.id!==messageId)return;
            if(!row.querySelector(pause))return;
            const url=audio.currentSrc||audio.src;
            if(!url.startsWith('blob:'+location.origin+'/'))return;
            audio.pause();
            finish(url);
          };
          verify();
          if(!finished)setTimeout(verify,180);
        }).catch(()=>{});
      }
      return pending;
    }
    timer=setTimeout(()=>finish(''),8000);
    try{
      prototype.play=observe;
      (control.closest('button,[role="button"]')||control).click();
    }catch{finish('')}
  });
}
async function voiceSource(row,id){
  const local=()=>row.querySelector('audio')?.currentSrc||row.querySelector('audio')?.src;
  if(local())return local();
  if(row.querySelector(voicePause))throw Error('playing');
  const bridge=require('electron').contextBridge;
  if(!bridge?.executeInMainWorld)return '';
  return await bridge.executeInMainWorld({func:startSelectedAudio,args:[id,voicePlay,voicePause]});
}
function attachVoice(row,id){
  const existing=voiceRows.get(row);
  if(existing?.id===id&&existing.box.isConnected)return;
  existing?.box.remove();
  const bubble=row.querySelector('[data-testid="msg-container"]')||row.querySelector('.message-in,.message-out')||row;
  const box=document.createElement('div');
  box.dataset.qyVoice='1';
  box.style.cssText='display:block;clear:both;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 sans-serif;padding:5px 8px;user-select:text;color:inherit';
  const button=document.createElement('button'),label=document.createElement('div');
  label.setAttribute('role','status');
  button.type='button';button.textContent='翻译';
  button.style.cssText='cursor:pointer;background:transparent;color:inherit;border:0;padding:2px 5px;text-decoration:underline;font:13px sans-serif';
  box.append(button,label);
  bubble.append(box);
  voiceRows.set(row,{id,box});
  const live=()=>row.isConnected&&row.dataset.id===id&&box.isConnected&&row.closest('#main');
  const display=r=>{
    if(!live()||!r?.text)return;
    label.textContent=r.text;
    button.hidden=!r.error;
  };
  const send=async(action,audio)=>{
    const s=await voiceIPC({action:'state'});
    if(!live()||!s.active||!s.shown||s.engine==='off')return {error:true,text:'请先启用翻译服务'};
    return voiceIPC({action,id,audio,revision:s.revision,generation:s.generation});
  };
  const task=activeVoice.get(id);
  if(task)button.disabled=true;
  void (task||send('voiceRead')).then(r=>{if(task||!button.disabled)display(r)}).catch(()=>{}).finally(()=>{if(task)button.disabled=false});
  button.onclick=async e=>{
    e.preventDefault();e.stopPropagation();
    if(!e.isTrusted||!live()||button.disabled)return;
    if(acquiring){label.textContent='请等待上一条语音加载完成';return}
    button.disabled=true;
    label.textContent='正在加载语音…';
    const translate=async()=>{
      acquiring=true;
      let src;
      try{src=await voiceSource(row,id)}
      finally{acquiring=false}
      if(!src||!live())throw Error('unavailable');
      label.textContent='正在识别并翻译…';
      const audio=await qyVoiceBytes(src);
      if(!live())return {};
      return send('voice',audio);
    };
    const job=translate().catch(err=>({error:true,text:err.message==='playing'?'请先暂停这条语音，再点击翻译':'无法读取这条语音，请确认语音已加载且不超过 8 分钟'}));
    activeVoice.set(id,job);
    try{
      const r=await job;
      display(r?.text?r:{error:true,text:'翻译未完成，请重试'});
    }finally{activeVoice.delete(id);button.disabled=false}
  };
}
function scanVoices(){
  if(document.hidden)return;
  for(const row of document.querySelectorAll('#main [data-id]')){
    const id=row.dataset.id;
    if(!id||id.length>256)continue;
    if(!row.querySelector(markers)||row.querySelector('[data-icon*="view-once"],[data-testid*="view-once"]')){
      voiceRows.get(row)?.box.remove();voiceRows.delete(row);continue;
    }
    attachVoice(row,id);
  }
}
setInterval(scanVoices,1000);
