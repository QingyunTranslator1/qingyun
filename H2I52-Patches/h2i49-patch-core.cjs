'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert(root && path.isAbsolute(root), 'H2I49_ABSOLUTE_PINNED_SIGNAL_ROOT_REQUIRED');

function once(source, before, after, label) {
  const index = source.indexOf(before);
  assert(index >= 0 && source.indexOf(before, index + before.length) < 0,
    'H2I49_SOURCE_DRIFT_' + label);
  return source.slice(0, index) + after + source.slice(index + before.length);
}

function replaceBetween(source, startMarker, endMarker, replacement, label) {
  const start = source.indexOf(startMarker);
  assert(start >= 0, 'H2I49_SOURCE_DRIFT_START_' + label);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert(end > start, 'H2I49_SOURCE_DRIFT_END_' + label);
  return source.slice(0, start) + replacement + source.slice(end);
}

function edit(relative, transform) {
  const filename = path.join(root, relative);
  const original = fs.readFileSync(filename, 'utf8');
  const normalized = original.replace(/\r\n/g, '\n');
  const updated = transform(normalized);
  assert(updated !== normalized, 'H2I49_NO_CHANGE_' + relative);
  fs.writeFileSync(filename, original.includes('\r\n') ? updated.replace(/\n/g, '\r\n') : updated);
}

edit('ts/sql/main.main.ts', source => {
  let updated = once(
    source,
    '  constructor() {\n    const exitPromises = new Array<Promise<void>>();',
    '  constructor(workerCount = WORKER_COUNT) {\n' +
      "    strictAssert(Number.isSafeInteger(workerCount) && workerCount >= 1 && workerCount <= WORKER_COUNT, 'Invalid SQL worker count');\n" +
      '    const exitPromises = new Array<Promise<void>>();',
    'SQL_WORKER_COUNT_CONSTRUCTOR'
  );
  updated = once(
    updated,
    '    for (let i = 0; i < WORKER_COUNT; i += 1) {',
    '    for (let i = 0; i < workerCount; i += 1) {',
    'SQL_WORKER_COUNT_LOOP'
  );
  return updated;
});

edit('app/sql_channel.main.ts', source => {
  let updated = once(
    source,
    'let initialized = false;',
    'let initialized = false;\n' +
      'type SqlChannelTarget = NonNullable<typeof sql>;\n' +
      'type SqlChannelOptions = Readonly<{\n' +
      '  resolveSqlForSender?: (senderId: number) => SqlChannelTarget;\n' +
      '  shouldEraseGlobalConfigForSender?: (senderId: number) => boolean;\n' +
      '}>;\n' +
      "let resolveSqlForSender: SqlChannelOptions['resolveSqlForSender'];\n" +
      "let shouldEraseGlobalConfigForSender: SqlChannelOptions['shouldEraseGlobalConfigForSender'];\n" +
      'function getSqlForSender(senderId: number): SqlChannelTarget {\n' +
      '  const target = resolveSqlForSender ? resolveSqlForSender(senderId) : sql;\n' +
      "  if (!target) { throw new Error('SQL_CHANNEL_NOT_YET_INITIALIZED'); }\n" +
      '  return target;\n' +
      '}',
    'SQL_SENDER_ROUTER_STATE'
  );
  updated = once(
    updated,
    'export function initialize(mainSQL: typeof sql): void {',
    'export function initialize(mainSQL: typeof sql, options: SqlChannelOptions = {}): void {',
    'SQL_SENDER_ROUTER_INITIALIZE_SIGNATURE'
  );
  updated = once(
    updated,
    '  sql = mainSQL;',
    '  sql = mainSQL;\n' +
      '  resolveSqlForSender = options.resolveSqlForSender;\n' +
      '  shouldEraseGlobalConfigForSender = options.shouldEraseGlobalConfigForSender;',
    'SQL_SENDER_ROUTER_INITIALIZE_OPTIONS'
  );
  updated = once(
    updated,
    '    wrapResult(function ipcSqlReadHandler(_event, callName, serialized) {\n' +
      '      if (!sql) {\n' +
      '        throw new Error(\x60\x24{SQL_READ_KEY}: Not yet initialized!\x60);\n' +
      '      }\n' +
      '      return sql.sqlRead(callName, ...serialized);\n' +
      '    })',
    '    wrapResult(function ipcSqlReadHandler(event, callName, serialized) {\n' +
      '      return getSqlForSender(event.sender.id).sqlRead(callName, ...serialized);\n' +
      '    })',
    'SQL_READ_SENDER_ROUTE'
  );
  updated = once(
    updated,
    '    wrapResult(function ipcSqlWriteHandler(_event, callName, serialized) {\n' +
      '      if (!sql) {\n' +
      '        throw new Error(\x60\x24{SQL_WRITE_KEY}: Not yet initialized!\x60);\n' +
      '      }\n' +
      '      return sql.sqlWrite(callName, ...serialized);\n' +
      '    })',
    '    wrapResult(function ipcSqlWriteHandler(event, callName, serialized) {\n' +
      '      return getSqlForSender(event.sender.id).sqlWrite(callName, ...serialized);\n' +
      '    })',
    'SQL_WRITE_SENDER_ROUTE'
  );
  updated = once(
    updated,
    '  ipcMain.handle(SQL_REMOVE_DB_KEY, () => {\n' +
      '    if (!sql) {\n' +
      '      throw new Error(\x60\x24{SQL_REMOVE_DB_KEY}: Not yet initialized!\x60);\n' +
      '    }\n' +
      '    return sql.removeDB();\n' +
      '  });',
    '  ipcMain.handle(SQL_REMOVE_DB_KEY, event => {\n' +
      '    return getSqlForSender(event.sender.id).removeDB();\n' +
      '  });',
    'SQL_REMOVE_DB_SENDER_ROUTE'
  );
  updated = once(
    updated,
    '  ipcMain.handle(ERASE_SQL_KEY, () => {\n' +
      '    removeUserConfig();\n' +
      '    removeEphemeralConfig();\n' +
      '  });',
    '  ipcMain.handle(ERASE_SQL_KEY, event => {\n' +
      '    const shouldEraseGlobalConfig = shouldEraseGlobalConfigForSender\n' +
      '      ? shouldEraseGlobalConfigForSender(event.sender.id)\n' +
      '      : true;\n' +
      '    if (shouldEraseGlobalConfig) {\n' +
      '      removeUserConfig();\n' +
      '      removeEphemeralConfig();\n' +
      '    }\n' +
      '  });',
    'SQL_ERASE_CONFIG_SENDER_ROUTE'
  );
  updated = once(
    updated,
    '  ipcMain.handle(PAUSE_WRITE_ACCESS, () => {\n' +
      '    if (!sql) {\n' +
      '      throw new Error(\x60\x24{PAUSE_WRITE_ACCESS}: Not yet initialized!\x60);\n' +
      '    }\n' +
      '    return sql.pauseWriteAccess();\n' +
      '  });',
    '  ipcMain.handle(PAUSE_WRITE_ACCESS, event => {\n' +
      '    return getSqlForSender(event.sender.id).pauseWriteAccess();\n' +
      '  });',
    'SQL_PAUSE_SENDER_ROUTE'
  );
  updated = once(
    updated,
    '  ipcMain.handle(RESUME_WRITE_ACCESS, () => {\n' +
      '    if (!sql) {\n' +
      '      throw new Error(\x60\x24{PAUSE_WRITE_ACCESS}: Not yet initialized!\x60);\n' +
      '    }\n' +
      '    return sql.resumeWriteAccess();\n' +
      '  });',
    '  ipcMain.handle(RESUME_WRITE_ACCESS, event => {\n' +
      '    return getSqlForSender(event.sender.id).resumeWriteAccess();\n' +
      '  });',
    'SQL_RESUME_SENDER_ROUTE'
  );
  return updated;
});

edit('app/attachment_channel.main.ts', source => {
  let updated = once(
    source,
    "import { ipcMain, protocol } from 'electron';",
    "import { ipcMain, protocol } from 'electron';\nimport type { Session } from 'electron';",
    'ATTACHMENT_SESSION_TYPE_IMPORT'
  );

  const contextState = [
    'type AttachmentContextType = Readonly<{',
    '  configDir: string;',
    '  sql: MainSQL;',
    '  attachmentsDir: string;',
    '  stickersDir: string;',
    '  tempDir: string;',
    '  draftDir: string;',
    '  downloadsDir: string;',
    '  avatarDataDir: string;',
    '  badgesDir: string;',
    '  megaphonesDir: string;',
    '}>;',
    'let defaultAttachmentContext: AttachmentContextType | undefined;',
    'const attachmentContextsByWebContentsId = new Map<number, AttachmentContextType>();',
    'const attachmentContextsByAccountId = new Map<string, AttachmentContextType>();',
    'const attachmentSessionHandlers = new WeakMap<Session, string>();',
    'function createAttachmentContext(configDir: string, sql: MainSQL): AttachmentContextType {',
    '  return Object.freeze({',
    '    configDir,',
    '    sql,',
    '    attachmentsDir: getAttachmentsPath(configDir),',
    '    stickersDir: getStickersPath(configDir),',
    '    tempDir: getTempPath(configDir),',
    '    draftDir: getDraftPath(configDir),',
    '    downloadsDir: getDownloadsPath(configDir),',
    '    avatarDataDir: getAvatarsPath(configDir),',
    '    badgesDir: getBadgesPath(configDir),',
    '    megaphonesDir: getMegaphonesPath(configDir),',
    '  });',
    '}',
    'function getAttachmentContextForSender(senderId: number): AttachmentContextType {',
    '  const context = attachmentContextsByWebContentsId.get(senderId);',
    "  strictAssert(context != null, 'H2I49_ATTACHMENT_UNREGISTERED_SENDER');",
    '  return context;',
    '}',
    ''
  ].join('\n');

  updated = replaceBetween(
    updated,
    'let attachmentsDir: string | undefined;',
    'export function initialize({',
    contextState,
    'ATTACHMENT_CONTEXT_STATE'
  );

  const initializeBlock = [
    'export function registerAccountContext({',
    '  accountId,',
    '  webContentsId,',
    '  session: accountSession,',
    '  configDir,',
    '  sql,',
    '  installProtocol = false,',
    '}: {',
    '  accountId: string;',
    '  webContentsId: number;',
    '  session: Session;',
    '  configDir: string;',
    '  sql: MainSQL;',
    '  installProtocol?: boolean;',
    '}): void {',
    "  strictAssert(initialized, 'H2I49_ATTACHMENT_CHANNEL_NOT_INITIALIZED');",
    "  strictAssert(Number.isSafeInteger(webContentsId) && webContentsId > 0, 'H2I49_ATTACHMENT_INVALID_WEB_CONTENTS_ID');",
    "  strictAssert(accountId.trim().length > 0, 'H2I49_ATTACHMENT_INVALID_ACCOUNT_ID');",
    '  const existing = attachmentContextsByAccountId.get(accountId);',
    "  if (existing) { strictAssert(existing.configDir === configDir && existing.sql === sql, 'H2I49_ATTACHMENT_ACCOUNT_CONTEXT_MISMATCH'); }",
    '  const context = existing || createAttachmentContext(configDir, sql);',
    '  attachmentContextsByAccountId.set(accountId, context);',
    '  attachmentContextsByWebContentsId.set(webContentsId, context);',
    '  if (installProtocol) {',
    '    const registeredAccountId = attachmentSessionHandlers.get(accountSession);',
    "    strictAssert(registeredAccountId === undefined || registeredAccountId === accountId, 'H2I49_ATTACHMENT_SESSION_ACCOUNT_MISMATCH');",
    '    if (registeredAccountId === undefined) {',
    "      accountSession.protocol.handle('attachment', request => {",
    '        const activeContext = attachmentContextsByAccountId.get(accountId);',
    "        if (!activeContext) { return new Response('Account attachment context unavailable', { status: 404 }); }",
    '        return handleAttachmentRequest(request, activeContext);',
    '      });',
    '      attachmentSessionHandlers.set(accountSession, accountId);',
    '    }',
    '  }',
    '}',
    '',
    'export function unregisterAccountContext(accountId: string, webContentsId: number): void {',
    '  const context = attachmentContextsByWebContentsId.get(webContentsId);',
    '  if (!context) { return; }',
    "  strictAssert(attachmentContextsByAccountId.get(accountId) === context, 'H2I49_ATTACHMENT_ACCOUNT_CONTEXT_MISMATCH');",
    '  attachmentContextsByWebContentsId.delete(webContentsId);',
    '  const stillBound = Array.from(attachmentContextsByWebContentsId.values()).some(value => value === context);',
    '  if (!stillBound) { attachmentContextsByAccountId.delete(accountId); }',
    '}',
    '',
    'export function initialize({',
    '  configDir,',
    '  sql,',
    '}: {',
    '  configDir: string;',
    '  sql: MainSQL;',
    '}): void {',
    '  if (initialized) {',
    "    throw new Error('initialize: Already initialized!');",
    '  }',
    '  initialized = true;',
    '  defaultAttachmentContext = createAttachmentContext(configDir, sql);',
    '',
    '  ipcMain.handle(ERASE_TEMP_KEY, event => {',
    '    rmSync(getAttachmentContextForSender(event.sender.id).tempDir);',
    '  });',
    '  ipcMain.handle(ERASE_ATTACHMENTS_KEY, event => {',
    '    rmSync(getAttachmentContextForSender(event.sender.id).attachmentsDir, { recursive: true, force: true });',
    '  });',
    '  ipcMain.handle(ERASE_STICKERS_KEY, event => {',
    '    rmSync(getAttachmentContextForSender(event.sender.id).stickersDir, { recursive: true, force: true });',
    '  });',
    '  ipcMain.handle(ERASE_DRAFTS_KEY, event => {',
    '    rmSync(getAttachmentContextForSender(event.sender.id).draftDir, { recursive: true, force: true });',
    '  });',
    '  ipcMain.handle(ERASE_DOWNLOADS_KEY, event => {',
    '    rmSync(getAttachmentContextForSender(event.sender.id).downloadsDir, { recursive: true, force: true });',
    '  });',
    '',
    '  ipcMain.handle(CLEANUP_ORPHANED_ATTACHMENTS_KEY, async (event, { _block }) => {',
    '    const context = getAttachmentContextForSender(event.sender.id);',
    '    const start = Date.now();',
    '    await cleanupOrphanedAttachments({ sql: context.sql, userDataPath: context.configDir, _block });',
    "    log.info('cleanupOrphanedAttachments: took ' + (Date.now() - start) + 'ms');",
    '  });',
    '',
    '  ipcMain.handle(CLEANUP_DOWNLOADS_KEY, async event => {',
    '    const context = getAttachmentContextForSender(event.sender.id);',
    '    const start = Date.now();',
    '    await deleteStaleDownloads(context.configDir);',
    "    log.info('cleanupDownloads: took ' + (Date.now() - start) + 'ms');",
    '  });',
    '',
    "  ipcMain.handle('copyAttachment', async (event: Electron.IpcMainInvokeEvent, { path, from, to }: {",
    '    path: string;',
    "    from: 'attachment' | 'draft';",
    "    to: 'temporary' | 'attachment';",
    '  }) => {',
    '    const context = getAttachmentContextForSender(event.sender.id);',
    '    const { attachmentsDir, draftDir, tempDir } = context;',
    '    let sourceDir: string;',
    '    let targetDir: string;',
    "    if (from === 'attachment') {",
    "      strictAssert(to === 'temporary', 'Unsupported target: ' + to + ' for source: ' + from);",
    '      sourceDir = attachmentsDir;',
    '      targetDir = tempDir;',
    "    } else if (from === 'draft') {",
    "      strictAssert(to === 'attachment', 'Unsupported target: ' + to + ' for source: ' + from);",
    '      sourceDir = draftDir;',
    '      targetDir = attachmentsDir;',
    '    } else {',
    '      throw missingCaseError(from);',
    '    }',
    '    const sourcePath = join(sourceDir, path);',
    "    if (!isPathInside(sourcePath, sourceDir)) { throw new Error(\"'sourcePath' must be relative to the user config directory\"); }",
    '    const name = createName();',
    '    const relativePath = getRelativePath(name);',
    '    const absolutePath = join(targetDir, relativePath);',
    '    const normalized = normalize(absolutePath);',
    "    if (!isPathInside(normalized, targetDir)) { throw new Error('Invalid relative path'); }",
    '    await mkdir(dirname(normalized), { recursive: true });',
    '    await clonefile(sourcePath, normalized);',
    '    return relativePath;',
    '  });',
    '',
    "  protocol.handle('attachment', request => {",
    "    strictAssert(defaultAttachmentContext != null, 'not initialized');",
    '    return handleAttachmentRequest(request, defaultAttachmentContext);',
    '  });',
    '}',
    ''
  ].join('\n');

  updated = replaceBetween(
    updated,
    'export function initialize({',
    'export async function handleAttachmentRequest(req: Request): Promise<Response> {',
    initializeBlock,
    'ATTACHMENT_MULTI_ACCOUNT_INITIALIZE'
  );

  updated = once(
    updated,
    'export async function handleAttachmentRequest(req: Request): Promise<Response> {\n  const url = new URL(req.url);',
    'export async function handleAttachmentRequest(\n' +
      '  req: Request,\n' +
      '  attachmentContext?: AttachmentContextType\n' +
      '): Promise<Response> {\n' +
      '  const activeContext = attachmentContext ?? defaultAttachmentContext;\n' +
      "  strictAssert(activeContext != null, 'not initialized');\n" +
      '  const {\n' +
      '    attachmentsDir,\n' +
      '    tempDir,\n' +
      '    downloadsDir,\n' +
      '    draftDir,\n' +
      '    stickersDir,\n' +
      '    avatarDataDir,\n' +
      '    badgesDir,\n' +
      '    megaphonesDir,\n' +
      '  } = activeContext;\n' +
      '  const url = new URL(req.url);',
    'ATTACHMENT_REQUEST_CONTEXT'
  );
  return updated;
});

edit('ts/main/settingsChannel.main.ts', source => {
  let updated = once(
    source,
    "import type { BrowserWindow, WebContents } from 'electron';",
    "import type { BrowserWindow, WebContents, Session } from 'electron';",
    'SETTINGS_SESSION_TYPE_IMPORT'
  );
  updated = once(
    updated,
    '  #mainWindow?: BrowserWindow;\n  #rendererWebContents?: WebContents;',
    '  #mainWindow?: BrowserWindow;\n' +
      '  #rendererWebContents = new Set<WebContents>();\n' +
      '  #activeRendererWebContents?: WebContents;\n' +
      '  #sessions = new Set<Session>();',
    'SETTINGS_MULTI_RENDERER_STATE'
  );
  updated = once(
    updated,
    '  public setRendererWebContents(contents: WebContents | undefined): void {\n' +
      '    this.#rendererWebContents = contents;\n' +
      '  }',
    '  public setRendererWebContents(contents: WebContents | undefined): void {\n' +
      '    this.#activeRendererWebContents = contents;\n' +
      '    if (contents) { this.#rendererWebContents.add(contents); }\n' +
      '  }\n\n' +
      '  public registerRendererWebContents(contents: WebContents): void {\n' +
      '    this.#rendererWebContents.add(contents);\n' +
      '  }\n\n' +
      '  public unregisterRendererWebContents(contents: WebContents): void {\n' +
      '    this.#rendererWebContents.delete(contents);\n' +
      '    if (this.#activeRendererWebContents === contents) {\n' +
      '      this.#activeRendererWebContents = undefined;\n' +
      '    }\n' +
      '  }\n\n' +
      '  public registerSession(accountSession: Session): void {\n' +
      '    this.#sessions.add(accountSession);\n' +
      '    this.#installPermissionsForAllSessions();\n' +
      '  }\n\n' +
      '  #installPermissionsForAllSessions(): void {\n' +
      '    for (const accountSession of this.#sessions) {\n' +
      '      installPermissionsHandler({ session: accountSession, userConfig });\n' +
      '    }\n' +
      '  }',
    'SETTINGS_MULTI_RENDERER_METHODS'
  );
  updated = once(
    updated,
    '    installPermissionsHandler({ session: session.defaultSession, userConfig });',
    '    this.#sessions.add(session.defaultSession);\n    this.#installPermissionsForAllSessions();',
    'SETTINGS_DEFAULT_SESSION_TRACKED'
  );
  const reinstallPermissionsBlock = '      installPermissionsHandler({\n' +
    '        session: session.defaultSession,\n' +
    '        userConfig,\n' +
    '      });';
  const reinstallPermissionsCount = updated.split(reinstallPermissionsBlock).length - 1;
  assert(reinstallPermissionsCount === 2, 'H2I49_SOURCE_DRIFT_SETTINGS_PERMISSION_REINSTALL_COUNT');
  updated = updated.split(reinstallPermissionsBlock).join('      this.#installPermissionsForAllSessions();');

  updated = once(
    updated,
    "    this.#rendererWebContents?.send('open-settings-tab');",
    "    this.#activeRendererWebContents?.send('open-settings-tab');",
    'SETTINGS_ACTIVE_RENDERER_OPEN'
  );
  updated = once(
    updated,
    '      const mainWindow = this.#mainWindow;\n' +
      '      if (!mainWindow || !this.#rendererWebContents || this.#rendererWebContents.isDestroyed()) {\n' +
      '        return;\n' +
      '      }\n\n' +
      '      this.#rendererWebContents.send(\x60settings:update:\x24{name}\x60, value);',
    '      const mainWindow = this.#mainWindow;\n' +
      '      if (!mainWindow || !mainWindow.webContents) {\n' +
      '        return;\n' +
      '      }\n' +
      '      for (const renderer of this.#rendererWebContents) {\n' +
      '        if (renderer.isDestroyed()) {\n' +
      '          this.#rendererWebContents.delete(renderer);\n' +
      '          if (this.#activeRendererWebContents === renderer) {\n' +
      '            this.#activeRendererWebContents = undefined;\n' +
      '          }\n' +
      '          continue;\n' +
      '        }\n' +
      '        renderer.send(\x60settings:update:\x24{name}\x60, value);\n' +
      '      }',
    'SETTINGS_MULTI_RENDERER_BROADCAST'
  );
  return updated;
});

console.info('H2I49_SQL_WORKER_POOL_IS_PER_ACCOUNT_CONFIGURABLE=true');
console.info('H2I49_SQL_CHANNELS_ROUTE_BY_SENDER_WEB_CONTENTS=true');
console.info('H2I49_ATTACHMENT_CHANNELS_USE_ACCOUNT_CONTEXTS=true');
console.info('H2I49_SETTINGS_CHANNEL_SUPPORTS_MULTIPLE_SIGNAL_RENDERERS=true');
