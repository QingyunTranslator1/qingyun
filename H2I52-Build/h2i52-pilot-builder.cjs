'use strict';

const base = require('./h2i49-pilot-builder.cjs');

if (!Array.isArray(base.files) || !base.win || !base.directories) {
  throw new Error('H2I52_H2I49_UNSIGNED_BASE_CONFIG_REQUIRED');
}

module.exports = {
  ...base,
  appId: 'com.qingyun.translator.desktop',
  productName: '青云翻译器',
  directories: {
    ...base.directories,
    output: 'qingyun-h2i56-unified-ui-output',
  },
  win: {
    ...base.win,
    executableName: 'QingyunTranslator-H2I56-UnifiedUI',
    artifactName: 'QingyunTranslator-Windows-H2I56-UnifiedUI-' + '$' + '{arch}-' + '$' + '{version}.' + '$' + '{ext}',
  },
  extraMetadata: {
    ...base.extraMetadata,
    main: 'qingyun-shell/employee/bootstrap.cjs',
    description: '青云翻译器',
    productName: '青云翻译器',
  },
};
