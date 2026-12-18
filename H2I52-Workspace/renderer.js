'use strict';
(function () {
  const api = window.qingyunWorkspace;
  const groupRoot = document.getElementById('group-list');
  const platformNavRoot = document.getElementById('platform-nav');
  const dialog = document.getElementById('editor-dialog');
  const editorForm = document.getElementById('editor-form');
  const editorInput = document.getElementById('editor-input');
  const editorGroupField = document.getElementById('editor-group-field');
  const editorGroupSelect = document.getElementById('editor-group');
  const notice = document.getElementById('notice');
  const expandedGroups = new Map();
  let state = null;
  let editorKind = 'account';
  let editorGroupId = 'default';
  let noticeHandle = null;
  let pendingAccounts = new Set();

  const webRunning=new Set();
  let webActive=null;
  const workspace=document.getElementById('workspace');
  function layoutWeb(){
    if(!webRunning.size)return;
    const show=state?.activePlatformId==='whatsapp' && webActive &&
      !document.querySelector('dialog[open]');
    const {x,y,width,height}=workspace.getBoundingClientRect();
    return api.translation({action:'layoutWeb',id:show?webActive:null,
      bounds:show?{x,y,width,height}:null}).catch(()=>inform('聊天区域调整失败。'));
  }
  new ResizeObserver(layoutWeb).observe(workspace);
  const modalObserver=new MutationObserver(layoutWeb);
  for(const modal of document.querySelectorAll('dialog'))
    modalObserver.observe(modal,{attributes:true,attributeFilter:['open']});
  async function openWeb(id){
    if(webRunning.has(id)){webActive=id;render();return;}
    const ready=api.translation({action:'openWeb',id});
    webRunning.add(id);
    webActive=id;
    render();
    const reply=await ready.catch(()=>null);
    if(!reply?.ok && webRunning.has(id) && !reply?.cancelled){
      await closeWeb(id);
      inform(reply?.status?'WhatsApp 返回 HTTP '+reply.status:'WhatsApp 加载失败，请重新打开。');
    }
  }
  async function closeWeb(id){
    webRunning.delete(id);
    if(webActive===id)webActive=null;
    const closed=api.translation({action:'closeWeb',id});
    render();
    await closed.catch(()=>inform('关闭失败，请重试。'));
  }

  function node(tag, value, className) {
    const item = document.createElement(tag);
    if (value !== undefined) item.textContent = value;
    if (className) item.className = className;
    return item;
  }

  function inform(message) {
    if (dialog.open) {
      document.getElementById('editor-description').textContent = message;
      return;
    }
    notice.textContent = message;
    notice.classList.add('visible');
    if (noticeHandle) clearTimeout(noticeHandle);
    noticeHandle = setTimeout(() => notice.classList.remove('visible'), 2800);
  }

  async function refresh() {
    const result = await api.snapshot();
    if (!result || result.ok !== true) {
      inform('主界面状态读取失败。');
      return;
    }
    if (state && result.state.sequence <= state.sequence) return result;
    state = result.state;
    for (const group of state.groups) {
      if (!expandedGroups.has(group.id)) expandedGroups.set(group.id, true);
    }
    render();
  }

  function explainFailure(code) {
    const messages = {
      QY53_MANAGE_FAILED:'保存失败，请检查磁盘或目录权限。',
      QY53_ARCHIVE_INVALID:'无法匹配备份，请刷新工作台。',
      QY53_BUSY: '请先停止全部 Signal 账号，等待核对完成。',
      QY53_DUPLICATE: '身份重复。请先停止所有账号，再用 ⋮ 为其中一张卡片重新登录。',
      QY53_ROUTE: '窗口或资料目录绑定异常，已暂停显示。',
      QY53_IDENTITY_CHANGED: '本次读取的身份与账号资料不符，已暂停显示。',
      QY53_INCOMPLETE: '登录资料不完整，请保留原目录。',
      QY53_SELF_MISSING: '未找到本人的会话资料，请保留原目录。',
      QY53_UNLINKED: '有历史关联标记，未找到当前登录身份。',
      H2I52_ACCOUNT_BUSY: '账号正在启动或关闭，请稍候。',
      H2I52_GROUP_WRITE_FAILED: '分组保存失败，请检查磁盘空间和目录写入权限。',
      H2I52_GROUPS_READ_ONLY: '分组文件无法读取，已暂停写入，原文件保留。',
      H2I50_DUPLICATE_GROUP: '当前平台已经存在同名分组。',
      H2I50_INVALID_LABEL: '请输入有效名称。',
      H2I49_INVALID_ACCOUNT_LABEL: '请输入有效账号名称，最多 64 个字符。',
      H2I48_SINGLE_PROFILE_PILOT_CARD_ALREADY_EXISTS:
        '当前版本不允许绕过 Signal 账号隔离保护。',
      H2I50_PLATFORM_ADAPTER_NOT_CONNECTED:
        '该平台的稳定版适配器尚未迁入统一工作台；原稳定版保持不变。',
      H2I45_DUPLICATE_GROUP: '当前平台已经存在同名分组。',
      H2I45_INVALID_LABEL: '名称不能为空，或超过允许的字符长度。'
    };
    return messages[code] || '操作未完成：' + (code || '已拒绝');
  }

  async function perform(method, ...args) {
    const result = await api[method](...args);
    if (!result || result.ok !== true) {
      inform(explainFailure(result && result.code));
      if (method === 'startAccount' || method === 'stopAccount') await refresh();
      return false;
    }
    if (state && result.state.sequence <= state.sequence) return result;
    state = result.state;
    for (const group of state.groups) {
      if (!expandedGroups.has(group.id)) expandedGroups.set(group.id, true);
    }
    render();
    return result;
  }

  let activity=new Map(),activityRequest=0;
  const activityOf=(platform,id)=>activity.get(platform+'/'+id);
  async function refreshActivity(){
    const ticket=++activityRequest;
    const result=await api.translation({action:'activity'});
    if(ticket!==activityRequest||!result?.cards)return;
    activity=new Map(result.cards.map(row=>[row.platform+'/'+row.id,row]));
    render();
  }
  function markUnread(el){
    const dot=node('span',undefined,'unread-dot');
    dot.setAttribute('role','img');
    dot.setAttribute('aria-label','有未读消息');
    dot.title='有未读消息';
    el.append(dot);
  }
  function editOwn(account,platform){
    if(account.loginBlocked)return;
    const panel=document.getElementById('own-profile');
    const form=document.getElementById('own-form');
    const info=document.getElementById('own-info');
    const name=document.getElementById('own-name'),phone=document.getElementById('own-phone');
    const image=document.getElementById('own-photo');
    const manual=activityOf(platform.id,account.id)?.manual||{};
    form.reset();
    document.getElementById('own-title').textContent='本人资料 · '+account.label;
    name.value=manual.displayName||'';
    phone.value=manual.phoneNumber||'';
    name.placeholder=account.displayName||'填写本人姓名';
    phone.placeholder=account.phoneNumber||'含国家或地区代码';
    info.textContent='';
    let saving=false;
    const save=async reset=>{
      if(saving)return;
      saving=true;
      try{
        const value=reset?{}:{displayName:name.value.trim(),phoneNumber:phone.value.trim(),avatarDataUrl:manual.avatarDataUrl};
        if(!reset&&image.files[0]){
          const file=image.files[0];
          if(file.size>8388608||!['image/jpeg','image/png','image/webp'].includes(file.type)){
            info.textContent='请选择 8 MB 以内的 JPG、PNG 或 WebP 图片。';return;
          }
          const picture=await createImageBitmap(file,{resizeWidth:128});
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=88;
          const side=Math.min(picture.width,picture.height);
          canvas.getContext('2d').drawImage(picture,(picture.width-side)/2,(picture.height-side)/2,side,side,0,0,88,88);
          picture.close();
          value.avatarDataUrl=canvas.toDataURL('image/jpeg',0.84);
        }
        if(!panel.open)return;
        const answer=await api.translation({action:'editProfile',platform:platform.id,id:account.id,value});
        if(answer?.ok){panel.close();await refreshActivity();}
        else info.textContent='未保存，请检查号码格式和本机加密是否可用。';
      }catch{info.textContent='未保存，请检查头像文件或稍后再试。';}
      finally{saving=false;}
    };
    form.onsubmit=e=>{e.preventDefault();void save(false);};
    panel.oncancel=e=>{if(saving)e.preventDefault();};
    const pick=document.getElementById('own-pick');
    pick.hidden=platform.id!=='whatsapp';
    pick.onclick=async()=>{
      if(saving)return;
      if(webActive!==account.id||!webRunning.has(account.id)){
        info.textContent='请先打开对应的 WhatsApp 会话和本人资料页。';return;
      }
      if(image.files.length||name.value!==(manual.displayName||'')||phone.value!==(manual.phoneNumber||'')){
        info.textContent='请先保存已修改的资料，再选取头像。';return;
      }
      panel.close();
      const ready=await layoutWeb();
      if(!ready?.ok||webActive!==account.id)return inform('请先切换到对应的 WhatsApp 会话。');
      const result=await api.translation({action:'pickWebAvatar',id:account.id}).catch(()=>null);
      if(!result?.ok)inform('请打开 WhatsApp 本人资料页后重试。');
    };
    document.getElementById('own-reset').onclick=()=>void save(true);
    document.getElementById('own-cancel').onclick=()=>{if(!saving)panel.close();};
    panel.showModal();
  }

  function renderPlatformNav() {
    const fragment = document.createDocumentFragment();
    for (const platform of state.platforms) {
      const button = node('button', undefined, 'rail-item');
      button.type = 'button';
      button.dataset.platform = platform.id;
      button.classList.toggle('active', platform.id === state.activePlatformId);
      const icon = node('span', platform.icon, 'rail-icon ' + (platform.iconClass || ''));
      const name = node('span', platform.name);
      if([...activity.values()].some(row=>row.platform===platform.id&&row.unread))markUnread(icon);
      button.append(icon, name);
      button.addEventListener('click', () => perform('switchPlatform', platform.id));
      fragment.append(button);
    }
    platformNavRoot.replaceChildren(fragment);
  }

  function renderWorkspacePlaceholder(platform) {
    const title = document.getElementById('workspace-title');
    const description = document.getElementById('workspace-description');
    const note = document.getElementById('workspace-note');
    if (platform.id === 'whatsapp') {
      title.textContent = 'WhatsApp 工作区';
      description.textContent =
        '点击账号或打开按钮，在这里使用 WhatsApp。首次使用请扫码。';
      note.textContent =
        '与 Signal 共用系统设置，每个会话可独立配置。';
    } else {
      title.textContent = 'Signal 工作区';
      description.textContent =
        '选择一个 Signal 账号。点击卡片只会选中；启动与关闭由卡片右侧的单一按钮控制。';
      note.textContent =
        '每个 Signal 账号使用独立数据目录、SQLCipher 密钥、Session 和附件上下文。';
    }
  }

  function avatarFor(account, platform) {
    const wrapper = node('div', undefined, 'account-avatar');
    const dataUrl = account.avatarDataUrl;
    if (typeof dataUrl === 'string' &&
        /^data:image\/(?:png|jpeg|webp|gif);base64,/iu.test(dataUrl)) {
      const image = node('img', undefined, 'account-avatar-image');
      image.alt = '';
      image.src = dataUrl;
      wrapper.append(image);
      return wrapper;
    }
    const name = account.displayName || account.label || platform.name;
    const first = new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(name.trim()).containing(0)?.segment || platform.icon || 'Q';
    wrapper.textContent = first;
    return wrapper;
  }

  const manager=document.getElementById('account-manager');
  function manageCard(account) {
    if (state.activePlatformId!=='signal') return inform('请先切换到 Signal。');
    if (state.runningCount) return inform('请先关闭所有 Signal 账号，再管理账号。');
    const id=account?.id ?? null;
    const backups=(state.history||[]).filter(row=>row.successor===id).reverse();
    const title=node('h2',account?'管理 · '+account.label:'账号回收站');
    const hint=node('p','操作仅限本机。备份保留在原目录，恢复后可能仍需重新关联。');
    const actions=node('div',undefined,'manage-options');
    const field=node('div');
    const message=node('p','','manage-message');
    const footer=node('div',undefined,'dialog-actions');
    const cancel=node('button','取消');
    const submit=node('button','确认','primary-button');
    submit.hidden=true;
    cancel.onclick=()=>manager.close();
    footer.append(cancel,submit);
    manager.replaceChildren(title,hint,actions,field,message,footer);
    function choose(action,name) {
      const button=node('button',name);
      button.disabled=action==='restore' && !backups.length;
      button.onclick=()=>{
        actions.hidden=true;
        submit.hidden=false;
        submit.textContent='确认'+name;
        const input=node(action==='move'||action==='restore'?'select':'input');
        if (action==='rename') {
          input.value=account.label;
          input.maxLength=64;
          hint.textContent='输入新备注，最多 64 个字符。';
        } else if (action==='move') {
          hint.textContent='选择目标分组。';
          for (const g of state.groups) input.add(new Option(g.name,g.id));
          input.value=account.groupId;
        } else if (action==='restore') {
          hint.textContent='选择本机记录。恢复时会保留当前资料，原登录可能已失效。';
          for (const row of backups) input.add(new Option(row.label+' · '+new Date(row.time).toLocaleString()+' · '+row.id.slice(0,6),row.id));
        } else if (action==='delete') {
          hint.textContent='移入本机回收站，保留资料，不会解除手机关联。请输入备注「'+account.label+'」确认。';
          input.maxLength=64;
        } else {
          hint.textContent='将保留旧资料并创建独立目录。确认后点击卡片的「启动」，用目标手机扫码。首次操作前请备份员工目录，旧版无法读取新格式。';
          input.hidden=true;
        }
        field.append(input);
        if (!input.hidden) input.focus();
        submit.onclick=async()=>{
          if (action==='delete' && input.value!==account.label) {
            message.textContent='请完整输入当前账号备注。';
            return;
          }
          submit.disabled=cancel.disabled=true;
          try {
            const result=await api.manageAccount({id,action,value:input.value,confirm:input.value});
            if (!result?.ok) { message.textContent=explainFailure(result?.code); return; }
            manager.close();
            if (result.state.sequence>state.sequence) state=result.state;
            document.getElementById('account-search').value='';
            for (const g of state.groups) expandedGroups.set(g.id,true);
            render();
            inform(action==='reset'?'旧资料已保留。请点击启动，核对手机号后扫码。':
              action==='restore'?'已恢复本机资料，请先核对登录。':'操作已完成。');
          } catch { message.textContent='操作状态未确认，请重新打开工作台核对。'; }
          finally { submit.disabled=cancel.disabled=false; }
        };
      };
      actions.append(button);
      return button;
    }
    if (account) {
      choose('rename','修改备注');
      choose('move','移动分组');
      choose('reset','重新登录');
      choose('restore','恢复备份');
      choose('delete','删除账号').className='manage-delete';
    } else if (backups.length) choose('restore','恢复账号').click();
    else hint.textContent='暂无已删除的账号。';
    manager.oncancel=e=>{if (submit.disabled) e.preventDefault();};
    manager.showModal();
  }
  document.getElementById('recycle').onclick=()=>manageCard(null);

  function renderAccountCard(account, platform) {
    if(platform.id==='whatsapp')account={...account,selected:webActive===account.id,running:webRunning.has(account.id)};
    const card = node('div', undefined, 'account-card');
    card.dataset.selected = String(account.selected);
    card.dataset.running = String(account.running);
    card.tabIndex = 0;
    card.setAttribute('role', 'button');

    const identity = node('div', undefined, 'account-identity');
    const face=node('button',undefined,'own-avatar');
    face.type='button';
    face.disabled=Boolean(account.loginBlocked);
    face.title='编辑本人资料';
    face.setAttribute('aria-label','编辑本人资料 · '+account.label);
    face.append(avatarFor(account,platform));
    if(activityOf(platform.id,account.id)?.unread)markUnread(face);
    face.onclick=event=>{event.stopPropagation();editOwn(account,platform);};
    identity.append(face);

    const details = node('div', undefined, 'account-details');
    const displayName = account.displayName || account.label;
    details.append(node('strong', displayName, 'account-display-name'));

    const hints = {
      RECHECK:'请重新核对登录', MISSING:'未找到原数据库', UNREADABLE:'数据库读取失败', EMPTY:'未找到关联记录', UNLINKED:'历史关联待核实', INCOMPLETE:'登录资料不完整',
      LOCAL:'已读取本地关联', VERIFIED:'本地身份已核对', DUPLICATE:'身份重复，已暂停',
      ROUTE:'资料绑定冲突', IDENTITY_CHANGED:'窗口身份不符', SELF_MISSING:'本人资料缺失',
      FLUSH:'上次关闭未确认'
    };
    const secondary = account.phoneNumber ||
      account.secondaryLabel ||
      '点头像补充手机号';
    if (!account.loginBlocked) {
      const line=node('small',secondary,'account-secondary');
      line.title=secondary;
      details.append(line);
    }
    if (hints[account.loginCheck]) {
      details.append(node('small',hints[account.loginCheck],account.loginBlocked?'account-warning':'account-check'));
    }

    const statusText = account.running
      ? (platform.id==='whatsapp' ? (account.selected?'● 当前会话':'● 后台运行') : '● 已启动')
      : '○ 已停止';
    const status = node('small',
      statusText + ' · ' + account.label,
      account.running ? 'account-status running' : 'account-status stopped');
    details.append(status);
    identity.append(details);
    card.append(identity);

    const action = node('button',
      account.running ? '■ 关闭' : '▶ 启动',
      'account-toggle');
    action.type = 'button';
    action.disabled = pendingAccounts.has(account.id) || !platform.adapterReady || Boolean(account.loginBlocked && !account.running);
    if (account.loginBlocked && !account.running) action.textContent='已暂停';
    if(platform.id==='whatsapp'){
      action.disabled=false;
      action.textContent=account.running?'关闭':'打开';
      action.onclick=event=>{
        event.stopPropagation();
        void (account.running?closeWeb(account.id):openWeb(account.id));
      };
    } else action.addEventListener('click', async event => {
      event.stopPropagation();
      if (!platform.adapterReady || pendingAccounts.has(account.id)) return;
      pendingAccounts.add(account.id);
      render();
      try {
        await perform(account.running ? 'stopAccount' : 'startAccount', account.id);
      } finally {
        pendingAccounts.delete(account.id);
        render();
      }
    });
    card.append(action);
    if (platform.id==='signal') {
      card.classList.add('managed');
      const more=node('button','⋮','manage-more');
      more.type='button';
      more.title='管理账号';
      more.setAttribute('aria-label','管理 '+account.label);
      more.onclick=event=>{event.stopPropagation();manageCard(account);};
      card.append(more);
    }

    const select = async () => {
      if(platform.id==='whatsapp')return openWeb(account.id);
      if (account.loginBlocked) { inform(explainFailure('QY53_'+account.loginCheck)); return; }
      await perform('selectAccount', account.id);
      if (!account.running) inform('已选中；点击右侧启动按钮才会启动。');
    };
    card.addEventListener('click',event=>{
      if(!event.target.closest('button'))card.focus();
    });
    card.addEventListener('dblclick',async event=>{
      if(event.target.closest('button')||pendingAccounts.has(account.id))return;
      if(platform.id==='whatsapp'||account.running)return select();
      if(action.disabled)return;
      pendingAccounts.add(account.id);
      try{
        await perform('selectAccount',account.id);
        if(state.activePlatformId==='signal')await perform('startAccount',account.id);
      }finally{pendingAccounts.delete(account.id);render()}
    });
    card.addEventListener('keydown', event => {
      if (event.target!==card) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select();
      }
    });
    return card;
  }

  function render() {
    if (!state) return;
    const platform = state.activePlatform;
    const runningCount=platform.id==='whatsapp'?webRunning.size:state.activePlatformRunningCount;
    layoutWeb();

    document.getElementById('platform-title').textContent = platform.name;
    document.getElementById('check-associations').hidden = platform.id !== 'signal';
    document.getElementById('platform-status').textContent = state.groupReadOnly
      ? '分组文件读取异常，已暂停写入并保留原文件' : platform.id==='whatsapp'?'账号独立存储':platform.statusLabel;
    document.getElementById('platform-mark').textContent = platform.icon || 'Q';
    document.getElementById('platform-mark').className =
      'platform-mark ' + (platform.iconClass || '');
    document.getElementById('running-pill').textContent =
      runningCount + ' 运行中';
    document.getElementById('account-count').textContent =
      platform.itemTypeLabel + ' ' + state.accountCount;
    document.getElementById('running-count').textContent =
      '运行中 ' + runningCount + ' / ' + state.accountCount;
    document.getElementById('add-account').textContent =
      '＋ ' + platform.addItemLabel;
    document.getElementById('account-search').placeholder =
      platform.searchPlaceholder;
    renderPlatformNav();
    renderWorkspacePlaceholder(platform);

    const search = document.getElementById('account-search').value
      .trim().toLocaleLowerCase();
    const fragment = document.createDocumentFragment();

    const cards=state.accounts.map(a=>a.loginBlocked?a:{...a,...activityOf(platform.id,a.id)?.profile});
    for (const group of state.groups) {
      const members = cards.filter(account => {
        if (account.groupId !== group.id) return false;
        if (!search) return true;
        const searchable = [
          account.label, account.displayName, account.phoneNumber,
          account.secondaryLabel, group.name
        ].filter(Boolean).join(' ').toLocaleLowerCase();
        return searchable.includes(search);
      });

      const section = node('section', undefined, 'account-group');
      const heading = node('div', undefined, 'group-heading');
      const expanded = search ? true : expandedGroups.get(group.id) !== false;
      const toggle = node('button', undefined, 'group-toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.append(node('span', expanded ? '⌄' : '›', 'group-chevron'));
      toggle.append(node('span', group.name, 'group-name'));
      if(!expanded&&members.some(a=>activityOf(platform.id,a.id)?.unread))markUnread(toggle);
      toggle.append(node('span',
        members.length + ' ' + platform.itemTypePluralLabel,
        'group-count'));
      toggle.addEventListener('click', () => {
        expandedGroups.set(group.id, !expandedGroups.get(group.id));
        render();
      });
      const addToGroup = node('button',
        '＋ ' + (platform.id === 'whatsapp' ? '添加会话' : '添加账号'),
        'group-add');
      addToGroup.type = 'button';
      addToGroup.title = platform.id === 'whatsapp'
        ? '直接向「' + group.name + '」添加 WhatsApp 会话'
        : '直接向「' + group.name + '」添加 Signal 账号';
      addToGroup.setAttribute('aria-label', addToGroup.title);
      addToGroup.addEventListener('click', event => {
        event.stopPropagation();
        openEditor('account', group.id);
      });
      heading.append(toggle, addToGroup);
      section.append(heading);

      if (expanded) {
        if (members.length === 0) {
          section.append(node('div',
            search ? '没有匹配的项目。' : '此分组暂无项目，可点击右侧添加。',
            'empty-group'));
        }
        for (const account of members) {
          section.append(renderAccountCard(account, platform));
        }
      }
      fragment.append(section);
    }

    groupRoot.replaceChildren(fragment);
    if (state.accountCount === 0) {
      const empty = node('div', undefined, 'first-use-note');
      empty.append(node('strong', '首次使用，列表保持为空'));
      empty.append(node('p',
        '不预置测试账号或会话，也不会自动创建或启动窗口。'));
      groupRoot.append(empty);
    }
  }

  function openEditor(kind, groupId = 'default') {
    editorKind = kind;
    editorGroupId = groupId;
    const isAccount = kind === 'account';
    const platform = state.activePlatform;
    document.getElementById('editor-title').textContent =
      isAccount ? platform.addItemLabel : '添加分组';
    document.getElementById('editor-description').textContent =
      isAccount
        ? '新项目归属当前平台；创建后保持停止状态。'
        : '分组只作用于当前平台，不会改变其他平台的项目。';
    editorInput.value = '';
    editorInput.placeholder = isAccount
      ? (platform.id === 'whatsapp' ? '例如：客服会话 01' : '例如：Signal 账号 01')
      : '例如：客服组';
    editorInput.maxLength = isAccount ? (platform.id === 'signal' ? 64 : 80) : 48;
    editorGroupField.hidden = !isAccount;
    editorGroupSelect.replaceChildren();
    for (const group of state.groups) {
      const option = node('option', group.name);
      option.value = group.id;
      editorGroupSelect.append(option);
    }
    const targetGroup = state.groups.some(group => group.id === groupId)
      ? groupId
      : (state.groups[0]?.id || 'default');
    editorGroupId = targetGroup;
    editorGroupSelect.value = targetGroup;
    dialog.showModal();
    editorInput.focus();
  }

  document.getElementById('add-account').addEventListener('click', () =>
    openEditor('account', state.groups[0]?.id || 'default'));
  document.getElementById('add-group').addEventListener('click', () =>
    openEditor('group'));
  document.getElementById('editor-cancel').addEventListener('click', () =>
    dialog.close());
  editorGroupSelect.addEventListener('change', () => {
    editorGroupId = editorGroupSelect.value;
  });

  editorForm.addEventListener('submit', async event => {
    event.preventDefault();
    const value = editorInput.value.trim();
    if (!value) {
      inform('请先输入名称。');
      return;
    }
    if (editorForm.dataset.saving) return;
    editorForm.dataset.saving = 'true';
    let result;
    try {
      result = editorKind === 'account'
        ? await perform('createAccount', value, editorGroupId)
        : await perform('createGroup', value);
    } finally {
      delete editorForm.dataset.saving;
    }
    if (result) {
      if (editorKind === 'account') {
        expandedGroups.set(editorGroupId, true);
        render();
      }
      dialog.close();
      inform(editorKind === 'account' ? '已添加到所选分组，尚未启动。' : '分组已添加。');
    }
  });

  document.getElementById('account-search').addEventListener('input', render);
  document.querySelector('[data-home]').addEventListener('click', () =>
    inform('首页总览将在统一工作台后续阶段接入。'));
  document.querySelector('[data-more]').addEventListener('click', () =>
    inform('当前统一管理范围为 WhatsApp 和 Signal。'));
  const byId=id=>document.getElementById(id);
  const settings=byId('qy-dialog'), engine=byId('qy-engine'), key=byId('qy-key');
  const quotaButton=byId('global-quota-refresh');
  byId('test-notification').onclick=async()=>{
    const result=await api.translation({action:'testNotification'}).catch(()=>null);
    byId('notification-status').textContent=result?.ok?'已请求测试通知。没有弹出时，请检查 Windows 通知权限和勿扰模式。':'无法调用系统通知，账号未读红点仍可使用。';
  };
  let version=-1,shared=false;
  for(const action of ['pull','push']){
    byId(action).onclick=async()=>{
      const pull=action==='pull';
      if(!window.confirm(pull?'用云端规则覆盖本机全局及平台规则？':'上传本机已保存的全局及平台规则？'))return;
      byId('pull').disabled=byId('push').disabled=true;
      try{
        const reply=await api.translation({action});
        if(reply.ok&&pull)await rules('rules');
        byId('qy-info').textContent=reply.empty?'云端尚无规则':reply.conflict?'云端已有其他版本，请先下载再修改。':reply.ok?'同步成功':'同步失败，请检查网络和网关版本。';
      }catch{byId('qy-info').textContent='同步失败'}
      finally{byId('pull').disabled=byId('push').disabled=false}
    };
  }
  function reflect(s) {
    if (!s?.engine || s.generation<version) return;
    version=s.generation;
    if(s.shared&&!shared){
      shared=true;
      engine.querySelector('option[value="deepl"]').textContent='DeepL · 共享额度';
      byId('cloudRules').hidden=false;
      quotaButton.title='刷新共享额度';
      engine.onchange();
    }
    const deep=s.engine==='deepl';
    document.querySelector('.global-quota-label').textContent=deep?(shared?'DeepL 共享剩余额度':'DeepL 个人剩余额度'):
      s.engine==='google'?'Google Cloud':'翻译服务';
    byId('global-quota-value').textContent=deep?(s.remaining?.toLocaleString()??'--'):
      s.engine==='google'?'已启用':'已关闭';
    document.querySelector('.global-quota-unit').textContent=deep?'字':'';
    quotaButton.disabled=!deep;
  }
  async function refreshQuota() {
    const reply=await api.translation({action:'quota'}).catch(()=>null);
    reflect(reply);
    if (!reply || reply.error || reply.remaining==null) inform('当前无法查询剩余额度。');
  }
  quotaButton.onclick=refreshQuota;
  engine.onchange=()=>{
    key.value='';
    key.placeholder=engine.value==='google'?'本次登录使用 Google API 密钥':'留空使用已保存的 DeepL 密钥';
    key.parentElement.hidden=shared&&engine.value==='deepl';
    byId('qy-save').hidden=shared||engine.value!=='deepl';
    byId('qy-consent').checked=shared&&engine.value==='deepl';
  };
  const scope=byId('scope');
  const flags=['incoming','outgoing','draft','preview'];
  let serial=0;
  async function rules(action,value,initial=false) {
    const current=++serial;
    const target=initial?'all':scope.value;
    byId('rules').disabled=true;
    const result=await api.translation({action,scope:target,value}).catch(()=>null);
    if(current!==serial)return;
    if(!result?.rules){byId('inherit').textContent='规则读取或保存失败，请重新打开设置。';return;}
    if(initial){
      scope.replaceChildren(new Option('全部账号','all'));
      for(const [id,title] of [['signal','Signal'],['whatsapp','WhatsApp']]){
        scope.add(new Option(title+' · 全部账号',id));
        for(const a of result.list.filter(a=>a.platformId===id))
          scope.add(new Option(title+' · '+a.label+' · '+a.id.slice(-5),id+'/'+a.id));
      }
    }
    for(const k of flags)byId(k).checked=result.rules[k];
    byId('resetRules').textContent=target==='all'?'恢复默认':'恢复继承';
    byId('inherit').textContent=(action==='saveRules'?'已保存 · ':'')+
      (target==='all'?'默认规则':result.custom?'独立设置':'跟随上级设置');
    byId('rules').disabled=false;
    byId('draft').onchange();
  }
  byId('draft').onchange=()=>{byId('preview').disabled=!byId('draft').checked;};
  scope.onchange=()=>rules('rules');
  byId('applyRules').onclick=()=>rules('saveRules',Object.fromEntries(flags.map(k=>[k,byId(k).checked])));
  byId('resetRules').onclick=()=>rules('saveRules',null);
  const closing=byId('closing');
  async function loadClose(value){
    closing.disabled=true;
    try{
      const result=await api.translation({action:'closing',value});
      if(!result?.value)throw Error();
      closing.value=result.value;
      byId('closeStatus').textContent=value?'已保存关闭方式。':'';
    }catch{byId('closeStatus').textContent='无法读取或保存关闭方式。'}
    finally{closing.disabled=false}
  }
  closing.onchange=()=>loadClose(closing.value);
  const voiceMode=byId('voiceMode');
  voiceMode.onchange=()=>{byId('voiceOnline').hidden=voiceMode.value!=='online'};
  async function voiceSettings(save){
    byId('voiceSave').disabled=voiceMode.disabled=true;
    try{
      const req={action:'voiceSettings'};
      if(save)Object.assign(req,{mode:voiceMode.value,key:byId('voiceKey').value.trim(),consent:byId('voiceConsent').checked});
      const result=await api.translation(req);
      if(!result?.mode)throw Error();
      voiceMode.value=result.mode;
      voiceMode.onchange();
      byId('voiceInfo').textContent=result.bundled?'本机 Whisper 已就绪 · 无需启动服务':result.mode==='online'?'已选在线识别':'未找到内置引擎，使用本机 Whisper 服务。';
    }catch{byId('voiceInfo').textContent='请检查语音密钥和在线识别授权。'}
    finally{byId('voiceKey').value='';byId('voiceConsent').checked=false;byId('voiceSave').disabled=voiceMode.disabled=false}
  }
  byId('voiceSave').onclick=()=>voiceSettings(true);
  function openTranslation() {
    void voiceSettings(false);
    void loadClose();
    engine.onchange();
    void rules('rules',null,true);
    if (settings.open) return;
    byId('qy-info').textContent='';
    settings.dataset.platform=state?.activePlatform?.id||'whatsapp';
    settings.showModal();
  }
  byId('qy-settings').onclick=openTranslation;
  const check=byId('check-associations');
  check.onclick=async()=>{
    if (state?.activePlatformId!=='signal') { inform('请先切换到 Signal。'); return; }
    check.disabled=true;
    check.textContent='核对中…';
    try {
      if (await perform('checkAssociations')) {
        for (const group of state.groups) expandedGroups.set(group.id,true);
        byId('account-search').value='';
        render();
        inform('核对完成。请看每张卡片的状态，遇到异常先不要扫码。');
      }
    } catch { inform('核对未完成，请保留原目录。'); }
    finally { check.disabled=false; check.textContent='核对登录'; }
  };
  document.querySelector('[data-settings]').onclick=openTranslation;
  byId('qy-cancel').onclick=()=>settings.close();
  settings.oncancel=event=>{ if (byId('qy-enable').disabled) event.preventDefault(); };
  settings.onclose=()=>{ byId('voiceKey').value='';byId('voiceConsent').checked=false;key.value=''; byId('qy-consent').checked=false; };
  let operation=0;
  async function configure(request) {
    const n=++operation;
    byId('qy-cancel').disabled=byId('qy-enable').disabled=true;
    byId('qy-info').textContent='正在更新设置…';
    key.value='';
    const result=await api.translation(request).catch(()=>null);
    if (operation!==n) return;
    byId('qy-cancel').disabled=byId('qy-enable').disabled=false;
    reflect(result);
    if (!result || result.error) {
      byId('qy-info').textContent=shared&&engine.value==='deepl'?'共享额度连接失败，请检查网关配置和登录状态。':'操作失败，请检查密钥、系统加密和网络。';
      return;
    }
    settings.close();
    inform(request.action==='off'?'翻译已关闭，中文将直接发送。':'翻译已启用，按已保存的规则处理消息。');
    if (result.engine==='deepl') void refreshQuota();
  }
  byId('qy-form').onsubmit=event=>{
    event.preventDefault();
    void configure({action:'enable',engine:engine.value,key:key.value.trim(),
      consent:byId('qy-consent').checked,remember:byId('qy-remember').checked});
  };
  byId('qy-off').onclick=()=>configure({action:'off'});
  void api.translation({action:'status'}).then(s=>{
    reflect(s);
    if(s?.shared&&s.engine==='deepl')void refreshQuota();
  }).catch(()=>inform('翻译服务未连接。'));

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || manager.open || settings.open) return;
    if (dialog.open) {
      event.preventDefault();
      dialog.close();
      return;
    }
    const searchInput = document.getElementById('account-search');
    if (searchInput.value) {
      event.preventDefault();
      searchInput.value = '';
      render();
      searchInput.blur();
      return;
    }
    if (typeof api.backToWorkspace === 'function') {
      event.preventDefault();
      void api.backToWorkspace().then(result => {
        if (result && result.ok === true) {
          if (state && result.state.sequence <= state.sequence) return;
          state = result.state;
          render();
        }
      }).catch(() => inform('返回平台管理界面失败。'));
    }
  });

  if(api.onActivity){
    const updateCards=()=>void refreshActivity().catch(()=>inform('账号状态更新失败。'));
    api.onActivity(updateCards);
    updateCards();
  }
  if (typeof api.onAccountProfileUpdated === 'function') {
    api.onAccountProfileUpdated(() => refresh().catch(() =>
      inform('账号资料刷新失败。')));
  }

  Object.defineProperty(window, '__qingyunH2I52Ready', {
    value: true,
    writable: false,
    configurable: false
  });
  const employeeLabel = document.getElementById('employee-name');
  const logout = document.getElementById('employee-logout');
  logout.onclick = async () => {
    if (logout.disabled) return;
    logout.disabled = true;
    logout.textContent = '正在退出…';
    try {
      const reply = await api.logout();
      if (!reply?.ok) throw Error();
    } catch {
      logout.disabled = false;
      logout.textContent = '退出登录';
      inform('请完全退出程序后再切换员工。');
    }
  };
  api.employee().then(result => {
    if (!result?.ok || !result.state) throw Error();
    const {mode, label} = result.state;
    employeeLabel.textContent = (mode === 'local' ? '本机测试 · ' : '') + label;
    employeeLabel.title = employeeLabel.textContent;
    return refresh();
  }).catch(() => { employeeLabel.textContent = '工作区不可用，请退出后重新登录'; });
})();
