
// The native Signal audio player is global. Bind the action to the attachment itself.
export function QyVoice({id,src,prepare}:{id:string;src:string|undefined;prepare:()=>void}){
  const s=useSyncExternalStore(subscribe,snapshot);
  const [value,setValue]=useState('');
  const [busy,setBusy]=useState(false);
  const [waiting,setWaiting]=useState(false);
  const [done,setDone]=useState(false);
  const mounted=useRef(false);
  useLayoutEffect(()=>{
    mounted.current=true;
    let disposed=false;
    if(enabled(s)){
      void call(s,{action:'voiceRead',id}).then(result=>{
        if(!disposed&&result.text){setValue(result.text);setDone(true)}
      });
    }
    return ()=>{disposed=true;mounted.current=false};
  },[s,id]);
  async function translate(url:string){
    setBusy(true);
    setValue('');
    try{
      const audio=await qyVoiceBytes(url);
      if(!mounted.current||s!==state)return;
      const result=await call(s,{action:'voice',audio,id});
      if(!mounted.current||s!==state)return;
      setValue(result.text||'翻译未完成，请重试');
      setDone(Boolean(result.text&&!result.error));
    }catch{if(mounted.current)setValue('无法读取这条语音，请检查加载状态或时长（最长 8 分钟）')}
    finally{if(mounted.current)setBusy(false)}
  }
  useLayoutEffect(()=>{
    if(!waiting)return undefined;
    if(!enabled(s)||done){setWaiting(false);return undefined}
    if(src){setWaiting(false);void translate(src);return undefined}
    const timer=setTimeout(()=>{setWaiting(false);setValue('语音未加载，请重试')},30000);
    return ()=>clearTimeout(timer);
  },[waiting,src,s,done]);
  if(!enabled(s))return null;
  // Signal's outer message container has line-height:0. Each row must
  // establish its own line box, including cached speech from older builds.
  const split=done?value.indexOf('\n'):-1;
  return <div style={{display:'block',clear:'both',position:'relative',minWidth:0,maxWidth:'100%',
    boxSizing:'border-box',whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:1.6,
    fontSize:'var(--qy-size,15px)',padding:done?'7px 10px':'5px 0',marginTop:6,borderRadius:10,
    color:done?'var(--qy-ink,#D6E6FF)':'inherit',backgroundColor:done?'var(--qy-paper,#21334F)':'transparent'}}>
    {!done&&<button type="button" aria-label="翻译语音" style={{background:'#12665c',color:'#f2fffb',border:'1px solid #54bfa866',borderRadius:20,display:'inline-flex',alignItems:'center',gap:7,padding:'4px 12px',minHeight:28,fontSize:12,lineHeight:1.5,fontWeight:600,cursor:busy||waiting?'progress':'pointer',opacity:busy||waiting?0.8:1}}
      disabled={busy||waiting} onClick={e=>{
        e.preventDefault();e.stopPropagation();
        if(!e.isTrusted||busy||waiting)return;
        if(src){void translate(src);return}
        setValue('');setWaiting(true);prepare();
      }}>
      <svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true">
        <path d="M1 6v4 M5 3v10 M9 1v14 M13 4v8 M17 6v4" stroke="#a4f2d8" strokeWidth="2" strokeLinecap="round"/>
      </svg>
      {waiting?'加载中…':busy?'翻译中…':value?'重试':'翻译'}
    </button>}
    {split>0&&<div dir="auto" style={{fontSize:'0.94em',lineHeight:1.6,opacity:0.83,paddingBottom:5,
      marginBottom:5,borderBottom:'1px dashed color-mix(in srgb, currentColor 34%, transparent)'}}>{value.slice(0,split)}</div>}
    <div role="status" dir="auto" style={{fontSize:done?'1em':12,lineHeight:1.6,fontWeight:done?500:400,
      marginTop:!done&&value?4:0,opacity:done?1:0.85}}>{split>0?value.slice(split+1):value}</div>
  </div>;
}
