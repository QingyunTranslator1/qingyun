'use strict';
// Central registry for platform metadata. Add new platforms only when prioritized.
// A registered platform gets a namespace in the account/group model and appears
// in the shared navigation; its real messaging adapter is implemented separately.

function ensure(ok, code) {
  if (!ok) throw new Error('H2I45_PLATFORM_REGISTRY_' + code);
}

class PlatformRegistry {
  constructor(definitions = []) {
    this._items = new Map();
    for (const definition of definitions) this.register(definition);
  }

  register(definition) {
    ensure(definition && typeof definition === 'object' &&
      !Array.isArray(definition), 'INVALID_DEFINITION');
    const id = definition.id;
    const name = typeof definition.name === 'string' ?
      definition.name.trim() : '';
    const icon = definition.icon;
    const iconClass = definition.iconClass || '';
    const adapterKey = definition.adapterKey;
    ensure(typeof id === 'string' &&
      /^[a-z][a-z0-9-]{0,31}$/u.test(id), 'INVALID_ID');
    ensure(name.length > 0 && name.length <= 32, 'INVALID_NAME');
    ensure(typeof icon === 'string' && icon.length > 0 &&
      icon.length <= 8, 'INVALID_ICON');
    ensure(typeof adapterKey === 'string' &&
      /^[a-z][a-z0-9-]{0,31}$/u.test(adapterKey), 'INVALID_ADAPTER_KEY');
    ensure(!this._items.has(id), 'DUPLICATE_ID');
    const item = Object.freeze({
      id,
      name,
      icon,
      iconClass: typeof iconClass === 'string' ? iconClass : '',
      adapterKey,
      status: typeof definition.status === 'string' ?
        definition.status : 'available',
      statusLabel: typeof definition.statusLabel === 'string' ?
        definition.statusLabel : '平台适配器待接入'
    });
    this._items.set(id, item);
    return { ...item };
  }

  has(id) {
    return this._items.has(id);
  }

  get(id) {
    const item = this._items.get(id);
    return item ? { ...item } : null;
  }

  list() {
    return Array.from(this._items.values(), item => ({ ...item }));
  }
}

function createDefaultPlatformRegistry() {
  return new PlatformRegistry([
    {
      id: 'whatsapp',
      name: 'WhatsApp',
      icon: '◉',
      iconClass: 'whatsapp-icon',
      adapterKey: 'whatsapp',
      status: 'existing',
      statusLabel: '现有功能 · 统一主壳迁移验证中'
    },
    {
      id: 'signal',
      name: 'Signal',
      icon: '◌',
      iconClass: 'signal-icon',
      adapterKey: 'signal',
      status: 'pilot',
      statusLabel: '单账号试验版 · 主壳接入验证中'
    }
  ]);
}

module.exports = { PlatformRegistry, createDefaultPlatformRegistry };
