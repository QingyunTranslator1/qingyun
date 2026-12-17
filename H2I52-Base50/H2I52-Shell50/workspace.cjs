'use strict';

const { randomUUID } = require('node:crypto');
const { createDefaultPlatformRegistry } = require('./platform-registry.cjs');

function ensure(ok, code) {
  if (!ok) throw new Error('H2I50_' + code);
}

function label(value, maxLength) {
  ensure(typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength &&
    !/[\u0000-\u001f\u007f]/u.test(value),
  'INVALID_LABEL');
  return value.trim();
}

function optionalText(value, maxLength) {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength ||
      /[\u0000-\u001f\u007f]/u.test(normalized)) {
    return undefined;
  }
  return normalized;
}

function optionalPhone(value) {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  if (normalized.length < 6 || normalized.length > 48 ||
      !/^[+0-9() .-]+$/u.test(normalized) ||
      (normalized.match(/[0-9]/gu) || []).length < 5) {
    return undefined;
  }
  return normalized;
}

function safeAvatarDataUrl(value) {
  if (typeof value !== 'string' || value.length > 700000) return undefined;
  if (!/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/iu.test(value)) {
    return undefined;
  }
  return value;
}

function normalizeProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return {};
  const result = {};
  const displayName = optionalText(profile.displayName, 80);
  const phoneNumber = optionalPhone(profile.phoneNumber);
  const secondaryLabel = optionalText(profile.secondaryLabel, 80);
  const avatarDataUrl = safeAvatarDataUrl(profile.avatarDataUrl);
  if (displayName) result.displayName = displayName;
  if (phoneNumber) result.phoneNumber = phoneNumber;
  if (secondaryLabel) result.secondaryLabel = secondaryLabel;
  if (avatarDataUrl) result.avatarDataUrl = avatarDataUrl;
  return result;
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

  hasGroup(groupId, platformId = this.activePlatformId) {
    this.requirePlatform(platformId);
    return this.groups.get(platformId).some(group => group.id === groupId);
  }

  createAccount(nameValue = '新会话', groupId = 'default',
    platformId = this.activePlatformId, idValue, profileValue) {
    this.requirePlatform(platformId);
    const accountName = label(nameValue, 80);
    const groups = this.groups.get(platformId);
    ensure(groups.some(group => group.id === groupId), 'UNKNOWN_GROUP');
    const id = idValue || randomUUID();
    ensure(typeof id === 'string' && /^[0-9a-f-]{36}$/iu.test(id),
      'INVALID_ACCOUNT_ID');
    ensure(!this.accounts.get(platformId).some(item => item.id === id),
      'DUPLICATE_ACCOUNT_ID');

    const profile = normalizeProfile(profileValue);
    this.accounts.get(platformId).push(Object.freeze({
      id,
      platformId,
      label: accountName,
      groupId,
      ...profile
    }));
    return id;
  }

  updateAccountProfile(id, profileValue, platformId = this.activePlatformId) {
    this.requirePlatform(platformId);
    const accounts = this.accounts.get(platformId);
    const index = accounts.findIndex(item => item.id === id);
    ensure(index >= 0, 'UNKNOWN_ACCOUNT_OR_WRONG_PLATFORM');
    const current = accounts[index];
    const profile = normalizeProfile(profileValue);
    accounts[index] = Object.freeze({
      ...current,
      ...profile
    });
    return this.snapshot();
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
    const platform = this.requirePlatform(account.platformId);
    ensure(platform.adapterReady, 'PLATFORM_ADAPTER_NOT_CONNECTED');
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
      selected: account.id === selectedId,
      adapterReady: platform.adapterReady
    }));
    let totalAccountCount = 0;
    for (const items of this.accounts.values()) totalAccountCount += items.length;
    return Object.freeze({
      version: 2,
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

module.exports = { UnifiedWorkspace, normalizeProfile, safeAvatarDataUrl };
