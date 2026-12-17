'use strict';

// One shared account-management shell, with platform-specific terminology and
// capabilities. WhatsApp's existing v0.8.9 engine remains outside this pilot.
function ensure(ok, code) {
  if (!ok) throw new Error('H2I50_PLATFORM_REGISTRY_' + code);
}

class PlatformRegistry {
  constructor(definitions = []) {
    this._items = new Map();
    for (const definition of definitions) this.register(definition);
  }

  register(definition) {
    ensure(definition && typeof definition === 'object' && !Array.isArray(definition),
      'INVALID_DEFINITION');
    const id = definition.id;
    const name = typeof definition.name === 'string' ? definition.name.trim() : '';
    const adapterKey = definition.adapterKey;
    ensure(typeof id === 'string' && /^[a-z][a-z0-9-]{0,31}$/u.test(id),
      'INVALID_ID');
    ensure(name.length > 0 && name.length <= 32, 'INVALID_NAME');
    ensure(typeof adapterKey === 'string' &&
      /^[a-z][a-z0-9-]{0,31}$/u.test(adapterKey), 'INVALID_ADAPTER_KEY');
    ensure(!this._items.has(id), 'DUPLICATE_ID');

    const item = Object.freeze({
      id,
      name,
      icon: typeof definition.icon === 'string' ? definition.icon : '',
      iconClass: typeof definition.iconClass === 'string' ? definition.iconClass : '',
      adapterKey,
      status: typeof definition.status === 'string' ? definition.status : 'available',
      statusLabel: typeof definition.statusLabel === 'string' ? definition.statusLabel : '',
      itemTypeLabel: typeof definition.itemTypeLabel === 'string' ? definition.itemTypeLabel : '账号',
      itemTypePluralLabel: typeof definition.itemTypePluralLabel === 'string' ?
        definition.itemTypePluralLabel : '个账号',
      addItemLabel: typeof definition.addItemLabel === 'string' ?
        definition.addItemLabel : '添加账号',
      searchPlaceholder: typeof definition.searchPlaceholder === 'string' ?
        definition.searchPlaceholder : '搜索账号 / 分组',
      adapterReady: definition.adapterReady === true,
      translationEngine: typeof definition.translationEngine === 'string' ?
        definition.translationEngine : 'DeepL',
      quotaStatusLabel: typeof definition.quotaStatusLabel === 'string' ?
        definition.quotaStatusLabel : '额度状态同步中',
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
      status: 'legacy-stable-adapter',
      statusLabel: '稳定版功能保留 · 统一界面适配中',
      itemTypeLabel: '会话',
      itemTypePluralLabel: '个会话',
      addItemLabel: '添加会话',
      searchPlaceholder: '搜索 WhatsApp 姓名 / 会话 / 备注',
      adapterReady: false,
      translationEngine: 'DeepL',
      quotaStatusLabel: '额度由现有服务同步；本测试壳暂不读取'
    },
    {
      id: 'signal',
      name: 'Signal',
      icon: '◌',
      iconClass: 'signal-icon',
      adapterKey: 'signal',
      status: 'multi-account-pilot',
      statusLabel: '多账号独立运行 · 隔离验证通过',
      itemTypeLabel: '账号',
      itemTypePluralLabel: '个账号',
      addItemLabel: '添加账号',
      searchPlaceholder: '搜索账号姓名 / 手机号 / 备注',
      adapterReady: true,
      translationEngine: 'DeepL',
      quotaStatusLabel: '翻译额度由统一服务同步'
    }
  ]);
}

module.exports = { PlatformRegistry, createDefaultPlatformRegistry };
