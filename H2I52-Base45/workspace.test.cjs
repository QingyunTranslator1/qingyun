'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { UnifiedWorkspace } = require('./workspace.cjs');
const { createDefaultPlatformRegistry } = require('./platform-registry.cjs');

test('first use has empty rosters for every platform and no sessions', () => {
  const app = new UnifiedWorkspace();
  const state = app.snapshot();
  assert.equal(state.activePlatformId, 'whatsapp');
  assert.deepEqual(state.groups, [{ id: 'default', name: '默认分组' }]);
  assert.deepEqual(state.accounts, []);
  assert.equal(state.selectedAccountId, null);
  assert.equal(state.runningCount, 0);
  assert.deepEqual(state.platforms.map(item => item.id), ['whatsapp', 'signal']);
  for (const id of ['whatsapp', 'signal']) {
    app.switchPlatform(id);
    assert.deepEqual(app.snapshot().accounts, []);
  }
});

test('platform switching preserves each platform independent groups and accounts', () => {
  const app = new UnifiedWorkspace();
  const wa = app.createAccount('客服 A');
  app.createGroup('销售组');
  app.switchPlatform('signal');
  const sig = app.createAccount('Signal A');
  app.createGroup('Signal 客服组');
  app.switchPlatform('whatsapp');
  assert.equal(app.snapshot().accounts[0].id, wa);
  assert.equal(app.snapshot().groups.length, 2);
  app.switchPlatform('signal');
  assert.equal(app.snapshot().accounts[0].id, sig);
  assert.equal(app.snapshot().groups.length, 2);
});

test('selecting an account never starts it; explicit start and stop are required', () => {
  const app = new UnifiedWorkspace();
  const id = app.createAccount('客服账号');
  app.selectAccount(id);
  assert.equal(app.snapshot().accounts[0].selected, true);
  assert.equal(app.snapshot().accounts[0].running, false);
  assert.equal(app.snapshot().runningCount, 0);
  app.startAccount(id);
  assert.equal(app.snapshot().accounts[0].running, true);
  app.stopAccount(id);
  assert.equal(app.snapshot().accounts[0].running, false);
});

test('same account names on different platforms remain separate', () => {
  const app = new UnifiedWorkspace();
  const wa = app.createAccount('客服 A');
  app.startAccount(wa);
  app.switchPlatform('signal');
  const sig = app.createAccount('客服 A');
  app.startAccount(sig);
  assert.equal(app.snapshot().runningCount, 2);
  app.switchPlatform('whatsapp');
  assert.equal(app.snapshot().accounts[0].running, true);
  app.stopAccount(wa);
  app.switchPlatform('signal');
  assert.equal(app.snapshot().accounts[0].running, true);
});

test('unknown platforms, cross-platform ids and invalid labels fail closed', () => {
  const app = new UnifiedWorkspace();
  const wa = app.createAccount('客服 A');
  assert.throws(() => app.switchPlatform('wechat'), /UNKNOWN_PLATFORM/);
  app.switchPlatform('signal');
  assert.throws(() => app.selectAccount(wa),
    /UNKNOWN_ACCOUNT_OR_WRONG_PLATFORM/);
  assert.throws(() => app.createGroup('默认分组'), /DUPLICATE_GROUP/);
  assert.throws(() => app.createAccount('坏\n名称'), /INVALID_LABEL/);
});

test('134 account records do not imply a product login cap', () => {
  const app = new UnifiedWorkspace();
  for (let i = 0; i < 134; i++) app.createAccount('账号 ' + i);
  assert.equal(app.snapshot().accountCount, 134);
  assert.equal(app.snapshot().runningCount, 0);
});

test('a future adapter can register one platform without changing the shell navigation', () => {
  const registry = createDefaultPlatformRegistry();
  registry.register({
    id: 'future-chat',
    name: 'Future Chat',
    icon: '◇',
    iconClass: 'future-chat-icon',
    adapterKey: 'future-chat',
    status: 'test',
    statusLabel: '测试适配器'
  });
  const app = new UnifiedWorkspace(registry);
  app.switchPlatform('future-chat');
  const id = app.createAccount('Future account');
  assert.equal(app.snapshot().activePlatform.id, 'future-chat');
  assert.equal(app.snapshot().accounts[0].id, id);
  assert.equal(app.snapshot().platforms.length, 3);
  assert.throws(() => registry.register({
    id: 'future-chat',
    name: 'Duplicate',
    icon: 'X',
    adapterKey: 'duplicate'
  }), /DUPLICATE_ID/);
});
