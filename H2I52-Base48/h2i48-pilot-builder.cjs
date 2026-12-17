'use strict';
// H2I.48 unsigned unpacked Windows pilot. Preserve H2I.44 app identity/profile.
const base = require('./h2i44-pilot-builder.cjs');

if (!Array.isArray(base.files) || !base.win || !base.directories) {
  throw new Error('H2I48_H2I44_UNSIGNED_BASE_CONFIG_REQUIRED');
}

module.exports = {
  ...base,
  appId: 'com.qingyun.translator',
  productName: '青云翻译器 H2I.48 系统托盘与任务栏修复 v3',
  directories: {
    ...base.directories,
    output: 'qingyun-h2i48-system-tray-v3-output'
  },
  files: [
    ...base.files,
    'qingyun-shell/**'
  ],
  asarUnpack: [
    ...(base.asarUnpack || []),
    'qingyun-shell/qingyun-app.ico',
    'qingyun-shell/qingyun-tray.png'
  ],
  win: {
    ...base.win,
    executableName: 'QingyunTranslator-H2I48-SystemTray-v3',
    // v26: resource editing writes ProductName, FileDescription, and ICO without signing.
    signAndEditExecutable: true,
    signExecutable: false,
    asarUnpack: [
      ...(base.win.asarUnpack || []),
      'qingyun-shell/qingyun-app.ico',
      'qingyun-shell/qingyun-tray.png'
    ],
    icon: 'qingyun-shell/qingyun-app.ico',
    artifactName: 'QingyunTranslator-Windows-H2I48-SystemTray-v3-${arch}-${version}.${ext}'
  },
  extraMetadata: {
    ...base.extraMetadata,
    productName: '青云翻译器 H2I.48 系统托盘与任务栏修复 v3'
  }
};
