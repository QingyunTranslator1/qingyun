'use strict';

const base = require('./h2i49-pilot-builder.cjs');

if (!Array.isArray(base.files) || !base.win || !base.directories) {
  throw new Error('H2I50_H2I49_UNSIGNED_BASE_CONFIG_REQUIRED');
}

module.exports = {
  ...base,
  productName: '青云翻译器 H2I.50 统一控制中心测试',
  directories: {
    ...base.directories,
    output: 'qingyun-h2i50-unified-ui-output',
  },
  win: {
    ...base.win,
    executableName: 'QingyunTranslator-H2I50-UnifiedUI',
    artifactName: 'QingyunTranslator-Windows-H2I50-UnifiedUI-' + '$' + '{arch}-' + '$' + '{version}.' + '$' + '{ext}',
  },
  extraMetadata: {
    ...base.extraMetadata,
    productName: '青云翻译器 H2I.50 统一控制中心测试',
  },
};
