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
  const imageSelector='img,svg image,canvas,[style*="background-image"],[style*="background: url"]';
  const labelName=/^(?:Your name|Name|姓名|名字|名称|您的姓名|你的姓名|名稱)$/i;
  const labelPhone=/^(?:Phone number|Mobile number|电话号码|手机号码|手机号|電話號碼)$/i;
  const heading=/^(?:Profile|Edit (?:your )?profile|编辑个人(?:资料|信息|主页)|我的个人资料|个人资料|個人檔案|編輯個人檔案)$/i;
  const about=/^(?:About|个人简介|個人簡介|关于|簡介|个人签名|个性签名|资讯)$/i;
  function avatarIn(panel,min){
    if(!panel)return;
    const images=[...(panel.matches(imageSelector)?[panel]:[]),...panel.querySelectorAll(imageSelector)];
    return images.filter(n=>{
      if(!visible(n)||n.closest('[data-plain-text],[data-testid*="emoji"]'))return false;
      const r=n.getBoundingClientRect();
      return r.width>=min&&r.width<=300&&Math.abs(r.width-r.height)<5;
    }).sort((a,b)=>b.getBoundingClientRect().width-a.getBoundingClientRect().width)[0];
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
        const image=avatarIn(el,64);
        found={displayName:displayName||found?.displayName,phoneNumber:phoneNumber||found?.phoneNumber,image};
        if(image)break;
      }
      if(found)return found;
    }
    return {};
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
      const button=Array.from(document.querySelectorAll('[data-testid="menu-bar-profile"],[data-testid="menu-bar-profile-photo"],[aria-label="Profile" i],[aria-label="个人资料"],[aria-label="个人主页"],[title="Profile" i],[title="个人资料"],[data-icon="profile"]'))
        .find(visible);
      const img=own.image||avatarIn(button?.closest('button,[role="button"]')||button,24);
      if(!img||(!own.image&&largeSaved)||img.complete===false)return;
      const source=()=>img.currentSrc||(typeof img.src==='string'&&img.src)||img.getAttribute('href')||img.style?.backgroundImage;
      const key=source()||img;
      if(photo&&photo===key)return;
      const rect=img.getBoundingClientRect();
      let avatarDataUrl;
      try{
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=88;
        canvas.getContext('2d').drawImage(img,0,0,88,88);
        avatarDataUrl=canvas.toDataURL('image/jpeg',0.84);
      }catch{
        // A cross-origin image or CSS background can only be read from a
        // verified, visible self-photo rectangle. Never capture a chat view.
        const x=Math.round(rect.left),y=Math.round(rect.top),size=Math.floor(Math.min(rect.width,rect.height));
        const stillHere=()=>{
          const hit=document.elementFromPoint(x+size/2,y+size/2);
          const current=img.getBoundingClientRect();
          return img.isConnected&&outsideChat(img)&&hit&&(hit===img||img.contains(hit)||hit.contains(img))&&
            Math.abs(current.left-x)<2&&Math.abs(current.top-y)<2&&(source()||img)===key;
        };
        if(!stillHere()||document.hidden)return;
        avatarDataUrl=await ipcRenderer.invoke('qy55:web',{action:'ownAvatar',x,y,size});
        if(!stillHere()||loggedOut||typeof avatarDataUrl!=='string')return;
      }
      if(!avatarDataUrl?.startsWith('data:image/jpeg;base64,')||avatarDataUrl.length>24000)return;
      report({profile:{avatarDataUrl}});
      photo=key;
      largeSaved=!!own.image;
    }finally{busy=false}
  }
  setInterval(observeUnread,950);
  setInterval(()=>void selfDetails().catch(()=>{}),2000);
}
