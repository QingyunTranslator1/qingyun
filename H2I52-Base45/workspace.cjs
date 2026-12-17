'use strict';
// H2I.45: account/group state is namespaced by registered platform.
const { randomUUID } = require('node:crypto');
const { createDefaultPlatformRegistry } = require('./platform-registry.cjs');

function ensure(ok, code) {
  if (!ok) throw new Error('H2I45_' + code);
}

function label(value, maxLength) {
  ensure(typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength &&
    !/[\u0000-\u001f\u007f]/u.test(value),
  'INVALID_LABEL');
  return value.trim();
}

class UnifiedWorkspace {
  constructor(registry = createDefaultPlatformRegistry()) {
    this.registry = registry;
    this.activePlatformId = 'whatsapp';
    this.groups = new Map();
    this.accounts = new Map();
    this.selectedByPlatform = new Map();
    this.running = new Set();

    for (const platform of this.registry.list()) {
      this.groups.set(platform.id, [
        Object.freeze({ id: 'default', name: '默认分组' })
      ]);
      this.accounts.set(platform.id, []);
    }
  }

  requirePlatform(platformId) {
    const platform = this.registry.get(platformId);
    ensure(Boolean(platform), 'UNKNOWN_PLATFORM');
    return platform;
  }

  switchPlatform(platformId) {
    this.requirePlatform(platformId);
    this.activePlatformId = platformId;
    return this.snapshot();
  }

  createGroup(nameValue, platformId = this.activePlatformId) {
    this.requirePlatform(platformId);
    const groupName = label(nameValue, 48);
    const groups = this.groups.get(platformId);
    ensure(!groups.some(group =>
      group.name.toLocaleLowerCase() === groupName.toLocaleLowerCase()),
    'DUPLICATE_GROUP');
    const id = randomUUID();
    groups.push(Object.freeze({ id, name: groupName }));
    return id;
  }

  createAccount(nameValue = '新账号', groupId = 'default',
    platformId = this.activePlatformId) {
    this.requirePlatform(platformId);
    const accountName = label(nameValue, 80);
    const groups = this.groups.get(platformId);
    ensure(groups.some(group => group.id === groupId), 'UNKNOWN_GROUP');
    const id = randomUUID();
    this.accounts.get(platformId).push(Object.freeze({
      id,
      platformId,
      label: accountName,
      groupId
    }));
    return id;
  }

  getAccount(id, platformId = this.activePlatformId) {
    this.requirePlatform(platformId);
    const account = this.accounts.get(platformId)
      .find(item => item.id === id);
    ensure(Boolean(account), 'UNKNOWN_ACCOUNT_OR_WRONG_PLATFORM');
    return account;
  }

  accountKey(account) {
    return account.platformId + ':' + account.id;
  }

  selectAccount(id) {
    const account = this.getAccount(id);
    this.selectedByPlatform.set(this.activePlatformId, account.id);
    return this.snapshot();
  }

  startAccount(id) {
    const account = this.getAccount(id);
    const key = this.accountKey(account);
    ensure(!this.running.has(key), 'ACCOUNT_ALREADY_RUNNING');
    this.running.add(key);
    return this.snapshot();
  }

  stopAccount(id) {
    const account = this.getAccount(id);
    const key = this.accountKey(account);
    ensure(this.running.has(key), 'ACCOUNT_NOT_RUNNING');
    this.running.delete(key);
    return this.snapshot();
  }

  isRunning(id, platformId = this.activePlatformId) {
    const account = this.getAccount(id, platformId);
    return this.running.has(this.accountKey(account));
  }

  getSelectedAccount() {
    const id = this.selectedByPlatform.get(this.activePlatformId);
    if (!id) return null;
    return this.getAccount(id, this.activePlatformId);
  }

  snapshot() {
    const platform = this.requirePlatform(this.activePlatformId);
    const groups = this.groups.get(platform.id).map(item => ({ ...item }));
    const selectedId = this.selectedByPlatform.get(platform.id) || null;
    const accounts = this.accounts.get(platform.id).map(account => ({
      ...account,
      running: this.running.has(this.accountKey(account)),
      selected: account.id === selectedId
    }));
    let totalAccountCount = 0;
    for (const items of this.accounts.values()) totalAccountCount += items.length;
    return Object.freeze({
      version: 1,
      activePlatformId: platform.id,
      activePlatform: platform,
      platforms: this.registry.list(),
      groups,
      accounts,
      selectedAccountId: selectedId,
      accountCount: accounts.length,
      totalAccountCount,
      runningCount: this.running.size,
      activePlatformRunningCount: accounts.filter(item => item.running).length
    });
  }
}

module.exports = { UnifiedWorkspace };
