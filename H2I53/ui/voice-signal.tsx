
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
    setValue('正在识别并翻译…');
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
  return <div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:14,padding:'5px 0'}}>
    {!done&&<button type="button" style={{background:'transparent',color:'inherit',border:0,textDecoration:'underline',cursor:'pointer'}}
      disabled={busy||waiting} onClick={e=>{
        e.preventDefault();e.stopPropagation();
        if(!e.isTrusted||busy||waiting)return;
        if(src){void translate(src);return}
        setValue('正在加载语音…');setWaiting(true);prepare();
      }}>翻译</button>}
    <div role="status">{value}</div>
  </div>;
}
