'use strict';

const base = require('./h2i48-pilot-builder.cjs');

if (!Array.isArray(base.files) || !base.win || !base.directories) {
  throw new Error('H2I49_H2I48_UNSIGNED_BASE_CONFIG_REQUIRED');
}

module.exports = {
  ...base,
  productName: '青云翻译器 H2I.49 多账号隔离测试',
  directories: {
    ...base.directories,
    output: 'qingyun-h2i49-multi-account-output',
  },
  files: [
    ...base.files,
    'h2i49/**',
  ],
  win: {
    ...base.win,
    executableName: 'QingyunTranslator-H2I49-MultiAccount',
  },
  extraMetadata: {
    ...base.extraMetadata,
    productName: '青云翻译器 H2I.49 多账号隔离测试',
  },
};
