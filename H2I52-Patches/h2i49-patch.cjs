'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = process.argv[2];
const lab = process.argv[3];
assert(root && path.isAbsolute(root), 'H2I49_ABSOLUTE_PINNED_SIGNAL_ROOT_REQUIRED');
assert(lab && path.isAbsolute(lab), 'H2I49_ABSOLUTE_QINGYUN_LAB_ROOT_REQUIRED');

for (const name of [
  'h2i49-patch-core.cjs',
  'h2i49-patch-main.cjs',
  'h2i49-asset-session-patch.cjs',
]) {
  const script = path.join(lab, 'H2I52-Patches', name);
  const result = spawnSync(process.execPath, [script, root, lab], {
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

console.info('H2I49_ALL_ACCOUNT_AND_ASSET_SESSION_PATCHES_APPLIED=true');
