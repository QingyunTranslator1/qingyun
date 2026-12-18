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
        loggedOut=true;previous=undefined;rows.clear();lastProfile=photo='';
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
  function selfDetails(){
    if(loggedOut)return;
    let phoneNumber='',displayName='';
    // Accept only an own-number phone JID. Never mistake a LID for a phone.
    try{
      const own=localStorage.getItem('last-wid-md')||'';
      const match=own.match(/^"?(\d{5,15})(?::\d+)?@(?:c\.us|s\.whatsapp\.net)"?$/);
      if(match){
        phoneNumber='+'+match[1];
        const name=localStorage.getItem('pushname');
        if(name)displayName=JSON.parse(name);
      }
    }catch{}
    const outsideChat=n=>n&&!n.closest('#main,#pane-side,[data-testid*="contact-info"],[role="listitem"]');
    const raw=n=>String(n?.value||n?.innerText||n?.textContent||'').trim();
    const ownButton=document.querySelector('[data-testid="menu-bar-profile"] img,[aria-label="Profile"] img,[aria-label="个人资料"] img,[data-testid="menu-bar-profile-photo"] img');
    let img=outsideChat(ownButton)?ownButton:null;
    // On newer versions name and number are shown in Edit profile.
    const labels=Array.from(document.querySelectorAll('h1,h2,span,div[dir="auto"]'))
      .filter(n=>!n.childElementCount&&outsideChat(n)&&n.getClientRects().length);
    const heading=labels.find(n=>/^(?:Edit (?:your )?profile|编辑个人(?:资料|信息|主页)|我的个人资料|編輯個人檔案)$/i.test(raw(n)));
    if(heading){
      for(let panel=heading.parentElement;panel&&panel!==document.body;panel=panel.parentElement){
        if(panel.querySelector('#main,#pane-side'))break;
        const fields=labels.filter(n=>panel.contains(n));
        const name=fields.find(n=>/^(?:Your name|Name|姓名|名字|您的姓名|你的姓名)$/i.test(raw(n)));
        const phone=fields.find(n=>/^(?:Phone number|Mobile number|电话号码|手机号码|手机号|電話號碼)$/i.test(raw(n)));
        if(!name||!phone)continue;
        const ownPhone=fields.slice(fields.indexOf(phone)+1).map(raw).find(v=>/^\+?[\d ().-]{6,30}$/.test(v));
        const ownName=panel.querySelector('[data-testid="profile-name"],[data-testid="profile-name-input"],[contenteditable="true"]');
        const line=fields[fields.indexOf(name)+1];
        if(ownPhone)phoneNumber=ownPhone;
        if(ownName)displayName=raw(ownName);
        else if(line&&line!==phone&&raw(line).length<=80)displayName=raw(line);
        img=panel.querySelector('img:not([alt])')||img;
        break;
      }
    }
    const stamp=JSON.stringify([displayName,phoneNumber]);
    if(stamp!==lastProfile){
      report({profile:{displayName,phoneNumber}});
      lastProfile=stamp;photo='';
    }
    if(!img||!img.complete||img.naturalWidth<24||photo===img.src)return;
    try{
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=88;
      canvas.getContext('2d').drawImage(img,0,0,88,88);
      report({profile:{avatarDataUrl:canvas.toDataURL('image/jpeg',0.84)}});
      photo=img.src;
    }catch{}
  }
  setInterval(observeUnread,950);
  setInterval(selfDetails,3500);
}
