'use strict';

function fail(code) {
  throw new Error(code);
}

function createAccountSqlRouter() {
  const byWebContentsId = new Map();
  const byAccountId = new Map();

  function validateWebContentsId(value) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      fail('H2I49_SQL_ROUTER_INVALID_WEB_CONTENTS_ID');
    }
    return value;
  }

  function validateAccountId(value) {
    if (typeof value !== 'string' || value.trim().length === 0) {
      fail('H2I49_SQL_ROUTER_INVALID_ACCOUNT_ID');
    }
    return value;
  }

  function bind(webContentsIdValue, accountIdValue, sql, kind = 'isolated') {
    const webContentsId = validateWebContentsId(webContentsIdValue);
    const accountId = validateAccountId(accountIdValue);
    if (!sql || typeof sql.sqlRead !== 'function' || typeof sql.sqlWrite !== 'function') {
      fail('H2I49_SQL_ROUTER_INVALID_SQL_INSTANCE');
    }
    if (kind !== 'legacy' && kind !== 'isolated') {
      fail('H2I49_SQL_ROUTER_INVALID_PROFILE_KIND');
    }

    const existingSender = byWebContentsId.get(webContentsId);
    if (existingSender) {
      if (
        existingSender.accountId === accountId &&
        existingSender.sql === sql &&
        existingSender.kind === kind
      ) {
        return existingSender;
      }
      fail('H2I49_SQL_ROUTER_SENDER_ALREADY_BOUND');
    }

    let accountBinding = byAccountId.get(accountId);
    if (accountBinding && (accountBinding.sql !== sql || accountBinding.kind !== kind)) {
      fail('H2I49_SQL_ROUTER_ACCOUNT_SQL_MISMATCH');
    }
    if (!accountBinding) {
      accountBinding = {
        sql,
        kind,
        webContentsIds: new Set(),
      };
      byAccountId.set(accountId, accountBinding);
    }

    const entry = Object.freeze({
      webContentsId,
      accountId,
      sql,
      kind,
    });
    accountBinding.webContentsIds.add(webContentsId);
    byWebContentsId.set(webContentsId, entry);
    return entry;
  }

  function resolve(webContentsIdValue) {
    const webContentsId = validateWebContentsId(webContentsIdValue);
    const entry = byWebContentsId.get(webContentsId);
    if (!entry) {
      fail('H2I49_SQL_ROUTER_UNREGISTERED_SENDER');
    }
    return entry.sql;
  }

  function resolveEntry(webContentsIdValue) {
    const webContentsId = validateWebContentsId(webContentsIdValue);
    const entry = byWebContentsId.get(webContentsId);
    if (!entry) {
      fail('H2I49_SQL_ROUTER_UNREGISTERED_SENDER');
    }
    return entry;
  }

  function unbind(webContentsIdValue, accountIdValue) {
    const webContentsId = validateWebContentsId(webContentsIdValue);
    const accountId = validateAccountId(accountIdValue);
    const entry = byWebContentsId.get(webContentsId);
    if (!entry) {
      return false;
    }
    if (entry.accountId !== accountId) {
      fail('H2I49_SQL_ROUTER_ACCOUNT_MISMATCH');
    }
    byWebContentsId.delete(webContentsId);
    const accountBinding = byAccountId.get(accountId);
    if (accountBinding) {
      accountBinding.webContentsIds.delete(webContentsId);
      if (accountBinding.webContentsIds.size === 0) {
        byAccountId.delete(accountId);
      }
    }
    return true;
  }

  function shouldEraseGlobalConfig(webContentsIdValue) {
    return resolveEntry(webContentsIdValue).kind === 'legacy';
  }

  function snapshot() {
    return Array.from(byWebContentsId.values()).map(entry => Object.freeze({
      webContentsId: entry.webContentsId,
      accountId: entry.accountId,
      kind: entry.kind,
    }));
  }

  return Object.freeze({
    bind,
    resolve,
    resolveEntry,
    unbind,
    shouldEraseGlobalConfig,
    snapshot,
  });
}

module.exports = { createAccountSqlRouter };
