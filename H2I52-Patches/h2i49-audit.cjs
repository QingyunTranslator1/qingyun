'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert(root && path.isAbsolute(root), 'H2I49_ABSOLUTE_SIGNAL_ROOT_REQUIRED');

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}
function has(source, value, code) {
  assert(source.includes(value), 'H2I49_AUDIT_' + code);
}
function lacks(source, value, code) {
  assert(!source.includes(value), 'H2I49_AUDIT_' + code);
}

const main = read('app/main.main.ts');
const sqlChannel = read('app/sql_channel.main.ts');
const attachmentChannel = read('app/attachment_channel.main.ts');
const sqlMain = read('ts/sql/main.main.ts');
const settings = read('ts/main/settingsChannel.main.ts');
const assetService = read('app/AssetService.main.ts');
const profileRegistry = fs.readFileSync(path.join(root, 'h2i49', 'account-profile-registry.cjs'), 'utf8');
const runtimeRegistry = fs.readFileSync(path.join(root, 'h2i49', 'account-runtime-registry.cjs'), 'utf8');
const sqlRouter = fs.readFileSync(path.join(root, 'h2i49', 'account-sql-router.cjs'), 'utf8');

has(main, 'createAccountProfileRegistry', 'PROFILE_REGISTRY_IMPORTED');
has(main, "rootDir: join(app.getPath('appData'), 'QingyunSignalPilot')", 'REGISTRY_ROOT_IS_QINGYUN_PROFILE_ROOT');
has(main, "legacyProfilePath: app.getPath('userData')", 'LEGACY_PROFILE_PATH_REUSED');
has(main, 'for (const profile of qingyunProfileRegistry.list())', 'ALL_PERSISTED_ACCOUNTS_RESTORED');
has(main, 'const profile = qingyunProfileRegistry.createAccount(name)', 'NEW_ACCOUNT_PROFILE_CREATED');
has(main, 'return qingyunWorkspace.createAccount(profile.label,', 'PROFILE_ID_USED_AS_STABLE_WORKSPACE_ID');
has(main, 'createAccountRuntimeRegistry', 'ACCOUNT_RUNTIME_REGISTRY_IMPORTED');
has(main, 'new MainSQL(1)', 'SECONDARY_ACCOUNT_GETS_INDEPENDENT_SQL_POOL');
has(main, 'key: qingyunProfileRegistry.getSqlKey(profile.id)', 'SECONDARY_ACCOUNT_GETS_OWN_DECRYPTED_SQL_KEY');
has(main, 'configDir: profile.profilePath', 'SECONDARY_ACCOUNT_DATABASE_USES_OWN_DIRECTORY');
has(main, 'webPreferences.partition = profile.partition', 'SECONDARY_ACCOUNT_GETS_PERSISTENT_SESSION_PARTITION');
has(main, 'attachmentChannel.registerAccountContext({', 'ACCOUNT_ATTACHMENT_CONTEXT_REGISTERED');
has(main, 'qingyunSqlRouter.bind(viewContentsId, profile.id, activeSql, profile.kind)', 'ACCOUNT_SQL_BOUND_TO_RENDERER');
has(main, 'settingsChannel?.registerRendererWebContents(viewContents)', 'ACCOUNT_SETTINGS_RENDERER_REGISTERED');
has(main, 'qingyunRuntimeRegistry.start(accountId)', 'ACCOUNT_START_USES_RUNTIME_REGISTRY');
has(main, 'await qingyunRuntimeRegistry.stop(accountId)', 'ACCOUNT_STOP_USES_RUNTIME_REGISTRY');
has(main, 'qingyunRuntimeRegistry.stopAll()', 'ALL_ACCOUNT_RUNTIMES_STOPPED_ON_QUIT');
has(main, 'new WebContentsView({ webPreferences })', 'ONE_HOST_USES_ACCOUNT_WEB_CONTENTS_VIEWS');
has(main, 'viewContents.setBackgroundThrottling(false)', 'BACKGROUND_SIGNAL_ACCOUNT_TIMERS_NOT_THROTTLED');
has(main, 'const viewContents = view.webContents', 'SIGNAL_WEB_CONTENTS_CAPTURED_BEFORE_CLOSE');
has(main, 'const viewContentsId = viewContents.id', 'SIGNAL_WEB_CONTENTS_ID_CAPTURED_BEFORE_CLOSE');
has(main, 'viewContents.close()', 'SIGNAL_RENDERER_CLOSE_USES_CAPTURED_WEB_CONTENTS');
has(main, 'unregisterRendererWebContents(viewContents)', 'SETTINGS_CLEANUP_USES_CAPTURED_WEB_CONTENTS');
has(main, 'unregisterAccountContext(profile.id, viewContentsId)', 'ATTACHMENT_CLEANUP_USES_CAPTURED_WEB_CONTENTS_ID');
has(main, 'unbind(viewContentsId, profile.id)', 'SQL_CLEANUP_USES_CAPTURED_WEB_CONTENTS_ID');
has(main, "console.error('H2I49_ACCOUNT_CLOSE_STAGE=' + closeStage)", 'ACCOUNT_CLOSE_STAGE_DIAGNOSTICS');
const runtimeCloseStart = main.indexOf('close: async () => {');
const runtimeCloseEnd = main.indexOf('      },', runtimeCloseStart);
const runtimeCloseSource = main.slice(runtimeCloseStart, runtimeCloseEnd);
const rendererCloseCall = runtimeCloseSource.indexOf('viewContents.close()');
assert(runtimeCloseStart >= 0 && rendererCloseCall >= 0, 'H2I49_AUDIT_RUNTIME_CLOSE_BLOCK_MISSING');
assert(!runtimeCloseSource.slice(rendererCloseCall).includes('view.webContents'), 'H2I49_AUDIT_WEB_CONTENTS_VIEW_GETTER_USED_AFTER_CLOSE');
has(main, 'qingyunAccountWindowOptions(options)', 'AUXILIARY_WINDOWS_USE_ACCOUNT_SESSION');
has(main, 'qingyunRegisterAuxiliaryAccountWindow(window)', 'AUXILIARY_WINDOWS_GET_ACCOUNT_SQL_AND_ATTACHMENT_BINDINGS');
has(main, 'qingyunAuxiliaryWindowsByAccountId', 'AUXILIARY_WINDOWS_CLOSED_WITH_ACCOUNT');
has(main, 'const accountWebContents = window.webContents', 'AUXILIARY_WEB_CONTENTS_CAPTURED_BEFORE_CLOSE');
has(main, 'settingsChannel?.unregisterRendererWebContents(accountWebContents)', 'AUXILIARY_CLOSED_HANDLER_USES_CAPTURED_WEB_CONTENTS');
has(main, 'attachmentChannel.unregisterAccountContext(accountId, accountWebContentsId)', 'AUXILIARY_CLOSED_HANDLER_USES_CAPTURED_WEB_CONTENTS_ID');
has(main, 'qingyunSqlRouter.unbind(accountWebContentsId, accountId)', 'AUXILIARY_SQL_ROUTE_UNBOUND_WITH_CAPTURED_ID');
const auxiliaryRegistrationStart = main.indexOf('function qingyunRegisterAuxiliaryAccountWindow');
const auxiliaryClosedStart = main.indexOf("window.once('closed', () => {", auxiliaryRegistrationStart);
const auxiliaryClosedEnd = main.indexOf('});', auxiliaryClosedStart);
assert(auxiliaryClosedStart >= 0 && auxiliaryClosedEnd > auxiliaryClosedStart, 'H2I49_AUDIT_AUXILIARY_CLOSED_HANDLER_MISSING');
assert(!main.slice(auxiliaryClosedStart, auxiliaryClosedEnd).includes('window.webContents'), 'H2I49_AUDIT_DESTROYED_WINDOW_WEB_CONTENTS_ACCESS');
has(main, 'qingyunAccountBindingsById.set(profile.id', 'ACCOUNT_SESSION_AND_SQL_BOUND_BEFORE_RENDERER_LOAD');
has(main, 'qingyunAssetService = AssetService.create(resourceService)', 'ASSET_SERVICE_INSTANCE_RETAINED');
has(main, 'qingyunAssetService.installOnSession(accountSession)', 'ACCOUNT_SESSION_ASSET_HANDLER_INSTALLED_BEFORE_LOAD');
has(assetService, 'installOnSession(targetSession: Session)', 'ASSET_HANDLER_INSTALLABLE_PER_SESSION');
has(assetService, 'SignalSymbolsVariable.woff2', 'ORIGINAL_SIGNAL_SYMBOL_FONT_RETAINED');
has(assetService, "targetSession.protocol.handle('asset'", 'ASSET_PROTOCOL_REGISTERED_ON_TARGET_SESSION');
has(main, 'qingyunAccountBindingsById.get(accountId)', 'AUXILIARY_WINDOWS_RESOLVE_STARTING_ACCOUNT_BINDING');
has(main, 'qingyunAccountBindingsById.delete(profile.id)', 'ACCOUNT_SESSION_BINDING_CLEANED_ON_STOP');
has(main, 'QINGYUN_H2I49_SMOKE', 'MULTI_ACCOUNT_SMOKE_ENABLED');
has(main, 'twoAccountsRunConcurrently', 'CONCURRENT_ACCOUNT_SMOKE_GATE');
has(main, 'sqlDatabasesAreIsolated', 'SQL_DATABASE_ISOLATION_SMOKE_GATE');
has(main, 'stoppingOneAccountLeavesOtherRunning', 'INDEPENDENT_STOP_SMOKE_GATE');
lacks(main, 'H2I48_PER_ACCOUNT_SIGNAL_SERVICES_NOT_YET_SCOPED', 'OLD_SINGLE_PROFILE_RUNTIME_GUARD_REMOVED');
lacks(main, 'H2I48_SINGLE_PROFILE_PILOT_CARD_ALREADY_EXISTS', 'OLD_SINGLE_ACCOUNT_CREATE_GUARD_REMOVED');
lacks(main, 'qingyunSignalProfileOwnerPath', 'OLD_SINGLE_PROFILE_OWNER_IMPLEMENTATION_REMOVED');

has(sqlMain, 'constructor(workerCount = WORKER_COUNT)', 'SQL_WORKER_COUNT_CONFIGURABLE');
has(sqlMain, 'i < workerCount', 'SQL_WORKER_COUNT_APPLIED');
has(sqlChannel, 'resolveSqlForSender', 'SQL_CHANNEL_ACCEPTS_SENDER_ROUTER');
has(sqlChannel, 'getSqlForSender(event.sender.id)', 'SQL_READ_WRITE_REMOVE_AND_LOCK_OPERATIONS_USE_SENDER');
has(sqlChannel, 'shouldEraseGlobalConfigForSender(event.sender.id)', 'SECONDARY_UNLINK_DOES_NOT_ERASE_LEGACY_CONFIG');
has(sqlRouter, 'byWebContentsId', 'SQL_ROUTER_BINDS_WEB_CONTENTS');
has(sqlRouter, 'webContentsIds: new Set()', 'SQL_ROUTER_SUPPORTS_MULTIPLE_RENDERERS_PER_ACCOUNT');
has(sqlRouter, 'H2I49_SQL_ROUTER_UNREGISTERED_SENDER', 'SQL_ROUTER_FAILS_CLOSED');
has(sqlRouter, 'shouldEraseGlobalConfig', 'SQL_ROUTER_IDENTIFIES_LEGACY_PROFILE');

has(attachmentChannel, 'registerAccountContext', 'ATTACHMENT_CONTEXT_REGISTRATION');
has(attachmentChannel, 'unregisterAccountContext', 'ATTACHMENT_CONTEXT_UNREGISTRATION');
has(attachmentChannel, 'attachmentContextsByWebContentsId', 'ATTACHMENT_IPC_SENDER_MAPPING');
has(attachmentChannel, 'stillBound', 'ATTACHMENT_CONTEXT_RETAINS_AUXILIARY_RENDERERS');
has(attachmentChannel, "accountSession.protocol.handle('attachment'", 'ATTACHMENT_PROTOCOL_IS_SESSION_SCOPED');
has(attachmentChannel, 'handleAttachmentRequest(request, activeContext)', 'ATTACHMENT_PROTOCOL_USES_ACCOUNT_CONTEXT');
has(attachmentChannel, 'getAttachmentContextForSender(event.sender.id)', 'ATTACHMENT_IPC_USES_ACCOUNT_CONTEXT');

has(settings, 'new Set<WebContents>()', 'SETTINGS_CHANNEL_TRACKS_MULTIPLE_RENDERERS');
has(settings, 'registerRendererWebContents', 'SETTINGS_RENDERER_REGISTRATION');
has(settings, 'unregisterRendererWebContents', 'SETTINGS_RENDERER_UNREGISTRATION');
has(settings, 'registerSession(accountSession: Session)', 'ACCOUNT_SESSION_PERMISSIONS_INSTALLED');
has(settings, 'for (const renderer of this.#rendererWebContents)', 'EPHEMERAL_SETTINGS_BROADCAST_TO_LIVE_RENDERERS');

has(profileRegistry, 'safeStorage.encryptString', 'PER_ACCOUNT_SQL_KEY_ENCRYPTED');
has(profileRegistry, 'safeStorage.decryptString', 'PER_ACCOUNT_SQL_KEY_DECRYPTED');
has(profileRegistry, 'persist:qingyun-signal-', 'PER_ACCOUNT_CHROMIUM_PARTITION');
has(profileRegistry, 'qingyun-signal-profile-owner.json', 'LEGACY_PROFILE_OWNER_MARKER_REUSED');
has(profileRegistry, 'H2I49_LEGACY_PROFILE_OWNER_MISMATCH', 'LEGACY_OWNER_MISMATCH_FAILS_CLOSED');
has(runtimeRegistry, 'Promise.allSettled(ids.map(id => stop(id)))', 'ALL_RUNNING_ACCOUNTS_CAN_STOP');
has(runtimeRegistry, 'webContentsToAccount', 'RENDERER_TO_ACCOUNT_BINDING');
has(runtimeRegistry, 'H2I49_DUPLICATE_WEB_CONTENTS_BINDING', 'DUPLICATE_RENDERER_BINDING_REJECTED');

assert(!main.includes('accountLimit') && !main.includes('MAX_SIGNAL_ACCOUNTS'),
  'H2I49_AUDIT_NO_PRODUCT_ACCOUNT_LIMIT');
console.info('H2I49_MULTI_ACCOUNT_SOURCE_AUDIT_PASSED=true');
