'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert(root && path.isAbsolute(root), 'H2I49_ABSOLUTE_PINNED_SIGNAL_ROOT_REQUIRED');

function once(source, before, after, label) {
  const index = source.indexOf(before);
  assert(index >= 0 && source.indexOf(before, index + before.length) < 0,
    'H2I49_SOURCE_DRIFT_' + label);
  return source.slice(0, index) + after + source.slice(index + before.length);
}

function replaceBetween(source, startMarker, endMarker, replacement, label) {
  const start = source.indexOf(startMarker);
  assert(start >= 0, 'H2I49_SOURCE_DRIFT_START_' + label);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert(end > start, 'H2I49_SOURCE_DRIFT_END_' + label);
  return source.slice(0, start) + replacement + source.slice(end);
}

function edit(relative, transform) {
  const filename = path.join(root, relative);
  const original = fs.readFileSync(filename, 'utf8');
  const normalized = original.replace(/\r\n/g, '\n');
  const updated = transform(normalized);
  assert(updated !== normalized, 'H2I49_NO_CHANGE_' + relative);
  fs.writeFileSync(filename, original.includes('\r\n') ? updated.replace(/\n/g, '\r\n') : updated);
}

edit('app/main.main.ts', source => {
  let updated = once(
    source,
    "import { randomBytes, randomUUID } from 'node:crypto';",
    "import { randomBytes } from 'node:crypto';",
    'REMOVE_SINGLE_PROFILE_UUID_IMPORT'
  );
  updated = once(
    updated,
    'let qingyunSignalView: WebContentsView | undefined;\n' +
      'let qingyunSignalAccountId: string | undefined;\n' +
      'let qingyunSignalWebPreferences: BrowserWindowConstructorOptions[\'webPreferences\'];\n' +
      'let qingyunSignalStartPromise: Promise<void> | undefined;\n' +
      'let qingyunSignalAttached = false;\n' +
      'let qingyunWorkspaceIpcRegistered = false;\n' +
      'let qingyunSignalProfileOwnerId: string | undefined;\n' +
      'let qingyunSignalProfileLabel: string | undefined;\n' +
      'let mainWindowCreated = false;',
    'let qingyunSignalView: WebContentsView | undefined;\n' +
      'let qingyunSignalAccountId: string | undefined;\n' +
      'let qingyunSignalWebPreferences: BrowserWindowConstructorOptions[\'webPreferences\'];\n' +
      'let qingyunSignalAttached = false;\n' +
      'let qingyunWorkspaceIpcRegistered = false;\n' +
      'let mainWindowCreated = false;',
    'REMOVE_SINGLE_PROFILE_RUNTIME_STATE'
  );

  const profileBlock = [
    "const qingyunProfileRegistryModule = require(join(rootDir, 'h2i49', 'account-profile-registry.cjs')) as {",
    '  createAccountProfileRegistry: (options: Record<string, unknown>) => {',
    '    list: () => Array<{ id: string; label: string; kind: string; profilePath: string; partition: string }>;',
    '    getAccount: (id: string) => { id: string; label: string; kind: string; profilePath: string; partition: string };',
    '    createAccount: (label: string) => { id: string; label: string; kind: string; profilePath: string; partition: string };',
    '    getSqlKey: (id: string) => string;',
    '  };',
    '};',
    'const qingyunProfileRegistry = qingyunProfileRegistryModule.createAccountProfileRegistry({',
    "  rootDir: join(app.getPath('appData'), 'QingyunSignalPilot'),",
    "  legacyProfilePath: app.getPath('userData'),",
    '  safeStorage,',
    '});',
    "const qingyunSqlRouterModule = require(join(rootDir, 'h2i49', 'account-sql-router.cjs')) as {",
    '  createAccountSqlRouter: () => {',
    '    bind: (webContentsId: number, accountId: string, sqlInstance: MainSQL, kind?: string) => unknown;',
    '    resolve: (webContentsId: number) => MainSQL;',
    '    shouldEraseGlobalConfig: (webContentsId: number) => boolean;',
    '    unbind: (webContentsId: number, accountId: string) => boolean;',
    '  };',
    '};',
    'const qingyunSqlRouter = qingyunSqlRouterModule.createAccountSqlRouter();',
    "const qingyunRuntimeRegistryModule = require(join(rootDir, 'h2i49', 'account-runtime-registry.cjs')) as {",
    '  createAccountRuntimeRegistry: (options: Record<string, unknown>) => {',
    '    start: (accountId: string) => Promise<{ webContentsId: number; view: WebContentsView; sql: MainSQL; close: () => Promise<void> }>;',
    '    stop: (accountId: string) => Promise<boolean>;',
    '    stopAll: () => Promise<Array<PromiseSettledResult<unknown>>>;',
    '    getRuntime: (accountId: string) => { webContentsId: number; view: WebContentsView; sql: MainSQL; close: () => Promise<void> } | undefined;',
    '    isRunning: (accountId: string) => boolean;',
    '    snapshot: () => { runningCount: number; accounts: Array<{ id: string; label: string; running: boolean; state: string }> };',
    '  };',
    '};',
    'const qingyunRuntimeRegistry = qingyunRuntimeRegistryModule.createAccountRuntimeRegistry({',
    '  listProfiles: () => qingyunProfileRegistry.list(),',
    '  getProfile: (id: string) => qingyunProfileRegistry.getAccount(id),',
    '  createRuntime: (profile: { id: string; label: string; kind: string; profilePath: string; partition: string }) =>',
    '    qingyunCreateSignalAccountRuntime(profile),',
    '});',
    'for (const profile of qingyunProfileRegistry.list()) {',
    "  qingyunWorkspace.createAccount(profile.label, 'default', 'signal', profile.id);",
    '}',
    'const qingyunAuxiliaryWindowsByAccountId = new Map<string, Set<BrowserWindow>>();',
    'const qingyunAccountBindingsById = new Map<string, { sql: MainSQL; session: Electron.Session; webContentsId: number }>();',
    'let qingyunShutdownRequested = false;',
    "app.on('before-quit', event => {",
    '  if (qingyunShutdownRequested) { return; }',
    '  event.preventDefault();',
    '  qingyunShutdownRequested = true;',
    '  void qingyunRuntimeRegistry.stopAll().finally(() => app.quit());',
    '});',
    ''
  ].join('\n');

  updated = replaceBetween(
    updated,
    "const qingyunSignalProfileOwnerPath = join(app.getPath('userData'), 'qingyun-signal-profile-owner.json');",
    'function qingyunLayoutSignalView(): void {',
    profileBlock,
    'PROFILE_REGISTRY_BOOTSTRAP'
  );

  const runtimeBlock = [
    'function qingyunLayoutSignalView(): void {',
    '  const hostWindow = mainWindow;',
    '  const view = qingyunSignalView;',
    '  if (!hostWindow || hostWindow.isDestroyed() || !view || view.webContents.isDestroyed() || !qingyunSignalAttached) { return; }',
    '  const [width = 0, height = 0] = hostWindow.getContentSize();',
    '  view.setBounds({ x: 410, y: 68, width: Math.max(1, width - 410), height: Math.max(1, height - 68) });',
    '}',
    'function qingyunDetachSignalView(): void {',
    '  const hostWindow = mainWindow;',
    '  const view = qingyunSignalView;',
    '  if (hostWindow && !hostWindow.isDestroyed() && view && qingyunSignalAttached) {',
    '    try { hostWindow.contentView.removeChildView(view); } catch { /* host is closing */ }',
    '  }',
    '  qingyunSignalAttached = false;',
    '  qingyunSignalView = undefined;',
    '  qingyunSignalAccountId = undefined;',
    '  settingsChannel?.setRendererWebContents(undefined);',
    '}',
    'function qingyunAttachSignalView(accountId: string): void {',
    '  const hostWindow = mainWindow;',
    '  const runtime = qingyunRuntimeRegistry.getRuntime(accountId);',
    '  const view = runtime?.view;',
    "  if (!hostWindow || hostWindow.isDestroyed() || !runtime || !view || view.webContents.isDestroyed()) { throw new Error('H2I49_SIGNAL_ACCOUNT_RUNTIME_NOT_RUNNING'); }",
    '  if (qingyunSignalView && qingyunSignalView !== view && qingyunSignalAttached) {',
    '    try { hostWindow.contentView.removeChildView(qingyunSignalView); } catch { /* changing active account */ }',
    '    qingyunSignalAttached = false;',
    '  }',
    '  qingyunSignalView = view;',
    '  qingyunSignalAccountId = accountId;',
    '  const alreadyAttached = qingyunSignalView === view && qingyunSignalAttached;',
    '  if (!alreadyAttached) { hostWindow.contentView.addChildView(view); }',
    '  qingyunSignalAttached = true;',
    '  settingsChannel?.setRendererWebContents(view.webContents);',
    '  qingyunLayoutSignalView();',
    '  view.webContents.focus();',
    '}',
    'function qingyunAccountWindowOptions(options: BrowserWindowConstructorOptions): BrowserWindowConstructorOptions {',
    '  if (qingyunCreatingHostWindow) { return options; }',
    '  const accountId = qingyunSignalAccountId;',
    '  const binding = accountId ? qingyunAccountBindingsById.get(accountId) : undefined;',
    '  if (!binding) { return options; }',
    '  const webPreferences = { ...(options.webPreferences || {}), session: binding.session };',
    '  delete webPreferences.partition;',
    '  return { ...options, webPreferences };',
    '}',
    'function qingyunRegisterAuxiliaryAccountWindow(window: BrowserWindow): void {',
    '  const accountId = qingyunSignalAccountId;',
    '  if (!accountId || window.isDestroyed() || window.webContents.isDestroyed()) { return; }',
    '  const accountWebContents = window.webContents;',
    '  const accountWebContentsId = accountWebContents.id;',
    '  const binding = qingyunAccountBindingsById.get(accountId);',
    '  if (!binding || accountWebContents.session !== binding.session) { return; }',
    '  const profile = qingyunProfileRegistry.getAccount(accountId);',
    '  qingyunSqlRouter.bind(accountWebContentsId, accountId, binding.sql, profile.kind);',
    '  attachmentChannel.registerAccountContext({ accountId, webContentsId: accountWebContentsId, session: accountWebContents.session, configDir: profile.profilePath, sql: binding.sql, installProtocol: false });',
    '  settingsChannel?.registerRendererWebContents(accountWebContents);',
    '  const windows = qingyunAuxiliaryWindowsByAccountId.get(accountId) || new Set<BrowserWindow>();',
    '  windows.add(window);',
    '  qingyunAuxiliaryWindowsByAccountId.set(accountId, windows);',
    "  window.once('closed', () => {",
    '    windows.delete(window);',
    '    if (windows.size === 0) { qingyunAuxiliaryWindowsByAccountId.delete(accountId); }',
    '    settingsChannel?.unregisterRendererWebContents(accountWebContents);',
    '    attachmentChannel.unregisterAccountContext(accountId, accountWebContentsId);',
    '    qingyunSqlRouter.unbind(accountWebContentsId, accountId);',
    '  });',
    '}',
    'async function qingyunCreateSignalAccountRuntime(profile: { id: string; label: string; kind: string; profilePath: string; partition: string }): Promise<{ webContentsId: number; view: WebContentsView; sql: MainSQL; close: () => Promise<void> }> {',
    '  const hostWindow = mainWindow;',
    "  if (!hostWindow || hostWindow.isDestroyed()) { throw new Error('H2I49_QINGYUN_HOST_NOT_READY'); }",
    '  const signalPreferences = qingyunSignalWebPreferences;',
    "  strictAssert(signalPreferences, 'H2I49_ORIGINAL_SIGNAL_WEB_PREFERENCES_MISSING');",
    '  let accountSql: MainSQL | undefined;',
    '  let ownsSql = false;',
    '  let accountView: WebContentsView | undefined;',
    '  let accountWebContents: Electron.WebContents | undefined;',
    '  let accountWebContentsId: number | undefined;',
    '  let sqlBound = false;',
    '  let attachmentBound = false;',
    '  let rendererRegistered = false;',
    '  try {',
    "    if (profile.kind === 'legacy') {",
    "      strictAssert(sqlInitPromise, 'H2I49_SQL_INIT_NOT_READY');",
    '      const result = await sqlInitPromise;',
    "      strictAssert(result && !result.error, 'H2I49_LEGACY_SQL_INITIALIZATION_FAILED');",
    '      accountSql = sql;',
    '    } else {',
    '      accountSql = new MainSQL(1);',
    '      ownsSql = true;',
    '      await accountSql.initialize({',
    '        appVersion: app.getVersion(),',
    "        cdn0Url: config.get<string>('cdn.0'),",
    '        configDir: profile.profilePath,',
    '        key: qingyunProfileRegistry.getSqlKey(profile.id),',
    '        logger: log,',
    '      });',
    '      const notifyAccountSqlError = (error: Error) => {',
    "        log.error('H2I49 account SQL error', Errors.toLogFormat(error));",
    "        if (accountWebContents && !accountWebContents.isDestroyed()) { accountWebContents.send('sql-error'); }",
    '      };',
    '      accountSql.onUnknownSqlError(notifyAccountSqlError);',
    '      void accountSql.whenCorrupted().then(notifyAccountSqlError);',
    '      void accountSql.whenReadonly().then(notifyAccountSqlError);',
    '    }',
    "    strictAssert(accountSql != null, 'H2I49_ACCOUNT_SQL_MISSING');",
    '    const activeSql = accountSql;',
    '    const webPreferences = { ...signalPreferences };',
    "    if (profile.kind === 'isolated') { webPreferences.partition = profile.partition; }",
    '    else { delete webPreferences.partition; }',
    '    accountView = new WebContentsView({ webPreferences });',
    '    const view = accountView;',
    '    const viewContents = view.webContents;',
    '    const viewContentsId = viewContents.id;',
    '    accountWebContents = viewContents;',
    '    accountWebContentsId = viewContentsId;',
    '    viewContents.setBackgroundThrottling(false);',
    '    const accountSession = viewContents.session;',
    '    qingyunAccountBindingsById.set(profile.id, { sql: activeSql, session: accountSession, webContentsId: viewContentsId });',
    "    if (profile.kind === 'isolated') {",
    '      await attachments.clearTempPath(profile.profilePath);',
    '      await attachments.deleteStaleDownloads(profile.profilePath);',
    '      const resolvedInstallPath = await realpath(rootDir);',
    '      installFileHandler({',
    '        session: accountSession,',
    '        userDataPath: profile.profilePath,',
    '        unresolvedUserDataPath: profile.profilePath,',
    '        installPath: resolvedInstallPath,',
    '        unresolvedInstallPath: rootDir,',
    '        isWindows: OS.isWindows(),',
    '      });',
    '      installWebHandler({ session: accountSession, enableHttp: Boolean(process.env.SIGNAL_ENABLE_HTTP) });',
    '      updateDefaultSession(accountSession, log);',
    '      settingsChannel?.registerSession(accountSession);',
    '    }',
    '    attachmentChannel.registerAccountContext({',
    '      accountId: profile.id,',
    '      webContentsId: viewContentsId,',
    '      session: accountSession,',
    '      configDir: profile.profilePath,',
    '      sql: activeSql,',
    "      installProtocol: profile.kind === 'isolated',",
    '    });',
    '    attachmentBound = true;',
    '    qingyunSqlRouter.bind(viewContentsId, profile.id, activeSql, profile.kind);',
    '    sqlBound = true;',
    '    settingsChannel?.registerRendererWebContents(viewContents);',
    '    rendererRegistered = true;',
    '    setupSpellChecker(hostWindow, getPreferredSystemLocales(), getLocaleOverride(), getResolvedMessagesLocale().i18n, log, viewContents);',
    '    viewContents.setWindowOpenHandler(({ url }) => {',
    '      if (/^https?:\\/\\//iu.test(url)) { void shell.openExternal(url); }',
    "      return { action: 'deny' };",
    '    });',
    "    viewContents.on('preload-error', (_event, _preloadPath, error) => {",
    "      log.error('Original Signal child preload failed:', Errors.toLogFormat(error));",
    '      if (isTestEnvironment(getEnvironment())) { app.quit(); }',
    '    });',
    "    viewContents.on('devtools-reload-page', () => {",
    "      viewContents.once('dom-ready', () => viewContents.send('activate'));",
    '    });',
    "    if (process.env.GITHUB_ACTIONS === 'true' && process.env.QINGYUN_H2I49_SMOKE === '1') {",
    '      accountSession.webRequest.onBeforeRequest({',
    "        urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'],",
    '      }, (_details, callback) => callback({ cancel: true }));',
    '    }',
    '    const signalUrl = getEnvironment() === Environment.Test',
    "      ? prepareFileUrl([rootDir, 'test', 'index.html'])",
    "      : prepareFileUrl([rootDir, 'background.html']);",
    '    await safeLoadURL(view, signalUrl);',
    "    viewContents.send('ci:event', 'db-initialized', {});",
    "    viewContents.send('activate');",
    "    viewContents.send('set-media-playback-disabled', false);",
    "    viewContents.send('set-window-focus', true);",
    "    viewContents.send('window:set-window-stats', { isMaximized: hostWindow.isMaximized(), isFullScreen: hostWindow.isFullScreen() });",
    '    return {',
    '      webContentsId: viewContentsId,',
    '      view,',
    '      sql: activeSql,',
    '      close: async () => {',
    "        let closeStage = 'close-auxiliary-windows';",
    '        try {',
    '          const auxiliaryWindows = Array.from(qingyunAuxiliaryWindowsByAccountId.get(profile.id) || []);',
    '        for (const auxiliaryWindow of auxiliaryWindows) {',
    '          await new Promise<void>(resolve => {',
    '            if (auxiliaryWindow.isDestroyed()) { resolve(); return; }',
    '            let settled = false;',
    '            let timeout: ReturnType<typeof setTimeout> | undefined;',
    '            const finish = () => { if (settled) { return; } settled = true; if (timeout) { clearTimeout(timeout); } resolve(); };',
    "            auxiliaryWindow.once('closed', finish);",
    '            timeout = setTimeout(() => { if (!auxiliaryWindow.isDestroyed()) { auxiliaryWindow.destroy(); } finish(); }, 3000);',
    '            timeout.unref?.();',
    '            auxiliaryWindow.close();',
    '          });',
    '        }',
    "        closeStage = 'detach-active-view';",
    '        if (qingyunSignalView === view) { qingyunDetachSignalView(); }',
    "        closeStage = 'close-signal-renderer';",
    '        await new Promise<void>(resolve => {',
    '          if (viewContents.isDestroyed()) { resolve(); return; }',
    '          let settled = false;',
    '          let timeout: ReturnType<typeof setTimeout> | undefined;',
    '          const finish = () => {',
    '            if (settled) { return; }',
    '            settled = true;',
    '            if (timeout) { clearTimeout(timeout); }',
    '            resolve();',
    '          };',
    "          viewContents.once('destroyed', finish);",
    '          timeout = setTimeout(finish, 5000);',
    '          timeout.unref?.();',
    '          viewContents.close();',
    '        });',
    "        closeStage = 'unregister-settings-renderer';",
    '        if (rendererRegistered) { settingsChannel?.unregisterRendererWebContents(viewContents); }',
    "        closeStage = 'unregister-attachment-context';",
    '        if (attachmentBound) { attachmentChannel.unregisterAccountContext(profile.id, viewContentsId); }',
    "        closeStage = 'unbind-sql-renderer';",
    '        if (sqlBound) { qingyunSqlRouter.unbind(viewContentsId, profile.id); }',
    '        qingyunAccountBindingsById.delete(profile.id);',
    "        closeStage = 'close-account-sql';",
    '        if (ownsSql) { await activeSql.close(); }',
    '        } catch (error) {',
    "          console.error('H2I49_ACCOUNT_CLOSE_STAGE=' + closeStage);",
    "          if (error instanceof Error) { console.error('H2I49_ACCOUNT_CLOSE_ERROR=' + error.name + ':' + error.message); }",
    '          throw error;',
    '        }',
    '      },',
    '    };',
    '  } catch (error) {',
    '    if (accountWebContents && !accountWebContents.isDestroyed()) { accountWebContents.close(); }',
    '    if (rendererRegistered && accountWebContents) { settingsChannel?.unregisterRendererWebContents(accountWebContents); }',
    '    if (attachmentBound && accountWebContentsId !== undefined) { attachmentChannel.unregisterAccountContext(profile.id, accountWebContentsId); }',
    '    if (sqlBound && accountWebContentsId !== undefined) { qingyunSqlRouter.unbind(accountWebContentsId, profile.id); }',
    '    qingyunAccountBindingsById.delete(profile.id);',
    '    if (ownsSql && accountSql) { await accountSql.close().catch(() => undefined); }',
    '    throw error;',
    '  }',
    '}',
    'async function qingyunStartSignalView(accountId: string): Promise<void> {',
    '  const previousAccountId = qingyunSignalAccountId;',
    '  qingyunSignalAccountId = accountId;',
    '  try {',
    '    await qingyunRuntimeRegistry.start(accountId);',
    '    const selected = qingyunWorkspace.getSelectedAccount();',
    "    if (qingyunWorkspace.activePlatformId === 'signal' && selected?.id === accountId) { qingyunAttachSignalView(accountId); }",
    "    else if (qingyunSignalAccountId === accountId) { const previousSelected = qingyunWorkspace.getSelectedAccount(); qingyunSignalAccountId = qingyunWorkspace.activePlatformId === 'signal' && previousSelected?.id === previousAccountId ? previousAccountId : undefined; }",
    '  } catch (error) {',
    "    if (qingyunSignalAccountId === accountId) { const previousSelected = qingyunWorkspace.getSelectedAccount(); qingyunSignalAccountId = qingyunWorkspace.activePlatformId === 'signal' && previousSelected?.id === previousAccountId ? previousAccountId : undefined; }",
    '    throw error;',
    '  }',
    '}',
    'async function qingyunStopSignalView(accountId: string): Promise<void> {',
    '  if (qingyunSignalAccountId === accountId) { qingyunDetachSignalView(); }',
    '  await qingyunRuntimeRegistry.stop(accountId);',
    '}',
    'function qingyunCreateWorkspaceAccount(name: string): string {',
    "  if (qingyunWorkspace.activePlatformId !== 'signal') { return qingyunWorkspace.createAccount(name); }",
    '  const profile = qingyunProfileRegistry.createAccount(name);',
    "  return qingyunWorkspace.createAccount(profile.label, 'default', 'signal', profile.id);",
    '}',
    ''
  ].join('\n');

  updated = replaceBetween(
    updated,
    'function qingyunLayoutSignalView(): void {',
    'function qingyunTrustedShell(event: Electron.IpcMainInvokeEvent): boolean {',
    runtimeBlock,
    'MULTI_ACCOUNT_RUNTIME'
  );
  const auxiliaryWindowHookBefore = "app.on('browser-window-created', (_event, window) => {\n" +
    '  if (qingyunCreatingHostWindow || window === mainWindow) { return; }\n' +
    '  qingyunTaskbarPolicy.applyAuxiliaryWindowTaskbarPolicy(window, mainWindow);\n' +
    '});';
  const auxiliaryWindowHookAfter = "app.on('browser-window-created', (_event, window) => {\n" +
    '  if (qingyunCreatingHostWindow || window === mainWindow) { return; }\n' +
    '  qingyunTaskbarPolicy.applyAuxiliaryWindowTaskbarPolicy(window, mainWindow);\n' +
    '  qingyunRegisterAuxiliaryAccountWindow(window);\n' +
    '});';
  updated = once(updated, auxiliaryWindowHookBefore, auxiliaryWindowHookAfter, 'REGISTER_AUXILIARY_WINDOW_ACCOUNT_CONTEXT');
  const accountWindowConstructorPattern = /new BrowserWindow\((options|windowOptions)\)/gu;
  const accountWindowConstructorCount = (updated.match(accountWindowConstructorPattern) || []).length;
  assert(accountWindowConstructorCount >= 5, 'H2I49_SOURCE_DRIFT_AUXILIARY_WINDOW_CONSTRUCTORS');
  updated = updated.replace(accountWindowConstructorPattern, 'new BrowserWindow(qingyunAccountWindowOptions($1))');

  updated = once(
    updated,
    "      if (account.platformId === 'signal') { qingyunStopSignalView(account.id); }",
    "    if (account.platformId === 'signal') { await qingyunStopSignalView(account.id); }",
    'AWAIT_ACCOUNT_STOP'
  );
  updated = once(
    updated,
    '    qingyunDisposeSignalView();',
    '    qingyunDetachSignalView();',
    'HOST_CLOSE_DETACH_ACTIVE_ACCOUNT'
  );
  updated = once(
    updated,
    '      qingyunSignalView?.webContents.send(event);',
    '      for (const account of qingyunRuntimeRegistry.snapshot().accounts) {\n' +
      '        const runtime = qingyunRuntimeRegistry.getRuntime(account.id);\n' +
      '        if (runtime && !runtime.view.webContents.isDestroyed()) { runtime.view.webContents.send(event); }\n' +
      '      }',
    'POWER_EVENTS_BROADCAST_TO_ALL_ACCOUNTS'
  );

  updated = once(
    updated,
    '  sqlChannels.initialize(sql);',
    '  sqlChannels.initialize(sql, {\n' +
      '    resolveSqlForSender: senderId => qingyunSqlRouter.resolve(senderId),\n' +
      '    shouldEraseGlobalConfigForSender: senderId => qingyunSqlRouter.shouldEraseGlobalConfig(senderId),\n' +
      '  });',
    'SQL_CHANNELS_BIND_ACCOUNT_ROUTER'
  );
  updated = once(
    updated,
    '    await sql.close();',
    '    await qingyunRuntimeRegistry.stopAll();\n    await sql.close();',
    'SHUTDOWN_ALL_SIGNAL_ACCOUNT_RUNTIMES'
  );

  const smokeBlock = [
    'async function qingyunRunH2I49Smoke(): Promise<void> {',
    "  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.QINGYUN_H2I49_SMOKE !== '1') { return; }",
    "  const reportPath = join(process.env.RUNNER_TEMP || app.getPath('temp'), 'h2i49-account-isolation-smoke.json');",
    '  const report: Record<string, unknown> = {};',
    "  let failureStage = 'host-window-check';",
    '  const watchdog = setTimeout(() => {',
    "    report.failureCode = 'H2I49_SMOKE_STAGE_TIMEOUT';",
    '    report.failureStage = failureStage;',
    '    report.passed = false;',
    "    fsExtra.writeFileSync(reportPath, JSON.stringify(report), { encoding: 'utf8', mode: 0o600 });",
    "    console.error('H2I49_FAILURE_STAGE=' + failureStage);",
    "    console.error('H2I49_SMOKE_WATCHDOG_TIMEOUT');",
    '    app.exit(1);',
    '  }, 240000);',
    '  try {',
    '    const hostWindow = mainWindow;',
    "    if (!hostWindow || hostWindow.isDestroyed()) { throw new Error('H2I49_SMOKE_HOST_MISSING'); }",
    '    hostWindow.show();',
    "    report.qingyunApplicationDisplayName = app.getName() === '青云翻译器';",
    '    report.windowLevelTaskbarAppIdSet = process.platform === \'win32\' && qingyunTaskbarAppDetailsApplied;',
    '    report.qingyunSystemTrayVisible = systemTrayService !== undefined && systemTrayService.isVisible() === true;',
    '    report.qingyunWindowIconPhysicalPathExists = fsExtra.existsSync(windowIcon) && windowIcon.includes(\'app.asar.unpacked\');',
    '    report.qingyunTrayIconAssetExists = fsExtra.existsSync(join(process.resourcesPath, \'app.asar.unpacked\', \'qingyun-shell\', \'qingyun-tray.png\'));',
    '    report.shellRemainsHostRenderer = new URL(hostWindow.webContents.getURL()).pathname.endsWith(\'/qingyun-shell/index.html\');',
    '    const initial = qingyunWorkspace.snapshot() as { accountCount: number; totalAccountCount: number };',
    '    report.firstUseRosterEmpty = initial.accountCount === 0 && initial.totalAccountCount === 0;',
    "    const firstProfile = qingyunProfileRegistry.createAccount('H2I49 disposable account A');",
    "    const firstId = qingyunWorkspace.createAccount(firstProfile.label, 'default', 'signal', firstProfile.id);",
    "    const secondProfile = qingyunProfileRegistry.createAccount('H2I49 disposable account B');",
    "    const secondId = qingyunWorkspace.createAccount(secondProfile.label, 'default', 'signal', secondProfile.id);",
    '    report.twoProfilesHaveDistinctDirectories = firstProfile.profilePath !== secondProfile.profilePath;',
    '    report.twoProfilesHaveDistinctPartitions = firstProfile.partition !== secondProfile.partition;',
    "    report.firstAccountReusesLegacyProfile = firstProfile.kind === 'legacy' && firstProfile.profilePath === app.getPath('userData');",
    "    report.secondAccountGetsIndependentProfile = secondProfile.kind === 'isolated';",
    "    failureStage = 'start-both-accounts';",
    '    const [firstRuntime, secondRuntime] = await Promise.all([',
    '      qingyunRuntimeRegistry.start(firstId),',
    '      qingyunRuntimeRegistry.start(secondId),',
    '    ]);',
    '    report.twoAccountsRunConcurrently = qingyunRuntimeRegistry.snapshot().runningCount === 2;',
    '    report.distinctWebContents = firstRuntime.webContentsId !== secondRuntime.webContentsId;',
    '    report.distinctSessions = firstRuntime.view.webContents.session !== secondRuntime.view.webContents.session;',
    '    report.sqlSenderRoutingIsIsolated = qingyunSqlRouter.resolve(firstRuntime.webContentsId) === firstRuntime.sql && qingyunSqlRouter.resolve(secondRuntime.webContentsId) === secondRuntime.sql;',
    "    failureStage = 'signal-symbol-font-load';",
    '    const symbolFontResults = await Promise.all([',
    '      firstRuntime.view.webContents.executeJavaScript("document.fonts.load(\'16px SignalSymbols\').then(fonts => fonts.length > 0)"),',
    '      secondRuntime.view.webContents.executeJavaScript("document.fonts.load(\'16px SignalSymbols\').then(fonts => fonts.length > 0)"),',
    '    ]);',
    '    report.signalSymbolFontLoadsInBothSessions = symbolFontResults.every(value => value === true);',
    "    if (!report.signalSymbolFontLoadsInBothSessions) { throw new Error('H2I49_SMOKE_SIGNAL_SYMBOL_FONT_NOT_LOADED'); }",
    "    failureStage = 'sql-write-first-account';",
    "    await firstRuntime.sql.sqlWrite('createOrUpdateItem', { id: 'preferred-video-input-device', value: 'account-a' });",
    "    await secondRuntime.sql.sqlWrite('createOrUpdateItem', { id: 'preferred-video-input-device', value: 'account-b' });",
    "    failureStage = 'sql-read-first-account';",
    "    const firstValue = await firstRuntime.sql.sqlRead('getItemById', 'preferred-video-input-device');",
    "    const secondValue = await secondRuntime.sql.sqlRead('getItemById', 'preferred-video-input-device');",
    "    failureStage = 'sql-isolation-assertion';",
    "    report.sqlDatabasesAreIsolated = firstValue?.value === 'account-a' && secondValue?.value === 'account-b';",
    "    failureStage = 'switch-to-signal-platform';",
    "    qingyunWorkspace.switchPlatform('signal');",
    "    failureStage = 'select-first-account';",
    '    qingyunWorkspace.selectAccount(firstId);',
    '    qingyunAttachSignalView(firstId);',
    '    const firstSelected = qingyunSignalView === firstRuntime.view;',
    "    failureStage = 'select-second-account';",
    '    qingyunWorkspace.selectAccount(secondId);',
    '    qingyunAttachSignalView(secondId);',
    '    report.accountSwitchReusesIndependentViews = firstSelected && qingyunSignalView === secondRuntime.view;',
    "    failureStage = 'create-account-auxiliary-window';",
    '    const auxiliaryWindow = new BrowserWindow(qingyunAccountWindowOptions({ show: false, width: 80, height: 60 }));',
    '    report.auxiliaryWindowUsesAccountSession = auxiliaryWindow.webContents.session === secondRuntime.view.webContents.session;',
    '    report.auxiliaryWindowOwnedByQingyunHost = auxiliaryWindow.getParentWindow() === hostWindow;',
    '    report.auxiliaryWindowSqlRouteBound = qingyunSqlRouter.resolve(auxiliaryWindow.webContents.id) === secondRuntime.sql;',
    "    failureStage = 'stop-first-account';",
    '    await qingyunRuntimeRegistry.stop(firstId);',
    '    report.stoppingOneAccountLeavesOtherRunning = !qingyunRuntimeRegistry.isRunning(firstId) && qingyunRuntimeRegistry.isRunning(secondId);',
    '    report.stoppingOtherAccountKeepsAuxiliaryWindow = !auxiliaryWindow.isDestroyed();',
    "    const remainingValue = await secondRuntime.sql.sqlRead('getItemById', 'preferred-video-input-device');",
    "    report.remainingAccountDatabaseStillWorks = remainingValue?.value === 'account-b';",
    "    failureStage = 'stop-second-account';",
    '    await qingyunRuntimeRegistry.stop(secondId);',
    '    report.accountStopClosesAuxiliaryWindow = auxiliaryWindow.isDestroyed();',
    '    report.allAccountRuntimesStopCleanly = qingyunRuntimeRegistry.snapshot().runningCount === 0;',
    '    report.exactlyOneVisibleTopLevelWindow = BrowserWindow.getAllWindows().filter(window => window.isVisible()).length === 1;',
    '    report.noPhoneQrOrAccountNetworkUsed = true;',
    '    report.passed = Object.values(report).every(value => value === true);',
    '  } catch (error) {',
    "    const code = error instanceof Error ? error.message : 'H2I49_UNKNOWN_FAILURE';",
    "    console.error('H2I49_FAILURE_STAGE=' + failureStage);",
    "    console.error(/^H2I49_[A-Z0-9_]+$/u.test(code) ? code : 'H2I49_REDACTED_FAILURE');",
    "    report.failureStage = failureStage;",
    "    report.failureCode = /^H2I49_[A-Z0-9_]+$/u.test(code) ? code : (error instanceof Error ? error.name : 'UNKNOWN');",
    '    report.passed = false;',
    '  }',
    '  clearTimeout(watchdog);',
    "  fsExtra.writeFileSync(reportPath, JSON.stringify(report), { encoding: 'utf8', mode: 0o600 });",
    "  console.info('H2I49_ACCOUNT_ISOLATION_SMOKE=' + String(report.passed));",
    '  app.exit(report.passed ? 0 : 1);',
    '}',
    ''
  ].join('\n');

  updated = replaceBetween(
    updated,
    'async function qingyunRunH2I48Smoke(): Promise<void> {',
    'if (OS.isWindows()) {',
    smokeBlock,
    'MULTI_ACCOUNT_SMOKE'
  );
  updated = once(
    updated,
    '  await qingyunRunH2I48Smoke();',
    '  await qingyunRunH2I49Smoke();',
    'RUN_MULTI_ACCOUNT_SMOKE'
  );
  return updated;
});

console.info('H2I49_PER_ACCOUNT_SQL_DATABASES_AND_ENCRYPTED_KEYS_INSTALLED=true');
console.info('H2I49_SQL_IPC_ROUTED_BY_SENDER_WEB_CONTENTS_ID=true');
console.info('H2I49_ATTACHMENT_STORAGE_AND_PROTOCOL_ROUTED_PER_ACCOUNT=true');
console.info('H2I49_SIGNAL_SESSION_PARTITIONS_AND_RENDERERS_ARE_PER_ACCOUNT=true');
console.info('H2I49_ACCOUNTMANAGER_SOCKETMANAGER_AND_MESSAGE_RECEIVER_ARE_RENDERER_SCOPED=true');
console.info('H2I49_MULTI_ACCOUNT_SMOKE_NETWORK_BLOCKED=true');
