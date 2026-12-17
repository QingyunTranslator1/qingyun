'use strict';

// H2I.49A: register Signal's existing asset:// font handler separately on each
// Electron Session. Run after the H2I.49 per-account renderer patch.
function replaceExactlyOnce(source, before, after, label) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error('H2I49_ASSET_SOURCE_DRIFT_' + label);
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function patchAssetServiceSource(source) {
  let updated = replaceExactlyOnce(
    source,
    "import { protocol } from 'electron';",
    "import { session } from 'electron';\nimport type { Session } from 'electron';",
    'ASSET_IMPORTS'
  );
  updated = replaceExactlyOnce(
    updated,
    'export class AssetService {\n  readonly #resourceService: OptionalResourceService;',
    'export class AssetService {\n' +
      '  readonly #resourceService: OptionalResourceService;\n' +
      '  readonly #registeredSessions = new WeakSet<Session>();',
    'SESSION_REGISTRY'
  );
  updated = replaceExactlyOnce(
    updated,
    "    protocol.handle('asset', async req => {",
    [
      '    this.installOnSession(session.defaultSession);',
      '  }',
      '',
      '  // Keep the upstream asset allowlist and reader; only registration is',
      '  // scoped to each renderer Session.',
      '  public installOnSession(targetSession: Session): void {',
      '    if (this.#registeredSessions.has(targetSession)) {',
      '      return;',
      '    }',
      "    targetSession.protocol.handle('asset', async req => {"
    ].join('\n'),
    'REGISTER_EACH_SESSION'
  );
  updated = replaceExactlyOnce(
    updated,
    [
      '    });',
      '  }',
      '',
      '  public static create(resourceService: OptionalResourceService): AssetService {'
    ].join('\n'),
    [
      '    });',
      '    this.#registeredSessions.add(targetSession);',
      '  }',
      '',
      '  public static create(resourceService: OptionalResourceService): AssetService {'
    ].join('\n'),
    'REGISTER_ONLY_AFTER_SUCCESS'
  );
  if (!updated.includes("  'fonts/signal-symbols/SignalSymbolsVariable.woff2',")) {
    throw new Error('H2I49_SIGNAL_SYMBOL_FONT_ALLOWLIST_MISSING');
  }
  if (!updated.includes('return await this.#fetch(url.pathname);')) {
    throw new Error('H2I49_UPSTREAM_ASSET_READER_CHANGED');
  }
  return updated;
}

function patchMainSource(source) {
  if (!source.includes('const accountSession = viewContents.session;')) {
    throw new Error('H2I49_ASSET_ACCOUNT_SESSION_TARGET_MISSING');
  }
  if (!source.includes('await safeLoadURL(view, signalUrl);')) {
    throw new Error('H2I49_SIGNAL_RENDERER_LOAD_TARGET_MISSING');
  }

  let updated = replaceExactlyOnce(
    source,
    'let mainWindow: BrowserWindow | undefined;\n',
    'let mainWindow: BrowserWindow | undefined;\n' +
      'let qingyunAssetService: AssetService | undefined;\n',
    'HOST_ASSET_SERVICE_STATE'
  );
  updated = replaceExactlyOnce(
    updated,
    '  AssetService.create(resourceService);',
    '  qingyunAssetService = AssetService.create(resourceService);',
    'PERSIST_ASSET_SERVICE_INSTANCE'
  );
  updated = replaceExactlyOnce(
    updated,
    '    const accountSession = viewContents.session;',
    '    const accountSession = viewContents.session;\n' +
      "    strictAssert(qingyunAssetService, 'H2I49_ASSET_SERVICE_NOT_READY');\n" +
      '    qingyunAssetService.installOnSession(accountSession);',
    'INSTALL_ACCOUNT_SESSION_ASSET_PROTOCOL'
  );

  const install = updated.indexOf('qingyunAssetService.installOnSession(accountSession)');
  const load = updated.indexOf('await safeLoadURL(view, signalUrl);');
  if (install < 0 || load < 0 || install >= load) {
    throw new Error('H2I49_ASSET_PROTOCOL_MUST_PRECEDE_SIGNAL_LOAD');
  }
  return updated;
}

module.exports = {
  replaceExactlyOnce,
  patchAssetServiceSource,
  patchMainSource,
};
