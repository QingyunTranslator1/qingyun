function connectVoice(requestVoice:(audio:Uint8Array)=>Promise<{text?:string}>) {
  let panel:HTMLDivElement|undefined;
  const launcher=document.createElement('button');
  launcher.type='button';
  launcher.textContent='语音翻译';
  launcher.style.cssText='position:fixed;right:14px;bottom:96px;z-index:2147483646;background:#174f47;color:#fff;padding:7px 12px;border:0;border-radius:18px;cursor:pointer;font:13px sans-serif';
  function mount(){if(document.body&&!launcher.isConnected)document.body.append(launcher)}
  if(document.body)mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
  launcher.onclick=e=>{
    if(!e.isTrusted)return;
    const playing=Array.from(document.querySelectorAll('audio')).find(item=>!item.paused&&item.currentSrc);
    openVoice(playing);
  };
  document.addEventListener('play',event=>{
    if(event.target instanceof HTMLAudioElement)openVoice(event.target);
  },true);
  function openVoice(audio?:HTMLAudioElement){
    panel?.remove();
    const src=audio?.currentSrc||'';
    const box=document.createElement('div');
    panel=box;
    box.style.cssText='position:fixed;right:18px;bottom:124px;z-index:2147483647;background:#154842;color:white;padding:12px;border-radius:10px;max-width:340px;max-height:35vh;overflow:auto;white-space:pre-wrap';
    const close=document.createElement('button'),go=document.createElement('button'),result=document.createElement('div');
    close.textContent='关闭';
    close.onclick=()=>box.remove();
    go.textContent='本机识别并翻译语音';
    const pick=document.createElement('input');
    pick.type='file';
    pick.accept='audio/*,.opus,.ogg,.m4a,.wav,.mp3';
    pick.hidden=true;
    const fileButton=document.createElement('button');
    fileButton.textContent='选择已保存的语音';
    fileButton.onclick=e=>{if(e.isTrusted)pick.click()};
    pick.onchange=()=>{const file=pick.files?.[0];if(file)void processAudio(file)};
    go.hidden=!src;
    if(!src)result.textContent='请播放语音，或选择文件。本机识别后将文字提交给当前翻译服务。';
    go.onclick=e=>{if(e.isTrusted&&audio?.currentSrc===src)void processAudio()};
    async function processAudio(file?:File){
      fileButton.disabled=true;
      go.disabled=true;
      result.textContent='正在识别…';
      try{
        if(file&&file.size>16000000)throw Error();
        if(!file&&!/^(blob:|attachment:|data:audio\/)/.test(src))throw Error();
        const raw=file?await file.arrayBuffer():await (await fetch(src)).arrayBuffer();
        if(raw.byteLength>16000000)throw Error();
        const ctx=new OfflineAudioContext(1,1,16000);
        const decoded=await ctx.decodeAudioData(raw);
        const samples=decoded.getChannelData(0);
        if(samples.length>16000*480)throw Error();
        const bytes=new Uint8Array(44+samples.length*2);
        const view=new DataView(bytes.buffer);
        bytes.set(new TextEncoder().encode('RIFF    WAVEfmt '));
        bytes.set(new TextEncoder().encode('data'),36);
        view.setUint32(4,bytes.length-8,true);
        view.setUint32(16,16,true);
        view.setUint16(20,1,true);
        view.setUint16(22,1,true);
        view.setUint32(24,16000,true);
        view.setUint32(28,32000,true);
        view.setUint16(32,2,true);
        view.setUint16(34,16,true);
        view.setUint32(40,bytes.length-44,true);
        samples.forEach((v,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,v))*32767,true));
        if(!box.isConnected||(!file&&src!==audio?.currentSrc))return;
        result.textContent=(await requestVoice(bytes)).text||'未识别到语音，请重新播放';
      }catch{result.textContent='无法读取语音，请下载后重播，最长 8 分钟'}
      finally{go.disabled=fileButton.disabled=false;pick.value=''}
    };
    for(const button of [go,fileButton,close]){
      button.type='button';
      button.style.cssText='color:white;background:#21665c;border:0;padding:7px;cursor:pointer;margin:3px';
    }
    box.append(go,fileButton,pick,close,result);
    document.body.append(box);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)panel?.remove();else mount()});
}
