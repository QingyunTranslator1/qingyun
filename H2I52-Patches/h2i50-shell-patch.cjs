'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
const lab = process.argv[3];
assert(root && path.isAbsolute(root), 'H2I50_ABSOLUTE_SIGNAL_ROOT_REQUIRED');
assert(lab && path.isAbsolute(lab), 'H2I50_ABSOLUTE_QINGYUN_LAB_ROOT_REQUIRED');

function once(source, before, after, label) {
  const index = source.indexOf(before);
  assert(index >= 0 && source.indexOf(before, index + before.length) < 0,
    'H2I50_SOURCE_DRIFT_' + label);
  return source.slice(0, index) + after + source.slice(index + before.length);
}

function copyShell() {
  const source = path.join(lab, 'H2I52-Base50', 'H2I52-Shell50');
  const destination = path.join(root, 'qingyun-shell');
  assert(fs.existsSync(destination), 'H2I50_H2I48_QINGYUN_SHELL_MISSING');
  for (const name of [
    'index.html', 'renderer.js', 'style.css', 'preload.cjs',
    'workspace.cjs', 'platform-registry.cjs'
  ]) {
    const from = path.join(source, name);
    const to = path.join(destination, name);
    assert(fs.existsSync(from), 'H2I50_REQUIRED_SHELL_FILE_MISSING_' + name);
    fs.copyFileSync(from, to);
  }
}

function patchMain() {
  const filename = path.join(root, 'app', 'main.main.ts');
  const original = fs.readFileSync(filename, 'utf8');
  const crlf = original.includes('\r\n');
  let updated = original.replace(/\r\n/g, '\n');

  updated = once(
    updated,
    'for (const profile of qingyunProfileRegistry.list()) {\n' +
      "  qingyunWorkspace.createAccount(profile.label, 'default', 'signal', profile.id);\n" +
      '}\n',
    'const qingyunSignalProfiles = qingyunProfileRegistry.list();\n' +
      'for (const profile of qingyunSignalProfiles) {\n' +
      "  qingyunWorkspace.createAccount(profile.label, 'default', 'signal', profile.id);\n" +
      '}\n' +
      "if (qingyunSignalProfiles.length > 0) { qingyunWorkspace.switchPlatform('signal'); }\n",
    'RESTORE_SIGNAL_PLATFORM_WHEN_PROFILES_EXIST'
  );

  updated = once(
    updated,
    '  createAccount: (name: string, groupId?: string, platformId?: string, idValue?: string) => string;\n',
    '  createAccount: (name: string, groupId?: string, platformId?: string, idValue?: string) => string;\n' +
      '  hasGroup: (id: string, platformId?: string) => boolean;\n' +
      '  updateAccountProfile: (id: string, profile: Record<string, unknown>, platformId?: string) => unknown;\n',
    'WORKSPACE_PROFILE_UPDATE_TYPE'
  );

  updated = once(
    updated,
    "    'create-account': async name => { qingyunCreateWorkspaceAccount(String(name)); return qingyunWorkspace.snapshot(); },",
    "    'create-account': async (name, groupId) => { qingyunCreateWorkspaceAccount(String(name), String(groupId || 'default')); return qingyunWorkspace.snapshot(); },",
    'PASS_GROUP_ID_TO_CREATE_ACCOUNT'
  );
  updated = once(
    updated,
    "    'switch-platform': async id => {",
    "    'back-to-workspace': async () => {\n" +
      "      qingyunDetachSignalView();\n" +
      "      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) { mainWindow.webContents.focus(); }\n" +
      "      return qingyunWorkspace.snapshot();\n" +
      "    },\n" +
      "    'switch-platform': async id => {",
    'ADD_ESCAPE_BACK_IPC'
  );
  updated = once(
    updated,
    "function qingyunCreateWorkspaceAccount(name: string): string {\n" +
      "  if (qingyunWorkspace.activePlatformId !== 'signal') { return qingyunWorkspace.createAccount(name); }\n" +
      "  const profile = qingyunProfileRegistry.createAccount(name);\n" +
      "  return qingyunWorkspace.createAccount(profile.label, 'default', 'signal', profile.id);\n" +
      "}",
    "function qingyunCreateWorkspaceAccount(name: string, groupId = 'default'): string {\n" +
      "  if (qingyunWorkspace.activePlatformId !== 'signal') { return qingyunWorkspace.createAccount(name, groupId, 'whatsapp'); }\n" +
      "  if (!qingyunWorkspace.hasGroup(groupId, 'signal')) { throw new Error('H2I50_UNKNOWN_GROUP'); }\n" +
      "  const profile = qingyunProfileRegistry.createAccount(name);\n" +
      "  return qingyunWorkspace.createAccount(profile.label, groupId, 'signal', profile.id);\n" +
      "}",
    'CREATE_ACCOUNT_IN_TARGET_GROUP'
  );

  updated = once(
    updated,
    'function qingyunTrustedShell(event: Electron.IpcMainInvokeEvent): boolean {\n',
    "ipc.on('h2i50:escape-back', (event: IpcMainEvent) => {\n" +
      '  const accountId = qingyunSignalAccountId;\n' +
      '  const runtime = accountId ? qingyunRuntimeRegistry.getRuntime(accountId) : undefined;\n' +
      '  if (!runtime || runtime.webContentsId !== event.sender.id || qingyunSignalView !== runtime.view || !qingyunSignalAttached) { return; }\n' +
      '  qingyunDetachSignalView();\n' +
      '  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) { mainWindow.webContents.focus(); }\n' +
      '});\n' +
      'function qingyunTrustedShell(event: Electron.IpcMainInvokeEvent): boolean {\n',
    'REGISTER_ESC_BACK_IPC_LISTENER'
  );
  function patchSignalPreload() {
    const filename = path.join(root, 'ts', 'background.preload.ts');
    const original = fs.readFileSync(filename, 'utf8');
    const crlf = original.includes('\r\n');
    let source = original.replace(/\r\n/g, '\n');
    source = once(
      source,
      "import lodash from 'lodash';\n",
      "import lodash from 'lodash';\nimport { ipcRenderer } from 'electron';\n",
      'SIGNAL_PRELOAD_IPC_IMPORT'
    );
    source = once(
      source,
      'window.startApp = startApp;\n',
      "window.addEventListener('keydown', event => {\n" +
        "  if (event.key !== 'Escape' || event.defaultPrevented || event.cancelBubble || event.isComposing) { return; }\n" +
        "  ipcRenderer.send('h2i50:escape-back');\n" +
        "});\n" +
        'window.startApp = startApp;\n',
      'SIGNAL_PRELOAD_ESCAPE_BACK'
    );
    fs.writeFileSync(filename, crlf ? source.replace(/\n/g, '\r\n') : source, 'utf8');
  }

  const script = [
    '(async () => {',
    '  const deadline = Date.now() + 20000;',
    '  while (Date.now() < deadline) {',
    '    const controller = window.ConversationController;',
    '    const me = controller && typeof controller.getOurConversation === "function"',
    '      ? controller.getOurConversation()',
    '      : undefined;',
    '    if (me) {',
    '      const formatted = typeof me.format === "function" ? me.format() : {};',
    '      const displayName = typeof me.getProfileName === "function"',
    '        ? me.getProfileName()',
    '        : formatted?.profileName;',
    '      const phoneNumber = typeof me.getNumber === "function"',
    '        ? me.getNumber()',
    '        : formatted?.phoneNumber;',
    '      let avatarDataUrl;',
    '      const avatarUrl = formatted?.profileAvatarUrl || formatted?.avatarUrl;',
    '      if (typeof avatarUrl === "string" && avatarUrl) {',
    '        try {',
    '          const response = await fetch(avatarUrl);',
    '          if (response.ok) {',
    '            const blob = await response.blob();',
    '            if (blob.size <= 512 * 1024 && /^image\\/(?:png|jpeg|webp|gif)$/iu.test(blob.type)) {',
    '              avatarDataUrl = await new Promise(resolve => {',
    '                const reader = new FileReader();',
    '                reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);',
    '                reader.onerror = () => resolve(undefined);',
    '                reader.readAsDataURL(blob);',
    '              });',
    '            }',
    '          }',
    '        } catch {',
    '          // A missing local avatar is a normal profile state.',
    '        }',
    '      }',
    '      return {',
    '        displayName: typeof displayName === "string" ? displayName : "",',
    '        phoneNumber: typeof phoneNumber === "string" ? phoneNumber : "",',
    '        avatarDataUrl',
    '      };',
    '    }',
    '    await new Promise(resolve => setTimeout(resolve, 250));',
    '  }',
    '  return null;',
    '})()'
  ].join('\n');

  const profileSync = [
    'async function qingyunSyncSignalSelfProfile(accountId: string): Promise<void> {',
    '  const runtime = qingyunRuntimeRegistry.getRuntime(accountId);',
    '  if (!runtime || runtime.view.webContents.isDestroyed()) { return; }',
    '  try {',
    '    const profile = await runtime.view.webContents.executeJavaScript(' +
      JSON.stringify(script) + ', true);',
    '    if (!profile || typeof profile !== "object") { return; }',
    "    qingyunWorkspace.updateAccountProfile(accountId, profile as Record<string, unknown>, 'signal');",
    '    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {',
    "      mainWindow.webContents.send('h2i50:account-profile-updated');",
    '    }',
    '  } catch (error) {',
    "    log.warn('H2I.50 Signal self-profile sync was unavailable', Errors.toLogFormat(error));",
    '  }',
    '}',
    ''
  ].join('\n');

  updated = once(
    updated,
    'async function qingyunStartSignalView(accountId: string): Promise<void> {\n',
    profileSync + 'async function qingyunStartSignalView(accountId: string): Promise<void> {\n',
    'INSERT_SIGNAL_PROFILE_SYNC_HELPER'
  );
  updated = once(
    updated,
    '    await qingyunRuntimeRegistry.start(accountId);\n',
    '    await qingyunRuntimeRegistry.start(accountId);\n' +
      '    void qingyunSyncSignalSelfProfile(accountId);\n',
    'SYNC_PROFILE_AFTER_SIGNAL_START'
  );
  updated = once(
    updated,
    'view.setBounds({ x: 410, y: 68, width: Math.max(1, width - 410), height: Math.max(1, height - 68) });',
    'view.setBounds({ x: 416, y: 90, width: Math.max(1, width - 416), height: Math.max(1, height - 90) });',
    'COMPACT_ACCOUNT_PANEL_VIEW_BOUNDS'
  );
  updated = once(
    updated,
    "mainWindow.setTitle('青云翻译器 · 统一工作台');",
    "mainWindow.setTitle('青云翻译器 · 统一工作台 H2I.50');",
    'H2I50_NATIVE_WINDOW_TITLE'
  );

  fs.writeFileSync(filename, crlf ? updated.replace(/\n/g, '\r\n') : updated, 'utf8');
  patchSignalPreload();
}

copyShell();
patchMain();

console.info('H2I50_SHARED_WHATSAPP_SIGNAL_CONTROL_SHELL_INSTALLED=true');
console.info('H2I50_COMPACT_BRAND_BAR_HEIGHT=48');
console.info('H2I50_GLOBAL_QUOTA_BAR_HEIGHT=42');
console.info('H2I50_COMPACT_ACCOUNT_PANEL_WIDTH=340');
console.info('H2I50_COMPACT_ACCOUNT_CARD_HEIGHT=82');
console.info('H2I50_SINGLE_START_STOP_CONTROL_INSTALLED=true');
console.info('H2I50_COLLAPSIBLE_GROUPS_INSTALLED=true');
console.info('H2I50_SIGNAL_SELF_PROFILE_SYNC_INSTALLED=true');
console.info('H2I50_WHATSAPP_V089_STABLE_SOURCE_LEFT_UNMODIFIED=true');
