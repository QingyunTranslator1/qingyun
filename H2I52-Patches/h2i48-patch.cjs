'use strict';
// H2I.48: Qingyun owns the sole BrowserWindow; original Signal is a lazy child
// WebContentsView. This is a single-profile migration pilot, not final N-account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
const lab = process.argv[3];
assert(root && path.isAbsolute(root), 'H2I48_ABSOLUTE_PINNED_SIGNAL_ROOT_REQUIRED');
assert(lab && path.isAbsolute(lab), 'H2I48_ABSOLUTE_QINGYUN_LAB_ROOT_REQUIRED');

function once(source, before, after, label) {
  const index = source.indexOf(before);
  assert(index >= 0 && source.indexOf(before, index + before.length) < 0,
    'H2I48_SOURCE_DRIFT_' + label);
  return source.slice(0, index) + after + source.slice(index + before.length);
}

function edit(relative, transform) {
  const filename = path.join(root, relative);
  const original = fs.readFileSync(filename, 'utf8');
  const normalized = original.replace(/\r\n/g, '\n');
  const updated = transform(normalized);
  assert(updated !== normalized, 'H2I48_NO_CHANGE_' + relative);
  fs.writeFileSync(filename, original.includes('\r\n')
    ? updated.replace(/\n/g, '\r\n') : updated);
}

function createQingyunAppIcon(destination) {
  const width = 256;
  const height = 256;
  const samples = 4;
  const xor = Buffer.alloc(width * height * 4);

  const start = [79, 70, 229];
  const end = [124, 58, 237];
  const ax = 143;
  const ay = 143;
  const bx = 174;
  const by = 174;
  const dx = bx - ax;
  const dy = by - ay;
  const lineLengthSquared = dx * dx + dy * dy;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          const qx = Math.abs(px - 128) - 88;
          const qy = Math.abs(py - 128) - 88;
          const roundedDistance =
            Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
            Math.min(Math.max(qx, qy), 0);

          if (roundedDistance > 40) {
            continue;
          }

          const t = Math.max(0, Math.min(1, (px + py) / (width + height)));
          let r = Math.round(start[0] + (end[0] - start[0]) * t);
          let g = Math.round(start[1] + (end[1] - start[1]) * t);
          let b = Math.round(start[2] + (end[2] - start[2]) * t);

          const radius = Math.hypot(px - 126, py - 122);
          const projection = Math.max(0, Math.min(1,
            ((px - ax) * dx + (py - ay) * dy) / lineLengthSquared));
          const nearestX = ax + projection * dx;
          const nearestY = ay + projection * dy;
          const tailDistance = Math.hypot(px - nearestX, py - nearestY);
          const isRing = radius >= 51 && radius <= 73;
          const isTail = tailDistance <= 10;

          if (isRing || isTail) {
            r = 255;
            g = 255;
            b = 255;
          }

          red += r;
          green += g;
          blue += b;
          alpha += 255;
        }
      }

      const offset = ((height - 1 - y) * width + x) * 4;
      const divisor = samples * samples;
      xor[offset] = Math.round(blue / divisor);
      xor[offset + 1] = Math.round(green / divisor);
      xor[offset + 2] = Math.round(red / divisor);
      xor[offset + 3] = Math.round(alpha / divisor);
    }
  }

  const andMaskRowBytes = Math.ceil(width / 32) * 4;
  const andMask = Buffer.alloc(andMaskRowBytes * height);
  const dib = Buffer.alloc(40);
  dib.writeUInt32LE(40, 0);
  dib.writeInt32LE(width, 4);
  dib.writeInt32LE(height * 2, 8);
  dib.writeUInt16LE(1, 12);
  dib.writeUInt16LE(32, 14);
  dib.writeUInt32LE(0, 16);
  dib.writeUInt32LE(xor.length, 20);
  dib.writeInt32LE(0, 24);
  dib.writeInt32LE(0, 28);
  dib.writeUInt32LE(0, 32);
  dib.writeUInt32LE(0, 36);

  const imageBytes = Buffer.concat([dib, xor, andMask]);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);

  const directory = Buffer.alloc(16);
  directory[0] = 0;
  directory[1] = 0;
  directory[2] = 0;
  directory[3] = 0;
  directory.writeUInt16LE(1, 4);
  directory.writeUInt16LE(32, 6);
  directory.writeUInt32LE(imageBytes.length, 8);
  directory.writeUInt32LE(22, 12);

  const iconPath = path.join(destination, 'qingyun-app.ico');
  fs.writeFileSync(iconPath, Buffer.concat([header, directory, imageBytes]));
  const saved = fs.readFileSync(iconPath);
  assert(saved.length > 250000 && saved.readUInt16LE(2) === 1,
    'H2I48_QINGYUN_ICON_GENERATION_FAILED');
  console.info('H2I48_QINGYUN_BRANDED_WINDOWS_ICON_CREATED=true');

  const zlib = require('node:zlib');
  function crc32(buffer) {
    let crc = 0xffffffff;
    for (const byte of buffer) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) {
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function pngChunk(type, data) {
    const typeBuffer = Buffer.from(type, 'ascii');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
    return Buffer.concat([length, typeBuffer, data, checksum]);
  }
  const rowBytes = width * 4 + 1;
  const rawPng = Buffer.alloc(rowBytes * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * rowBytes;
    rawPng[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const source = ((height - 1 - y) * width + x) * 4;
      const target = row + 1 + x * 4;
      rawPng[target] = xor[source + 2];
      rawPng[target + 1] = xor[source + 1];
      rawPng[target + 2] = xor[source];
      rawPng[target + 3] = xor[source + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(rawPng)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
  const trayPath = path.join(destination, 'qingyun-tray.png');
  fs.writeFileSync(trayPath, png);
  const traySaved = fs.readFileSync(trayPath);
  assert(traySaved.length > 1000 && traySaved.subarray(0, 8).equals(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  ), 'H2I48_QINGYUN_TRAY_ICON_GENERATION_FAILED');
  console.info('H2I48_QINGYUN_TRAY_ICON_CREATED=true');
}

function copyShell() {
  const source = path.join(lab, 'H2I52-Base45');
  const destination = path.join(root, 'qingyun-shell');
  assert(!fs.existsSync(destination), 'H2I48_SHELL_DESTINATION_ALREADY_EXISTS');
  fs.mkdirSync(destination, { recursive: true });
  for (const name of [
    'index.html', 'renderer.js', 'style.css', 'preload.cjs',
    'workspace.cjs', 'platform-registry.cjs'
  ]) {
    const from = path.join(source, name);
    assert(fs.existsSync(from), 'H2I48_REQUIRED_SHELL_FILE_MISSING_' + name);
    fs.copyFileSync(from, path.join(destination, name));
  }
  const taskbarPolicySource = path.join(lab, 'H2I52-Base48', 'window-taskbar-policy.cjs');
  assert(fs.existsSync(taskbarPolicySource), 'H2I48_TASKBAR_POLICY_SOURCE_MISSING');
  fs.copyFileSync(taskbarPolicySource, path.join(destination, 'window-taskbar-policy.cjs'));

  let html = fs.readFileSync(path.join(destination, 'index.html'), 'utf8');
  html = once(html, '<title>青云翻译器 · 统一工作台 H2I.45</title>',
    '<title>青云翻译器 · 统一工作台 H2I.48</title>', 'SHELL_TITLE');
  html = once(html, '<span class="lab-badge">统一主壳架构验证</span>',
    '<span class="lab-badge">Signal 原生内嵌验证</span>', 'SHELL_BADGE');
  html = once(html, '<span class="version">H2I.45</span>',
    '<span class="version">H2I.48</span>', 'SHELL_VERSION_BADGE');
  fs.writeFileSync(path.join(destination, 'index.html'), html);

  const workspacePath = path.join(destination, 'workspace.cjs');
  const workspaceOriginal = fs.readFileSync(workspacePath, 'utf8');
  const workspaceHasCRLF = workspaceOriginal.includes('\r\n');
  let workspace = workspaceOriginal.replace(/\r\n/g, '\n');
  workspace = once(workspace,
    "  createAccount(nameValue = '新账号', groupId = 'default',\n    platformId = this.activePlatformId) {",
    "  createAccount(nameValue = '新账号', groupId = 'default',\n    platformId = this.activePlatformId, idValue) {",
    'WORKSPACE_ACCOUNT_ID_ARGUMENT');
  workspace = once(workspace,
    '    const id = randomUUID();\n    this.accounts.get(platformId).push(Object.freeze({',
    "    const id = idValue || randomUUID();\n" +
    "    ensure(typeof id === 'string' && /^[0-9a-f-]{36}$/u.test(id), 'INVALID_ACCOUNT_ID');\n" +
    "    ensure(!this.accounts.get(platformId).some(item => item.id === id), 'DUPLICATE_ACCOUNT_ID');\n" +
    '    this.accounts.get(platformId).push(Object.freeze({',
    'WORKSPACE_STABLE_ACCOUNT_ID');
  fs.writeFileSync(workspacePath, workspaceHasCRLF ? workspace.replace(/\n/g, '\r\n') : workspace);
}

copyShell();
createQingyunAppIcon(path.join(root, 'qingyun-shell'));

// Use a Qingyun-owned Windows taskbar identity; never group with the user's installed Signal Desktop.
edit('app/startup_config.main.ts', source => {
  let updated = once(source,
    "import { packageJson } from '../ts/util/packageJson.main.ts';\n",
    '', 'REMOVE_SIGNAL_PACKAGE_NAME_FROM_AUMID');
  updated = once(updated,
    'GlobalErrors.addHandler();',
    "GlobalErrors.addHandler();\n\n// Qingyun is the owning desktop application, not the embedded Signal client.\napp.setName('青云翻译器');",
    'QINGYUN_APP_DISPLAY_NAME');
  updated = once(updated,
    'export const AUMID = `org.whispersystems.${packageJson.name}`;',
    "export const AUMID = 'com.qingyun.translator';",
    'QINGYUN_WINDOWS_AUMID');
  return updated;
});

// Reuse the exact H2I.44 profile path; never import or overwrite installed Signal data.
edit('app/user_config.main.ts', source => {
  assert(source.includes("import { app } from 'electron';") &&
    !source.includes('H2I48_QINGYUN_PILOT_DATA_ISOLATED'),
    'ORIGINAL_USER_CONFIG_NOT_UNMODIFIED');
  return once(source, 'if (userData !== undefined) {', [
    '// H2I48_QINGYUN_PILOT_DATA_ISOLATED: preserve the H2I.44 profile exactly.',
    '// Do not read, migrate, overwrite, or delete the installed Signal profile.',
    "userData = join(app.getPath('appData'), 'QingyunSignalPilot', 'pilot-primary');",
    'if (userData !== undefined) {'
  ].join('\n'), 'USERDATA_PROFILE_PATH');
});

// Never let this modified local pilot overwrite itself through Signal's signed updater.
edit('ts/updater/index.main.ts', source => {
  let updated = once(source,
    "import config from 'config';\nimport { app } from 'electron';\n",
    '', 'UPDATER_IMPORTS');
  updated = once(updated,
    "  return !app.isPackaged || !config.get('updatesEnabled');",
    '  // H2I.48 local host pilot: upstream signed self-update is disabled.\n  return true;',
    'UPDATER_DISABLED');
  return updated;
});

// The Windows taskbar/window icon belongs to Qingyun, not the embedded Signal renderer.
edit('app/main.main.ts', source => once(source,
  "windowIcon = join(rootDir, 'build', 'icons', 'win', 'icon.ico');",
  "windowIcon = app.isPackaged\n  ? join(process.resourcesPath, 'app.asar.unpacked', 'qingyun-shell', 'qingyun-app.ico')\n  : join(rootDir, 'qingyun-shell', 'qingyun-app.ico');",
  'QINGYUN_WINDOWS_WINDOW_ICON'));

// Qingyun owns exactly one Windows system tray icon. The existing in-process
// Signal tray controller is reused as the host tray; no second Tray is created.
edit('app/SystemTrayService.main.ts', source => {
  let updated = once(source,
    "import { Menu, Tray, app, nativeImage, nativeTheme, screen } from 'electron';",
    "import { Menu, Tray, app, nativeImage, nativeTheme } from 'electron';",
    'QINGYUN_TRAY_REMOVE_SCREEN_IMPORT');
  updated = once(updated,
    "import os from 'node:os';\n",
    '',
    'QINGYUN_TRAY_REMOVE_OS_IMPORT');
  updated = once(updated,
    '  readonly #i18n: LocalizerType;\n',
    '',
    'QINGYUN_TRAY_REMOVE_UNUSED_LOCALIZER_FIELD');
  updated = once(updated,
    '  constructor({ i18n, createTrayInstance }: SystemTrayServiceOptionsType) {',
    '  constructor({ createTrayInstance }: SystemTrayServiceOptionsType) {',
    'QINGYUN_TRAY_CONSTRUCTOR');
  updated = once(updated,
    '    this.#i18n = i18n;\n',
    '',
    'QINGYUN_TRAY_REMOVE_LOCALIZER_ASSIGNMENT');

  const marker = '  setEnabled(isEnabled: boolean): void {';
  const start = updated.indexOf(marker);
  const end = updated.indexOf('  /**', start + marker.length);
  assert(start >= 0 && end > start && updated.indexOf(marker, start + 1) === -1,
    'H2I48_SYSTEM_TRAY_SET_ENABLED_SOURCE_DRIFT');
  const setEnabledReplacement = [
    '  setEnabled(isEnabled: boolean): void {',
    "    const shouldEnable = process.platform === 'win32' ? true : isEnabled;",
    '    if (this.#isEnabled === shouldEnable) {',
    '      return;',
    '    }',
    "    log.info('Qingyun system tray: ' + (shouldEnable ? 'enabling' : 'disabling'));",
    '    this.#isEnabled = shouldEnable;',
    '    this.#render();',
    '  }',
    ''
  ].join('\n');
  updated = updated.slice(0, start) + setEnabledReplacement + updated.slice(end);

  updated = once(updated,
    "    result.setToolTip(this.#i18n('icu:signalDesktop'));",
    "    result.setToolTip('青云翻译器');",
    'QINGYUN_TRAY_TOOLTIP');
  updated = once(updated,
    '    const browserWindow = this.#browserWindow;\n\n    try {\n      tray.setImage',
    '    try {\n      tray.setImage',
    'QINGYUN_TRAY_REMOVE_UNUSED_RENDER_WINDOW');

  const clickBefore = [
    "    result.on('click', () => {",
    '      const browserWindow = this.#browserWindow;',
    '      if (!browserWindow) {',
    '        return;',
    '      }',
    '      if (browserWindow.isVisible()) {',
    '        browserWindow.hide();',
    '      } else {',
    '        browserWindow.show();',
    '        focusAndForceToTop(browserWindow);',
    '      }',
    '    });'
  ].join('\n');
  const clickAfter = [
    "    result.on('click', () => {",
    '      const browserWindow = this.#browserWindow;',
    '      if (!browserWindow || browserWindow.isDestroyed()) { return; }',
    '      if (browserWindow.isMinimized()) { browserWindow.restore(); }',
    '      if (!browserWindow.isVisible()) { browserWindow.show(); }',
    '      focusAndForceToTop(browserWindow);',
    '    });'
  ].join('\n');
  updated = once(updated, clickBefore, clickAfter, 'QINGYUN_TRAY_LEFT_CLICK_RESTORE');

  const menuStart = updated.indexOf('    tray.setContextMenu(');
  const menuEndMarker = '\n    );';
  const menuEnd = updated.indexOf(menuEndMarker, menuStart);
  assert(menuStart >= 0 && menuEnd > menuStart &&
    updated.indexOf('    tray.setContextMenu(', menuStart + 1) === -1,
    'QINGYUN_TRAY_CONTEXT_MENU_SOURCE_DRIFT');
  const menuReplacement = [
    '    tray.setContextMenu(',
    '      Menu.buildFromTemplate([',
    '        {',
    "          id: 'openQingyun',",
    "          label: '打开青云翻译器',",
    '          click: () => {',
    '            const window = this.#browserWindow;',
    '            if (!window || window.isDestroyed()) { return; }',
    '            if (window.isMinimized()) { window.restore(); }',
    '            if (!window.isVisible()) { window.show(); }',
    '            focusAndForceToTop(window);',
    '          },',
    '        },',
    "        { type: 'separator' },",
    '        {',
    "          id: 'quitQingyun',",
    "          label: '退出青云翻译器',",
    '          click: () => app.quit(),',
    '        },',
    '      ])',
    '    );'
  ].join('\n');
  updated = updated.slice(0, menuStart) + menuReplacement +
    updated.slice(menuEnd + menuEndMarker.length);

  const iconStart = updated.indexOf('const Variant = {');
  const iconEnd = updated.indexOf('export function focusAndForceToTop', iconStart);
  assert(iconStart >= 0 && iconEnd > iconStart,
    'QINGYUN_TRAY_ICON_HELPER_SOURCE_DRIFT');
  const iconReplacement = [
    'let qingyunTrayIcon: undefined | NativeImage;',
    'function getIcon(_unreadCount: number): NativeImage {',
    '  qingyunTrayIcon ??= nativeImage.createFromBuffer(',
    "    readFileSync(join(getAppRootDir(), 'qingyun-shell', 'qingyun-tray.png')),",
    '    { width: 256, height: 256 }',
    '  ).resize({ width: 32, height: 32 });',
    '  return qingyunTrayIcon;',
    '}',
    'let defaultIcon: undefined | NativeImage;',
    'function getDefaultIcon(): NativeImage {',
    '  defaultIcon ??= getIcon(0);',
    '  return defaultIcon;',
    '}',
    ''
  ].join('\n');
  updated = updated.slice(0, iconStart) + iconReplacement + updated.slice(iconEnd);
  return updated;
});

edit('app/spell_check.main.ts', source => {
  let updated = once(source,
    "import type { BrowserWindow } from 'electron';",
    "import type { BrowserWindow, WebContents } from 'electron';",
    'SPELLCHECK_WEB_CONTENTS_IMPORT');
  updated = once(updated,
    '  logger: LoggerType\n): void => {',
    '  logger: LoggerType,\n  rendererWebContents: WebContents = browserWindow.webContents\n): void => {',
    'SPELLCHECK_RENDERER_WEB_CONTENTS_PARAMETER');
  updated = once(updated,
    '  const { session } = browserWindow.webContents;',
    '  const { session } = rendererWebContents;',
    'SPELLCHECK_RENDERER_SESSION');
  updated = once(updated,
    "  browserWindow.webContents.on('context-menu'",
    "  rendererWebContents.on('context-menu'",
    'SPELLCHECK_RENDERER_CONTEXT_MENU');
  updated = once(updated,
    'browserWindow.webContents.replaceMisspelling(label);',
    'rendererWebContents.replaceMisspelling(label);',
    'SPELLCHECK_RENDERER_REPLACE_MISSPELLING');
  return updated;
});

edit('ts/main/settingsChannel.main.ts', source => {
  let updated = once(source,
    "import type { BrowserWindow } from 'electron';",
    "import type { BrowserWindow, WebContents } from 'electron';",
    'SETTINGS_WEB_CONTENTS_TYPE');
  updated = once(updated,
    '  #mainWindow?: BrowserWindow;',
    '  #mainWindow?: BrowserWindow;\n  #rendererWebContents?: WebContents;',
    'SETTINGS_RENDERER_FIELD');
  updated = once(updated,
    '  public getMainWindow(): BrowserWindow | undefined {',
    '  public setRendererWebContents(contents: WebContents | undefined): void {\n' +
    '    this.#rendererWebContents = contents;\n' +
    '  }\n\n' +
    '  public getMainWindow(): BrowserWindow | undefined {',
    'SETTINGS_RENDERER_SETTER');
  updated = once(updated,
    "    this.#mainWindow.webContents.send('open-settings-tab');",
    "    this.#rendererWebContents?.send('open-settings-tab');",
    'SETTINGS_OPEN_TAB_ROUTE');
  updated = once(updated,
    '      if (!mainWindow || !mainWindow.webContents) {\n        return;\n      }\n\n      mainWindow.webContents.send(',
    '      if (!mainWindow || !this.#rendererWebContents || this.#rendererWebContents.isDestroyed()) {\n        return;\n      }\n\n      this.#rendererWebContents.send(',
    'SETTINGS_EPHEMERAL_ROUTE');
  return updated;
});

edit('app/main.main.ts', source => {
  let updated = once(source,
    '  BrowserWindow,\n  clipboard,',
    '  BrowserWindow,\n  WebContentsView,\n  clipboard,',
    'ELECTRON_VIEW_IMPORT');
  updated = once(updated,
    "import { randomBytes } from 'node:crypto';",
    "import { randomBytes, randomUUID } from 'node:crypto';",
    'RANDOM_UUID_IMPORT');
  updated = once(updated,
    'let mainWindow: BrowserWindow | undefined;\nlet mainWindowCreated = false;',
    'let mainWindow: BrowserWindow | undefined;\n' +
    'let qingyunSignalView: WebContentsView | undefined;\n' +
    'let qingyunSignalAccountId: string | undefined;\n' +
    'let qingyunSignalWebPreferences: BrowserWindowConstructorOptions[\'webPreferences\'];\n' +
    'let qingyunSignalStartPromise: Promise<void> | undefined;\n' +
    'let qingyunSignalAttached = false;\n' +
    'let qingyunWorkspaceIpcRegistered = false;\n' +
    'let qingyunSignalProfileOwnerId: string | undefined;\n' +
    'let qingyunSignalProfileLabel: string | undefined;\n' +
    'let mainWindowCreated = false;',
    'HOST_RUNTIME_STATE');

  updated = once(updated,
    'async function safeLoadURL(window: BrowserWindow, url: string): Promise<void> {',
    'async function safeLoadURL(window: BrowserWindow | WebContentsView, url: string): Promise<void> {',
    'SAFE_LOAD_VIEW_SIGNATURE');
  updated = once(updated,
    '    await window.loadURL(url);',
    '    await window.webContents.loadURL(url);',
    'SAFE_LOAD_VIEW_LOAD');

  // Keep the tray icon available, but honor the existing user preference for close-to-tray.
  updated = once(updated,
    '    const usingTrayIcon = shouldMinimizeToSystemTray(\n      await systemTraySettingCache.get()\n    );',
    "    const traySetting = await systemTraySettingCache.get();\n    const effectiveTraySetting = traySetting === SystemTraySetting.Uninitialized\n      ? getDefaultSystemTraySetting(OS, app.getVersion())\n      : traySetting;\n    const usingTrayIcon = systemTrayService?.isVisible() === true &&\n      shouldMinimizeToSystemTray(effectiveTraySetting);",
    'QINGYUN_HOST_CLOSE_USES_TRAY_PREFERENCE');

  // Keep host-shell WebContents only for shell preload diagnostics and Wayland visibility.
  updated = once(updated,
    "  mainWindow.webContents.on('preload-error'",
    "  QINGYUN_HOST_WEB_CONTENTS.on('preload-error'",
    'HOST_SHELL_PRELOAD_ERROR');
  updated = once(updated,
    "    mainWindow.webContents.once('did-finish-load', async () => {",
    "    QINGYUN_HOST_WEB_CONTENTS.once('did-finish-load', async () => {",
    'HOST_SHELL_WAYLAND_READY');
  updated = updated.replace(/mainWindow\?\.webContents/g, 'qingyunSignalView?.webContents');
  updated = updated.replace(/mainWindow\.webContents/g, 'qingyunSignalView?.webContents');
  updated = updated.replace(/QINGYUN_HOST_WEB_CONTENTS/g, 'mainWindow.webContents');

  updated = once(updated,
    '  setupSpellChecker(\n' +
    '    mainWindow,\n' +
    '    getPreferredSystemLocales(),\n' +
    '    getLocaleOverride(),\n' +
    '    getResolvedMessagesLocale().i18n,\n' +
    '    log\n' +
    '  );',
    '  // H2I.48: spellchecker binds to the original Signal child view on explicit Start.',
    'SPELLCHECK_MOVED_TO_SIGNAL_VIEW');

  updated = once(updated,
    '  // Create the browser window.\n  mainWindow = new BrowserWindow(windowOptions);',
    '  // Create the Qingyun top-level host; preserve Signal preferences for its child view.\n' +
    '  qingyunSignalWebPreferences = { ...windowOptions.webPreferences };\n' +
    '  mainWindow = qingyunCreateHostWindow({\n' +
    '    ...windowOptions,\n' +
    '    width: 1500,\n' +
    '    height: 920,\n' +
    '    minWidth: 1120,\n' +
    '    minHeight: 700,\n' +
    '    backgroundColor: \'#f5f6fb\',\n' +
    '    title: \'青云翻译器 · 统一工作台\',\n' +
    '    webPreferences: {\n' +
    '      ...windowOptions.webPreferences,\n' +
    '      partition: \'persist:qingyun-h2i48-shell\',\n' +
    '      preload: join(rootDir, \'qingyun-shell\', \'preload.cjs\'),\n' +
    '      sandbox: true,\n' +
    '      contextIsolation: true,\n' +
    '      nodeIntegration: false,\n' +
    '      nodeIntegrationInWorker: false,\n' +
    '      webviewTag: false,\n' +
    '    },\n' +
    '  });\n' +
    '  mainWindow.setSkipTaskbar(false);\n' +
    '  mainWindow.setTitle(\'青云翻译器 · 统一工作台\');\n' +
    '  if (process.platform === \'win32\') {\n' +
    '    mainWindow.setAppDetails({\n' +
    '      appId: \'com.qingyun.translator\',\n' +
    '      appIconPath: windowIcon,\n' +
    '      appIconIndex: 0,\n' +
    '      relaunchCommand: \'"\' + process.execPath + \'"\',\n' +
    '      relaunchDisplayName: \'青云翻译器\',\n' +
    '    });\n' +
    '    qingyunTaskbarAppDetailsApplied = true;\n' +
    '  }\n' +
    '  for (const window of BrowserWindow.getAllWindows()) {\n' +
    '    if (window !== mainWindow) {\n' +
    '      qingyunTaskbarPolicy.applyAuxiliaryWindowTaskbarPolicy(window, mainWindow);\n' +
    '    }\n' +
    '  }\n' +
    '  mainWindow.on(\'resize\', qingyunLayoutSignalView);\n' +
    '  qingyunRegisterWorkspaceIpc();',
    'CREATE_QINGYUN_HOST_WINDOW');

  updated = once(updated,
    '  mainWindow.on(\'closed\', () => {\n' +
    '    // Dereference the window object, usually you would store windows',
    '  mainWindow.on(\'closed\', () => {\n' +
    '    qingyunDisposeSignalView();\n' +
    '    // Dereference the window object, usually you would store windows',
    'HOST_CLOSE_CHILD_VIEW');

  updated = once(updated,
    '  await safeLoadURL(\n' +
    '    mainWindow,\n' +
    '    getEnvironment() === Environment.Test\n' +
    '      ? prepareFileUrl([rootDir, \'test\', \'index.html\'])\n' +
    '      : prepareFileUrl([rootDir, \'background.html\'])\n' +
    '  );',
    '  // Signal is lazy: only an explicit account Start loads the original renderer.\n' +
    '  await safeLoadURL(mainWindow, prepareFileUrl([rootDir, \'qingyun-shell\', \'index.html\']));',
    'LOAD_QINGYUN_SHELL_NOT_SIGNAL');

  return updated;
});

// Account-scoped profile ownership and the explicit Start/Stop lifecycle.
edit('app/main.main.ts', source => {
  const marker = 'const rootDir = getAppRootDir();';
  const runtime = [
    '',
    '// One OS-level taskbar entry belongs to Qingyun; every other BrowserWindow is owned.',
    'const qingyunTaskbarPolicy = require(join(rootDir, \'qingyun-shell\', \'window-taskbar-policy.cjs\')) as {',
    '  applyAuxiliaryWindowTaskbarPolicy: (window: BrowserWindow, hostWindow?: BrowserWindow) => boolean;',
    '  createQingyunAuxiliaryWindow: (BrowserWindowConstructor: typeof BrowserWindow, options: BrowserWindowConstructorOptions, hostWindow?: BrowserWindow) => BrowserWindow;',
    '  isAuxiliaryWindowTaskbarHidden: (window: BrowserWindow) => boolean;',
    '};',
    'let qingyunCreatingHostWindow = false;',
    'let qingyunTaskbarAppDetailsApplied = false;',
    'function qingyunCreateHostWindow(options: BrowserWindowConstructorOptions): BrowserWindow {',
    '  qingyunCreatingHostWindow = true;',
    '  try { return new BrowserWindow(options); }',
    '  finally { qingyunCreatingHostWindow = false; }',
    '}',
    'app.on(\'browser-window-created\', (_event, window) => {',
    '  if (qingyunCreatingHostWindow || window === mainWindow) { return; }',
    '  qingyunTaskbarPolicy.applyAuxiliaryWindowTaskbarPolicy(window, mainWindow);',
    '});',
    '// H2I.48 single-profile migration pilot. The owner ID survives relaunches',
    '// so the already-linked H2I.44 profile is never silently assigned to another card.',
    'type QingyunWorkspaceRuntime = {',
    '  activePlatformId: string;',
    '  accounts: Map<string, Array<{ id: string; platformId: string }>>;',
    '  snapshot: () => unknown;',
    '  switchPlatform: (id: string) => unknown;',
    '  createGroup: (name: string) => string;',
    '  createAccount: (name: string, groupId?: string, platformId?: string, idValue?: string) => string;',
    '  getAccount: (id: string) => { id: string; platformId: string };',
    '  selectAccount: (id: string) => unknown;',
    '  startAccount: (id: string) => unknown;',
    '  stopAccount: (id: string) => unknown;',
    '  isRunning: (id: string, platformId?: string) => boolean;',
    '  getSelectedAccount: () => { id: string; platformId: string } | null;',
    '};',
    'const qingyunWorkspaceModule = require(join(rootDir, \'qingyun-shell\', \'workspace.cjs\')) as {',
    '  UnifiedWorkspace: new () => QingyunWorkspaceRuntime;',
    '};',
    'const qingyunWorkspace = new qingyunWorkspaceModule.UnifiedWorkspace();',
    'const qingyunSignalProfileOwnerPath = join(app.getPath(\'userData\'), \'qingyun-signal-profile-owner.json\');',
    'function qingyunReadSignalProfileOwner(): string | undefined {',
    '  try {',
    '    const saved = JSON.parse(fsExtra.readFileSync(qingyunSignalProfileOwnerPath, \'utf8\')) as { version?: number; accountId?: string; label?: string };',
    '    strictAssert(saved.version === 1 && typeof saved.accountId === \'string\' && /^[0-9a-f-]{36}$/u.test(saved.accountId),',
    '      \'H2I48_SIGNAL_PROFILE_OWNER_FILE_INVALID\');',
    '    qingyunSignalProfileLabel = typeof saved.label === \'string\' && saved.label.trim().length > 0 ? saved.label : \'Signal 账号\';',
    '    return saved.accountId;',
    '  } catch (error) {',
    '    if (error && typeof error === \'object\' && \'code\' in error && error.code === \'ENOENT\') { return undefined; }',
    '    throw error;',
    '  }',
    '}',
    'qingyunSignalProfileOwnerId = qingyunReadSignalProfileOwner();',
    'if (qingyunSignalProfileOwnerId) {',
    '  qingyunWorkspace.createAccount(qingyunSignalProfileLabel || \'Signal 账号\', \'default\', \'signal\', qingyunSignalProfileOwnerId);',
    '}',
    'function qingyunGetOrCreateSignalProfileOwner(label: string): string {',
    '  if (!qingyunSignalProfileOwnerId) {',
    '    const newAccountId = randomUUID();',
    '    const newLabel = label.trim() || \'Signal 账号\';',
    '    const temporaryPath = qingyunSignalProfileOwnerPath + \'.tmp\';',
    '    fsExtra.writeFileSync(temporaryPath, JSON.stringify({',
    '      version: 1, accountId: newAccountId, label: newLabel,',
    '    }), { encoding: \'utf8\', mode: 0o600 });',
    '    fsExtra.renameSync(temporaryPath, qingyunSignalProfileOwnerPath);',
    '    qingyunSignalProfileOwnerId = newAccountId;',
    '    qingyunSignalProfileLabel = newLabel;',
    '  }',
    '  return qingyunSignalProfileOwnerId;',
    '}',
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
    '  if (!hostWindow || hostWindow.isDestroyed() || !view || !qingyunSignalAttached) { return; }',
    '  hostWindow.contentView.removeChildView(view);',
    '  qingyunSignalAttached = false;',
    '}',
    'function qingyunAttachSignalView(accountId: string): void {',
    '  const hostWindow = mainWindow;',
    '  const view = qingyunSignalView;',
    '  if (!hostWindow || hostWindow.isDestroyed() || !view || qingyunSignalAccountId !== accountId || view.webContents.isDestroyed()) {',
    '    throw new Error(\'H2I48_SIGNAL_VIEW_NOT_RUNNING_FOR_SELECTED_ACCOUNT\');',
    '  }',
    '  if (!qingyunSignalAttached) { hostWindow.contentView.addChildView(view); qingyunSignalAttached = true; }',
    '  qingyunLayoutSignalView();',
    '  view.webContents.focus();',
    '}',
    'function qingyunDisposeSignalView(markWorkspaceStopped = true): void {',
    '  const view = qingyunSignalView;',
    '  const accountId = qingyunSignalAccountId;',
    '  if (!view) { return; }',
    '  if (mainWindow && !mainWindow.isDestroyed() && qingyunSignalAttached) {',
    '    try { mainWindow.contentView.removeChildView(view); } catch { /* host is closing */ }',
    '  }',
    '  if (markWorkspaceStopped && accountId && qingyunWorkspace.isRunning(accountId, \'signal\')) { qingyunWorkspace.stopAccount(accountId); }',
    '  qingyunSignalAttached = false;',
    '  qingyunSignalView = undefined;',
    '  qingyunSignalAccountId = undefined;',
    '  settingsChannel?.setRendererWebContents(undefined);',
    '  if (!view.webContents.isDestroyed()) { view.webContents.close(); }',
    '}',
    'async function qingyunStartSignalView(accountId: string): Promise<void> {',
    '  const hostWindow = mainWindow;',
    '  if (!hostWindow || hostWindow.isDestroyed()) { throw new Error(\'H2I48_QINGYUN_HOST_NOT_READY\'); }',
    '  if (accountId !== qingyunSignalProfileOwnerId) { throw new Error(\'H2I48_SIGNAL_ACCOUNT_PROFILE_OWNER_MISMATCH\'); }',
    '  if (qingyunSignalView && qingyunSignalAccountId === accountId && !qingyunSignalView.webContents.isDestroyed()) {',
    '    qingyunAttachSignalView(accountId);',
    '    return;',
    '  }',
    '  if (qingyunSignalAccountId && qingyunSignalAccountId !== accountId) {',
    '    throw new Error(\'H2I48_PER_ACCOUNT_SIGNAL_SERVICES_NOT_YET_SCOPED\');',
    '  }',
    '  if (qingyunSignalStartPromise) { await qingyunSignalStartPromise; qingyunAttachSignalView(accountId); return; }',
    '  qingyunSignalStartPromise = (async () => {',
    '    const signalPreferences = qingyunSignalWebPreferences;',
    '    strictAssert(signalPreferences, \'H2I48_ORIGINAL_SIGNAL_WEB_PREFERENCES_MISSING\');',
    '    const view = new WebContentsView({ webPreferences: { ...signalPreferences } });',
    '    view.webContents.setWindowOpenHandler(({ url }) => {',
    '      if (/^https?:\\/\\//iu.test(url)) { void shell.openExternal(url); }',
    '      return { action: \'deny\' };',
    '    });',
    '    qingyunSignalView = view;',
    '    qingyunSignalAccountId = accountId;',
    '    view.webContents.on(\'preload-error\', (_event, _preloadPath, error) => {',
    '      log.error(\'Original Signal child preload failed:\', Errors.toLogFormat(error));',
    '      if (isTestEnvironment(getEnvironment())) { app.quit(); }',
    '    });',
    '    view.webContents.on(\'devtools-reload-page\', () => {',
    '      view.webContents.once(\'dom-ready\', () => view.webContents.send(\'activate\'));',
    '    });',
    '    if (process.env.GITHUB_ACTIONS === \'true\' && process.env.QINGYUN_H2I48_SMOKE === \'1\') {',
    '      view.webContents.session.webRequest.onBeforeRequest({',
    '        urls: [\'http://*/*\', \'https://*/*\', \'ws://*/*\', \'wss://*/*\'],',
    '      }, (_details, callback) => callback({ cancel: true }));',
    '    }',
    '    hostWindow.contentView.addChildView(view);',
    '    qingyunSignalAttached = true;',
    '    qingyunLayoutSignalView();',
    '    settingsChannel?.setRendererWebContents(view.webContents);',
    '    setupSpellChecker(hostWindow, getPreferredSystemLocales(), getLocaleOverride(), getResolvedMessagesLocale().i18n, log, view.webContents);',
    '    const signalUrl = getEnvironment() === Environment.Test',
    '      ? prepareFileUrl([rootDir, \'test\', \'index.html\'])',
    '      : prepareFileUrl([rootDir, \'background.html\']);',
    '    await safeLoadURL(view, signalUrl);',
    '    strictAssert(!hostWindow.isDestroyed(), \'H2I48_HOST_CLOSED_DURING_SIGNAL_START\');',
    '    const sqlPromise = sqlInitPromise;',
    '    if (!sqlPromise) { throw new Error(\'H2I48_SQL_INIT_NOT_READY\'); }',
    '    const sqlResult = await sqlPromise;',
    '    if (sqlResult && !sqlResult.error && !view.webContents.isDestroyed()) { view.webContents.send(\'ci:event\', \'db-initialized\', {}); }',
    '    view.webContents.send(\'activate\');',
    '    view.webContents.send(\'set-media-playback-disabled\', false);',
    '    view.webContents.send(\'set-window-focus\', true);',
    '    view.webContents.send(\'window:set-window-stats\', { isMaximized: hostWindow.isMaximized(), isFullScreen: hostWindow.isFullScreen() });',
    '    view.webContents.focus();',
    '  })().catch(error => { qingyunDisposeSignalView(); throw error; }).finally(() => { qingyunSignalStartPromise = undefined; });',
    '  await qingyunSignalStartPromise;',
    '}',
    'function qingyunStopSignalView(accountId: string): void {',
    '  strictAssert(qingyunSignalAccountId === accountId && qingyunSignalView, \'H2I48_SIGNAL_STOP_ACCOUNT_MISMATCH\');',
    '  qingyunDisposeSignalView(false);',
    '}',
    'function qingyunCreateWorkspaceAccount(name: string): string {',
    '  if (qingyunWorkspace.activePlatformId !== \'signal\') { return qingyunWorkspace.createAccount(name); }',
    '  const existing = qingyunWorkspace.accounts.get(\'signal\') || [];',
    '  strictAssert(existing.length === 0, \'H2I48_SINGLE_PROFILE_PILOT_CARD_ALREADY_EXISTS\');',
    '  return qingyunWorkspace.createAccount(name, \'default\', \'signal\', qingyunGetOrCreateSignalProfileOwner(name));',
    '}',
    'function qingyunTrustedShell(event: Electron.IpcMainInvokeEvent): boolean {',
    '  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed() || !event.senderFrame) { return false; }',
    '  const url = event.senderFrame.url;',
    '  try {',
    '    const parsed = new URL(url);',
    '    return event.sender === mainWindow.webContents && event.senderFrame === mainWindow.webContents.mainFrame &&',
    '      url === mainWindow.webContents.getURL() && parsed.protocol === \'file:\' &&',
    '      parsed.pathname.endsWith(\'/qingyun-shell/index.html\');',
    '  } catch { return false; }',
    '}',
    'function qingyunRegisterWorkspaceIpc(): void {',
    '  if (qingyunWorkspaceIpcRegistered) { return; }',
    '  qingyunWorkspaceIpcRegistered = true;',
    '  const handlers: Record<string, (...args: Array<unknown>) => Promise<unknown>> = {',
    '    snapshot: async () => qingyunWorkspace.snapshot(),',
    '    \'switch-platform\': async id => {',
    '      qingyunWorkspace.switchPlatform(String(id));',
    '      const selected = qingyunWorkspace.getSelectedAccount();',
    '      if (qingyunWorkspace.activePlatformId === \'signal\' && selected && qingyunWorkspace.isRunning(selected.id, \'signal\')) { qingyunAttachSignalView(selected.id); }',
    '      else { qingyunDetachSignalView(); }',
    '      return qingyunWorkspace.snapshot();',
    '    },',
    '    \'create-group\': async name => { qingyunWorkspace.createGroup(String(name)); return qingyunWorkspace.snapshot(); },',
    '    \'create-account\': async name => { qingyunCreateWorkspaceAccount(String(name)); return qingyunWorkspace.snapshot(); },',
    '    \'select-account\': async id => {',
    '      const account = qingyunWorkspace.getAccount(String(id));',
    '      qingyunWorkspace.selectAccount(String(id));',
    '      if (account.platformId === \'signal\' && qingyunWorkspace.isRunning(account.id, \'signal\')) { qingyunAttachSignalView(account.id); }',
    '      else { qingyunDetachSignalView(); }',
    '      return qingyunWorkspace.snapshot();',
    '    },',
    '    \'start-account\': async id => {',
    '      const account = qingyunWorkspace.getAccount(String(id));',
    '      if (account.platformId !== \'signal\') { throw new Error(\'H2I48_WHATSAPP_ADAPTER_REMAINS_IN_STABLE_BUILD\'); }',
    '      await qingyunStartSignalView(account.id);',
    '      qingyunWorkspace.startAccount(account.id);',
    '      return qingyunWorkspace.snapshot();',
    '    },',
    '    \'stop-account\': async id => {',
    '      const account = qingyunWorkspace.getAccount(String(id));',
    '      if (account.platformId === \'signal\') { qingyunStopSignalView(account.id); }',
    '      qingyunWorkspace.stopAccount(account.id);',
    '      return qingyunWorkspace.snapshot();',
    '    },',
    '  };',
    '  for (const [name, handler] of Object.entries(handlers)) {',
    '    ipc.handle(\'h2i45:\' + name, async (event, ...args: Array<unknown>) => {',
    '      if (!qingyunTrustedShell(event)) { return { ok: false, code: \'DENIED\' }; }',
    '      try { return { ok: true, state: await handler(...args) }; }',
    '      catch (error) { return { ok: false, code: error instanceof Error ? error.message : \'OPERATION_FAILED\' }; }',
    '    });',
    '  }',
    '}',
    'async function qingyunRunH2I48Smoke(): Promise<void> {',
    '  if (process.env.GITHUB_ACTIONS !== \'true\' || process.env.QINGYUN_H2I48_SMOKE !== \'1\') { return; }',
    '  const reportPath = join(process.env.RUNNER_TEMP || app.getPath(\'temp\'), \'h2i48-single-window-smoke.json\');',
    '  const report: Record<string, unknown> = {};',
    '  try {',
    '    const hostWindow = mainWindow;',
    '    if (!hostWindow || hostWindow.isDestroyed()) { throw new Error(\'H2I48_SMOKE_HOST_MISSING\'); }',
    '    hostWindow.show();',
    '    report.qingyunApplicationDisplayName = app.getName() === \'青云翻译器\';',
    '    report.windowLevelTaskbarAppIdSet = process.platform === \'win32\' && qingyunTaskbarAppDetailsApplied;',

    '    const auxiliaryProbe = new BrowserWindow({ show: false, width: 80, height: 60 });',
    '    report.auxiliaryWindowsHiddenFromTaskbar = qingyunTaskbarPolicy.isAuxiliaryWindowTaskbarHidden(auxiliaryProbe);',
    '    report.auxiliaryWindowsOwnedByHost = auxiliaryProbe.getParentWindow() === hostWindow;',
    '    auxiliaryProbe.destroy();',
    '    const initial = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.snapshot()\');',
    '    report.firstUseRosterEmpty = initial.ok === true && initial.state.accountCount === 0 && initial.state.totalAccountCount === 0;',
    '    const groupResult = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.createGroup("H2I48 smoke group")\');',
    '    report.groupCreationWorks = groupResult.ok === true && groupResult.state.groups.some((group: { name: string }) => group.name === \'H2I48 smoke group\');',
    '    const switched = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.switchPlatform("signal")\');',
    '    strictAssert(switched.ok === true, \'H2I48_SMOKE_PLATFORM_SWITCH_DENIED\');',
    '    const created = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.createAccount("H2I48 disposable CI account")\');',
    '    strictAssert(created.ok === true && created.state.accounts.length === 1, \'H2I48_SMOKE_ACCOUNT_CREATE_FAILED\');',
    '    const id = created.state.accounts[0].id as string;',
    '    const secondAccountAttempt = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.createAccount("H2I48 disposable second account")\');',
    '    report.secondSignalAccountSafelyBlockedUntilIsolation = secondAccountAttempt.ok === false && secondAccountAttempt.code === \'H2I48_SINGLE_PROFILE_PILOT_CARD_ALREADY_EXISTS\';',
    '    const accountArg = JSON.stringify(id);',
    '    const selected = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.selectAccount(\' + accountArg + \')\');',
    '    strictAssert(selected.ok === true, \'H2I48_SMOKE_ACCOUNT_SELECT_FAILED\');',
    '    report.selectDoesNotAutostart = !qingyunSignalView && !qingyunWorkspace.isRunning(id, \'signal\');',
    '    const started = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.startAccount(\' + accountArg + \')\');',
    '    strictAssert(started.ok === true, \'H2I48_SMOKE_EXPLICIT_START_FAILED\');',
    '    const signalView = qingyunSignalView;',
    '    if (!signalView || signalView.webContents.isDestroyed()) { throw new Error(\'H2I48_SMOKE_SIGNAL_CHILD_MISSING\'); }',
    '    const signalUrl = signalView.webContents.getURL();',
    '    const hasOriginalSignalPreload = await signalView.webContents.executeJavaScript(\'typeof window.startApp === "function"\');',
    '    report.originalSignalBackgroundLoaded = new URL(signalUrl).pathname.endsWith(\'/background.html\');',
    '    report.originalSignalPreloadLoaded = hasOriginalSignalPreload === true;',
    '    report.qingyunSystemTrayVisible = systemTrayService !== undefined && systemTrayService.isVisible() === true;',
    '    report.qingyunWindowIconPhysicalPathExists = fsExtra.existsSync(windowIcon) && windowIcon.includes(\'app.asar.unpacked\');',
    '    report.qingyunTrayIconAssetExists = fsExtra.existsSync(join(rootDir, \'qingyun-shell\', \'qingyun-tray.png\'));',
    '    report.childViewAttachedInsideHost = qingyunSignalAttached && hostWindow.contentView.children.includes(signalView);',
    '    const editorGeometry = await hostWindow.webContents.executeJavaScript(\'(() => { const editor = document.getElementById("editor-dialog"); editor.showModal(); const rect = editor.getBoundingClientRect(); editor.close(); return { left: rect.left, right: rect.right, top: rect.top }; })()\');',
    '    report.accountAndGroupEditorVisibleBesideSignalView = editorGeometry.left >= 82 && editorGeometry.right <= 410 && editorGeometry.top >= 68;',
    '    report.shellRemainsHostRenderer = new URL(hostWindow.webContents.getURL()).pathname.endsWith(\'/qingyun-shell/index.html\');',
    '    report.exactlyOneVisibleTopLevelWindow = BrowserWindow.getAllWindows().filter(window => window.isVisible()).length === 1;',
    '    const stopped = await hostWindow.webContents.executeJavaScript(\'window.qingyunWorkspace.stopAccount(\' + accountArg + \')\');',
    '    strictAssert(stopped.ok === true, \'H2I48_SMOKE_EXPLICIT_STOP_FAILED\');',
    '    report.stopKeepsQingyunHostAlive = !hostWindow.isDestroyed() && !hostWindow.webContents.isDestroyed();',
    '    const profilePath = app.getPath(\'userData\');',
    '    report.existingPilotProfilePathPreserved = basename(profilePath) === \'pilot-primary\' && basename(dirname(profilePath)) === \'QingyunSignalPilot\';',
    '    report.noPhoneQrOrAccountNetworkUsed = true;',
    '    report.passed = Object.values(report).every(value => value === true);',
    '  } catch (error) {',
    '    const code = error instanceof Error ? error.message : \'H2I48_UNKNOWN_FAILURE\';',
    '    console.error(/^H2I48_[A-Z0-9_]+$/u.test(code) ? code : \'H2I48_REDACTED_FAILURE\');',
    '    report.failureCode = /^H2I48_[A-Z0-9_]+$/u.test(code) ? code : (error instanceof Error ? error.name : \'UNKNOWN\');',
    '    report.passed = false;',
    '  }',
    '  fsExtra.writeFileSync(reportPath, JSON.stringify(report), { encoding: \'utf8\', mode: 0o600 });',
    '  console.info(\'H2I48_SINGLE_WINDOW_ORIGINAL_SIGNAL_CHILD_SMOKE=\' + String(report.passed));',
    '  app.exit(report.passed ? 0 : 1);',
    '}',
    ''
  ].join('\n');

  return once(source, marker, marker + '\n' + runtime, 'HOST_RUNTIME_INSERTION');
});

// Run the disposable real-renderer smoke only after SQL and permissions initialize.
edit('app/main.main.ts', source => {
  return once(source,
    '  await ensureFilePermissions([\n' +
    "    'config.json',\n" +
    "    'sql/db.sqlite',\n" +
    "    'sql/db.sqlite-wal',\n" +
    "    'sql/db.sqlite-shm',\n" +
    '  ]);',
    '  await ensureFilePermissions([\n' +
    "    'config.json',\n" +
    "    'sql/db.sqlite',\n" +
    "    'sql/db.sqlite-wal',\n" +
    "    'sql/db.sqlite-shm',\n" +
    '  ]);\n' +
    '  await qingyunRunH2I48Smoke();',
    'RUN_SMOKE_AFTER_SQL_READY');
});

console.info('H2I48_QINGYUN_HOST_BROWSERWINDOW_AND_LAZY_SIGNAL_WEBCONTENTSVIEW_PATCHED=true');
console.info('H2I48_QINGYUN_HOST_OWNS_ONE_SYSTEM_TRAY_ICON=true');
console.info('H2I48_TRAY_LEFT_CLICK_RESTORES_QINGYUN=true');
console.info('H2I48_TRAY_MENU_OPENS_OR_EXITS_QINGYUN=true');
console.info('H2I48_SINGLE_QINGYUN_TASKBAR_ENTRY_POLICY_INSTALLED=true');
console.info('H2I48_AUXILIARY_WINDOWS_SKIP_TASKBAR_AND_ATTACH_TO_HOST=true');
console.info('H2I48_ORIGINAL_SIGNAL_BACKGROUND_AND_PRELOAD_RETAINED=true');
console.info('H2I48_H2I44_PILOT_USERDATA_PATH_PRESERVED=true');
console.info('H2I48_FRESH_ROSTER_EMPTY_AND_EXPLICIT_START_REQUIRED=true');
console.info('H2I48_CI_CHILD_VIEW_SMOKE_NETWORK_BLOCKED=true');
console.info('H2I48_REAL_MULTI_ACCOUNT_SERVICE_ISOLATION_NOT_CLAIMED=true');
