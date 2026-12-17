'use strict';
const {ipcRenderer}=require('electron');
if(process.isMainFrame && location.origin==='https://web.whatsapp.com') {
  let state,job,version=0,scanning=false;
  const seen=new WeakMap();
  let shown=false;
  const editor=()=>document.querySelector('#main footer [contenteditable="true"][role="textbox"],#main footer [contenteditable="true"][data-lexical-editor]');
  const chat=()=>{
    const h=document.querySelector('#main header');
    const title=h?.querySelector('[data-testid="conversation-info-header-chat-title"],span[title],span[dir="auto"],[title]');
    return (title?.title||title?.textContent||'').trim().slice(0,256);
  };
  const send=()=>document.querySelector('#main footer :is([data-icon="send"],[data-icon="send-filled"],[data-icon="wds-ic-send"],[data-icon$="-send-filled"],[data-testid="send"],[aria-label="Send"],[aria-label="发送"],[aria-label="傳送"])')?.closest('button,[role="button"]');
  const invoke=req=>ipcRenderer.invoke('qy55:web',req).catch(()=>({error:true}));
  function update(next) {
    if(!next?.rules||!Number.isInteger(next.revision)||state&&next.revision<state.revision)return;
    shown=next.shown;
    if(state?.revision===next.revision){void scan();return;}
    state=next;
    document.querySelectorAll('[data-qy55]').forEach(el=>el.remove());
    void scan();
  }
  ipcRenderer.on('qy55:state',(_,next)=>update(next));
  const sync=()=>invoke({action:'state'}).then(update);
  ipcRenderer.on('qy55:visible',(_,on)=>{shown=on;if(on)void sync();});
  window.addEventListener('focus',sync);
  window.addEventListener('DOMContentLoaded',sync);
  void sync();
  function note(message) {
    let bar=document.querySelector('#qy55-status');
    if(!bar) {
      bar=document.createElement('div');
      bar.id='qy55-status';
      bar.style.cssText='position:fixed;bottom:88px;right:20px;z-index:99999;background:#165946;color:white;padding:10px;border-radius:8px;pointer-events:none';
      document.body.append(bar);
    }
    bar.textContent=message;
    setTimeout(()=>bar.remove(),4500);
  }
  const messageId=row=>(row.closest('[data-id]')||row.querySelector('[data-id]'))?.dataset?.id||'visible-message';
  const rowsSelector='#main :is(.message-in,.message-out,[data-id^="true_"],[data-id^="false_"])';
  function messageBody(row){
    const container=row.querySelector('[data-pre-plain-text]')||row;
    return container.querySelector?.('[data-testid="msg-text"],.selectable-text,[data-testid="selectable-text"]')||
      row.querySelector('[data-testid="msg-text"],.selectable-text,[data-pre-plain-text] [dir="auto"]');
  }
  const readText=body=>(body?.innerText||body?.textContent||'').trim();
  let warnedRules,missingSince=0;

  let lastWarning=0;
  function warn(message){
    if(Date.now()-lastWarning>30000){lastWarning=Date.now();note(message);}
  }
  async function scan() {
    const s=state;
    if(scanning||!s?.active||s.engine==='off'||!shown)return;
    scanning=true;
    try {
      const visited=new Set();
      const rows=document.querySelectorAll(rowsSelector);
      let recognized=false;
      for(const row of rows) {
        if(state!==s||!shown)break;
        const id=messageId(row);
        const direction=id.startsWith('true_')?'outgoing':id.startsWith('false_')?'incoming':
          row.matches('.message-in')?'incoming':'outgoing';
        if(!s.rules[direction]){
          recognized=true;
          if(direction==='outgoing'&&warnedRules!==s){
            warnedRules=s;
            note('已发英文对照已关闭，请在本账号翻译设置中开启。');
          }
          continue;
        }
        const body=messageBody(row);
        if(!body||visited.has(body))continue;
        recognized=true;
        visited.add(body);
        const text=readText(body);
        const before=body&&seen.get(body);
        const old=row.querySelector('[data-qy55]');
        if(old&&before?.id===id&&before.text===text&&before.s===s)continue;
        old?.remove();
        if(!id||!text||text.length>4000||!/[a-z]/i.test(text))continue;
        const rect=body.getClientRects().length?body.getBoundingClientRect():row.getBoundingClientRect();
        if(rect.bottom<=0||rect.top>=innerHeight)continue;
        if(before?.s===s&&before.text===text&&before.id===id&&before.skip)continue;
        const result=await invoke({revision:s.revision,generation:s.generation,action:'translate',
          chat:chat()||id.slice(0,256),id:id.slice(0,256),text,direction});
        if(result.busy||result.inactive)break;
        if(result.error){warn('历史消息翻译失败，请检查翻译设置。');break;}
        if(!body.isConnected||state!==s||messageId(row)!==id||readText(body)!==text)continue;
        if(result.uncertain)warn('部分消息翻译失败，请检查密钥、额度和网络。');
        const skip=!result.text||text===result.text;
        seen.set(body,{s,text,id,skip});
        if(skip)continue;
        const el=document.createElement('span');
        el.dataset.qy55='1';
        el.style.cssText='display:block;border-top:1px solid #80808055;margin-top:5px;padding-top:4px;opacity:.85;white-space:pre-wrap;user-select:none';
        el.textContent=result.text;
        el.dir='auto';
        const anchor=body.closest?.('[data-pre-plain-text]')||body;
        anchor.after(el);
      }
      if(recognized||!editor()||state!==s)missingSince=0;
      else if(!missingSince)missingSince=Date.now();
      else if(Date.now()-missingSince>5000){
        warn(rows.length?'未识别到历史消息正文（WS02）':'未找到历史消息气泡（WS01）');
        missingSince=Date.now()+120000;
      }
    } finally {scanning=false;}
  }
  setInterval(()=>{if(!state)void sync();else void scan();},1200);
  document.addEventListener('input',()=>{if(!writing)version++;},true);
  let writing=false;
  function edit(fn){
    writing=true;
    try{return fn();}finally{writing=false;}
  }
  document.addEventListener('pointerdown',event=>{
    version++;
    const panel=document.getElementById('qy55-copy');
    if(panel&&!panel.contains(event.target))panel.remove();
  },true);
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  function fallback(text){
    document.getElementById('qy55-copy')?.remove();
    const panel=document.createElement('div');
    panel.id='qy55-copy';
    panel.style.cssText='position:fixed;bottom:95px;right:24px;z-index:99999;background:#165946;color:white;padding:12px;border-radius:10px;width:min(380px,75vw)';
    panel.textContent='未发送，请复制英文并替换原草稿。';
    const field=document.createElement('textarea');
    field.readOnly=true;
    field.value=text;
    field.style.cssText='display:block;width:100%;height:88px;background:white;color:#222;user-select:text';
    const close=document.createElement('button');
    close.textContent='关闭';
    close.onclick=()=>panel.remove();
    panel.append(field,close);
    document.body.append(panel);
    field.select();
    setTimeout(()=>panel.remove(),30000);
  }
  async function replaceDraft(box,original,english,live){
    box.focus();
    const select=()=>{
      const range=document.createRange();
      range.selectNodeContents(box);
      const selection=getSelection();
      selection.removeAllRanges();selection.addRange(range);
    };
    select();
    await settle();
    if(!live()||box.innerText!==original)return false;
    const selection=getSelection();
    if(selection.anchorNode&&(!box.contains(selection.anchorNode)||!box.contains(selection.focusNode)))return false;
    if(typeof DataTransfer==='function'&&typeof ClipboardEvent==='function'){
      const data=new DataTransfer();
      data.setData('text/plain',english);
      edit(()=>box.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true,composed:true})));
      await settle();
    }
    if(live()&&box.innerText===original){
      select();
      edit(()=>document.execCommand('insertText',false,english));
      await settle();
    }
    return live()&&box.innerText.trim()===english.trim();
  }
  async function intercept(e) {
    const box=editor();
    if(!box||!e.isTrusted)return;
    if(e.type==='keydown') {
      if(e.key!=='Enter'||e.shiftKey||e.isComposing||!box.contains(e.target))return;
    } else if(!send()?.contains(e.target))return;
    const text=box.innerText;
    const s=state;
    if(!/\p{Script=Han}/u.test(text)||s?.engine==='off'||s?.rules?.draft===false)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(job)return;
    const name=chat(),at=version;
    if(!name)return note('无法确认当前聊天对象，未发送。');
    if(!s?.active){void sync();return note('正在同步翻译设置，请稍后重试。');}
    if(text.length>4000||box.querySelector('img,[contenteditable=false]'))
      return note('当前仅支持普通文字，未发送。');
    job=true;
    try {
      const live=()=>state===s&&box===editor()&&chat()===name&&shown&&document.hasFocus();
      const req={revision:s.revision,generation:s.generation};
      const draft={...req,action:'translate',direction:'draft',id:'draft',chat:name,text};
      let result=await invoke(draft);
      for(let i=0;result.busy&&i<10&&live()&&version===at;i++){
        await new Promise(resolve=>setTimeout(resolve,200));
        if(live()&&version===at)result=await invoke(draft);
      }
      if(result.busy)return note('翻译服务忙，请稍后重试。');
      if(result.uncertain)return note('翻译服务未返回结果，请检查密钥、网络和额度。');
      if(result.inactive||result.error){void sync();return note('翻译状态已变化，请重新发送。');}
      if(!live()||version!==at||box.innerText!==text)return note('会话或草稿已变化，未发送。');
      if(!result.text||/\p{Script=Han}/u.test(result.text))return note('翻译未完成，未发送。');
      const valid=()=>live()&&version===at;
      let written=false;
      try{written=await replaceDraft(box,text,result.text,valid);}catch{}
      if(!valid())return note('会话或草稿已变化，未发送。');
      if(!written)return fallback(result.text);
      if(s.rules.preview)return note('英文已填入，请核对后再次发送。');
      const ready=version;
      const answer=await invoke({...req,action:'confirm'});
      if(!answer.ok||!live()||version!==ready||box.innerText.trim()!==result.text.trim())
        return note('请核对当前会话和草稿，未自动发送。');
      const button=send();
      if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')
        return note('英文已填入，请手动发送。');
      button.click();
    } finally {job=false;}
  }
  for(const type of ['keydown','click']) window.addEventListener(type,intercept,true);
}
