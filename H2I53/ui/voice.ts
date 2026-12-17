function connectVoice(requestVoice:(audio:Uint8Array)=>Promise<{text?:string}>) {
  let panel:HTMLDivElement|undefined;
  document.addEventListener('play',event=>{
    const audio=event.target;
    if(!(audio instanceof HTMLAudioElement))return;
    panel?.remove();
    const src=audio.currentSrc;
    const box=document.createElement('div');
    panel=box;
    box.style.cssText='position:fixed;right:18px;bottom:124px;z-index:2147483647;background:#154842;color:white;padding:12px;border-radius:10px;max-width:340px;max-height:35vh;overflow:auto;white-space:pre-wrap';
    const close=document.createElement('button'),go=document.createElement('button'),result=document.createElement('div');
    close.textContent='关闭';
    close.onclick=()=>box.remove();
    go.textContent='本机识别并翻译语音';
    go.onclick=async e=>{
      if(!e.isTrusted||audio.currentSrc!==src)return;
      go.disabled=true;
      result.textContent='正在识别…';
      try{
        if(!/^(blob:|attachment:|data:audio\/)/.test(src))throw Error();
        const raw=await (await fetch(src)).arrayBuffer();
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
        if(!box.isConnected||src!==audio.currentSrc)return;
        result.textContent=(await requestVoice(bytes)).text||'未识别到语音，请重新播放';
      }catch{result.textContent='无法读取语音，请下载后重播，最长 8 分钟'}
      finally{go.disabled=false}
    };
    box.append(go,close,result);
    document.body.append(box);
  },true);
  window.addEventListener('blur',()=>panel?.remove());
}
