// Sandboxed preload. No chat identifiers, message text or storage objects
// cross the IPC boundary. A title count can mean chats rather than messages.
{
  const report=data=>void ipcRenderer.invoke('qy56:activity',data).catch(()=>{});
  let previous,rows=new Map(),lastProfile='',photo='',loggedOut=false;
  const numbers=value=>String(value||'').replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632))
    .replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776));
  function observeUnread(){
    const list=document.getElementById('pane-side');
    if(!list){
      if(!loggedOut&&document.querySelector('[data-testid="qrcode"],canvas[aria-label*="QR"]')){
        epoch++;cancelPick();
        loggedOut=true;previous=undefined;rows.clear();lastProfile=photo=panelName=lastStoredName='';largeSaved=false;
        report({unread:0,signedOut:true});
      }
      return;
    }
    loggedOut=false;
    const heading=numbers(document.title).match(/^[\s\u200e\u200f]*\(([0-9,]+)\+?\)/);
    const next=new Map();
    let fresh=false;
    for(const badge of list.querySelectorAll('[aria-label*="unread" i],[aria-label*="未读"],[aria-label*="未讀"],[data-testid="icon-unread-count"]')){
      const row=badge.closest('[role="row"],[role="listitem"],[data-testid="cell-frame-container"]');
      if(!row)continue;
      const amount=Number(numbers(badge.getAttribute('aria-label')||badge.textContent).match(/\d+/)?.[0]||1);
      const key=row.querySelector('span[title]')||row;
      if(rows.has(key)&&amount>rows.get(key))fresh=true;
      next.set(key,amount);
    }
    rows=next;
    const unread=heading?Number(heading[1].replaceAll(',','')):Number(next.size>0);
    if(previous!==unread||fresh)report({unread,fresh});
    previous=unread;
  }
  // Keep emoji as complete graphemes, including ZWJ families and modifiers.
  function profileText(node){
    if(!node)return '';
    if(node.nodeType===3)return node.nodeValue||'';
    if(typeof node.value==='string')return node.value;
    const attr=k=>node.getAttribute?.(k)||'';
    const glyph=attr('data-plain-text')||attr('alt')||attr('aria-label');
    if(glyph&&/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(glyph)&&
       (attr('data-plain-text')||node.matches?.('img,image,svg,[role="img"]')))return glyph;
    if(node.matches?.('button,[role="button"],[data-icon]'))return '';
    return Array.from(node.childNodes||[],profileText).join('');
  }
  const outsideChat=n=>n&&!n.closest('#main,#pane-side,[data-testid*="contact-info"],[data-testid*="conversation-panel"],[role="listitem"],[role="row"]');
  const raw=n=>String(n?.value||n?.innerText||n?.textContent||'').trim();
  const visible=n=>outsideChat(n)&&n.getClientRects().length>0;
  // A navigation item may itself be role=listitem. Restrict the source by
  // actual panel ancestry rather than excluding the entire navigation rail.
  const excluded='#main,#pane-side,[data-testid*="contact-info"],[data-testid*="conversation-panel"],[data-testid*="cell-frame"],[data-testid*="msg-container"],[data-id],[data-plain-text],[data-testid*="emoji"]';
  const hasPhoto=n=>n&&!n.closest(excluded)&&n.getClientRects().length>0;
  const imageSelector='img,svg image,canvas,[style*="background"],[data-testid*="avatar"],[role="img"],[data-testid*="profile-photo"],[aria-label*="profile photo" i],[aria-label*="头像"]';
  const ownNav='[data-testid="menu-bar-profile"],[data-testid="menu-bar-profile-photo"],[data-testid="profile-photo"],[data-icon="profile"],[data-icon="wds-ic-profile"],[aria-label="Profile" i],[aria-label="Your profile" i],[aria-label="My profile" i],[aria-label="个人资料"],[aria-label="个人主页"],[aria-label="个人信息"],[aria-label="個人檔案"],[title="Profile" i],[title="个人资料"],[title="个人主页"]';
  const labelName=/^(?:Your name|Name|姓名|名字|名称|您的姓名|你的姓名|名稱)$/i;
  const labelPhone=/^(?:Phone number|Mobile number|电话号码|手机号码|手机号|電話號碼)$/i;
  const heading=/^(?:Profile|Edit (?:your )?profile|编辑个人(?:资料|信息|主页)|我的个人资料|个人资料|個人檔案|編輯個人檔案)$/i;
  const about=/^(?:About|个人简介|個人簡介|关于|簡介|个人签名|个性签名|资讯)$/i;
  const square=(r,min,max)=>r.width>=min&&r.width<=max&&Math.abs(r.width-r.height)<=r.width*.14;
  const styleOf=n=>typeof getComputedStyle==='function'?getComputedStyle(n):n.style||{};
  const isRound=n=>{
    const css=styleOf(n);
    return /50%|100%/.test(css.borderRadius)||parseFloat(css.borderRadius)>=n.getBoundingClientRect().width*.38||/circle\(/.test(css.clipPath);
  };
  function source(n){
    return n.currentSrc||(typeof n.src==='string'&&n.src)||n.getAttribute('href')||
      n.getAttribute('xlink:href')||(styleOf(n).backgroundImage||'').replace(/^none$/,'');
  }
  function avatarIn(panel,min,max=300){
    if(!panel)return;
    const images=[...(panel.matches(imageSelector)?[panel]:[]),...panel.querySelectorAll(imageSelector)];
    // CSS-only avatars can be mounted on a round wrapper with an overlay.
    for(const n of panel.querySelectorAll('div,span,button')){
      if(!hasPhoto(n)||!square(n.getBoundingClientRect(),min,max))continue;
      if(/url\(/.test(source(n))||isRound(n)&&n.querySelector?.('svg image,img,canvas'))images.push(n);
    }
    return images.filter(n=>{
      if(!hasPhoto(n)||!square(n.getBoundingClientRect(),min,max)||n.complete===false)return false;
      return !!(source(n)||n.matches('canvas')||isRound(n)&&n.querySelector?.('svg image,img,canvas'));
    }).sort((a,b)=>b.getBoundingClientRect().width-a.getBoundingClientRect().width)[0];
  }
  function navPhoto(){
    for(const mark of document.querySelectorAll(ownNav)){
      if(!hasPhoto(mark))continue;
      const control=mark.closest('button,[role="button"]')||mark;
      if(control.querySelector?.('#main,#pane-side'))continue;
      const photo=avatarIn(control,18,78);
      if(photo)return photo;
    }
    // Newer layouts omit the localized Profile label. Only consider a
    // unique, small, actual photograph in the narrow navigation column.
    for(const rail of document.querySelectorAll('nav,[role="navigation"],header,[data-testid="menu-bar"]')){
      if(!hasPhoto(rail)||rail.querySelector('#main,#pane-side,[data-testid*="cell-frame"]'))continue;
      const r=rail.getBoundingClientRect();
      if(r.width>100||r.height<180||r.left>36)continue;
      const candidates=Array.from(rail.querySelectorAll('img,[style*="background-image"],svg image'))
        .filter(n=>hasPhoto(n)&&square(n.getBoundingClientRect(),18,64)&&
          n.closest('button,[role="button"]')&&/^(blob:|https:|data:image\/(?:png|jpeg|webp)|url\()/i.test(source(n))&&
          !n.closest('[data-icon],[data-testid*="status"],[data-testid*="community"]'));
      if(candidates.length===1)return candidates[0];
    }
  }
  function panelPhoto(root,name){
    const photo=avatarIn(root,55);
    if(photo)return photo;
    // The header photo and the editable Name section can be siblings.
    // Limit this search to the verified self panel's column, above Name.
    const anchor=name.getBoundingClientRect();
    if(!Number.isFinite(anchor.left))return;
    const candidates=Array.from(document.querySelectorAll(imageSelector)).filter(n=>{
      if(!hasPhoto(n)||n.closest('[role="row"],[role="listitem"],nav,[role="navigation"]'))return false;
      const r=n.getBoundingClientRect();
      return square(r,64,300)&&r.top>=0&&r.bottom<=anchor.top+6&&r.left>=anchor.left-80&&
        r.left+r.width/2<=anchor.left+300&&r.left+r.width/2>=anchor.left-10&&
        (isRound(n)||n.parentElement&&isRound(n.parentElement)||n.closest('[data-testid*="profile"]'))&&
        (n.matches('img,canvas,svg image')||/url\(/.test(source(n)));
    });
    return candidates.length===1?candidates[0]:undefined;
  }
  function ownPanel(){
    const selectors='h1,h2,h3,span,label,p,div,bdi';
    const labels=Array.from(document.querySelectorAll(selectors))
      .filter(n=>!n.childElementCount&&labelName.test(n.textContent.trim())&&visible(n));
    for(const name of labels){
      let found;
      for(let el=name.parentElement;el&&el!==document.body;el=el.parentElement){
        if(el.querySelector('#main,#pane-side,[data-testid*="contact-info"]'))break;
        const fields=Array.from(el.querySelectorAll(selectors)).filter(n=>!n.childElementCount&&visible(n));
        const has=pattern=>fields.some(n=>pattern.test(raw(n)));
        const editable=el.querySelectorAll('[data-icon*="edit"],[data-icon*="pencil"],[aria-label*="Edit" i],[aria-label*="编辑"],[contenteditable="true"]').length;
        const own=el.matches('[data-testid="profile-panel"],[data-testid="profile-drawer"]')||
          has(heading)&&(has(labelPhone)||editable>0||has(about))||
          has(about)&&(editable>=2||has(/^(?:Until I change it|直到我更改|直到我更改为止)$/i))||
          has(labelPhone)&&has(/^(?:Reserved username|Your username|预留的用户名|保留的用户名)$/i);
        if(!own)continue;
        const phone=fields.find(n=>labelPhone.test(raw(n)));
        const phoneNumber=phone&&fields.slice(fields.indexOf(phone)+1).map(raw)
          .find(v=>/^\+?[\d ().-]{6,30}$/.test(v));
        let displayName='';
        // Look only at the value after the Name label, not About or a phone.
        const nodes=Array.from(el.querySelectorAll(selectors+',img,svg,[role="img"],[data-plain-text],input,[contenteditable="true"]'));
        const start=nodes.indexOf(name);
        for(const n of nodes.slice(start+1)){
          if(!visible(n))continue;
          const v=profileText(n).replace(/[\u200b\ufeff]/g,'').trim();
          if(!v)continue;
          if(labelPhone.test(v)||about.test(v)||/^(?:username|预留的用户名|用户名)$/i.test(v))break;
          if(v.length<=128&&!/[\n\r]/.test(v)&&!labelName.test(v)&&!/^(?:Edit|编辑|修改)$/i.test(v)){
            displayName=v;
            break;
          }
        }
        const image=panelPhoto(el,name);
        found={displayName:displayName||found?.displayName,phoneNumber:phoneNumber||found?.phoneNumber,image,name};
        if(image)break;
      }
      if(found)return found;
    }
    return {};
  }
  let picked=false,pickTimer,prompt,epoch=0;
  function feedback(message,ms=4000){
    prompt?.remove();
    const text=document.createElement('div');
    text.textContent=message;
    text.style.cssText='position:fixed;bottom:82px;left:50%;transform:translateX(-50%);background:#185749;color:white;padding:9px 16px;border-radius:12px;z-index:2147483647;pointer-events:none;font:14px sans-serif;max-width:88%';
    document.body.append(text);
    prompt=text;
    setTimeout(()=>text.remove(),ms);
  }
  function cancelPick(){
    picked=false;
    clearTimeout(pickTimer);
    prompt?.remove();
  }
  function samePhoto(img,key){
    return img.isConnected!==false&&hasPhoto(img)&&(source(img)||img)===key;
  }
  async function readPhoto(img,key,forceCrop){
    const rect=img.getBoundingClientRect();
    if(!forceCrop||img.matches('img,canvas,svg image')){
      try{
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=88;
        const ctx=canvas.getContext('2d');
        if(img.naturalWidth&&img.naturalHeight){
          const w=img.naturalWidth,h=img.naturalHeight,s=Math.min(w,h);
          ctx.drawImage(img,(w-s)/2,(h-s)/2,s,s,0,0,88,88);
        }else ctx.drawImage(img,0,0,88,88);
        const url=canvas.toDataURL('image/jpeg',0.84);
        if(url.startsWith('data:image/jpeg;base64,')&&url.length<=24000)return url;
      }catch{/* CSS backgrounds and cross-origin pixels use a bounded crop. */}
    }
    const size=Math.floor(Math.min(rect.width,rect.height));
    const x=Math.round(rect.left+(rect.width-size)/2),y=Math.round(rect.top+(rect.height-size)/2);
    const stillHere=()=>{
      if(!samePhoto(img,key)||document.hidden||x<0||y<0||x+size>innerWidth||y+size>innerHeight)return false;
      const hit=document.elementFromPoint(x+size/2,y+size/2);
      if(!hit||hit.closest(excluded))return false;
      const r=img.getBoundingClientRect();
      if(Math.abs(r.left-rect.left)>1||Math.abs(r.top-rect.top)>1||Math.abs(r.width-rect.width)>1)return false;
      // WhatsApp puts a transparent edit button over the image. Verify its
      // nearest common wrapper is still the small avatar, never a page root.
      for(let p=img;p&&p!==document.body;p=p.parentElement){
        const b=p.getBoundingClientRect();
        if(b.width>size+24||b.height>size+24)break;
        if(p===hit||p.contains(hit))return true;
      }
      return false;
    };
    if(!stillHere())return;
    const data=await ipcRenderer.invoke('qy55:web',{action:'ownAvatar',x,y,size});
    if(stillHere()&&typeof data==='string')return data;
  }
  async function syncPhoto(img,large,explicit=false){
    if(!img||img.complete===false||loggedOut)return false;
    const key=source(img)||img;
    if(!explicit&&photo===key&&(!large||largeSaved))return true;
    const serial=++epoch;
    const url=await readPhoto(img,key,explicit);
    if(!url?.startsWith('data:image/jpeg;base64,')||url.length>24000||
        serial!==epoch||loggedOut||!samePhoto(img,key))return false;
    const saved=await ipcRenderer.invoke('qy56:activity',{profile:{avatarDataUrl:url},picked:explicit});
    if(!saved||serial!==epoch)return false;
    photo=key;
    largeSaved=large;
    return true;
  }
  if(typeof ipcRenderer.on==='function'&&typeof window!=='undefined'){
    ipcRenderer.on('qy55:pick-avatar',()=>{
      cancelPick();
      epoch++;
      picked=true;
      feedback('请点击 WhatsApp 个人资料页上方的本人头像，按 Esc 取消',30000);
      pickTimer=setTimeout(cancelPick,30000);
    });
    ipcRenderer.on('qy55:visible',(_e,show)=>{if(!show){epoch++;cancelPick();}});
    window.addEventListener('keydown',e=>{if(picked&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancelPick();}},true);
    window.addEventListener('click',e=>{
      if(!picked||!e.isTrusted)return;
      const own=ownPanel();
      if(!hasPhoto(e.target))return;
      const label=own.name?.getBoundingClientRect();
      const small=navPhoto();
      const near=small?.getBoundingClientRect();
      let chosen=near&&e.clientX>=near.left&&e.clientX<=near.right&&e.clientY>=near.top&&e.clientY<=near.bottom?small:null;
      for(let n=e.target;!chosen&&label&&n&&n!==document.body;n=n.parentElement){
        const r=n.getBoundingClientRect();
        if(square(r,56,300)&&r.bottom<=label.top+6&&r.left>=label.left-80&&r.left+r.width/2<=label.left+300&&
            (isRound(n)||n.matches(imageSelector)||n.querySelector(imageSelector))){chosen=n;break}
      }
      if(!chosen){
        if(!own.name)feedback('请先打开 WhatsApp 本人资料页，然后点击上方大头像。');
        return;
      }
      e.preventDefault();e.stopImmediatePropagation();
      cancelPick();
      void syncPhoto(chosen,chosen!==small,true).catch(()=>false).then(ok=>feedback(ok?'已更新当前账号头像':'未能读取头像，请保持本人资料页可见后再试'));
    },true);
  }
  let busy=false,largeSaved=false,panelName='',lastStoredName='';
  async function selfDetails(){
    if(loggedOut||busy)return;
    busy=true;
    try{
      let phoneNumber='',displayName='';
      // The self nickname remains available on builds that use a LID.
      try{
        const own=localStorage.getItem('last-wid-md')||'';
        const match=own.match(/^"?(\d{5,15})(?::\d+)?@(?:c\.us|s\.whatsapp\.net)"?$/);
        if(match)phoneNumber='+'+match[1];
        const name=localStorage.getItem('pushname');
        if(name){
          let parsed;
          try{parsed=JSON.parse(name)}catch{parsed=name}
          if(typeof parsed==='string')displayName=parsed;
        }
      }catch{}
      const own=ownPanel();
      if(own.phoneNumber)phoneNumber=own.phoneNumber;
      if(displayName!==lastStoredName){
        lastStoredName=displayName;
        panelName='';
      }
      if(own.displayName)panelName=own.displayName;
      if(panelName)displayName=panelName;
      const stamp=JSON.stringify([displayName,phoneNumber]);
      if(stamp!==lastProfile){
        report({profile:{displayName,phoneNumber}});
        lastProfile=stamp;
      }
      if(picked)return;
      if(own.image&&await syncPhoto(own.image,true))return;
      if(!largeSaved)await syncPhoto(navPhoto(),false);
    }finally{busy=false}
  }
  setInterval(observeUnread,950);
  setInterval(()=>void selfDetails().catch(()=>{}),2000);
}
