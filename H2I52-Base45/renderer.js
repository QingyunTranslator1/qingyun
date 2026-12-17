'use strict';
(function () {
  const api = window.qingyunWorkspace;
  const groupRoot = document.getElementById('group-list');
  const platformNavRoot = document.getElementById('platform-nav');
  const dialog = document.getElementById('editor-dialog');
  const editorForm = document.getElementById('editor-form');
  const editorInput = document.getElementById('editor-input');
  const notice = document.getElementById('notice');
  let state = null;
  let editorKind = 'account';
  let noticeHandle = null;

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
    render();
  }

  function explainFailure(code) {
    const messages = {
      H2I48_SINGLE_PROFILE_PILOT_CARD_ALREADY_EXISTS:
        '当前 H2I.48 是单账号迁移验证版。第二个 Signal 账号需要等独立数据库、密钥和服务隔离接入后开放。',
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
      const icon = node('span', platform.icon,
        'rail-icon ' + (platform.iconClass || ''));
      const name = node('span', platform.name);
      button.append(icon, name);
      button.addEventListener('click', () =>
        perform('switchPlatform', platform.id));
      fragment.append(button);
    }
    platformNavRoot.replaceChildren(fragment);
  }

  function render() {
    if (!state) return;

    document.getElementById('platform-title').textContent =
      state.activePlatform.name;
    document.getElementById('platform-status').textContent =
      state.activePlatform.statusLabel;
    document.getElementById('running-pill').textContent =
      state.activePlatformRunningCount + ' 运行中';
    document.getElementById('account-count').textContent =
      '账号 ' + state.accountCount;
    document.getElementById('running-count').textContent =
      '全部平台运行中 ' + state.runningCount;

    renderPlatformNav();

    const search = document.getElementById('account-search').value
      .trim().toLocaleLowerCase();
    const fragment = document.createDocumentFragment();

    for (const group of state.groups) {
      const members = state.accounts.filter(account =>
        account.groupId === group.id &&
        (!search ||
          account.label.toLocaleLowerCase().includes(search) ||
          group.name.toLocaleLowerCase().includes(search))
      );
      const section = node('section', undefined, 'account-group');
      const heading = node('div', undefined, 'group-heading');
      heading.append(node('span', '▰ ' + group.name, 'group-name'));
      heading.append(node('span', String(members.length), 'group-count'));
      section.append(heading);

      if (members.length === 0) {
        section.append(node('div',
          search ? '没有匹配的账号。' : '暂无账号，点击上方按钮添加。',
          'empty-group'
        ));
      }

      for (const account of members) {
        const card = node('div', undefined, 'account-card');
        card.dataset.selected = String(account.selected);
        card.tabIndex = 0;
        card.setAttribute('role', 'button');

        const identity = node('div', undefined, 'account-identity');
        identity.append(node('span', state.activePlatform.icon,
          'account-avatar'));
        const details = node('div', undefined, 'account-details');
        details.append(node('strong', account.label));
        details.append(node('small',
          account.running ? '● 已启动' : '○ 尚未启动',
          account.running ? 'running' : 'stopped'
        ));
        identity.append(details);
        card.append(identity);

        const actions = node('div', undefined, 'account-actions');
        const start = node('button', '▶ 启动', 'mini-button start-button');
        start.type = 'button';
        start.disabled = account.running;
        start.addEventListener('click', async event => {
          event.stopPropagation();
          await perform('startAccount', account.id);
        });
        const stop = node('button', '■ 关闭', 'mini-button stop-button');
        stop.type = 'button';
        stop.disabled = !account.running;
        stop.addEventListener('click', async event => {
          event.stopPropagation();
          await perform('stopAccount', account.id);
        });
        actions.append(start, stop);
        card.append(actions);

        const select = async () => {
          await perform('selectAccount', account.id);
          if (!account.running) inform('账号已选中；尚未启动。');
        };
        card.addEventListener('click', select);
        card.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            select();
          }
        });
        section.append(card);
      }
      fragment.append(section);
    }

    groupRoot.replaceChildren(fragment);
    if (state.accountCount === 0) {
      const empty = node('div', undefined, 'first-use-note');
      empty.append(node('strong', '首次使用，账号列表为空'));
      empty.append(node('p', '没有预置测试账号，也不会自动创建或启动会话。'));
      groupRoot.append(empty);
    }
  }

  function openEditor(kind) {
    editorKind = kind;
    const isAccount = kind === 'account';
    document.getElementById('editor-title').textContent =
      isAccount ? '添加 ' + state.activePlatform.name + ' 账号' : '添加分组';
    const secondSignalAccount = isAccount &&
      state.activePlatformId === 'signal' && state.accountCount > 0;
    document.getElementById('editor-description').textContent =
      secondSignalAccount
        ? '当前迁移测试版暂时只绑定一个 Signal 账号；多账号隔离接入后开放更多账号。'
        : isAccount ? '账号归属当前平台；创建后仍保持停止状态。' :
          '分组只作用于当前平台，不会改变其他平台的账号。';
    editorInput.value = '';
    editorInput.placeholder = isAccount ? '例如：客服账号 A' : '例如：客服组';
    editorInput.maxLength = isAccount ? 80 : 48;
    dialog.showModal();
    editorInput.focus();
  }

  document.getElementById('add-account').addEventListener('click', () =>
    openEditor('account'));
  document.getElementById('add-group').addEventListener('click', () =>
    openEditor('group'));
  document.getElementById('editor-cancel').addEventListener('click', () =>
    dialog.close());
  editorForm.addEventListener('submit', async event => {
    event.preventDefault();
    const value = editorInput.value.trim();
    if (!value) {
      inform('请先输入名称。');
      return;
    }
    const result = editorKind === 'account'
      ? await perform('createAccount', value)
      : await perform('createGroup', value);
    if (result) {
      dialog.close();
      inform(editorKind === 'account' ? '账号已添加，尚未启动。' : '分组已添加。');
    }
  });

  document.getElementById('account-search').addEventListener('input', render);
  document.querySelector('[data-home]').addEventListener('click', () =>
    inform('首页总览将在统一工作台后续阶段接入。'));
  document.querySelector('[data-more]').addEventListener('click', () =>
    inform('目前只启用 WhatsApp 和 Signal；其他平台按需增加适配器。'));
  document.querySelector('[data-settings]').addEventListener('click', () =>
    inform('统一设置页将在后续阶段接入。'));

  Object.defineProperty(window, '__qingyunH2I45Ready', {
    value: true,
    writable: false,
    configurable: false
  });
  refresh().catch(() => inform('工作台初始化失败。'));
})();
