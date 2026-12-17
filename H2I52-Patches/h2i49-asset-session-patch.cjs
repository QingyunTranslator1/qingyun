'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  patchAssetServiceSource,
  patchMainSource,
} = require('../H2I52-Base49/asset-session-upstream-patch.cjs');

const signalRoot = process.argv[2];
assert(
  signalRoot && path.isAbsolute(signalRoot),
  'H2I49_ABSOLUTE_PINNED_SIGNAL_ROOT_REQUIRED'
);

function getSource(relative) {
  const filename = path.join(signalRoot, relative);
  const source = fs.readFileSync(filename, 'utf8');
  return {
    filename,
    source,
    normalized: source.replace(/\r\n/g, '\n'),
    crlf: source.includes('\r\n'),
  };
}

const assetFile = getSource('app/AssetService.main.ts');
const mainFile = getSource('app/main.main.ts');

// Transform and validate both files before writing either one.
const patchedAsset = patchAssetServiceSource(assetFile.normalized);
const patchedMain = patchMainSource(mainFile.normalized);

for (const [file, content] of [
  [assetFile, patchedAsset],
  [mainFile, patchedMain],
]) {
  fs.writeFileSync(
    file.filename,
    file.crlf ? content.replace(/\n/g, '\r\n') : content,
    'utf8'
  );
}

console.info('H2I49_ASSET_PROTOCOL_REGISTERED_PER_SESSION=true');
console.info('H2I49_SIGNAL_ASSET_PROTOCOL_REGISTERED_FOR_EACH_ACCOUNT_SESSION=true');
