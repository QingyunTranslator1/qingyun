// SPDX-License-Identifier: AGPL-3.0-only
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

type State = {revision:number; display?:{ink:string;paper:string;size:number}; generation?:number; active:boolean; engine?:string; rules?:Record<string,boolean>};
type Answer = {error?:boolean; text?:string; busy?:boolean; uncertain?:boolean; blocked?:boolean; ok?:boolean; skip?:boolean};
type Call = (request:Record<string,unknown>)=>Promise<Answer>;
let invoke:Call = async()=>({});
let state:State = {revision:-1,active:false};
const observers = new Set<()=>void>();
const snapshot = () => state;
function subscribe(fn:()=>void) {
  observers.add(fn);
  return () => { observers.delete(fn); };
}
export function qy53Connect(call:Call) {
  invoke = call;

}
export function qy53State(next:State) {
  if(next.revision<state.revision)return;
  if(next.display&&typeof document!=='undefined'&&document.documentElement){
    const css=document.documentElement.style;
    css.setProperty('--qy-ink',next.display.ink);
    css.setProperty('--qy-paper',next.display.paper);
    css.setProperty('--qy-size',String(next.display.size)+'px');
  }
  if(next.revision===state.revision)return;
  state=next;
  observers.forEach(fn=>fn());
}
const enabled=(s:State)=>s.active && (s.engine==='deepl'||s.engine==='google');
const chinese=/[\p{Script=Han}\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/u;
function call(s:State,req:Record<string,unknown>):Promise<Answer> {
  return invoke({action:'translate',revision:s.revision,generation:s.generation,...req}).catch(()=>({}));
}

// Queue visible bubbles in a single lane. A draft may use the second slot.
let tail=Promise.resolve();
type Row={chat:string; id:string; direction:string; text:string};
export function Qy53Bubble({chat,id,direction,text}:Row) {
  const s=useSyncExternalStore(subscribe,snapshot);
  const ref=useRef<HTMLSpanElement>(null);
  const [value,setValue]=useState('');
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  const retryOnce=useRef(false);
  useLayoutEffect(()=>{
    const node=ref.current;
    setValue('');
    setFailed(false);
    if (!node || !enabled(s) || s.rules?.[direction]===false) return;
    let visible=false, disposed=false, queued=false, done=false;
    const observer=new IntersectionObserver(entries=>{
      visible=entries.some(x=>x.isIntersecting);
      if (!visible || done || queued) return;
      queued=true;
      tail=tail.then(async()=>{
        queued=false;
        if (disposed || !visible || done || state!==s) return;
        done=true;
        const manual=retryOnce.current;
        retryOnce.current=false;
        const answer=await call(s,{chat,id,direction,text,retry:manual});
        if (disposed || state!==s || answer.skip) return;
        if (answer.text) {
          if (answer.text!==text) setValue(answer.text.replace(/\r\n?/g,'\n').replace(/\n(?:[^\S\n]*\n)+/gu,'\n\n').trim());
        } else {
          setFailed(true);
          setValue(answer.uncertain?'未确认结果，重试可能计费':'翻译暂不可用');
        }
      }).catch(()=>{});
    });
    observer.observe(node);
    return ()=>{disposed=true;observer.disconnect();};
  },[chat,id,text,direction,s,attempt]);
  if (!enabled(s) || s.rules?.[direction]===false) return null;
  return <span ref={ref} dir="auto" style={{display:'block',whiteSpace:'pre-wrap',overflowWrap:'anywhere',
    clear:'both',boxSizing:'border-box',maxWidth:'100%',minHeight:1,lineHeight:1.6,
    color:'var(--qy-ink,#D6E6FF)',fontSize:'var(--qy-size,15px)',fontWeight:500,
    backgroundColor:value?'var(--qy-paper,#21334F)':'transparent',
    borderRadius:9,marginTop:value?6:0,padding:value?'5px 10px':0}}>
    {value}{failed && <button type="button" onClick={e=>{
      e.stopPropagation(); retryOnce.current=true; retry(n=>n+1);
    }}>重试</button>}
  </span>;
}

type Draft={translated?:string; text:string; version:number; plain:boolean};
type Input={
  submit:()=>void;
  setContents:(value:string,ranges?:undefined,end?:boolean)=>void;
  focus:()=>void;
  qyDraft?:()=>Draft;
};
export function useQy53Send(chat:string,scope:string,input:{current:Input|null}) {
  const s=useSyncExternalStore(subscribe,snapshot);
  const [note,show]=useState('');
  const original=useRef<string|null>(null);
  const sequence=useRef(0);
  const waiting=useRef(false);
  const ticket=useRef<Draft|null>(null);
  const retry=useRef<string|null>(null);
  const readyAt=useRef(0);
  function interrupt() {
    sequence.current++;
    waiting.current=false;
    ticket.current=null;
    retry.current=null;
    show('');
  }
  function cancel() {
    interrupt();
    original.current=null;
    readyAt.current=0;
  }
  useLayoutEffect(()=>{
    cancel();
    return ()=>{sequence.current++;ticket.current=null;};
  },[chat,scope,s]);

  function restore():boolean {
    const source=original.current;
    if (source===null && !waiting.current && !note) return false;
    cancel();
    if (source!==null && input.current && state===s && enabled(s)) {
      input.current.setContents(source,undefined,true);
      input.current.focus();
    }
    return true;
  }
  function changed(text:string) {
    if (!text) cancel();
    else if (waiting.current || retry.current!==null || note) interrupt();
  }
  async function run(draft:Draft,confirm:boolean) {
    const seq=++sequence.current;
    waiting.current=true;
    const manual=retry.current===draft.text;
    retry.current=null;
    show(confirm?'':'正在翻译…');
    const result=await call(s,confirm?{action:'confirm'}:
      {chat,id:'draft',direction:'draft',text:draft.text,retry:manual});
    if (seq!==sequence.current || state!==s) return;
    waiting.current=false;
    show('');
    const api=input.current;
    const live=api?.qyDraft?.();
    if (!api || !live?.plain || live.text!==draft.text || live.version!==draft.version) return;
    if (confirm) {
      if (!result.ok) {show('当前账号状态已变化，未发送。');return;}
      // Re-enter Signal's own synchronous submission and check the live draft again.
      ticket.current=draft;
      try {api.submit();} finally {ticket.current=null;}
      return;
    }
    if (!result.text?.trim() || result.text.length>4000 || chinese.test(result.text)) {
      if (result.uncertain) retry.current=draft.text;
      show(result.uncertain?'翻译结果未确认，再次提交会重试，可能计费。':'翻译未完成，已保留原文。');
      return;
    }
    if (s.rules?.preview===false) {
      await run({...draft,translated:result.text},true);
      return;
    }
    original.current=draft.text;
    readyAt.current=Date.now();
    api.setContents(result.text,undefined,true);
    api.focus();
  }
  function guard(message:string,unsafe:boolean):string|null {
    const approved=ticket.current;
    ticket.current=null;
    if (approved) {
      const now=input.current?.qyDraft?.();
      if (!now?.plain || now.version!==approved.version || unsafe || state!==s ||
          !enabled(s) || message!==approved.text || now.text!==message) return null;
      cancel();
      return approved.translated ?? message;
    }
    if (waiting.current) return null;
    const translate=chinese.test(message);
    if (!translate && original.current===null) {cancel();return message;}
    if (s!==state || !s.active) return null;
    if (s.engine==='off' || s.rules?.draft===false) return message;
    if (!enabled(s)) return null;
    const draft=input.current?.qyDraft?.();
    if (!draft?.plain || unsafe || draft.text!==message || message.length>4000) {
      show('仅支持普通文字（最多 4000 字符），未发送。');
      return null;
    }
    if (!translate && Date.now()-readyAt.current<250) return null;
    void run(draft,!translate);
    return null;
  }
  const status=note && enabled(s) ? <div role="status" style={{fontSize:12,padding:'4px 14px',opacity:0.8}}>{note}</div> : null;
  return {guard,status,restore,changed,interrupt,active:enabled(s)};
}
