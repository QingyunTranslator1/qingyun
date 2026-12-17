'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountSqlRouter } = require('./account-sql-router.cjs');

function sql(name) {
  return {
    name,
    sqlRead: async () => name + ':read',
    sqlWrite: async () => name + ':write',
    removeDB: async () => undefined,
    pauseWriteAccess() {},
    resumeWriteAccess() {},
  };
}

test('SQL requests resolve to the exact account bound to the sender WebContents', () => {
  const router = createAccountSqlRouter();
  const first = sql('first');
  const second = sql('second');
  router.bind(101, 'account-a', first, 'legacy');
  router.bind(202, 'account-b', second, 'isolated');
  assert.equal(router.resolve(101), first);
  assert.equal(router.resolve(202), second);
  assert.equal(router.resolveEntry(202).accountId, 'account-b');
});

test('unregistered and invalid senders are rejected instead of falling back to another account', () => {
  const router = createAccountSqlRouter();
  assert.throws(() => router.resolve(999), /H2I49_SQL_ROUTER_UNREGISTERED_SENDER/u);
  assert.throws(() => router.resolve(0), /H2I49_SQL_ROUTER_INVALID_WEB_CONTENTS_ID/u);
});

test('multiple auxiliary renderers may share one account SQL instance', () => {
  const router = createAccountSqlRouter();
  const accountSql = sql('account-a');
  router.bind(101, 'account-a', accountSql, 'legacy');
  router.bind(102, 'account-a', accountSql, 'legacy');
  assert.equal(router.resolve(101), accountSql);
  assert.equal(router.resolve(102), accountSql);
  assert.equal(router.snapshot().length, 2);
});

test('one account cannot bind renderers to different SQL instances', () => {
  const router = createAccountSqlRouter();
  router.bind(101, 'account-a', sql('first'), 'legacy');
  assert.throws(
    () => router.bind(102, 'account-a', sql('second'), 'legacy'),
    /H2I49_SQL_ROUTER_ACCOUNT_SQL_MISMATCH/u
  );
});

test('a sender cannot silently switch SQL instances or accounts', () => {
  const router = createAccountSqlRouter();
  router.bind(101, 'account-a', sql('first'));
  assert.throws(
    () => router.bind(101, 'account-b', sql('second')),
    /H2I49_SQL_ROUTER_SENDER_ALREADY_BOUND/u
  );
});

test('global Signal user config can only be erased by the preserved legacy profile', () => {
  const router = createAccountSqlRouter();
  router.bind(101, 'account-a', sql('legacy'), 'legacy');
  router.bind(202, 'account-b', sql('isolated'), 'isolated');
  assert.equal(router.shouldEraseGlobalConfig(101), true);
  assert.equal(router.shouldEraseGlobalConfig(202), false);
});

test('unbinding one auxiliary renderer leaves the other account renderer bound', () => {
  const router = createAccountSqlRouter();
  const accountSql = sql('account-a');
  router.bind(101, 'account-a', accountSql, 'legacy');
  router.bind(102, 'account-a', accountSql, 'legacy');
  assert.equal(router.unbind(101, 'account-a'), true);
  assert.throws(() => router.resolve(101), /H2I49_SQL_ROUTER_UNREGISTERED_SENDER/u);
  assert.equal(router.resolve(102), accountSql);
  assert.throws(() => router.unbind(102, 'wrong-account'), /H2I49_SQL_ROUTER_ACCOUNT_MISMATCH/u);
  assert.equal(router.unbind(999, 'missing-account'), false);
});

test('invalid SQL instances and profile kinds are rejected', () => {
  const router = createAccountSqlRouter();
  assert.throws(() => router.bind(101, 'account-a', {}), /H2I49_SQL_ROUTER_INVALID_SQL_INSTANCE/u);
  assert.throws(() => router.bind(101, 'account-a', sql('first'), 'shared'), /H2I49_SQL_ROUTER_INVALID_PROFILE_KIND/u);
});
