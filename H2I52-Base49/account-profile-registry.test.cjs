'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAccountProfileRegistry } = require('./account-profile-registry.cjs');

function fixture(options = {}) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'h2i49-profile-'));
  const legacyProfilePath = path.join(rootDir, 'pilot-primary');
  const secret = Buffer.from('test-safe-storage-key');
  const safeStorage = {
    isEncryptionAvailable: () => options.encryptionAvailable !== false,
    encryptString(value) {
      return Buffer.from(value.split('').reverse().join('') + ':' + secret.toString('hex'));
    },
    decryptString(value) {
      const raw = value.toString();
      const suffix = ':' + secret.toString('hex');
      assert.ok(raw.endsWith(suffix));
      return raw.slice(0, -suffix.length).split('').reverse().join('');
    },
  };
  let uuid = 0;
  const registry = createAccountProfileRegistry({
    rootDir,
    legacyProfilePath,
    safeStorage,
    randomUUID: () => {
      uuid += 1;
      return '00000000-0000-4000-8000-' + String(uuid).padStart(12, '0');
    },
    ...options.registryOptions,
  });
  return { rootDir, legacyProfilePath, registry, safeStorage };
}

test('first Signal account owns the existing pilot path and default partition', () => {
  const { legacyProfilePath, registry } = fixture();
  const account = registry.createAccount('旧 Signal');
  assert.equal(account.kind, 'legacy');
  assert.equal(account.profilePath, legacyProfilePath);
  assert.equal(account.partition, 'default');
  assert.equal(registry.getAccount(account.id).id, account.id);
  assert.equal(registry.list().length, 1);
});

test('later accounts receive distinct directories, partitions, and encrypted SQL keys', () => {
  const { registry } = fixture();
  const first = registry.createAccount('账号 A');
  const second = registry.createAccount('账号 B');
  assert.equal(first.kind, 'legacy');
  assert.equal(second.kind, 'isolated');
  assert.notEqual(first.profilePath, second.profilePath);
  assert.notEqual(first.partition, second.partition);
  assert.match(second.partition, /^persist:qingyun-signal-/u);
  assert.match(registry.getSqlKey(second.id), /^[0-9a-f]{64}$/u);
  assert.equal(registry.list().length, 2);
});

test('account metadata reload preserves identities and labels', () => {
  const { rootDir, legacyProfilePath, safeStorage } = fixture();
  const firstRegistry = createAccountProfileRegistry({ rootDir, legacyProfilePath, safeStorage });
  const first = firstRegistry.createAccount('账号 A');
  const second = firstRegistry.createAccount('账号 B');
  const restarted = createAccountProfileRegistry({ rootDir, legacyProfilePath, safeStorage });
  assert.deepEqual(
    restarted.list().map(item => [item.id, item.label, item.kind]),
    [[first.id, '账号 A', 'legacy'], [second.id, '账号 B', 'isolated']]
  );
  assert.equal(restarted.getSqlKey(second.id), firstRegistry.getSqlKey(second.id));
});

test('renaming changes only the label and retains the profile identity', () => {
  const { registry } = fixture();
  registry.createAccount('账号 A');
  const second = registry.createAccount('账号 B');
  const renamed = registry.renameAccount(second.id, '新名称');
  assert.equal(renamed.id, second.id);
  assert.equal(renamed.profilePath, second.profilePath);
  assert.equal(renamed.label, '新名称');
});

test('new isolated account creation fails closed without OS encryption', () => {
  const { registry } = fixture({ encryptionAvailable: false });
  registry.createAccount('账号 A');
  assert.throws(() => registry.createAccount('账号 B'), /H2I49_SAFE_STORAGE_UNAVAILABLE/u);
  assert.equal(registry.list().length, 1);
});

test('unknown accounts, invalid labels, and path escapes are rejected', () => {
  const { registry } = fixture();
  assert.throws(() => registry.createAccount('bad\nname'), /H2I49_INVALID_ACCOUNT_LABEL/u);
  assert.throws(() => registry.getAccount('not-an-id'), /H2I49_INVALID_ACCOUNT_ID/u);
  assert.throws(() => registry.getSqlKey('00000000-0000-4000-8000-000000000000'), /H2I49_UNKNOWN_ACCOUNT/u);
  assert.throws(() => createAccountProfileRegistry({
    rootDir: path.dirname(registry.registryPath),
    legacyProfilePath: path.join(os.tmpdir(), 'outside-h2i49'),
  }), /H2I49_LEGACY_PROFILE_OUTSIDE_ROOT/u);
});

test('corrupt registry metadata is never silently reset', () => {
  const { rootDir, legacyProfilePath, registry } = fixture();
  fs.writeFileSync(path.join(rootDir, 'signal-accounts.json'), '{"version":2,"accounts":[]}');
  assert.throws(() => registry.list(), /H2I49_ACCOUNT_REGISTRY_FORMAT_INVALID/u);
});

test('existing legacy owner marker is discovered without replacing its profile', () => {
  const { rootDir, legacyProfilePath, safeStorage } = fixture();
  fs.mkdirSync(legacyProfilePath, { recursive: true });
  const id = '00000000-0000-4000-8000-000000000099';
  fs.writeFileSync(path.join(legacyProfilePath, 'qingyun-signal-profile-owner.json'), JSON.stringify({
    version: 1, accountId: id, label: '已关联账号',
  }));
  const registry = createAccountProfileRegistry({ rootDir, legacyProfilePath, safeStorage });
  assert.equal(registry.list()[0].id, id);
  assert.equal(registry.list()[0].profilePath, legacyProfilePath);
  assert.equal(registry.createAccount('第二账号').kind, 'isolated');
});
