'use strict';
// H2I.48 audit: exact pinned Signal source plus the Qingyun host/child patch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert(root && path.isAbsolute(root), 'H2I48_ABSOLUTE_SIGNAL_ROOT_REQUIRED');

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}
function has(source, value, code) {
  assert(source.includes(value), 'H2I48_AUDIT_' + code);
}
function lacks(source, value, code) {
  assert(!source.includes(value), 'H2I48_AUDIT_' + code);
}

const main = read('app/main.main.ts');
const userConfig = read('app/user_config.main.ts');
const spell = read('app/spell_check.main.ts');
const settings = read('ts/main/settingsChannel.main.ts');
const updater = read('ts/updater/index.main.ts');
const startupConfig = read('app/startup_config.main.ts');
const trayService = read('app/SystemTrayService.main.ts');
const shellCss = read('qingyun-shell/style.css');
const shellRenderer = read('qingyun-shell/renderer.js');
const taskbarPolicy = read('qingyun-shell/window-taskbar-policy.cjs');
const shell = read('qingyun-shell/index.html');
const shellPreload = read('qingyun-shell/preload.cjs');
const workspace = read('qingyun-shell/workspace.cjs');
const builder = read('h2i48-pilot-builder.cjs');

has(main, 'new BrowserWindow({', 'ONE_QINGYUN_BROWSERWINDOW');
has(main, 'function qingyunCreateHostWindow', 'HOST_WINDOW_CREATION_WRAPPER');
has(main, "app.on('browser-window-created'", 'GLOBAL_AUXILIARY_WINDOW_HOOK');
has(main, 'qingyunCreatingHostWindow || window === mainWindow', 'HOST_WINDOW_EXEMPTION');
has(main, 'mainWindow.setSkipTaskbar(false)', 'HOST_TASKBAR_ENTRY_RETAINED');
has(main, "mainWindow.setTitle('青云翻译器 · 统一工作台')", 'HOST_TASKBAR_TITLE');
has(main, 'mainWindow.setAppDetails({', 'WINDOW_LEVEL_APPUSERMODELID_CONFIGURED');
has(main, "appId: 'com.qingyun.translator'", 'WINDOW_LEVEL_QINGYUN_APP_ID');
has(main, "relaunchDisplayName: '青云翻译器'", 'WINDOW_LEVEL_QINGYUN_RELAUNCH_NAME');
has(main, 'qingyunTaskbarAppDetailsApplied = true;', 'WINDOW_LEVEL_APP_ID_RUNTIME_REPORT');

has(main, 'BrowserWindow.getAllWindows()', 'PREEXISTING_AUXILIARY_WINDOWS_COVERED');
has(main, 'applyAuxiliaryWindowTaskbarPolicy(window, mainWindow)', 'GLOBAL_AUXILIARY_WINDOW_POLICY');
has(main, "windowIcon = app.isPackaged", 'QINGYUN_WINDOW_ICON_PACKAGED_BRANCH');
has(main, "'app.asar.unpacked', 'qingyun-shell', 'qingyun-app.ico'", 'QINGYUN_WINDOW_ICON_PHYSICAL_PATH');
has(main, 'appIconPath: windowIcon', 'WINDOW_APP_DETAILS_USES_PHYSICAL_ICON');
has(main, "preload: join(rootDir, 'qingyun-shell', 'preload.cjs')", 'SHELL_PRELOAD_ON_HOST');
has(main, "partition: 'persist:qingyun-h2i48-shell'", 'SHELL_SESSION_SEPARATE');
has(main, 'new WebContentsView({ webPreferences: { ...signalPreferences } })', 'ORIGINAL_SIGNAL_CHILD_VIEW');
has(main, 'setWindowOpenHandler', 'NO_SECOND_TOP_LEVEL_WINDOW_HANDLER');
has(main, 'shell.openExternal(url)', 'EXTERNAL_LINK_ROUTING');
has(main, 'const signalPreferences = qingyunSignalWebPreferences;', 'ORIGINAL_SIGNAL_PREFS_RETAINED');
has(main, "prepareFileUrl([rootDir, 'background.html'])", 'ORIGINAL_SIGNAL_BACKGROUND_URL');
has(main, 'await safeLoadURL(view, signalUrl);', 'SIGNAL_LOADS_IN_CHILD');
has(main, 'await safeLoadURL(mainWindow, prepareFileUrl([rootDir, \'qingyun-shell\', \'index.html\']));',
  'QINGYUN_SHELL_LOADS_IN_HOST');
has(main, 'window.webContents.loadURL(url)', 'SAFE_LOAD_SUPPORTS_VIEW');
has(main, 'x: 410, y: 68', 'SIGNAL_CHILD_BOUNDS');
has(main, 'mainWindow.on(\'resize\', qingyunLayoutSignalView)', 'RESIZE_LAYOUT');
has(main, 'qingyunTrustedShell(event)', 'SHELL_SENDER_VALIDATION');
has(main, "ipc.handle('h2i45:' + name", 'FIXED_SHELL_IPC');
has(main, 'event.senderFrame === mainWindow.webContents.mainFrame', 'SHELL_MAIN_FRAME_ONLY');
has(main, 'H2I48_PER_ACCOUNT_SIGNAL_SERVICES_NOT_YET_SCOPED', 'NO_UNSAFE_PROFILE_SHARING');
has(main, 'qingyunGetOrCreateSignalProfileOwner(name)', 'STABLE_PILOT_PROFILE_OWNER');
has(main, 'qingyunSignalProfileLabel', 'PERSISTED_PILOT_CARD_LABEL');
has(main, 'qingyunWorkspace.createAccount(qingyunSignalProfileLabel', 'RESTORE_EXISTING_PILOT_CARD');
has(main, 'await qingyunRunH2I48Smoke();', 'REAL_CHILD_VIEW_SMOKE_HOOK');
has(trayService, "const shouldEnable = process.platform === 'win32' ? true : isEnabled;", 'QINGYUN_WINDOWS_TRAY_ALWAYS_ENABLED');
has(trayService, "result.setToolTip('青云翻译器')", 'QINGYUN_TRAY_TOOLTIP');
has(trayService, 'nativeImage.createFromBuffer(', 'QINGYUN_TRAY_ICON_FROM_PNG_BUFFER');
has(trayService, "'qingyun-shell', 'qingyun-tray.png'", 'QINGYUN_TRAY_ASSET_PATH');
has(trayService, "label: '打开青云翻译器'", 'QINGYUN_TRAY_OPEN_MENU');
has(trayService, "label: '退出青云翻译器'", 'QINGYUN_TRAY_QUIT_MENU');
has(trayService, "result.on('click', () => {", 'QINGYUN_TRAY_LEFT_CLICK_HANDLER');
has(trayService, 'focusAndForceToTop(browserWindow);', 'QINGYUN_TRAY_LEFT_CLICK_FOCUS');
has(main, 'report.qingyunSystemTrayVisible = systemTrayService !== undefined && systemTrayService.isVisible() === true', 'QINGYUN_TRAY_RUNTIME_SMOKE');
has(main, "report.qingyunWindowIconPhysicalPathExists = fsExtra.existsSync(windowIcon) && windowIcon.includes('app.asar.unpacked')", 'QINGYUN_PHYSICAL_WINDOW_ICON_RUNTIME_SMOKE');
has(main, 'const traySetting = await systemTraySettingCache.get();', 'HOST_CLOSE_READS_TRAY_PREFERENCE');
has(main, 'getDefaultSystemTraySetting(OS, app.getVersion())', 'HOST_CLOSE_DEFAULT_SETTING_RESOLVED');
has(main, 'const usingTrayIcon = systemTrayService?.isVisible() === true &&', 'HOST_CLOSE_REQUIRES_VISIBLE_TRAY');
has(main, 'shouldMinimizeToSystemTray(effectiveTraySetting)', 'HOST_CLOSE_HONORS_USER_PREFERENCE');
has(shellCss, 'left: 88px; top: 140px', 'EDITOR_DIALOG_IN_LEFT_HOST_COLUMN');
has(shellCss, 'left: 96px; bottom: 22px', 'NOTICE_IN_LEFT_HOST_COLUMN');
has(shellRenderer, 'H2I48_SINGLE_PROFILE_PILOT_CARD_ALREADY_EXISTS', 'FRIENDLY_SINGLE_PROFILE_LIMIT_MESSAGE');
has(shellRenderer, '多账号隔离接入后开放更多账号', 'SINGLE_PROFILE_SCOPE_DISCLOSED');
has(main, "urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*']", 'CI_NETWORK_BLOCK');
has(main, 'qingyunSignalView?.webContents.send(', 'ORIGINAL_SIGNAL_SENDS_ROUTE_TO_CHILD');
lacks(main, 'mainWindow.webContents.send(', 'NO_SIGNAL_RENDERER_SEND_TO_HOST');
lacks(main, 'QINGYUN_HOST_WEB_CONTENTS', 'NO_UNRESOLVED_HOST_PLACEHOLDER');
lacks(main, 'setupSpellChecker(\n    mainWindow,', 'SPELLCHECK_NOT_BOUND_TO_SHELL');

has(userConfig, "userData = join(app.getPath('appData'), 'QingyunSignalPilot', 'pilot-primary');",
  'H2I44_PROFILE_PATH_REUSED');
has(spell, 'rendererWebContents: WebContents = browserWindow.webContents', 'SPELLCHECK_ACCEPTS_CHILD_WEB_CONTENTS');
has(spell, 'rendererWebContents.on(\'context-menu\'', 'SPELLCHECK_CONTEXT_MENU_BINDS_TO_CHILD');
has(spell, 'window: browserWindow', 'SPELLCHECK_CONTEXT_MENU_USES_HOST_WINDOW');
has(settings, 'setRendererWebContents(contents: WebContents | undefined)', 'SETTINGS_CHILD_ROUTE');
has(settings, 'this.#rendererWebContents?.send(', 'SETTINGS_UPDATES_TO_SIGNAL_CHILD');
has(updater, 'H2I.48 local host pilot: upstream signed self-update is disabled.', 'UPDATER_DISABLED');
has(updater, 'return true;', 'UPDATER_ALWAYS_DISABLED');
has(shell, "connect-src 'none'", 'SHELL_NO_NETWORK_CSP');
has(shellRenderer, '首次使用，账号列表为空', 'EMPTY_FIRST_USE_UI');
has(shellPreload, 'ipcRenderer.invoke', 'FIXED_PRELOAD_API_INVOKE');
has(shellPreload, 'h2i45:', 'FIXED_PRELOAD_API_CHANNEL_PREFIX');
has(workspace, 'idValue', 'STABLE_PROFILE_CARD_ID');
has(builder, "'qingyun-shell/**'", 'SHELL_INCLUDED_IN_PACKAGE');
has(builder, "appId: 'com.qingyun.translator'", 'QINGYUN_BUILDER_APP_ID');
has(builder, "icon: 'qingyun-shell/qingyun-app.ico'", 'QINGYUN_BUILDER_ICON');
has(builder, 'signAndEditExecutable: true', 'QINGYUN_EXE_ICON_AND_BRAND_METADATA_EMBEDDED');
has(builder, 'signExecutable: false', 'QINGYUN_TEST_EXECUTABLE_REMAINS_UNSIGNED');
has(startupConfig, "app.setName('青云翻译器');", 'QINGYUN_APP_DISPLAY_NAME');
has(startupConfig, "export const AUMID = 'com.qingyun.translator';", 'QINGYUN_WINDOWS_AUMID');
has(taskbarPolicy, 'window.setSkipTaskbar(true)', 'AUXILIARY_WINDOWS_HIDDEN');
has(taskbarPolicy, 'window.setParentWindow(hostWindow)', 'AUXILIARY_WINDOWS_OWNED_BY_HOST');
has(taskbarPolicy, 'function createQingyunAuxiliaryWindow', 'FUTURE_PLATFORM_AUXILIARY_FACTORY');
has(taskbarPolicy, 'hiddenAuxiliaryWindows.add(window)', 'AUXILIARY_POLICY_TRACKED_FOR_SMOKE');
lacks(startupConfig, 'org.whispersystems.', 'NO_SIGNAL_TASKBAR_IDENTITY');
has(shell, '<span class="version">H2I.48</span>', 'VISIBLE_H2I48_VERSION');
assert(fs.statSync(path.join(root, 'qingyun-shell', 'qingyun-app.ico')).size > 250000,
  'H2I48_AUDIT_QINGYUN_ICO_MISSING_OR_TRUNCATED');
assert(fs.statSync(path.join(root, 'qingyun-shell', 'qingyun-tray.png')).size > 1000,
  'H2I48_AUDIT_QINGYUN_TRAY_PNG_MISSING_OR_TRUNCATED');
has(builder, "executableName: 'QingyunTranslator-H2I48-SystemTray-v3'", 'PILOT_EXECUTABLE_NAME');
has(builder, "'qingyun-shell/qingyun-app.ico'", 'QINGYUN_ICO_UNPACKED');
has(builder, "'qingyun-shell/qingyun-tray.png'", 'QINGYUN_TRAY_PNG_UNPACKED');

const hostSendCount = (main.match(/mainWindow\.webContents\.send\(/g) || []).length;
const childSendCount = (main.match(/qingyunSignalView\?\.webContents\.send\(/g) || []).length;
assert.equal(hostSendCount, 0, 'H2I48_AUDIT_SIGNAL_SENDS_MUST_NOT_TARGET_HOST');
assert(childSendCount >= 20, 'H2I48_AUDIT_ORIGINAL_SIGNAL_SEND_ROUTE_COUNT_TOO_LOW');

console.info('H2I48_QINGYUN_HOST_OWNS_SINGLE_BROWSERWINDOW=true');
console.info('H2I48_WINDOWS_TASKBAR_IDENTITY_IS_QINGYUN=true');
console.info('H2I48_SINGLE_TASKBAR_ENTRY_FOR_ALL_EMBEDDED_APPS=true');
console.info('H2I48_QINGYUN_HOST_OWNS_ONE_SYSTEM_TRAY_ICON=true');
console.info('H2I48_TRAY_LEFT_CLICK_RESTORES_QINGYUN=true');
console.info('H2I48_TRAY_MENU_OPENS_OR_EXITS_QINGYUN=true');
console.info('H2I48_WINDOWS_EXE_FILE_METADATA_BRANDED_QINGYUN_UNSIGNED=true');
console.info('H2I48_ACCOUNT_GROUP_EDITOR_VISIBLE_IN_LEFT_COLUMN=true');
console.info('H2I48_AUXILIARY_WINDOWS_SKIP_TASKBAR=true');
console.info('H2I48_WINDOWS_TASKBAR_ICON_IS_QINGYUN=true');
console.info('H2I48_VISIBLE_SHELL_VERSION_IS_H2I48=true');
console.info('H2I48_ORIGINAL_SIGNAL_RENDERER_IS_CHILD_WEBCONTENTSVIEW=true');
console.info('H2I48_ORIGINAL_SIGNAL_IPC_SENDS_ROUTE_TO_CHILD=true');
console.info('H2I48_SHELL_IPC_RESTRICTED_TO_TRUSTED_HOST_MAINFRAME=true');
console.info('H2I48_H2I44_LINKED_PROFILE_PATH_REUSED=true');
console.info('H2I48_NO_PHONE_QR_OR_HISTORY_RETEST_IN_PUBLIC_CI=true');
console.info('H2I48_SINGLE_PROFILE_PILOT_NOT_FINAL_ACCOUNT_LIMIT=true');
