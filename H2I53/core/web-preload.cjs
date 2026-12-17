'use strict';
const {ipcRenderer}=require('electron');
if(process.isMainFrame && location.origin==='https://web.whatsapp.com') {
  let state,job,version=0,scanning=false;
  const seen=new WeakMap();
  const editor=()=>document.querySelector('#main footer [contenteditable="true"][role="textbox"]');
  const chat=()=>document.querySelector('#main header [title]')?.title;
  const send=()=>document.querySelector('#main footer [data-icon="send"]')?.closest('button,[role="button"]');
  const invoke=req=>ipcRenderer.invoke('qy55:web',req).catch(()=>({error:true}));
  function update(next) {
    if(state && next.revision<=state.revision)return;
    state=next;
    document.querySelectorAll('[data-qy55]').forEach(el=>el.remove());
    void scan();
  }
  ipcRenderer.on('qy55:state',(_,next)=>update(next));
  void invoke({action:'state'}).then(update);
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
  async function scan() {
    const s=state;
    if(scanning||!s?.active||s.engine==='off'||!document.hasFocus())return;
    scanning=true;
    try {
      for(const row of document.querySelectorAll('#main .message-in,#main .message-out')) {
        if(state!==s||!document.hasFocus())break;
        const direction=row.matches('.message-in')?'incoming':'outgoing';
        if(!s.rules[direction]||row.querySelector('[data-qy55]'))continue;
        const id=row.closest('[data-id]')?.dataset.id||row.querySelector('[data-id]')?.dataset.id;
        const body=row.querySelector('[data-pre-plain-text] span.selectable-text');
        const text=body?.innerText;
        if(!id||!text||text.length>4000||!/[a-z]/i.test(text)||!body.checkVisibility())continue;
        const rect=body.getBoundingClientRect();
        if(rect.bottom<=0||rect.top>=innerHeight)continue;
        const before=seen.get(body);
        if(before?.s===s&&before.text===text&&before.id===id)continue;
        seen.set(body,{s,text,id});
        const result=await invoke({...s,action:'translate',chat:chat()||id,id,text,direction});
        if(result.busy||result.error){seen.delete(body);break;}
        if(!body.isConnected||state!==s||body.innerText!==text||!result.text||text===result.text)continue;
        const el=document.createElement('span');
        el.dataset.qy55='1';
        el.style.cssText='display:block;border-top:1px solid #80808055;margin-top:5px;padding-top:4px;opacity:.85;white-space:pre-wrap;user-select:none';
        el.textContent=result.text;
        body.after(el);
      }
    } finally {scanning=false;}
  }
  setInterval(scan,1200);
  document.addEventListener('input',()=>version++,true);
  document.addEventListener('pointerdown',()=>version++,true);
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
    const name=chat(),at=version,button=send();
    if(!name||!s?.active||!button||text.length>4000||box.querySelector('img,[contenteditable=false]'))
      return note('当前仅支持普通文字，未发送。');
    job=true;
    try {
      const live=()=>state===s&&box===editor()&&chat()===name&&document.hasFocus()&&button===send();
      const req={revision:s.revision,generation:s.generation};
      const result=await invoke({...req,action:'translate',direction:'draft',id:'draft',chat:name,text});
      if(!live()||version!==at||box.innerText!==text)return note('会话或草稿已变化，未发送。');
      if(!result.text||/\p{Script=Han}/u.test(result.text))return note('翻译未完成，未发送。');
      box.focus();
      const range=document.createRange();
      range.selectNodeContents(box);
      const selection=getSelection();
      selection.removeAllRanges();selection.addRange(range);
      if(!document.execCommand('insertText',false,result.text))return note('请检查草稿，未发送。');
      if(s.rules.preview)return note('请核对英文，再次发送。');
      const ready=version;
      const answer=await invoke({...req,action:'confirm'});
      if(!answer.ok||!live()||version!==ready||box.innerText.trim()!==result.text.trim())
        return note('请核对当前会话和草稿，未自动发送。');
      button.click();
    } finally {job=false;}
  }
  for(const type of ['keydown','click']) window.addEventListener(type,intercept,true);
}
