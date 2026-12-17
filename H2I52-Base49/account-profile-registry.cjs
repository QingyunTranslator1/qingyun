'use strict';

const fsDefault = require('node:fs');
const pathDefault = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const SQL_KEY_PATTERN = /^[0-9a-f]{64}$/iu;
const MAX_LABEL_LENGTH = 64;

function fail(code) {
  throw new Error(code);
}

function isInside(parent, candidate, path) {
  const relative = path.relative(parent, candidate);
  return relative === '' ||
    (relative !== '..' &&
      !relative.startsWith('..' + path.sep) &&
      !path.isAbsolute(relative));
}

function createAccountProfileRegistry(options) {
  if (!options || typeof options !== 'object') {
    fail('H2I49_PROFILE_REGISTRY_OPTIONS_REQUIRED');
  }

  const fs = options.fs || fsDefault;
  const path = options.path || pathDefault;
  const safeStorage = options.safeStorage;
  const makeUuid = options.randomUUID || randomUUID;
  const makeRandomBytes = options.randomBytes || randomBytes;
  const rootDirInput = options.rootDir;
  const legacyProfilePathInput = options.legacyProfilePath;
  if (
    typeof rootDirInput !== 'string' ||
    typeof legacyProfilePathInput !== 'string' ||
    !path.isAbsolute(rootDirInput) ||
    !path.isAbsolute(legacyProfilePathInput)
  ) {
    fail('H2I49_ABSOLUTE_PROFILE_PATHS_REQUIRED');
  }
  const rootDir = path.resolve(rootDirInput);
  const legacyProfilePath = path.resolve(legacyProfilePathInput);
  if (!isInside(rootDir, legacyProfilePath, path)) {
    fail('H2I49_LEGACY_PROFILE_OUTSIDE_ROOT');
  }

  const accountsDir = path.join(rootDir, 'accounts');
  const registryPath = path.join(rootDir, 'signal-accounts.json');
  const legacyOwnerPath = path.join(
    legacyProfilePath,
    'qingyun-signal-profile-owner.json'
  );

  let loaded = false;
  let accounts = [];
  let archives = [];

  function validateId(id) {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) {
      fail('H2I49_INVALID_ACCOUNT_ID');
    }
    return id.toLowerCase();
  }

  function normalizeLabel(label) {
    if (typeof label !== 'string') {
      fail('H2I49_INVALID_ACCOUNT_LABEL');
    }
    const value = label.trim();
    if (
      value.length === 0 ||
      value.length > MAX_LABEL_LENGTH ||
      /[\u0000-\u001f\u007f]/u.test(value)
    ) {
      fail('H2I49_INVALID_ACCOUNT_LABEL');
    }
    return value;
  }

  function readJson(filename) {
    try {
      return JSON.parse(fs.readFileSync(filename, 'utf8'));
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return undefined;
      }
      fail('H2I49_PROFILE_METADATA_INVALID');
    }
  }

  function writeJsonAtomic(filename, value) {
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    const temporaryPath = filename + '.tmp';
    try {
      fs.rmSync(temporaryPath, { force: true });
      fs.writeFileSync(
        temporaryPath,
        JSON.stringify(value, null, 2) + '\n',
        { encoding: 'utf8', mode: 0o600, flag: 'wx' }
      );
      fs.renameSync(temporaryPath, filename);
    } catch (error) {
      fs.rmSync(temporaryPath, { force: true });
      throw error;
    }
  }

  function makeDescriptor(record) {
    const id = validateId(record.id);
    const label = normalizeLabel(record.label);
    if (record.kind === 'legacy') {
      return Object.freeze({
        id,
        label,
        kind: 'legacy',
        profilePath: legacyProfilePath,
        partition: 'default',
      });
    }
    if (record.kind === 'isolated') {
      const profilePath = path.resolve(accountsDir, id);
      if (!isInside(accountsDir, profilePath, path)) {
        fail('H2I49_ACCOUNT_PROFILE_PATH_INVALID');
      }
      return Object.freeze({
        id,
        label,
        kind: 'isolated',
        profilePath,
        partition: 'persist:qingyun-signal-' + id,
      });
    }
    fail('H2I49_ACCOUNT_PROFILE_KIND_INVALID');
  }

  function readLegacyOwner() {
    const saved = readJson(legacyOwnerPath);
    if (saved === undefined) {
      return undefined;
    }
    if (
      saved.version !== 1 ||
      typeof saved.accountId !== 'string' ||
      !UUID_PATTERN.test(saved.accountId)
    ) {
      fail('H2I49_LEGACY_PROFILE_OWNER_INVALID');
    }
    return makeDescriptor({
      id: saved.accountId,
      label:
        typeof saved.label === 'string' && saved.label.trim()
          ? saved.label
          : 'Signal 账号',
      kind: 'legacy',
    });
  }

  function load() {
    if (loaded) {
      return;
    }

    const saved = readJson(registryPath);
    const legacyOwner = readLegacyOwner();

    if (saved === undefined) {
      accounts = legacyOwner ? [legacyOwner] : [];
      loaded = true;
      return;
    }

    if (!(saved.version === 1 || (saved.version === 2 && Array.isArray(saved.archives))) ||
        !Array.isArray(saved.accounts)) {
      fail('H2I49_ACCOUNT_REGISTRY_FORMAT_INVALID');
    }

    const ids = new Set();
    let legacyCount = 0;
    accounts = saved.accounts.map(record => {
      const descriptor = makeDescriptor(record);
      if (ids.has(descriptor.id)) {
        fail('H2I49_DUPLICATE_ACCOUNT_ID');
      }
      ids.add(descriptor.id);
      if (descriptor.kind === 'legacy') {
        legacyCount += 1;
        if (!legacyOwner || legacyOwner.id !== descriptor.id) {
          fail('H2I49_LEGACY_PROFILE_OWNER_MISMATCH');
        }
      } else {
        if (!fs.existsSync(descriptor.profilePath)) {
          fail('H2I49_ACCOUNT_PROFILE_DIRECTORY_MISSING');
        }
        const accountConfigPath = path.join(
          descriptor.profilePath,
          'qingyun-account.json'
        );
        if (!fs.existsSync(accountConfigPath)) {
          fail('H2I49_ACCOUNT_KEY_FILE_MISSING');
        }
      }
      return descriptor;
    });

    if (saved.version === 2) {
      archives = saved.archives.map(row => {
        const {id, kind, label} = makeDescriptor(row);
        if (ids.has(id) || !Number.isSafeInteger(row.time)) fail('QY53_ARCHIVE_INVALID');
        ids.add(id);
        if (kind === 'legacy') {
          legacyCount++;
          if (legacyOwner?.id !== id) fail('H2I49_LEGACY_PROFILE_OWNER_MISMATCH');
        }
        return {id, kind, label, time: row.time,
          groupId: row.groupId === 'default' ? 'default' : validateId(row.groupId),
          successor: row.successor === null ? null : validateId(row.successor)};
      });
      const targets = new Set([...accounts, ...archives.filter(a => !a.successor)].map(a => a.id));
      for (const a of archives) if (a.successor && !targets.has(a.successor)) fail('QY53_ARCHIVE_INVALID');
    }
    if (legacyCount > 1) {
      fail('H2I49_MULTIPLE_LEGACY_PROFILES');
    }
    if (legacyOwner && legacyCount !== 1) {
      fail('H2I49_LEGACY_REGISTRY_ENTRY_MISSING');
    }
    loaded = true;
  }

  function persist(nextAccounts, history = archives) {
    const records = nextAccounts.map(account => ({
      id: account.id,
      label: account.label,
      kind: account.kind,
    }));
    writeJsonAtomic(registryPath, history.length ?
      {version: 2, accounts: records, archives: history} : {version: 1, accounts: records});
    archives = history;
  }

  function assertSafeStorage() {
    if (
      !safeStorage ||
      typeof safeStorage.isEncryptionAvailable !== 'function' ||
      !safeStorage.isEncryptionAvailable() ||
      typeof safeStorage.encryptString !== 'function' ||
      typeof safeStorage.decryptString !== 'function'
    ) {
      fail('H2I49_SAFE_STORAGE_UNAVAILABLE');
    }
  }

  function list() {
    load();
    return accounts.map(account => makeDescriptor(account));
  }

  function getAccount(accountId) {
    load();
    const id = validateId(accountId);
    const account = accounts.find(item => item.id === id);
    if (!account) {
      fail('H2I49_UNKNOWN_ACCOUNT');
    }
    return makeDescriptor(account);
  }

  function provision(label, commit) {
    load();
    const normalizedLabel = normalizeLabel(label);
    const id = validateId(makeUuid());
    if (archives.some(a => a.id === id) || accounts.some(account => account.id === id)) {
      fail('H2I49_DUPLICATE_ACCOUNT_ID');
    }

    if (accounts.length === 0 && !archives.length) {
      fs.mkdirSync(legacyProfilePath, { recursive: true, mode: 0o700 });
      const legacyOwner = readLegacyOwner();
      if (legacyOwner) {
        fail('H2I49_LEGACY_PROFILE_ALREADY_OWNED');
      }
      const descriptor = makeDescriptor({
        id,
        label: normalizedLabel,
        kind: 'legacy',
      });
      writeJsonAtomic(legacyOwnerPath, {
        version: 1,
        accountId: id,
        label: normalizedLabel,
      });
      const nextAccounts = [descriptor];
      persist(nextAccounts);
      accounts = nextAccounts;
      return makeDescriptor(descriptor);
    }

    assertSafeStorage();
    const descriptor = makeDescriptor({
      id,
      label: normalizedLabel,
      kind: 'isolated',
    });
    if (fs.existsSync(descriptor.profilePath)) {
      fail('H2I49_ACCOUNT_PROFILE_ALREADY_EXISTS');
    }

    fs.mkdirSync(descriptor.profilePath, {
      recursive: true,
      mode: 0o700,
    });

    try {
      const sqlKey = makeRandomBytes(32).toString('hex');
      if (!SQL_KEY_PATTERN.test(sqlKey)) {
        fail('H2I49_SQL_KEY_GENERATION_INVALID');
      }
      const encryptedSqlKey = Buffer.from(
        safeStorage.encryptString(sqlKey)
      ).toString('hex');
      if (!encryptedSqlKey) {
        fail('H2I49_SQL_KEY_ENCRYPTION_FAILED');
      }

      writeJsonAtomic(
        path.join(descriptor.profilePath, 'qingyun-account.json'),
        {
          version: 1,
          accountId: id,
          encryptedSqlKey,
        }
      );

      if (commit) fs.writeFileSync(path.join(descriptor.profilePath,'qy-new'),'',{flag:'wx'});
      if (commit) return commit(descriptor);
      const nextAccounts = accounts.concat(descriptor);
      persist(nextAccounts);
      accounts = nextAccounts;
      return makeDescriptor(descriptor);
    } catch (error) {
      fs.rmSync(descriptor.profilePath, { recursive: true, force: true });
      throw error;
    }
  }

  function createAccount(label) { return provision(label); }

  // Keep retired profiles in place. Never move live Electron userData or copy SQL keys.
  function history() {
    load();
    return archives.map(({id,label,groupId,time,successor}) => ({id,label,groupId,time,successor}));
  }

  function rotate(id, action, backupId, groupId, reserve) {
    load();
    const current = id ? getAccount(id) : null;
    const index = current ? accounts.findIndex(a => a.id === current.id) : accounts.length;
    function commit(next) {
      const rows = accounts.slice();
      rows.splice(index, current ? 1 : 0, ...(next ? [next] : []));
      const past = archives.filter(a => a.id !== next?.id).map(a =>
        current && next && a.successor === current.id ? {...a, successor: next.id} : a);
      if (current) past.push({id:current.id, label:current.label, kind:current.kind,
        groupId, time:Date.now(), successor:next?.id ?? null});
      if (next) reserve(next.id,groupId);
      persist(rows,past);
      accounts = rows;
      return next;
    }
    if (action === 'reset' && current) return provision(current.label,commit);
    if (action === 'delete' && current) return commit(null);
    if (action !== 'restore') fail('QY53_ARCHIVE_INVALID');
    const row = archives.find(a => a.id === backupId && a.successor === (current?.id ?? null));
    if (!row) fail('QY53_ARCHIVE_INVALID');
    const next = makeDescriptor({...row,label:current?.label ?? row.label});
    if (next.kind === 'isolated') readKey(next);
    else if (readLegacyOwner()?.id !== next.id) fail('QY53_ARCHIVE_INVALID');
    return commit(next);
  }

  function renameAccount(accountId, label) {
    load();
    const id = validateId(accountId);
    const normalizedLabel = normalizeLabel(label);
    const index = accounts.findIndex(account => account.id === id);
    if (index < 0) {
      fail('H2I49_UNKNOWN_ACCOUNT');
    }
    const nextAccounts = accounts.slice();
    nextAccounts[index] = makeDescriptor({
      id,
      label: normalizedLabel,
      kind: accounts[index].kind,
    });
    persist(nextAccounts);
    accounts = nextAccounts;
    return makeDescriptor(nextAccounts[index]);
  }

  function getSqlKey(accountId) {
    return readKey(getAccount(accountId));
  }

  function readKey(account) {
    if (account.kind === 'legacy') {
      fail('H2I49_LEGACY_SQL_KEY_MUST_USE_UPSTREAM_GETSQLKEY');
    }

    assertSafeStorage();
    const filename = path.join(
      account.profilePath,
      'qingyun-account.json'
    );
    const saved = readJson(filename);
    if (
      !saved ||
      saved.version !== 1 ||
      saved.accountId !== account.id ||
      typeof saved.encryptedSqlKey !== 'string' ||
      !/^[0-9a-f]+$/iu.test(saved.encryptedSqlKey) ||
      saved.encryptedSqlKey.length % 2 !== 0
    ) {
      fail('H2I49_ACCOUNT_KEY_FILE_INVALID');
    }

    let key;
    try {
      key = safeStorage.decryptString(
        Buffer.from(saved.encryptedSqlKey, 'hex')
      );
    } catch {
      fail('H2I49_ACCOUNT_SQL_KEY_DECRYPT_FAILED');
    }
    if (typeof key !== 'string' || !SQL_KEY_PATTERN.test(key)) {
      fail('H2I49_ACCOUNT_SQL_KEY_INVALID');
    }
    return key;
  }

  return Object.freeze({
    list,
    getAccount,
    createAccount,
    renameAccount, history, rotate,
    getSqlKey,
    get registryPath() {
      return registryPath;
    },
    get accountsDir() {
      return accountsDir;
    },
    get legacyProfilePath() {
      return legacyProfilePath;
    },
  });
}

module.exports = { createAccountProfileRegistry };
