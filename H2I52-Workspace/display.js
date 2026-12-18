'use strict';
(()=>{
  const api=window.qingyunWorkspace;
  const el=id=>document.getElementById(id);
  const dialog=el('qy-dialog'),panel=el('display-panel'),controls=el('display-controls');
  const msg=el('display-msg'),save=el('display-save');
  let current,defaults,draft,platform,loading=false,saving=false;
  const key='qingyun.workspace.appearance.v1';
  const modes=Array.from(panel.querySelectorAll?.('[data-mode]') ?? []);
  const systemDark=window.matchMedia?.('(prefers-color-scheme: dark)');
  let saved='system',selected;
  try{
    const value=localStorage.getItem(key);
    if(modes.some(b=>b.dataset.mode===value))saved=value;
  }catch{}
  function applyMode(mode){
    selected=mode;
    if(document.documentElement.dataset)document.documentElement.dataset.scheme=mode==='system'?(systemDark?.matches?'dark':'light'):mode;
    for(const b of modes)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  }
  applyMode(saved);
  systemDark?.addEventListener('change',()=>applyMode(selected));
  for(const b of modes)b.onclick=()=>{applyMode(b.dataset.mode);msg.textContent='保存显示设置后生效，取消将还原。'};
  const hex=/^#[0-9a-f]{6}$/i;
  function luminance(color){
    const [r,g,b]=color.slice(1).match(/../g).map(x=>parseInt(x,16)/255)
      .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*r+.7152*g+.0722*b;
  }
  function paintTheme(target,color){
    target.style.setProperty('--accent',color);
    const light=luminance(color)>.18;
    target.style.setProperty('--on-accent',light?'#101323':'#FFFFFF');
    target.style.setProperty('--accent-ink',light?'color-mix(in srgb, var(--accent) 52%, #131725)':color);
  }
  function pressed(id,on){el(id).setAttribute('aria-pressed',String(on))}
  function setTab(display){
    panel.hidden=!display;
    el('qy-form').hidden=display;
    pressed('general-tab',!display);
    pressed('display-tab',display);
    dialog.scrollTop=0;
    if(display&&!draft&&current)start();
    if(display&&!current&&!loading)void load();
  }
  function start(){
    draft=structuredClone(current);
    platform=dialog.dataset.platform==='signal'?'signal':'whatsapp';
    controls.disabled=false;
    render();
  }
  function preview(){
    const {ink,paper,size}=draft[platform];
    const result=el('sample-result');
    result.style.color=ink;result.style.backgroundColor=paper;result.style.fontSize=size+'px';
    el('size-value').textContent=size+' px';
    const a=luminance(ink),b=luminance(paper);
    el('contrast-tip').textContent=(Math.max(a,b)+.05)/(Math.min(a,b)+.05)<4.5?'文字与底色接近，建议增大颜色对比。':'';
    paintTheme(panel,draft.theme);
    for(const option of el('accent-options').children)option.setAttribute('aria-pressed',String(option.dataset.color===draft.theme));
    const valid=['ink','paper','theme'].every(x=>hex.test(el(x+'-code').value));
    save.disabled=saving||!valid;
    msg.textContent=valid?'':'请输入完整的六位色值，例如 #125A48。';
  }
  function render(){
    pressed('display-wa',platform==='whatsapp');
    pressed('display-signal',platform==='signal');
    for(const k of ['ink','paper','theme']){
      const color=k==='theme'?draft.theme:draft[platform][k];
      el(k+'-code').value=color;
      el(k+'-picker').value=color;
    }
    el('bubble-size').value=draft[platform].size;
    preview();
  }
  for(const k of ['ink','paper','theme']){
    const code=el(k+'-code'),picker=el(k+'-picker');
    function update(value){
      if(hex.test(value)){
        if(k==='theme')draft.theme=value;
        else draft[platform][k]=value;
        picker.value=code.value=value;
      }
      preview();
    }
    picker.oninput=()=>update(picker.value.toUpperCase());
    code.oninput=()=>{
      let value=code.value.trim().toUpperCase();
      if(/^[0-9A-F]{6}$/.test(value))value='#'+value;
      update(value);
    };
  }
  for(const [title,color] of [['紫罗兰','#5C54DB'],['松石绿','#087865'],['湖蓝','#2360C8'],['玫瑰','#BE376A'],['琥珀','#AD581C']]){
    const b=document.createElement('button');
    b.type='button';b.title=title;b.setAttribute('aria-label',title);
    b.dataset.color=color;b.style.backgroundColor=color;
    b.onclick=()=>{draft.theme=color;el('theme-picker').value=el('theme-code').value=color;preview()};
    el('accent-options').append(b);
  }
  el('bubble-size').oninput=e=>{draft[platform].size=Number(e.target.value);preview()};
  el('display-wa').onclick=()=>{platform='whatsapp';render()};
  el('display-signal').onclick=()=>{platform='signal';render()};
  el('display-reset').onclick=()=>{draft[platform]={...defaults[platform]};render()};
  function sample(audio){
    pressed('show-text',!audio);pressed('show-audio',audio);
    el('sample-audio').hidden=el('sample-transcript').hidden=!audio;
    el('sample-text').hidden=audio;
  }
  el('show-text').onclick=()=>sample(false);
  el('show-audio').onclick=()=>sample(true);
  el('display-tab').onclick=()=>setTab(true);
  el('general-tab').onclick=()=>setTab(false);
  el('prefs-close').onclick=el('display-cancel').onclick=()=>{if(!saving&&!el('qy-enable').disabled)dialog.close()};
  dialog.addEventListener('close',()=>{applyMode(saved);draft=null;setTab(false)});
  async function load(){
    loading=true;
    try{
      const reply=await api.translation({action:'display'});
      if(!reply?.value)throw Error();
      current=reply.value;defaults=reply.defaults;
      paintTheme(document.documentElement,current.theme);
      if(!panel.hidden)start();
    }catch{msg.textContent='读取失败，请重新打开显示设置。'}
    finally{loading=false}
  }
  save.onclick=async()=>{
    if(saving||save.disabled)return;
    const chosen=selected;
    controls.disabled=save.disabled=saving=true;
    msg.textContent='正在保存…';
    try{
      const reply=await api.translation({action:'display',value:draft});
      if(!reply?.value)throw Error();
      current=reply.value;
      paintTheme(document.documentElement,current.theme);
      if(saved!==chosen){
        try{localStorage.setItem(key,chosen)}
        catch{msg.textContent='气泡与主题色已保存，无法保存主界面外观。';return}
        saved=chosen;
        applyMode(saved);
      }
      msg.textContent='已保存，两个平台的显示设置已更新。';
    }catch{msg.textContent='保存失败，请重试。'}
    finally{controls.disabled=save.disabled=saving=false}
  };
  dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault()});
  void load();
})();
