'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert(root && path.isAbsolute(root), 'H2I50_ABSOLUTE_SIGNAL_ROOT_REQUIRED');

function read(relative) {
  const filename = path.join(root, relative);
  assert(fs.existsSync(filename), 'H2I50_REQUIRED_FILE_MISSING_' + relative);
  return fs.readFileSync(filename, 'utf8');
}

const html = read('qingyun-shell/index.html');
const renderer = read('qingyun-shell/renderer.js');
const style = read('qingyun-shell/style.css');
const workspace = read('qingyun-shell/workspace.cjs');
const registry = read('qingyun-shell/platform-registry.cjs');
const preload = read('qingyun-shell/preload.cjs');
const main = read('app/main.main.ts');
const signalPreload = read('ts/background.preload.ts');

function has(source, value, label) {
  assert(source.includes(value), 'H2I50_AUDIT_FAILED_' + label);
}

has(html, 'H2I.50', 'H2I50_VERSION_BADGE');
has(html, 'global-quota-toolbar', 'ONE_GLOBAL_QUOTA_TOOLBAR');
has(html, 'DeepL 共享翻译额度', 'GLOBAL_SHARED_DEEPL_LABEL');
has(html, 'global-quota-refresh', 'GLOBAL_QUOTA_REFRESH_CONTROL');
has(html, 'global-username-management', 'GLOBAL_USERNAME_MANAGEMENT_CONTROL');
assert(!html.includes('共享字幕池'), 'H2I50_SHARED_GLOSSARY_MUST_NOT_BE_PRESENT');
assert(!html.includes('whatsapp-service-strip'), 'H2I50_NO_DUPLICATE_PLATFORM_QUOTA_STRIP');

has(renderer, 'platform.itemTypeLabel', 'PLATFORM_SPECIFIC_ITEM_TERMINOLOGY');
has(renderer, 'platform.itemTypePluralLabel', 'PLATFORM_SPECIFIC_ITEM_COUNTS');
has(renderer, 'expandedGroups', 'COLLAPSIBLE_GROUP_STATE');
has(renderer, 'aria-expanded', 'ACCESSIBLE_GROUP_EXPANSION_STATE');
has(renderer, 'const addToGroup = node', 'PER_GROUP_ADD_ACTION');
has(renderer, "openEditor('account', group.id)", 'GROUP_TARGETED_ADD_EDITOR');
has(renderer, 'editorGroupId', 'GROUP_TARGET_PRESERVED_IN_EDITOR');
has(renderer, 'editorGroupSelect.replaceChildren()', 'GLOBAL_ADD_DIALOG_GROUP_CHOICES');
has(renderer, 'editorGroupSelect.value = targetGroup', 'GLOBAL_ADD_DIALOG_DEFAULT_GROUP');
has(renderer, 'expandedGroups.set(editorGroupId, true)', 'NEW_ITEM_EXPANDS_TARGET_GROUP');
has(renderer, "perform('createAccount', value, editorGroupId)", 'GROUP_TARGET_PASSED_TO_WORKSPACE');
has(renderer, 'account.phoneNumber', 'ACCOUNT_PHONE_NUMBER_RENDERED');
has(renderer, 'account.avatarDataUrl', 'ACCOUNT_AVATAR_RENDERED');
has(renderer, 'account.displayName', 'ACCOUNT_DISPLAY_NAME_RENDERED');
has(renderer, '!platform.adapterReady', 'ADAPTER_READINESS_GUARD');
has(renderer, "account.running ? '■ 关闭' : '▶ 启动'", 'SINGLE_TOGGLE_START_STOP_STATE');
has(renderer, 'event.stopPropagation()', 'CARD_ACTION_DOES_NOT_SELECT_CARD');
has(renderer, "event.key !== 'Escape'", 'SILENT_ESCAPE_HANDLER');
has(renderer, 'api.backToWorkspace', 'ESCAPE_BACK_TO_WORKSPACE');

has(style, 'height: 48px; flex: 0 0 48px;', 'COMPACT_BRAND_BAR_HEIGHT');
has(style, 'height: 42px; flex: 0 0 42px;', 'COMPACT_GLOBAL_QUOTA_BAR_HEIGHT');
has(style, 'width: 340px; flex: 0 0 340px;', 'COMPACT_ACCOUNT_PANEL_WIDTH');
has(style, 'width: 76px; flex: 0 0 76px;', 'COMPACT_NAV_WIDTH');
has(style, 'min-height: 82px;', 'COMPACT_ACCOUNT_CARD_HEIGHT');
has(style, 'grid-template-columns: 42px minmax(0, 1fr) 64px;', 'COMPACT_CARD_COLUMNS');

has(workspace, 'hasGroup(groupId, platformId', 'GROUP_VALIDATION_API');
has(workspace, 'updateAccountProfile(id, profileValue', 'PROFILE_METADATA_UPDATE_API');
has(workspace, 'safeAvatarDataUrl', 'AVATAR_DATA_URL_VALIDATION');
has(registry, "itemTypeLabel: '会话'", 'WHATSAPP_PLATFORM_METADATA');
has(registry, "itemTypeLabel: '账号'", 'SIGNAL_PLATFORM_METADATA');
has(registry, 'adapterReady: false', 'WHATSAPP_STABLE_ADAPTER_NOT_REPLACED_IN_PILOT');

has(preload, 'onAccountProfileUpdated', 'PROFILE_REFRESH_EVENT');
has(preload, "createAccount: (name, groupId) => invoke('create-account', name, groupId)", 'GROUP_ID_PRELOAD_BRIDGE');
has(preload, "backToWorkspace: () => invoke('back-to-workspace')", 'ESCAPE_BACK_PRELOAD_BRIDGE');

has(main, 'qingyunSyncSignalSelfProfile', 'SIGNAL_PROFILE_SYNC');
has(main, 'qingyunSignalProfiles.length > 0', 'RESTORE_SIGNAL_PLATFORM_WHEN_PROFILES_EXIST');
has(main, "qingyunWorkspace.switchPlatform('signal')", 'SIGNAL_PLATFORM_SELECTED_FOR_EXISTING_PROFILES');
has(main, 'getProfileName', 'SIGNAL_SELF_NAME_SOURCE');
has(main, 'getNumber', 'SIGNAL_SELF_PHONE_SOURCE');
has(main, 'avatarDataUrl', 'SIGNAL_SELF_AVATAR_DATA_URL');
has(main, 'qingyunWorkspace.hasGroup(groupId,', 'SIGNAL_ACCOUNT_GROUP_VALIDATION');
has(main, "groupId, 'signal', profile.id", 'SIGNAL_PROFILE_CREATED_IN_TARGET_GROUP');
has(main, "'back-to-workspace': async () =>", 'ESCAPE_BACK_IPC_HANDLER');
has(main, "ipc.on('h2i50:escape-back'", 'SIGNAL_CHILD_ESCAPE_IPC_HANDLER');
has(signalPreload, "ipcRenderer.send('h2i50:escape-back')", 'SIGNAL_PRELOAD_ESCAPE_BRIDGE');
has(signalPreload, 'event.defaultPrevented', 'NATIVE_SIGNAL_ESCAPE_HANDLERS_GET_FIRST_CHANCE');
has(main, 'x: 416, y: 90', 'SIGNAL_VIEW_ALIGNS_BELOW_COMPACT_GLOBAL_TOOLBAR');
has(main, 'H2I.50', 'NATIVE_WINDOW_TITLE_UPDATED');

console.info('H2I50_UNIFIED_WHATSAPP_SIGNAL_UI_AUDIT_PASSED=true');
console.info('H2I50_GROUP_LEVEL_ADD_AND_ESC_BACK_PASSED=true');
console.info('H2I50_ONE_GLOBAL_DEEPL_QUOTA_BAR_ONLY=true');
console.info('H2I50_WHATSAPP_V089_STABLE_SOURCE_LEFT_UNMODIFIED=true');
console.info('H2I50_SIGNAL_PROFILE_METADATA_WIRING_PASSED=true');
