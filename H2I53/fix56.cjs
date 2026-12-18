'use strict';
// Applied after earlier releases to the pinned Signal host, never to standalone Signal.
exports.apply=patch=>patch('app/main.main.ts',[
  ['  mainWindow = qingyunCreateHostWindow({\n    ...windowOptions,',
   `  mainWindow = qingyunCreateHostWindow({
    ...windowOptions,
    ...(process.platform === 'win32' ? {
      titleBarStyle: 'hidden' as const,
      titleBarOverlay: { color: '#00000000', symbolColor: '#788596', height: 48 },
      autoHideMenuBar: true,
    } : {}),`],
  ["mainWindow.setTitle('青云翻译器 · 统一工作台 H2I.56');",
   "mainWindow.setTitle('青云翻译器 · 统一工作台 H2I.57');\n  if (process.platform === 'win32') { mainWindow.setAutoHideMenuBar(true); mainWindow.setMenuBarVisibility(false); }"],
  ['      window.setContentProtection(true);',
   '      if (window !== mainWindow || qingyunSignalAttached) { window.setContentProtection(true); }'],
  ['      window.setContentProtection(contentProtection);',
   '      window.setContentProtection(contentProtection && (window !== mainWindow || qingyunSignalAttached));'],
  ['  if (!alreadyAttached) { hostWindow.contentView.addChildView(view); }',
   `  if (!alreadyAttached) {
    const protect = !DISABLE_SCREEN_SECURITY && isContentProtectionSupported(OS) &&
      (ephemeralConfig.get('contentProtection') ?? isContentProtectionEnabledByDefault(OS, os.release()));
    if (protect) { hostWindow.setContentProtection(true); }
    hostWindow.contentView.addChildView(view);
  }`],
  ['    try { hostWindow.contentView.removeChildView(view); } catch { /* host is closing */ }',
   `    try {
      hostWindow.contentView.removeChildView(view);
      if (isContentProtectionSupported(OS)) { hostWindow.setContentProtection(false); }
    } catch { /* Leave protection on if detaching failed. */ }`],
  ["  mainWindow.on('close', async e => {",`  const qyClose = (require(join(rootDir,'qingyun-shell','translate','close-policy.cjs')) as {
    policy: (application:unknown)=>{decide:(dialogs:unknown, win:unknown, tray:boolean)=>Promise<string>};
  }).policy(app);
  let qyChoosing = false;
  mainWindow.on('close', async e => {`],
  ['    // Disable media playback\n    qingyunSignalView?.webContents.send(\'set-media-playback-disabled\', true);',
   `    if (qyChoosing) { return; }
    let choice='quit';
    if (!windowState.shouldQuit() && !qy52Session.locked() && !ciMode &&
        process.env.QINGYUN_H2I49_SMOKE !== '1') {
      qyChoosing=true;
      try {
        choice=await qyClose.decide(dialog,mainWindow,systemTrayService?.isVisible() === true);
      } catch {
        dialog.showErrorBox('青云翻译器','无法保存关闭选项，请检查本机目录权限。');
        return;
      } finally { qyChoosing=false; }
      if (choice==='cancel' || !mainWindow || mainWindow.isDestroyed()) { return; }
    }
    qingyunSignalView?.webContents.send('set-media-playback-disabled', true);`],
  [`    const traySetting = await systemTraySettingCache.get();
    const effectiveTraySetting = traySetting === SystemTraySetting.Uninitialized
      ? getDefaultSystemTraySetting(OS, app.getVersion())
      : traySetting;
    const usingTrayIcon = systemTrayService?.isVisible() === true &&
      shouldMinimizeToSystemTray(effectiveTraySetting);`,
   `    const usingTrayIcon = choice==='tray' && systemTrayService?.isVisible() === true;`],
  [`          title: getResolvedMessagesLocale().i18n(
            'icu:minimizeToTrayNotification--title'
          ),
          body: getResolvedMessagesLocale().i18n(
            'icu:minimizeToTrayNotification--body'
          ),`,
   `          title: '青云翻译器正在后台运行',
          body: '点击托盘图标恢复工作台，右键可完全退出。',`]
]);
