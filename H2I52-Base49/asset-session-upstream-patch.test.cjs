'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  patchAssetServiceSource,
  patchMainSource,
} = require('./asset-session-upstream-patch.cjs');

const assetFixture = [
  "import { protocol } from 'electron';",
  "const LOCAL_ASSETS = new Set([",
  "  'fonts/signal-symbols/SignalSymbolsVariable.woff2',",
  "  'fonts/inter-v3.19/Inter-Regular.woff2',",
  "]);",
  '',
  'export class AssetService {',
  '  readonly #resourceService: OptionalResourceService;',
  '',
  '  private constructor(resourceService: OptionalResourceService) {',
  '    this.#resourceService = resourceService;',
  '',
  "    protocol.handle('asset', async req => {",
  '      const url = new URL(req.url);',
  '      try {',
  '        return await this.#fetch(url.pathname);',
  '      } catch (error) {',
  "        return new Response('internal error', { status: 500 });",
  '      }',
  '    });',
  '  }',
  '',
  '  public static create(resourceService: OptionalResourceService): AssetService {',
  '    return new AssetService(resourceService);',
  '  }',
  '}',
].join('\n');

const mainFixture = [
  'let mainWindow: BrowserWindow | undefined;',
  'let qingyunSignalAccountId: string | undefined;',
  'async function createAccountRuntime() {',
  '    const accountSession = viewContents.session;',
  "    const signalUrl = prepareFileUrl([rootDir, 'background.html']);",
  '    await safeLoadURL(view, signalUrl);',
  '}',
  'async function ready() {',
  '  AssetService.create(resourceService);',
  '}',
].join('\n');

test('existing Signal asset allowlist and reader are registered per Session', () => {
  const result = patchAssetServiceSource(assetFixture);
  assert.match(result, /this\.installOnSession\(session\.defaultSession\)/);
  assert.match(result, /public installOnSession\(targetSession: Session\)/);
  assert.match(result, /targetSession\.protocol\.handle\('asset'/);
  assert.match(result, /#registeredSessions\.has\(targetSession\)/);
  assert.match(result, /#registeredSessions\.add\(targetSession\)/);
  assert.match(result, /SignalSymbolsVariable\.woff2/);
  assert.match(result, /Inter-Regular\.woff2/);
  assert.match(result, /this\.#fetch\(url\.pathname\)/);
  assert.equal(result.match(/\.protocol\.handle\('asset'/gu).length, 1);
  assert.ok(
    result.indexOf('#registeredSessions.add(targetSession)') >
    result.indexOf("targetSession.protocol.handle('asset'")
  );
});

test('H2I.49 registers asset protocol on each account Session before Signal loads', () => {
  const result = patchMainSource(mainFixture);
  const create = result.indexOf('const accountSession = viewContents.session;');
  const install = result.indexOf(
    'qingyunAssetService.installOnSession(accountSession)'
  );
  const load = result.indexOf('await safeLoadURL(view, signalUrl);');
  assert.ok(create >= 0 && create < install && install < load);
  assert.match(result, /qingyunAssetService = AssetService\.create\(resourceService\)/);
  assert.match(result, /let qingyunAssetService: AssetService \| undefined/);
  assert.match(result, /H2I49_ASSET_SERVICE_NOT_READY/);
});

test('fail closed if the upstream account Session or renderer load seam changes', () => {
  assert.throws(
    () => patchMainSource(mainFixture.replace(
      'const accountSession = viewContents.session;',
      'const accountSession = session.defaultSession;'
    )),
    /H2I49_ASSET_ACCOUNT_SESSION_TARGET_MISSING/
  );
  assert.throws(
    () => patchMainSource(mainFixture.replace(
      'await safeLoadURL(view, signalUrl);',
      'await view.webContents.loadURL(signalUrl);'
    )),
    /H2I49_SIGNAL_RENDERER_LOAD_TARGET_MISSING/
  );
});

test('refuse changed upstream asset protocol API and missing Signal symbol font', () => {
  assert.throws(
    () => patchAssetServiceSource(assetFixture.replace(
      "protocol.handle('asset'",
      "protocol.registerFileProtocol('asset'"
    )),
    /H2I49_ASSET_SOURCE_DRIFT_REGISTER_EACH_SESSION/
  );
  assert.throws(
    () => patchAssetServiceSource(assetFixture.replace(
      "  'fonts/signal-symbols/SignalSymbolsVariable.woff2',",
      "  'fonts/example.woff2',"
    )),
    /H2I49_SIGNAL_SYMBOL_FONT_ALLOWLIST_MISSING/
  );
});

test('patchers refuse repeat application and duplicate source targets', () => {
  assert.throws(
    () => patchAssetServiceSource(patchAssetServiceSource(assetFixture)),
    /H2I49_ASSET_SOURCE_DRIFT_ASSET_IMPORTS/
  );
  assert.throws(
    () => patchMainSource(patchMainSource(mainFixture)),
    /H2I49_ASSET_SOURCE_DRIFT_PERSIST_ASSET_SERVICE_INSTANCE/
  );
  assert.throws(
    () => patchMainSource(mainFixture + '\n  AssetService.create(resourceService);'),
    /H2I49_ASSET_SOURCE_DRIFT_PERSIST_ASSET_SERVICE_INSTANCE/
  );
});
