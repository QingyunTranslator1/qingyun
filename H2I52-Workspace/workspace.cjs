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

const { readGroups, writeGroups } = require('./group-store.cjs');

class UnifiedWorkspace {
  constructor(directory, registry = createDefaultPlatformRegistry()) {
    this.directory = directory;
    this.savedSignalGroups = new Map();
    this.pending = new Set();
    this.sequence = 0;
    this.groupReadOnly = false;
    this.showSelected = false;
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
    if (directory) this.restoreGroups();
  }

  restoreGroups() {
    try {
      const data = readGroups(this.directory);
      if (!data) return;
      for (const platform of ['signal', 'whatsapp']) {
        for (const {id, name} of data[platform].groups) {
          this.groups.get(platform).push(Object.freeze({id, name}));
        }
      }
      for (const {id, groupId} of data.signal.members) this.savedSignalGroups.set(id, groupId);
      for (const {id, groupId, label} of data.whatsapp.members) {
        this.accounts.get('whatsapp').push(Object.freeze({id, platformId: 'whatsapp', groupId, label}));
      }
    } catch {
      // Do not overwrite damaged or newer data. Real accounts can still open.
      this.groupReadOnly = true;
    }
  }

  saveGroups(reservation) {
    if (!this.directory) return;
    if (this.groupReadOnly) throw Error('H2I52_GROUPS_READ_ONLY');
    const data = {version: 1};
    for (const platform of ['signal', 'whatsapp']) {
      const groups = this.groups.get(platform).filter(g => g.id !== 'default');
      const members = this.accounts.get(platform).map(({id, groupId, label}) =>
        platform === 'signal' ? {id, groupId} : {id, groupId, label});
      if (platform === 'signal' && reservation) members.push(reservation);
      data[platform] = {groups, members};
    }
    try {
      writeGroups(this.directory, data);
    } catch {
      throw Error('H2I52_GROUP_WRITE_FAILED');
    }
  }

  // Called synchronously by the existing profile registry's UUID factory.
  // Reserve the group BEFORE creation. A failed profile creation can leave
  // only an unused ID, which is ignored on restore and pruned on next save.
  allocateProfileId() {
    const id = randomUUID();
    if (this.provisioningGroup && this.provisioningGroup !== 'default') {
      this.saveGroups({id, groupId: this.provisioningGroup});
    }
    return id;
  }

  addSignalAccount(name, groupId, createProfile) {
    ensure(this.hasGroup(groupId, 'signal'), 'UNKNOWN_GROUP');
    if (this.groupReadOnly) throw Error('H2I52_GROUPS_READ_ONLY');
    this.provisioningGroup = groupId;
    try {
      const profile = createProfile(name);
      return this.createAccount(profile.label, groupId, 'signal', profile.id);
    } finally {
      this.provisioningGroup = undefined;
    }
  }

  restoreSignalAccount(name, id) {
    return this.createAccount(name, this.savedSignalGroups.get(id) || 'default', 'signal', id);
  }

  requirePlatform(platformId) {
    const platform = this.registry.get(platformId);
    ensure(Boolean(platform), 'UNKNOWN_PLATFORM');
    return platform;
  }

  switchPlatform(platformId) {
    this.requirePlatform(platformId);
    this.activePlatformId = platformId;
    this.showSelected = platformId === 'signal';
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
    try { this.saveGroups(); } catch (error) { groups.pop(); throw error; }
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
    if (platformId === 'whatsapp') {
      try { this.saveGroups(); } catch (error) { this.accounts.get(platformId).pop(); throw error; }
    }
    return id;
  }

  manage(registry, guard, request) {
    if (this.activePlatformId !== 'signal' || this.running.size || this.pending.size || guard.busy())
      throw Error('QY53_BUSY');
    if (this.groupReadOnly) throw Error('H2I52_GROUPS_READ_ONLY');
    const {id,action,value,confirm} = request;
    const old = id === null ? null : this.getAccount(id,'signal');
    const list = this.accounts.get('signal');
    const index = old ? list.indexOf(old) : list.length;
    if (action === 'rename' && old) {
      const profile = registry.renameAccount(id,value);
      list[index] = Object.freeze({...old,label:profile.label});
    } else if (action === 'move' && old) {
      ensure(this.hasGroup(value,'signal'),'UNKNOWN_GROUP');
      list[index] = Object.freeze({...old,groupId:value});
      try { this.saveGroups(); } catch (e) { list[index]=old; throw e; }
    } else {
      if (action==='delete' && (!old || confirm!==old.label)) throw Error('QY53_CONFIRM');
      const saved = registry.history().find(a=>a.id===value);
      const groupId = old?.groupId ?? saved?.groupId;
      ensure(this.hasGroup(groupId,'signal'),'UNKNOWN_GROUP');
      const next = registry.rotate(id,action,value,groupId,(newId,g)=>this.saveGroups({id:newId,groupId:g}));
      list.splice(index,old?1:0,...(next?[Object.freeze({id:next.id,platformId:'signal',label:next.label,groupId})]:[]));
      if (old && this.selectedByPlatform.get('signal')===id) this.selectedByPlatform.delete('signal');
      guard.retire(id);
    }
    return this.snapshot();
  }

  diagnostic(id, code, blocked) {
    const accounts=this.accounts.get('signal');
    const index=accounts.findIndex(a=>a.id===id);
    if (index<0) return;
    const {displayName, phoneNumber, avatarDataUrl, secondaryLabel, ...base}=accounts[index];
    const clear=blocked || ['EMPTY','INCOMPLETE','UNLINKED'].includes(code);
    accounts[index]=Object.freeze({...(clear?base:accounts[index]),loginCheck:code,loginBlocked:blocked});
  }

  updateAccountProfile(id, profileValue, platformId = this.activePlatformId) {
    this.requirePlatform(platformId);
    const accounts = this.accounts.get(platformId);
    const index = accounts.findIndex(item => item.id === id);
    ensure(index >= 0, 'UNKNOWN_ACCOUNT_OR_WRONG_PLATFORM');
    const current = accounts[index];
    if (current.loginBlocked) return this.snapshot();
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
    this.showSelected = this.activePlatformId === 'signal';
    this.selectedByPlatform.set(this.activePlatformId, account.id);
    return this.snapshot();
  }

  backToList() {
    this.showSelected = false;
  }

  // Resolve the account once, before yielding to Electron. Never look it up
  // in the newly active platform after start/stop returns.
  async changeRunning(id, start, operation, attach) {
    const account = this.getAccount(id);
    ensure(account.platformId === 'signal' && this.registry.get('signal').adapterReady,
      'PLATFORM_ADAPTER_NOT_CONNECTED');
    const key = this.accountKey(account);
    if (this.pending.has(key)) throw Error('H2I52_ACCOUNT_BUSY');
    if (this.running.has(key) === start) return this.snapshot();
    this.pending.add(key);
    try {
      await operation(id);
      if (start) this.running.add(key);
      else this.running.delete(key);
    } finally {
      this.pending.delete(key);
    }
    if (start && this.showSelected && this.activePlatformId === 'signal' &&
        this.selectedByPlatform.get('signal') === id) attach(id);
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
    const key = this.accountKey(account);
    return this.running.has(key) && !this.pending.has(key);
  }

  getSelectedAccount() {
    const id = this.selectedByPlatform.get(this.activePlatformId);
    if (!id) return null;
    return this.getAccount(id, this.activePlatformId);
  }

  translationAccounts() { return Array.from(this.accounts.values()).flat(); }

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
      version: 3,
      sequence: ++this.sequence,
      groupReadOnly: this.groupReadOnly,
      history: this.profileHistory?.() || [],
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
