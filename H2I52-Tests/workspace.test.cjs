'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { UnifiedWorkspace } = require('../H2I52-Workspace/workspace.cjs');

test('first use keeps WhatsApp and Signal lists empty with one default group each', () => {
  const app = new UnifiedWorkspace();
  let state = app.snapshot();
  assert.equal(state.activePlatformId, 'whatsapp');
  assert.deepEqual(state.accounts, []);
  assert.equal(state.groups.length, 1);
  assert.equal(state.groups[0].id, 'default');
  app.switchPlatform('signal');
  state = app.snapshot();
  assert.deepEqual(state.accounts, []);
  assert.equal(state.groups.length, 1);
  assert.equal(state.groups[0].id, 'default');
});

test('WhatsApp uses conversation terminology and keeps DeepL quota metadata', () => {
  const app = new UnifiedWorkspace();
  const platform = app.snapshot().activePlatform;
  assert.equal(platform.itemTypeLabel, '会话');
  assert.equal(platform.itemTypePluralLabel, '个会话');
  assert.equal(platform.addItemLabel, '添加会话');
  assert.equal(platform.translationEngine, 'DeepL');
  assert.equal(platform.adapterReady, false);
});

test('Signal uses account terminology and its isolated adapter is ready', () => {
  const app = new UnifiedWorkspace();
  app.switchPlatform('signal');
  const platform = app.snapshot().activePlatform;
  assert.equal(platform.itemTypeLabel, '账号');
  assert.equal(platform.itemTypePluralLabel, '个账号');
  assert.equal(platform.addItemLabel, '添加账号');
  assert.equal(platform.adapterReady, true);
});

test('card profile metadata updates preserve account identity and isolation', () => {
  const app = new UnifiedWorkspace();
  app.switchPlatform('signal');
  const id = app.createAccount('111', 'default', 'signal',
    '11111111-1111-4111-8111-111111111111');
  const avatar = 'data:image/png;base64,aGVsbG8=';
  app.updateAccountProfile(id, {
    displayName: 'Signal Profile',
    phoneNumber: '+1 415 555 0100',
    avatarDataUrl: avatar
  }, 'signal');
  let card = app.getAccount(id, 'signal');
  assert.equal(card.label, '111');
  assert.equal(card.displayName, 'Signal Profile');
  assert.equal(card.phoneNumber, '+1 415 555 0100');
  assert.equal(card.avatarDataUrl, avatar);
  app.switchPlatform('whatsapp');
  assert.deepEqual(app.snapshot().accounts, []);
  assert.throws(() => app.updateAccountProfile(id, {
    displayName: 'Wrong platform'
  }, 'whatsapp'), /UNKNOWN_ACCOUNT_OR_WRONG_PLATFORM/);
  app.switchPlatform('signal');
  card = app.getAccount(id, 'signal');
  assert.equal(card.displayName, 'Signal Profile');
});

test('profile metadata rejects unsafe avatar data and control characters', () => {
  const app = new UnifiedWorkspace();
  app.switchPlatform('signal');
  const id = app.createAccount('222');
  app.updateAccountProfile(id, {
    displayName: '  Good Name  ',
    phoneNumber: '+44 20 7946 0958',
    avatarDataUrl: 'file:///C:/private/avatar.png'
  });
  const card = app.getAccount(id);
  assert.equal(card.displayName, 'Good Name');
  assert.equal(card.avatarDataUrl, undefined);
  app.updateAccountProfile(id, {
    displayName: 'Bad\u0000Name',
    phoneNumber: 'not a phone'
  });
  assert.equal(app.getAccount(id).displayName, 'Good Name');
  assert.equal(app.getAccount(id).phoneNumber, '+44 20 7946 0958');
});

test('card selection never starts a session and one account can be stopped independently', () => {
  const app = new UnifiedWorkspace();
  app.switchPlatform('signal');
  const first = app.createAccount('111');
  const second = app.createAccount('222');
  app.selectAccount(first);
  assert.equal(app.isRunning(first), false);
  app.startAccount(first);
  app.startAccount(second);
  app.stopAccount(first);
  assert.equal(app.isRunning(first), false);
  assert.equal(app.isRunning(second), true);
});

test('WhatsApp test shell cannot falsely start the separate stable adapter', () => {
  const app = new UnifiedWorkspace();
  const id = app.createAccount('Wendy');
  assert.throws(() => app.startAccount(id), /PLATFORM_ADAPTER_NOT_CONNECTED/);
  assert.equal(app.isRunning(id), false);
});

test('workspace has no fixed account-count cap', () => {
  const app = new UnifiedWorkspace();
  app.switchPlatform('signal');
  for (let i = 0; i < 35; i += 1) app.createAccount('Signal ' + i);
  assert.equal(app.snapshot().accountCount, 35);
});

test('every custom group can receive its own WhatsApp conversations and Signal accounts', () => {
  const app = new UnifiedWorkspace();
  const waGroup = app.createGroup('客服组', 'whatsapp');
  assert.equal(app.hasGroup(waGroup, 'whatsapp'), true);
  const waOne = app.createAccount('客服会话 01', waGroup, 'whatsapp');
  const waTwo = app.createAccount('客服会话 02', waGroup, 'whatsapp');
  assert.equal(app.getAccount(waOne, 'whatsapp').groupId, waGroup);
  assert.equal(app.getAccount(waTwo, 'whatsapp').groupId, waGroup);

  app.switchPlatform('signal');
  const signalGroup = app.createGroup('业务备用组', 'signal');
  assert.equal(app.hasGroup(signalGroup, 'signal'), true);
  const signalOne = app.createAccount('Signal 账号 01', signalGroup, 'signal');
  const signalTwo = app.createAccount('Signal 账号 02', signalGroup, 'signal');
  assert.equal(app.getAccount(signalOne, 'signal').groupId, signalGroup);
  assert.equal(app.getAccount(signalTwo, 'signal').groupId, signalGroup);
  assert.equal(app.hasGroup(waGroup, 'signal'), false);
});

test('unlimited user-created groups each remain valid targets for new items', () => {
  const app = new UnifiedWorkspace();
  app.switchPlatform('signal');
  const groups = [];
  for (let i = 0; i < 40; i += 1) {
    const groupId = app.createGroup('业务组 ' + i, 'signal');
    groups.push(groupId);
    const accountId = app.createAccount('账号 ' + i, groupId, 'signal');
    assert.equal(app.getAccount(accountId, 'signal').groupId, groupId);
  }
  assert.equal(app.snapshot().groups.length, 41);
  assert.equal(app.snapshot().accountCount, 40);
});
