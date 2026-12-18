'use strict';
// Runs only after the pinned H2I.48 -> .49 -> .50 patches and audits.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

function upgradeMain(original) {
  let text = original.replaceAll('\r\n','\n');
  function once(before, after) {
    const index = text.indexOf(before);
    assert(index >= 0 && text.lastIndexOf(before) === index, 'H2I52 unexpected source: ' + before);
    text = text.slice(0, index) + after + text.slice(index + before.length);
  }
  function section(from, to, replacement) {
    const i = text.indexOf(from);
    const j = text.indexOf(to, i);
    assert(i >= 0 && j > i && text.lastIndexOf(from) === i, 'H2I52 missing block ' + from);
    once(text.slice(i, j), replacement);
  }
  once('UnifiedWorkspace: new () => QingyunWorkspaceRuntime;',
       'UnifiedWorkspace: new (directory: string) => QingyunWorkspaceRuntime;');
  once('new qingyunWorkspaceModule.UnifiedWorkspace();',
       "new qingyunWorkspaceModule.UnifiedWorkspace(join(app.getPath('appData'), 'QingyunSignalPilot'));");
  once('type QingyunWorkspaceRuntime = {', [
    'type QingyunWorkspaceRuntime = {',
    '  translationAccounts: () => unknown[];',
    '  allocateProfileId: () => string;',
    '  backToList: () => void;',
    '  restoreSignalAccount: (name: string, id: string) => string;',
    '  addSignalAccount: (name: string, groupId: string, create: (name: string) => {id: string; label: string}) => string;',
    '  changeRunning: (id: string, start: boolean, operation: (id: string) => Promise<void>, attach: (id: string) => void) => Promise<unknown>;',
  ].join('\n'));
  once('qingyunProfileRegistryModule.createAccountProfileRegistry({',
       'qingyunProfileRegistryModule.createAccountProfileRegistry({\n  randomUUID: () => qingyunWorkspace.allocateProfileId(),');
  once("qingyunWorkspace.createAccount(profile.label, 'default', 'signal', profile.id);",
       'qingyunWorkspace.restoreSignalAccount(profile.label, profile.id);');
  once("  const profile = qingyunProfileRegistry.createAccount(name);\n  return qingyunWorkspace.createAccount(profile.label, groupId, 'signal', profile.id);",
       '  return qingyunWorkspace.addSignalAccount(name, groupId, label => qingyunProfileRegistry.createAccount(label));');

  // Only attach/detach is allowed to change the active view's owner.
  section('async function qingyunStartSignalView(', 'async function qingyunStopSignalView(', [
    'async function qingyunStartSignalView(accountId: string): Promise<void> {',
    '  await qingyunRuntimeRegistry.start(accountId);',
    '  void qingyunSyncSignalSelfProfile(accountId);',
    '}', ''
  ].join('\n'));
  section("    'start-account': async id => {", '  };\n  for (const [name, handler] of Object.entries(handlers))', [
    "    'start-account': async id => qingyunWorkspace.changeRunning(String(id), true, qingyunStartSignalView, qingyunAttachSignalView),",
    "    'stop-account': async id => qingyunWorkspace.changeRunning(String(id), false, qingyunStopSignalView, qingyunAttachSignalView),",
    ''
  ].join('\n'));
  once("    'back-to-workspace': async () => {", "    'back-to-workspace': async () => {\n      qingyunWorkspace.backToList();");
  once("|| !qingyunSignalAttached) { return; }\n  qingyunDetachSignalView();",
       "|| !qingyunSignalAttached) { return; }\n  qingyunWorkspace.backToList();\n  qingyunDetachSignalView();");
  once("mainWindow.setTitle('青云翻译器 · 统一工作台 H2I.50');",
       "mainWindow.setTitle('青云翻译器 · 统一工作台 H2I.52 Fix01');");
  once('function qingyunTrustedShell(event: Electron.IpcMainInvokeEvent): boolean {', [
    "const qy52Session = (require(join(rootDir, 'qingyun-shell', 'employee', 'active.cjs')) as {",
    '  current: () => {',
    '    locked: () => boolean;',
    '    summary: () => { mode: string; label: string } | null;',
    '    logout: (stop: () => Promise<Array<PromiseSettledResult<unknown>>>) => Promise<void>;',
    '  };',
    '}).current();',
    'function qingyunTrustedShell(event: Electron.IpcMainInvokeEvent): boolean {',
    '  if (qy52Session.locked()) { return false; }'
  ].join('\n'));
  once('    snapshot: async () => qingyunWorkspace.snapshot(),', [
    "    'employee': async () => qy52Session.summary(),",
    "    'logout': async () => {",
    '      qingyunWorkspace.backToList();',
    '      qingyunDetachSignalView();',
    '      await qy52Session.logout(() => qingyunRuntimeRegistry.stopAll());',
    '      return null;',
    '    },',
    '    snapshot: async () => qingyunWorkspace.snapshot(),'
  ].join('\n'));
  once('type QingyunWorkspaceRuntime = {', [
    "const qyFix = require(join(rootDir, 'qingyun-shell', 'employee', 'fix01.cjs')) as {",
    '  sessionFor: (primary: string, partition: string) => Electron.Session;',
    '  watch: (host: BrowserWindow, contents: Electron.WebContents, isolated: boolean, warn: (message: string) => void) => void;',
    '};',
    'type QingyunWorkspaceRuntime = {',
  ].join('\n'));
  once("    if (profile.kind === 'isolated') { webPreferences.partition = profile.partition; }", [
    "    if (profile.kind === 'isolated') {",
    "      delete webPreferences.partition;",
    "      webPreferences.session = qyFix.sessionFor(app.getPath('userData'), profile.partition);",
    "    }"
  ].join('\n'));
  once('    await safeLoadURL(view, signalUrl);', [
    "    qyFix.watch(hostWindow, viewContents, profile.kind === 'isolated', message => log.warn(message));",
    '    await safeLoadURL(view, signalUrl);'
  ].join('\n'));
  once("    viewContents.send('set-window-focus', true);",
       "    viewContents.send('set-window-focus', false);");
  once('  view.webContents.focus();', [
    '  const focused = hostWindow.isVisible() && !hostWindow.isMinimized() && hostWindow.isFocused();',
    "  view.webContents.send('set-window-focus', focused);",
    '  if (focused) { view.webContents.focus(); }',
  ].join('\n'));
  once('    try { hostWindow.contentView.removeChildView(qingyunSignalView); } catch { /* changing active account */ }', [
    "    if (!qingyunSignalView.webContents.isDestroyed()) { qingyunSignalView.webContents.send('set-window-focus', false); }",
    '    try { hostWindow.contentView.removeChildView(qingyunSignalView); } catch { /* changing active account */ }',
  ].join('\n'));
  const distinct = '    report.distinctSessions = firstRuntime.view.webContents.session !== secondRuntime.view.webContents.session;';
  once(distinct, [
    distinct,
    "    failureStage = 'fix01-indexeddb';",
    "    for (const checkedRuntime of [firstRuntime, secondRuntime]) {",
    "      const accessible: unknown = await checkedRuntime.view.webContents.executeJavaScript(",
    "        'Promise.race([indexedDB.databases().then(() => true, () => false), new Promise(resolve => setTimeout(() => resolve(false), 10000))])'",
    "      );",
    "      if (accessible !== true) { throw new Error('QY52_INDEXEDDB_UNAVAILABLE'); }",
    "    }",
    "    if (hostWindow.isMinimized() || !hostWindow.isVisible()) { throw new Error('QY52_HOST_HIDDEN_ON_START'); }",
  ].join('\n'));
  return original.includes('\r\n') ? text.replaceAll('\n','\r\n') : text;
}

function apply(root) {
  assert(root && path.isAbsolute(root), 'Absolute Signal build directory required');
  const main = path.join(root, 'app', 'main.main.ts');
  const shell = path.join(root, 'qingyun-shell');
  const previous = path.join(__dirname, '..', 'H2I52-Base50', 'H2I52-Shell50');
  const source = path.join(__dirname, '..', 'H2I52-Workspace');
  const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  const next = upgradeMain(fs.readFileSync(main, 'utf8'));
  for (const name of ['workspace.cjs','platform-registry.cjs','renderer.js','preload.cjs','index.html','style.css']) {
    assert.equal(read(path.join(shell, name)), read(path.join(previous, name)), 'H2I.50 shell mismatch: ' + name);
  }
  for (const name of ['group-store.cjs','workspace.cjs','platform-registry.cjs','renderer.js','display.js','index.html','preload.cjs','style.css']) {
    fs.copyFileSync(path.join(source, name), path.join(shell, name));
  }
  fs.copyFileSync(path.join(__dirname, 'h2i52-pilot-builder.cjs'), path.join(root, 'h2i52-pilot-builder.cjs'));
  const auth = path.join(__dirname, '..', 'H2I52-Auth');
  require(path.join(auth, 'identity.cjs')).loadMode(auth);
  fs.cpSync(auth, path.join(shell, 'employee'), {recursive:true});
  fs.writeFileSync(main, next);
}
if (require.main === module) apply(process.argv[2]);
module.exports = {upgradeMain, apply};
