'use strict';
const {ipcRenderer}=require('electron');
if(process.isMainFrame && location.origin==='https://web.whatsapp.com') {
  let state,job,version=0,scanning=false;
  const seen=new WeakMap();
  let badge;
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
    if(next.display&&document.documentElement){
      const css=document.documentElement.style;
      css.setProperty('--qy-ink',next.display.ink);
      css.setProperty('--qy-paper',next.display.paper);
      css.setProperty('--qy-size',next.display.size+'px');
    }
    shown=next.shown;
    if(state?.revision===next.revision&&state.generation===next.generation){void scan();return;}
    badge?.remove();badge=null;
    state=next;
    document.querySelectorAll('[data-qy55]').forEach(el=>el.remove());
    void scan();
  }
  ipcRenderer.on('qy55:state',(_,next)=>update(next));
  let sequence=0;
  const sync=()=>{const token=++sequence;return invoke({action:'state'}).then(next=>{if(token===sequence)update(next)})};
  ipcRenderer.on('qy55:visible',(_,on)=>{sequence++;shown=on;if(on)void sync();});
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
  function bubbleDirection(row,id,rules){
    if(id.startsWith('true_'))return 'outgoing';
    if(id.startsWith('false_'))return 'incoming';
    if(row.matches('.message-in'))return 'incoming';
    if(row.matches('.message-out'))return 'outgoing';
    // Newer layouts put the check marks next to the text, outside its wrapper.
    const bubble=row.closest('[data-testid="msg-container"],[role="row"],[data-id]')||row;
    if(bubble.querySelector('[data-icon="msg-check"],[data-icon="msg-dblcheck"],[data-icon="msg-dblcheck-ack"],[data-testid="msg-dblcheck"]'))return 'outgoing';
    // Both display policies use the same translation target. Never infer
    // permission for an ambiguous bubble when just one direction is enabled.
    return rules.incoming===true&&rules.outgoing===true?'incoming':null;
  }
  const rowsSelector='#main :is(.message-in,.message-out,[data-id^="true_"],[data-id^="false_"],[data-testid="msg-container"])';
  function messageBody(row){
    const wrap=row.hasAttribute?.("data-pre-plain-text")?row:row.querySelector("[data-pre-plain-text]");
    const selector='.selectable-text,[data-testid="msg-text"],[data-testid="selectable-text"],[data-lexical-text="true"]';
    return wrap?.querySelector?.(selector)||row.querySelector(selector)||
      wrap?.querySelector?.('span[dir],div[dir]')||wrap;
  }
  // Chromium innerText inserts two newlines between adjacent <p>s.
  // Read Lexical blocks once, preserving explicit empty paragraphs.
  const canonical=value=>value.replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').replace(/[\u200b\ufeff]/g,'');
  const compact=value=>canonical(value).replace(/\n(?:[^\S\n]*\n)+/gu,'\n\n').trim();
  function draftText(box){
    const blocks=Array.from(box.childNodes||[]);
    if(!blocks.length||!blocks.every(n=>n.nodeName==='P'||n.nodeName==='DIV'))
      return canonical(box.innerText||'');
    function contents(n){
      if(n.nodeType===3)return n.nodeValue;
      if(n.nodeName==='BR')return n.nextSibling?'\n':'';
      return Array.from(n.childNodes||[],contents).join('');
    }
    return canonical(blocks.map(contents).join('\n'));
  }
  const readText=body=>(body?.innerText||body?.textContent||'').trim();
  function status(label){
    if(!document.body||!editor()){badge?.remove();badge=null;return;}
    if(!badge?.isConnected){
      badge=document.createElement('div');
      badge.style.cssText='position:fixed;left:50%;bottom:78px;z-index:99990;padding:3px 9px;border-radius:10px;background:#134e45;color:white;font:12px sans-serif;pointer-events:none';
      document.body.append(badge);
    }
    if(badge.textContent!==label){
      badge.textContent=label;
      badge.style.opacity='1';
      if(typeof setTimeout==='function'){
        const current=badge;
        current.style.transition='opacity .25s';
        setTimeout(()=>{if(current.textContent===label)current.style.opacity='0'},2600);
      }
    }
  }
  function display(body,entry){
    const el=document.createElement('span');
    el.dataset.qy55='1';
    el.dir='auto';
    el.style.cssText='display:block!important;clear:both;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;box-sizing:border-box;max-width:100%;margin:6px 0 3px;padding:5px 10px;border-radius:9px;font-size:var(--qy-size,15px);font-weight:500;line-height:1.6;color:var(--qy-ink,#ADFAE0);background:var(--qy-paper,#123D35);visibility:visible';
    if(entry.result.uncertain){
      const button=document.createElement('button');
      button.type='button';
      button.style.cssText='background:#086956;color:white;border:1px solid #54bfa866;border-radius:15px;padding:4px 10px;font-size:12px;cursor:pointer';
      const reason=entry.result.reason||'翻译未完成';
      button.textContent=reason+'  ·  重试';
      button.onclick=e=>{
        e.preventDefault();e.stopPropagation();
        if(!e.isTrusted||seen.get(body)!==entry||entry.s!==state||!shown||readText(body)!==entry.text||chat()!==entry.chat)return;
        entry.retry=true;
        button.disabled=true;
        button.textContent='正在重试…';
        void scan();
      };
      el.append(button);
    }else el.textContent=compact(entry.result.text);
    // Stay inside the message text column, before the timestamp.
    entry.el?.remove();
    body.after(el);
    entry.el=el;
  }
  async function scan(){
    const s=state;
    if(scanning||!s?.active||s.engine==='off'||!shown)return;
    scanning=true;
    try{
      const visited=new Set();
      const rows=document.querySelectorAll(rowsSelector+',#main [data-pre-plain-text]');
      let english=0,done=0,held=0,disabled=0,unchanged=0,problem='';
      for(const candidate of rows){
        if(state!==s||!shown)break;
        const row=candidate.closest?.('.message-in,.message-out')||candidate;
        const body=messageBody(row);
        if(!body||visited.has(body))continue;
        visited.add(body);
        const id=messageId(row);
        const direction=bubbleDirection(row,id,s.rules);
        const text=readText(body);
        let entry=seen.get(body);
        if(entry&&(entry.s!==s||entry.text!==text||entry.id!==id||entry.chat!==chat())){
          entry.el?.remove();seen.delete(body);entry=null;
        }
        if(!text||text.length>12000||!/[a-z]/i.test(text))continue;
        const rect=body.getClientRects().length?body.getBoundingClientRect():row.getBoundingClientRect();
        if(rect.bottom<=0||rect.top>=innerHeight)continue;
        english++;
        if(!direction){
          if(!s.rules.incoming&&!s.rules.outgoing)disabled++;
          else problem='单向设置 · 方向不明已跳过';
          continue;
        }
        if(!s.rules[direction]){disabled++;continue;}
        if(!entry||entry.retry){
          const name=chat();
          const retry=entry?.retry===true;
          if(entry)entry.retry=false;
          status('正在翻译 · '+english);
          const result=await invoke({revision:s.revision,generation:s.generation,action:'translate',
            chat:name||id.slice(0,256),id:id.slice(0,256),text,direction,retry});
          if(!body.isConnected||state!==s||!shown||chat()!==name||messageId(row)!==id||readText(body)!==text)continue;
          entry?.el?.remove();
          if(result.busy||result.inactive||result.error||result.skip){
            problem=result.busy?'服务忙':result.inactive?'会话未激活':result.skip?'规则跳过':'请求失败';
            
            if(result.inactive){void sync();break}
            if(result.busy)break;
            continue;
          }
          entry={s,id,text,chat:name,result};
          seen.set(body,entry);
        }
        if(entry.result.uncertain)held++;
        else if(!entry.result.text||entry.result.text===text){unchanged++;continue;}
        else done++;
        if(!entry.el?.isConnected||('previousElementSibling' in entry.el&&entry.el.previousElementSibling!==body))display(body,entry);
      }
      if(state!==s||!shown)return;
      const summary=['英文 '+english,'已译 '+done];
      if(!rows.length)summary.push('WS01');
      else if(!visited.size)summary.push('WS02');
      if(disabled)summary.push('规则关闭 '+disabled);
      if(held)summary.push('待重试 '+held);
      if(unchanged)summary.push('返回原文 '+unchanged);
      if(problem)summary.push(problem);
      status(summary.join(' · '));
    }catch{status('消息处理异常 · WS03');}
    finally{scanning=false;}
  }
  setInterval(()=>{if(!state||!shown)void sync();else void scan();},1200);
  document.addEventListener('input',e=>{if(!writing&&e.isTrusted&&editor()?.contains(e.target))version++;},true);
  let failedDraft,rejectedPaste;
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
  function fallback(text,box,name,s){
    document.getElementById('qy55-copy')?.remove();
    const panel=document.createElement('div');
    panel.id='qy55-copy';
    panel.style.cssText='position:fixed;bottom:95px;right:24px;z-index:99999;background:#165946;color:white;padding:12px;border-radius:10px;width:min(380px,75vw)';
    const previous=draftText(box);
    rejectedPaste={box,name,previous,text,s};
    panel.textContent='未发送，输入框内容不一致。可重新填入或复制下方全文。';
    const field=document.createElement('textarea');
    field.readOnly=true;
    field.value=text;
    field.style.cssText='display:block;width:100%;height:88px;background:white;color:#222;user-select:text';
    const retry=document.createElement('button');
    retry.type='button';
    retry.textContent='重新填入全文';
    retry.style.cssText='margin:8px 12px 0 0;padding:6px 12px;border-radius:14px;background:#c8ffec;color:#124d41';
    retry.onclick=async event=>{
      event.preventDefault();event.stopPropagation();
      if(!event.isTrusted||job)return;
      const at=version;
      const valid=()=>state===s&&box===editor()&&chat()===name&&shown&&version===at&&document.hasFocus();
      if(!valid()||draftText(box)!==previous){panel.remove();return note('草稿已变化，请核对后再操作。');}
      job=true;
      try{
        if(await replaceDraft(box,previous,text,valid)){
          rejectedPaste=undefined;
          panel.remove();
          note('英文已填入，请核对后手动发送。');
        }else if(valid())fallback(text,box,name,s);
      }catch{note('未写入，请手动复制完整译文。');}
      finally{job=false;}
    };
    const close=document.createElement('button');
    close.textContent='关闭';
    close.onclick=()=>panel.remove();
    panel.append(field,retry,close);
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
    if(!live()||draftText(box)!==original)return false;
    const selection=getSelection();
    if(selection.anchorNode&&(!box.contains(selection.anchorNode)||!box.contains(selection.focusNode)))return false;
    if(typeof DataTransfer==='function'&&typeof ClipboardEvent==='function'){
      const data=new DataTransfer();
      data.setData('text/plain',english);
      edit(()=>box.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true,composed:true})));
      await settle();
    }
    for(let n=0;n<5&&live()&&draftText(box)===original;n++)await settle();
    if(live()&&draftText(box)===original){
      select();
      edit(()=>document.execCommand('insertText',false,english));
      await settle();
    }
    for(let n=0;n<8&&live()&&draftText(box).trim()!==english;n++)await settle();
    return live()&&draftText(box).trim()===english;
  }
  async function intercept(e) {
    const box=editor();
    if(!box||!e.isTrusted)return;
    if(e.type==='keydown') {
      if(e.key!=='Enter'||e.shiftKey||e.isComposing||!box.contains(e.target))return;
    } else if(!send()?.contains(e.target))return;
    const text=draftText(box);
    const s=state;
    if(job){e.preventDefault();e.stopImmediatePropagation();return;}
    if(rejectedPaste?.box===box&&rejectedPaste.name===chat()&&rejectedPaste.previous===text&&
       rejectedPaste.s===s&&!/\p{Script=Han}/u.test(text)){
      e.preventDefault();e.stopImmediatePropagation();
      return fallback(rejectedPaste.text,box,rejectedPaste.name,s);
    }
    rejectedPaste=undefined;
    if(!/\p{Script=Han}/u.test(text)||s?.engine==='off'||s?.rules?.draft===false)return;
    e.preventDefault();e.stopImmediatePropagation();
    const name=chat(),at=version;
    if(!name)return note('无法确认当前聊天对象，未发送。');
    if(!s?.active){void sync();return note('正在同步翻译设置，请稍后重试。');}
    if(text.length>12000)return note('草稿超过 12000 字符，请拆成两条发送。');
    if(box.querySelector('img,[contenteditable=false]'))
      return note('当前仅支持普通文字，未发送。');
    job=true;
    try {
      const live=()=>state===s&&box===editor()&&chat()===name&&shown&&document.hasFocus();
      const req={revision:s.revision,generation:s.generation};
      const retry=failedDraft?.name===name&&failedDraft.text===text&&failedDraft.s===s;
      failedDraft=undefined;
      const draft={...req,action:'translate',direction:'draft',id:'draft',chat:name,text:compact(text),retry};
      let result=await invoke(draft);
      for(let i=0;result.busy&&i<10&&live()&&version===at;i++){
        await new Promise(resolve=>setTimeout(resolve,200));
        if(live()&&version===at)result=await invoke(draft);
      }
      if(result.busy)return note('翻译服务忙，请稍后重试。');
      if(result.uncertain){
        if(result.duplicate&&live()&&version===at)failedDraft={s,name,text};
        return note((result.reason||'翻译未返回结果，请稍后重试')+'。草稿未发送。');
      }
      if(result.inactive||result.error){void sync();return note('翻译状态已变化，请重新发送。');}
      if(!live()||version!==at||draftText(box)!==text)return note('会话或草稿已变化，未发送。');
      if(!result.text||/\p{Script=Han}/u.test(result.text))return note('翻译未完成，未发送。');
      result.text=compact(result.text);
      const valid=()=>live()&&version===at;
      let written=false;
      try{written=await replaceDraft(box,text,result.text,valid);}catch{}
      if(!valid())return note('会话或草稿已变化，未发送。');
      if(!written)return fallback(result.text,box,name,s);
      if(s.rules.preview)return note('英文已填入，请核对后再次发送。');
      const ready=version;
      const answer=await invoke({...req,action:'confirm'});
      if(!answer.ok||!live()||version!==ready||draftText(box).trim()!==result.text)
        return note('请核对当前会话和草稿，未自动发送。');
      const button=send();
      if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')
        return note('英文已填入，请手动发送。');
      button.click();
    } finally {job=false;}
  }
  for(const type of ['keydown','click']) window.addEventListener(type,intercept,true);
}
