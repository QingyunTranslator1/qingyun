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
  box.style.cssText='display:block;box-sizing:border-box;clear:both;width:100%;min-width:0;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 sans-serif;margin:5px 0;user-select:text;color:inherit';
  const button=document.createElement('button'),label=document.createElement('div');
  label.setAttribute('role','status');
  button.type='button';
  button.setAttribute('aria-label','翻译语音');
  button.style.cssText='cursor:pointer;background:#086956;color:#f2fffb;border:1px solid #54bfa866;border-radius:20px;padding:4px 12px;display:inline-flex;gap:7px;align-items:center;min-height:28px;font:600 12px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;box-shadow:0 1px 3px #0002;transition:background .15s';
  const wave=document.createElement('span'),caption=document.createElement('span');
  wave.setAttribute('aria-hidden','true');
  wave.style.cssText='display:inline-flex;align-items:center;gap:2px;height:15px';
  for(const height of [5,10,15,9,5]){
    const bar=document.createElement('span');
    bar.style.cssText='width:2px;border-radius:2px;background:#a4f2d8;height:'+height+'px';
    wave.append(bar);
  }
  caption.textContent='翻译';
  button.append(wave,caption);
  button.onmouseenter=()=>{if(!button.disabled)button.style.background='#087c66'};
  button.onmouseleave=()=>{button.style.background='#086956'};
  label.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.55 "Segoe UI","Microsoft YaHei",sans-serif';
  function working(on){
    button.disabled=on;
    button.style.cursor=on?'progress':'pointer';
    button.style.opacity=on?'0.8':'1';
  }
  box.append(button,label);
  bubble.append(box);
  voiceRows.set(row,{id,box});
  const live=()=>row.isConnected&&row.dataset.id===id&&box.isConnected&&row.closest('#main');
  const display=r=>{
    if(!live()||!r?.text)return;
    button.hidden=!r.error;
    button.style.display=r.error?'inline-flex':'none';
    label.style.cssText='display:block;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;max-width:100%;'+
      (r.error?'font-size:12px;opacity:.85;margin-top:4px':'font-size:var(--qy-size,15px);font-weight:500;border-radius:10px;padding:7px 10px;background:var(--qy-paper,#123D35);color:var(--qy-ink,#ADFAE0)');
    const split=r.error?-1:r.text.indexOf('\n');
    if(split>0){
      const original=document.createElement('div'),translation=document.createElement('div');
      original.dir=translation.dir='auto';
      original.style.cssText='line-height:1.6;font-size:.94em;font-weight:400;opacity:.83;margin-bottom:5px;padding-bottom:5px;border-bottom:1px dashed color-mix(in srgb,currentColor 34%,transparent)';
      translation.style.cssText='line-height:1.6;font-size:1em';
      original.textContent=r.text.slice(0,split);
      translation.textContent=r.text.slice(split+1);
      label.replaceChildren(original,translation);
    }else label.textContent=r.text;
    caption.textContent=r.error?'重试':'翻译';
  };
  const send=async(action,audio)=>{
    const s=await voiceIPC({action:'state'});
    if(!live()||!s.active||!s.shown||s.engine==='off')return {error:true,text:'请先启用翻译服务'};
    return voiceIPC({action,id,audio,revision:s.revision,generation:s.generation});
  };
  const task=activeVoice.get(id);
  if(task){working(true);caption.textContent='翻译中…'}
  void (task||send('voiceRead')).then(r=>{if(task||!button.disabled)display(r)}).catch(()=>{}).finally(()=>{if(task)working(false)});
  button.onclick=async e=>{
    e.preventDefault();e.stopPropagation();
    if(!e.isTrusted||!live()||button.disabled)return;
    if(acquiring){label.textContent='请等待上一条语音加载完成';return}
    working(true);
    caption.textContent='加载中…';label.textContent='';
    const translate=async()=>{
      acquiring=true;
      let src;
      try{src=await voiceSource(row,id)}
      finally{acquiring=false}
      if(!src||!live())throw Error('unavailable');
      caption.textContent='翻译中…';
      const audio=await qyVoiceBytes(src);
      if(!live())return {};
      return send('voice',audio);
    };
    const job=translate().catch(err=>({error:true,text:err.message==='playing'?'请先暂停这条语音，再点击翻译':'无法读取这条语音，请确认语音已加载且不超过 8 分钟'}));
    activeVoice.set(id,job);
    try{
      const r=await job;
      display(r?.text?r:{error:true,text:'翻译未完成，请重试'});
    }finally{activeVoice.delete(id);working(false)}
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
