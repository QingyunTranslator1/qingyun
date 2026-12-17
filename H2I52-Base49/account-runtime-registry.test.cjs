'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountRuntimeRegistry } = require('./account-runtime-registry.cjs');

function fixture() {
  const profiles = [
    { id: 'account-a', label: '账号 A' },
    { id: 'account-b', label: '账号 B' },
    { id: 'account-c', label: '账号 C' },
  ];
  const created = [];
  let nextWebContentsId = 100;
  const registry = createAccountRuntimeRegistry({
    listProfiles: () => profiles,
    getProfile: id => profiles.find(item => item.id === id),
    async createRuntime(profile) {
      const runtime = {
        webContentsId: nextWebContentsId++,
        profileId: profile.id,
        closed: false,
        async close() { this.closed = true; },
      };
      created.push(runtime);
      return runtime;
    },
  });
  return { registry, created, profiles };
}

test('accounts can start concurrently with unique renderer bindings', async () => {
  const { registry } = fixture();
  const [a, b] = await Promise.all([registry.start('account-a'), registry.start('account-b')]);
  assert.notEqual(a.webContentsId, b.webContentsId);
  assert.equal(registry.snapshot().runningCount, 2);
  assert.equal(registry.resolveSender(a.webContentsId).accountId, 'account-a');
  assert.equal(registry.resolveSender(b.webContentsId).accountId, 'account-b');
});

test('starting the same account twice shares one startup and one runtime', async () => {
  let release;
  let creates = 0;
  const registry = createAccountRuntimeRegistry({
    listProfiles: () => [{ id: 'a', label: 'A' }],
    getProfile: id => id === 'a' ? { id: 'a', label: 'A' } : undefined,
    createRuntime: async () => {
      creates += 1;
      await new Promise(resolve => { release = resolve; });
      return { webContentsId: 1, async close() {} };
    },
  });
  const one = registry.start('a');
  const two = registry.start('a');
  await Promise.resolve();
  release();
  assert.equal(await one, await two);
  assert.equal(creates, 1);
});

test('stopping one account does not stop another account', async () => {
  const { registry } = fixture();
  const a = await registry.start('account-a');
  const b = await registry.start('account-b');
  await registry.stop('account-a');
  assert.equal(registry.isRunning('account-a'), false);
  assert.equal(registry.isRunning('account-b'), true);
  assert.throws(() => registry.resolveSender(a.webContentsId), /H2I49_IPC_SENDER_NOT_BOUND/u);
  assert.equal(registry.resolveSender(b.webContentsId).accountId, 'account-b');
});

test('selection is independent of runtime start and stop', async () => {
  const { registry } = fixture();
  registry.select('account-a');
  assert.equal(registry.snapshot().accounts[0].running, false);
  await registry.start('account-b');
  assert.equal(registry.snapshot().selectedAccountId, 'account-a');
  assert.equal(registry.snapshot().runningCount, 1);
});

test('sender routing rejects unbound and invalid webContents ids', async () => {
  const { registry } = fixture();
  assert.throws(() => registry.resolveSender(99), /H2I49_IPC_SENDER_NOT_BOUND/u);
  assert.throws(() => registry.resolveSender(-1), /H2I49_IPC_SENDER_NOT_BOUND/u);
  const runtime = await registry.start('account-c');
  assert.equal(registry.resolveSender(runtime.webContentsId).profile.id, 'account-c');
});

test('stopAll closes every active runtime independently', async () => {
  const { registry, created } = fixture();
  await Promise.all([registry.start('account-a'), registry.start('account-b'), registry.start('account-c')]);
  const results = await registry.stopAll();
  assert.equal(results.every(item => item.status === 'fulfilled'), true);
  assert.equal(created.every(item => item.closed), true);
  assert.equal(registry.snapshot().runningCount, 0);
});

test('failed runtime startup is removed and can be retried', async () => {
  let attempts = 0;
  const registry = createAccountRuntimeRegistry({
    listProfiles: () => [{ id: 'a', label: 'A' }],
    getProfile: () => ({ id: 'a', label: 'A' }),
    async createRuntime() {
      attempts += 1;
      if (attempts === 1) throw new Error('EXPECTED_START_FAILURE');
      return { webContentsId: 5, async close() {} };
    },
  });
  await assert.rejects(registry.start('a'), /EXPECTED_START_FAILURE/u);
  assert.equal(registry.snapshot().accounts[0].state, 'stopped');
  await registry.start('a');
  assert.equal(registry.isRunning('a'), true);
});

test('unknown accounts and invalid runtime contracts fail closed', async () => {
  const { registry } = fixture();
  await assert.rejects(registry.start('missing'), /H2I49_UNKNOWN_ACCOUNT/u);
  const invalid = createAccountRuntimeRegistry({
    listProfiles: () => [{ id: 'a' }],
    getProfile: () => ({ id: 'a' }),
    createRuntime: async () => ({ webContentsId: 0, close() {} }),
  });
  await assert.rejects(invalid.start('a'), /H2I49_RUNTIME_CONTRACT_INVALID/u);
});
