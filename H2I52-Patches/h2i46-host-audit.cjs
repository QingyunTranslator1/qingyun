'use strict';
// H2I.46: audit the pinned official Signal source before host integration.
// This is a source inventory only: no linking, credentials, network or patching.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert(root && path.isAbsolute(root), 'H2I46_ABSOLUTE_SIGNAL_SOURCE_REQUIRED');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const main = read('app/main.main.ts');
const userConfig = read('app/user_config.main.ts');
const sql = read('app/sql_channel.main.ts');
const attachments = read('app/attachment_channel.main.ts');
const startPreload = read('ts/windows/main/start.preload.ts');
const webApi = read('ts/textsecure/WebAPI.preload.ts');
const accountManager = read('ts/textsecure/AccountManager.preload.ts');
const appUi = read('ts/components/App.dom.tsx');

const refs = (main.match(/mainWindow\.webContents/g) || []).length;
const sends = (main.match(/mainWindow\.webContents\.send\(/g) || []).length;
const ipcHandlers = (main.match(/\bipc\.(?:on|handle)\(/g) || []).length;

assert(main.includes('mainWindow = new BrowserWindow(windowOptions);'),
  'H2I46_ORIGINAL_MAIN_WINDOW_CREATION_ABI_CHANGED');
assert(main.includes('await safeLoadURL(') &&
  main.includes("prepareFileUrl([rootDir, 'background.html'])"),
  'H2I46_ORIGINAL_SIGNAL_BACKGROUND_PAGE_LOAD_ABI_CHANGED');
assert(refs >= 40 && refs <= 55,
  'H2I46_MAINWINDOW_RENDERER_ROUTE_INVENTORY_OUT_OF_EXPECTED_RANGE');
assert(sends >= 30 && sends <= 45,
  'H2I46_MAINWINDOW_RENDERER_SEND_INVENTORY_OUT_OF_EXPECTED_RANGE');
assert(ipcHandlers >= 50,
  'H2I46_ORIGINAL_MAIN_IPC_INVENTORY_OUT_OF_EXPECTED_RANGE');
assert(userConfig.includes("app.setPath('userData', userData)"),
  'H2I46_ORIGINAL_SIGNAL_USERDATA_SETUP_NOT_FOUND');
assert(sql.includes('const sql = new MainSQL()') ||
  sql.includes('new MainSQL(') || main.includes('new MainSQL('),
  'H2I46_ORIGINAL_SQL_RUNTIME_ABI_CHANGED');
assert(attachments.includes('attachmentsDir') &&
  attachments.includes('ipcMain.handle'),
  'H2I46_ORIGINAL_ATTACHMENT_SERVICE_ABI_CHANGED');
assert(startPreload.includes("from 'electron'") &&
  startPreload.includes('contextBridge'),
  'H2I46_ORIGINAL_SIGNAL_PRELOAD_BRIDGE_NOT_FOUND');
assert(webApi.includes('const socketManager = new SocketManager('),
  'H2I46_ORIGINAL_SOCKET_MANAGER_SINGLETON_NOT_FOUND');
assert(accountManager.includes('export const accountManager = new AccountManager()'),
  'H2I46_ORIGINAL_ACCOUNT_MANAGER_SINGLETON_NOT_FOUND');
assert(appUi.includes('renderInstallScreen()') &&
  appUi.includes('renderInbox()'),
  'H2I46_ORIGINAL_SIGNAL_INSTALL_AND_INBOX_BRANCHES_NOT_FOUND');

console.info('H2I46_PINNED_OFFICIAL_SIGNAL_SOURCE_ABI_CONFIRMED=true');
console.info('H2I46_ORIGINAL_MAINWINDOW_WEB_CONTENTS_REFERENCE_COUNT=' + refs);
console.info('H2I46_ORIGINAL_MAINWINDOW_WEB_CONTENTS_SEND_COUNT=' + sends);
console.info('H2I46_ORIGINAL_MAIN_IPC_HANDLER_COUNT=' + ipcHandlers);
console.info('H2I46_QINGYUN_SHELL_MUST_OWN_SINGLE_BROWSERWINDOW=true');
console.info('H2I46_SIGNAL_RENDERER_MUST_BE_CHILD_WEBCONTENTSVIEW=true');
console.info('H2I46_ORIGINAL_SIGNAL_PRELOAD_AND_BACKGROUND_PAGE_REQUIRED=true');
console.info('H2I46_ORIGINAL_GLOBAL_SERVICES_REQUIRE_ACCOUNT_ROUTING=true');
console.info('H2I46_REAL_SIGNAL_LINK_OR_HISTORY_NOT_TESTED=true');
console.info('H2I46_NO_PRODUCTION_SOURCE_OR_INSTALLER_MODIFIED=true');
