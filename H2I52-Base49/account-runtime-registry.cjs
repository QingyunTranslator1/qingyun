'use strict';

function fail(code) {
  throw new Error(code);
}

function createAccountRuntimeRegistry(options) {
  if (!options || typeof options !== 'object') {
    fail('H2I49_RUNTIME_REGISTRY_OPTIONS_REQUIRED');
  }
  if (typeof options.getProfile !== 'function') {
    fail('H2I49_GET_PROFILE_REQUIRED');
  }
  if (typeof options.listProfiles !== 'function') {
    fail('H2I49_LIST_PROFILES_REQUIRED');
  }
  if (typeof options.createRuntime !== 'function') {
    fail('H2I49_CREATE_RUNTIME_REQUIRED');
  }

  const getProfile = options.getProfile;
  const listProfiles = options.listProfiles;
  const createRuntime = options.createRuntime;
  const entries = new Map();
  const webContentsToAccount = new Map();
  let selectedAccountId = null;

  function validateAccountId(accountId) {
    if (typeof accountId !== 'string' || !accountId.trim()) {
      fail('H2I49_INVALID_ACCOUNT_ID');
    }
    return accountId;
  }

  function getEntry(accountId) {
    return entries.get(validateAccountId(accountId));
  }

  function isRunning(accountId) {
    return getEntry(accountId)?.state === 'running';
  }

  async function start(accountId) {
    const id = validateAccountId(accountId);
    const profile = getProfile(id);
    if (!profile || profile.id !== id) {
      fail('H2I49_UNKNOWN_ACCOUNT');
    }

    const current = entries.get(id);
    if (current?.state === 'running') {
      return current.runtime;
    }
    if (current?.state === 'starting') {
      return current.startPromise;
    }
    if (current?.state === 'stopping') {
      await current.stopPromise;
      return start(id);
    }
    if (current?.state === 'error') {
      fail('H2I49_RUNTIME_NEEDS_STOP_AFTER_CLOSE_FAILURE');
    }

    const entry = {
      state: 'starting',
      runtime: undefined,
      startPromise: undefined,
      stopPromise: undefined,
      error: undefined,
    };
    entries.set(id, entry);

    entry.startPromise = (async () => {
      let runtime;
      try {
        runtime = await createRuntime(profile);
        if (
          !runtime ||
          !Number.isSafeInteger(runtime.webContentsId) ||
          runtime.webContentsId <= 0 ||
          typeof runtime.close !== 'function'
        ) {
          fail('H2I49_RUNTIME_CONTRACT_INVALID');
        }
        if (webContentsToAccount.has(runtime.webContentsId)) {
          fail('H2I49_DUPLICATE_WEB_CONTENTS_BINDING');
        }

        entry.runtime = runtime;
        entry.state = 'running';
        webContentsToAccount.set(runtime.webContentsId, id);
        return runtime;
      } catch (error) {
        if (runtime && typeof runtime.close === 'function') {
          try {
            await runtime.close();
          } catch {
            // Preserve the original startup failure.
          }
        }
        if (entries.get(id) === entry) {
          entries.delete(id);
        }
        throw error;
      } finally {
        entry.startPromise = undefined;
      }
    })();

    return entry.startPromise;
  }

  async function stop(accountId) {
    const id = validateAccountId(accountId);
    const entry = entries.get(id);
    if (!entry) {
      return false;
    }
    if (entry.state === 'starting') {
      await entry.startPromise;
      return stop(id);
    }
    if (entry.state === 'stopping') {
      return entry.stopPromise;
    }
    if (entry.state !== 'running' && entry.state !== 'error') {
      fail('H2I49_RUNTIME_STATE_INVALID');
    }

    const runtime = entry.runtime;
    if (runtime && Number.isSafeInteger(runtime.webContentsId)) {
      webContentsToAccount.delete(runtime.webContentsId);
    }
    entry.state = 'stopping';

    entry.stopPromise = (async () => {
      try {
        if (runtime) {
          await runtime.close();
        }
        entries.delete(id);
        return true;
      } catch (error) {
        entry.state = 'error';
        entry.error = error;
        throw error;
      } finally {
        entry.stopPromise = undefined;
      }
    })();

    return entry.stopPromise;
  }

  function select(accountId) {
    if (accountId !== null) {
      const id = validateAccountId(accountId);
      const profile = getProfile(id);
      if (!profile || profile.id !== id) {
        fail('H2I49_UNKNOWN_ACCOUNT');
      }
      selectedAccountId = id;
    } else {
      selectedAccountId = null;
    }
    return {
      selectedAccountId,
      running: selectedAccountId ? isRunning(selectedAccountId) : false,
    };
  }

  function resolveSender(webContentsId) {
    if (!Number.isSafeInteger(webContentsId) || webContentsId <= 0) {
      fail('H2I49_IPC_SENDER_NOT_BOUND');
    }
    const accountId = webContentsToAccount.get(webContentsId);
    if (!accountId) {
      fail('H2I49_IPC_SENDER_NOT_BOUND');
    }
    const entry = entries.get(accountId);
    if (!entry || entry.state !== 'running' || !entry.runtime) {
      fail('H2I49_ACCOUNT_RUNTIME_NOT_RUNNING');
    }
    return Object.freeze({
      accountId,
      profile: getProfile(accountId),
      runtime: entry.runtime,
    });
  }

  function getRuntime(accountId) {
    const entry = getEntry(accountId);
    return entry?.state === 'running' ? entry.runtime : undefined;
  }

  async function stopAll() {
    const ids = Array.from(entries.keys());
    const results = await Promise.allSettled(ids.map(id => stop(id)));
    return results;
  }

  function snapshot() {
    const profiles = listProfiles();
    return Object.freeze({
      selectedAccountId,
      runningCount: Array.from(entries.values()).filter(
        entry => entry.state === 'running'
      ).length,
      accounts: profiles.map(profile => Object.freeze({
        id: profile.id,
        label: profile.label,
        running: isRunning(profile.id),
        state: entries.get(profile.id)?.state || 'stopped',
      })),
    });
  }

  return Object.freeze({
    start,
    stop,
    stopAll,
    select,
    isRunning,
    getRuntime,
    resolveSender,
    snapshot,
  });
}

module.exports = { createAccountRuntimeRegistry };
