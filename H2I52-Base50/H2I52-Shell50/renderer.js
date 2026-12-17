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

  function node(tag, value, className) {
    const item = document.createElement(tag);
    if (value !== undefined) item.textContent = value;
    if (className) item.className = className;
    return item;
  }

  function inform(message) {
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
    state = result.state;
    for (const group of state.groups) {
      if (!expandedGroups.has(group.id)) expandedGroups.set(group.id, true);
    }
    render();
  }

  function explainFailure(code) {
    const messages = {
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
      return false;
    }
    state = result.state;
    for (const group of state.groups) {
      if (!expandedGroups.has(group.id)) expandedGroups.set(group.id, true);
    }
    render();
    return result;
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
        '统一账号与会话管理界面已适配；原 WhatsApp v0.8.9 聊天、DeepL 翻译与发送逻辑保持独立。';
      note.textContent =
        '本 H2I.50 测试壳尚未迁入 WhatsApp 稳定版运行适配器，不会覆盖或修改 v0.8.9。';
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
    const first = Array.from(name.trim())[0] || platform.icon || 'Q';
    wrapper.textContent = first;
    return wrapper;
  }

  function renderAccountCard(account, platform) {
    const card = node('div', undefined, 'account-card');
    card.dataset.selected = String(account.selected);
    card.dataset.running = String(account.running);
    card.tabIndex = 0;
    card.setAttribute('role', 'button');

    const identity = node('div', undefined, 'account-identity');
    identity.append(avatarFor(account, platform));

    const details = node('div', undefined, 'account-details');
    const displayName = account.displayName || account.label;
    details.append(node('strong', displayName, 'account-display-name'));

    const secondary = account.phoneNumber ||
      account.secondaryLabel ||
      (platform.id === 'whatsapp' ? 'WhatsApp 会话' : 'Signal 手机号同步中');
    details.append(node('small', secondary, 'account-secondary'));

    const statusText = account.running
      ? (platform.id === 'whatsapp' ? '● 窗口运行中' : '● 已启动')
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
    action.disabled = pendingAccounts.has(account.id) || !platform.adapterReady;
    if (!platform.adapterReady) {
      action.title = 'WhatsApp 稳定版适配器尚未迁入本测试壳；v0.8.9 不受影响';
      action.textContent = '适配中';
      action.classList.add('adapter-pending');
    }
    action.addEventListener('click', async event => {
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

    const select = async () => {
      await perform('selectAccount', account.id);
      if (!account.running) inform('已选中；点击右侧启动按钮才会启动。');
    };
    card.addEventListener('click', select);
    card.addEventListener('keydown', event => {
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

    document.getElementById('platform-title').textContent = platform.name;
    document.getElementById('platform-status').textContent = platform.statusLabel;
    document.getElementById('platform-mark').textContent = platform.icon || 'Q';
    document.getElementById('platform-mark').className =
      'platform-mark ' + (platform.iconClass || '');
    document.getElementById('running-pill').textContent =
      state.activePlatformRunningCount + ' 运行中';
    document.getElementById('account-count').textContent =
      platform.itemTypeLabel + ' ' + state.accountCount;
    document.getElementById('running-count').textContent =
      '运行中 ' + state.activePlatformRunningCount + ' / ' + state.accountCount;
    document.getElementById('add-account').textContent =
      '＋ ' + platform.addItemLabel;
    document.getElementById('account-search').placeholder =
      platform.searchPlaceholder;
    renderPlatformNav();
    renderWorkspacePlaceholder(platform);

    const search = document.getElementById('account-search').value
      .trim().toLocaleLowerCase();
    const fragment = document.createDocumentFragment();

    for (const group of state.groups) {
      const members = state.accounts.filter(account => {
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
    editorInput.maxLength = isAccount ? 80 : 48;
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
    const result = editorKind === 'account'
      ? await perform('createAccount', value, editorGroupId)
      : await perform('createGroup', value);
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
  document.querySelector('[data-settings]').addEventListener('click', () =>
    inform('主题、翻译服务和账号安全设置将在统一设置页管理。'));

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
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
          state = result.state;
          render();
        }
      }).catch(() => inform('返回平台管理界面失败。'));
    }
  });

  if (typeof api.onAccountProfileUpdated === 'function') {
    api.onAccountProfileUpdated(() => refresh().catch(() =>
      inform('账号资料刷新失败。')));
  }

  Object.defineProperty(window, '__qingyunH2I50Ready', {
    value: true,
    writable: false,
    configurable: false
  });
  refresh().catch(() => inform('工作台初始化失败。'));
})();
