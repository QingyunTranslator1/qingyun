'use strict';
// H2I.45: one Qingyun BrowserWindow, native account views attached inside it.
// Offline architecture prototype only; no Signal/WhatsApp network integration.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const {
  app, BrowserWindow, WebContentsView, ipcMain, session
} = require('electron');
const { UnifiedWorkspace } = require('./workspace.cjs');

const workspace = new UnifiedWorkspace();
const views = new Map();
let host = null;
let shell = null;
let displayed = null;
let closing = false;

const shellPath = path.join(__dirname, 'index.html');
const accountPath = path.join(__dirname, 'account.html');
const preloadPath = path.join(__dirname, 'preload.cjs');

function bounds() {
  const [width, height] = host.getContentSize();
  return {
    x: 410,
    y: 0,
    width: Math.max(1, width - 410),
    height: Math.max(1, height)
  };
}

function layout() {
  if (!host || host.isDestroyed()) return;
  shell.setBounds({ x: 0, y: 0, width: host.getContentSize()[0],
    height: host.getContentSize()[1] });
  if (displayed && !displayed.webContents.isDestroyed()) {
    displayed.setBounds(bounds());
  }
}

function trustedShell(event) {
  if (!shell || shell.webContents.isDestroyed() ||
      event.sender !== shell.webContents ||
      !event.senderFrame ||
      event.senderFrame !== shell.webContents.mainFrame) return false;
  return event.senderFrame.url === pathToFileURL(shellPath).href;
}

function removeDisplayed() {
  if (displayed && host && !host.isDestroyed()) {
    host.contentView.removeChildView(displayed);
  }
  displayed = null;
}

function attachView(id) {
  const account = workspace.getAccount(id);
  const key = workspace.accountKey(account);
  const view = views.get(key) || null;
  removeDisplayed();
  if (view) {
    host.contentView.addChildView(view);
    displayed = view;
    layout();
  }
}

function attachSelected() {
  const account = workspace.getSelectedAccount();
  if (account && workspace.isRunning(account.id)) {
    attachView(account.id);
  } else {
    removeDisplayed();
  }
}

function accountState() {
  return workspace.snapshot();
}

async function startAccount(id) {
  const account = workspace.getAccount(id);
  const key = workspace.accountKey(account);
  if (views.has(key)) throw new Error('ACCOUNT_VIEW_ALREADY_EXISTS');

  const platform = workspace.requirePlatform(account.platformId);
  const partition = 'persist:qingyun-h2i45-' + platform.adapterKey + '-' + account.id;
  const ses = session.fromPartition(partition, { cache: false });
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onBeforeRequest({
    urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*']
  }, (_details, callback) => callback({ cancel: true }));

  const view = new WebContentsView({
    webPreferences: {
      partition,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      webSecurity: true,
      backgroundThrottling: false
    }
  });
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('will-navigate', event => event.preventDefault());
  view.webContents.on('will-redirect', event => event.preventDefault());

  try {
    const url = pathToFileURL(accountPath);
    url.searchParams.set('platform', account.platformId);
    url.searchParams.set('account', account.label);
    await view.webContents.loadURL(url.href);
    workspace.selectAccount(id);
    workspace.startAccount(id);
    views.set(key, view);
    attachView(id);
    return accountState();
  } catch (error) {
    if (!view.webContents.isDestroyed()) view.webContents.close();
    throw error;
  }
}

function stopAccount(id) {
  const account = workspace.getAccount(id);
  const key = workspace.accountKey(account);
  const view = views.get(key);
  if (!view) throw new Error('ACCOUNT_VIEW_NOT_RUNNING');
  if (displayed === view) removeDisplayed();
  views.delete(key);
  workspace.stopAccount(id);
  if (!view.webContents.isDestroyed()) view.webContents.close();
  return accountState();
}

function registerHandlers() {
  const handlers = {
    snapshot: async () => accountState(),
    'switch-platform': async id => {
      workspace.switchPlatform(id);
      attachSelected();
      return accountState();
    },
    'create-group': async name => {
      workspace.createGroup(name);
      return accountState();
    },
    'create-account': async name => {
      workspace.createAccount(name);
      return accountState();
    },
    'select-account': async id => {
      workspace.selectAccount(id);
      attachView(id);
      return accountState();
    },
    'start-account': startAccount,
    'stop-account': stopAccount
  };

  for (const [name, handler] of Object.entries(handlers)) {
    ipcMain.handle('h2i45:' + name, async (event, ...args) => {
      if (!trustedShell(event)) return { ok: false, code: 'DENIED' };
      try {
        return { ok: true, state: await handler(...args) };
      } catch (error) {
        return {
          ok: false,
          code: error instanceof Error ? error.message : 'OPERATION_FAILED'
        };
      }
    });
  }
}

async function smokeIfRequested() {
  if (process.env.QINGYUN_H2I45_SMOKE !== '1') return;
  if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('H2I45_SMOKE_DISPOSABLE_WINDOWS_CI_ONLY');
  }
  const until = Date.now() + 30000;
  let ready = false;
  while (Date.now() < until) {
    if (shell && !shell.webContents.isDestroyed()) {
      ready = await shell.webContents.executeJavaScript(
        'window.__qingyunH2I45Ready === true', true
      ).catch(() => false);
      if (ready) break;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('H2I45_UNIFIED_SHELL_NOT_READY');

  const a = workspace.createAccount('H2I45 Windows QA A', 'default', 'whatsapp');
  const b = workspace.createAccount('H2I45 Windows QA B', 'default', 'whatsapp');
  workspace.selectAccount(a);
  if (views.size !== 0) throw new Error('H2I45_SELECT_AUTOSTARTED_ACCOUNT');
  await startAccount(a);
  await startAccount(b);
  const va = views.get('whatsapp:' + a);
  const vb = views.get('whatsapp:' + b);
  if (!va || !vb || va.webContents.session === vb.webContents.session) {
    throw new Error('H2I45_WHATSAPP_SESSION_NOT_ISOLATED');
  }
  if (BrowserWindow.getAllWindows().length !== 1) {
    throw new Error('H2I45_MORE_THAN_ONE_OS_WINDOW');
  }
  workspace.switchPlatform('signal');
  attachSelected();
  const s = workspace.createAccount('H2I45 Signal QA', 'default', 'signal');
  workspace.selectAccount(s);
  if (views.size !== 2) throw new Error('H2I45_PLATFORM_SWITCH_CREATED_UNEXPECTED_VIEW');
  await startAccount(s);
  if (BrowserWindow.getAllWindows().length !== 1 ||
      host.contentView.children.length !== 2 ||
      !host.contentView.children.includes(shell) ||
      !host.contentView.children.includes(displayed)) {
    throw new Error('H2I45_SINGLE_HOST_NATIVE_VIEW_LAYOUT_FAILED');
  }
  workspace.switchPlatform('whatsapp');
  workspace.selectAccount(b);
  attachSelected();
  stopAccount(b);
  if (!workspace.isRunning(a, 'whatsapp') || !workspace.isRunning(s, 'signal')) {
    throw new Error('H2I45_STOP_CROSSED_PLATFORM_OR_ACCOUNT_BOUNDARY');
  }
  workspace.selectAccount(a);
  attachSelected();
  if (displayed !== va || BrowserWindow.getAllWindows().length !== 1) {
    throw new Error('H2I45_PLATFORM_SWITCH_BACK_FAILED');
  }
  console.log('H2I45_SINGLE_OS_WINDOW_PLATFORM_SWITCH_AND_ACCOUNT_ISOLATION_PASSED=true');
  console.log('H2I45_SELECT_DOES_NOT_AUTOSTART_AND_EXPLICIT_START_REQUIRED=true');
  console.log('H2I45_PER_ACCOUNT_CHROMIUM_SESSIONS_DISTINCT=true');
  console.log('H2I45_NO_REAL_PLATFORM_NETWORK_OR_CUSTOMER_DATA=true');
  const reportPath = path.join(process.env.RUNNER_TEMP,
    'h2i45-native-smoke.json');
  if (!path.isAbsolute(reportPath)) {
    throw new Error('H2I45_NATIVE_REPORT_PATH_INVALID');
  }
  fs.writeFileSync(reportPath, JSON.stringify({
    passed: true,
    exactlyOneOSWindow: BrowserWindow.getAllWindows().length === 1,
    platformSwitchPreservedSessions: displayed === va,
    selectDoesNotAutostart: true,
    perAccountSessionsDistinct: va.webContents.session !== vb.webContents.session,
    stopDoesNotCrossPlatform: workspace.isRunning(a, 'whatsapp') &&
      workspace.isRunning(s, 'signal'),
    noRealNetworkOrCustomerData: true,
    activePlatforms: workspace.registry.list().map(item => item.id)
  }), { flag: 'w', mode: 0o600 });
  // The report is authoritative; Electron's platform-specific exit status is not.
  app.exit(0);
}

async function boot() {
  host = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1120,
    minHeight: 700,
    show: false,
    backgroundColor: '#f5f6fb',
    title: '青云翻译器 · 统一工作台 H2I.45',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false
    }
  });

  shell = new WebContentsView({
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false
    }
  });
  host.contentView.addChildView(shell);
  layout();
  host.on('resize', layout);
  host.on('closed', () => {
    closing = true;
    for (const view of views.values()) {
      if (!view.webContents.isDestroyed()) view.webContents.close();
    }
    views.clear();
  });

  await shell.webContents.loadFile(shellPath);
  host.show();
  await smokeIfRequested();
  return true;
}

app.whenReady().then(() => {
  registerHandlers();
  return boot();
}).catch(() => app.quit());

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  if (closing) return;
  closing = true;
  for (const view of views.values()) {
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }
  views.clear();
});
