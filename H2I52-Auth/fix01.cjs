'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

function directoryExists(dir) {
  const stat = fs.lstatSync(path.toNamespacedPath(dir), {throwIfNoEntry:false});
  if (!stat) return false;
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('QY52_UNSAFE_SESSION_DIRECTORY');
  return true;
}

// Keep the SQL, attachment and primary profile locations unchanged. Shorten
// Chromium's isolated storage root without merging employees or accounts.
function prepareStorage(primary, partition) {
  const base = path.resolve(primary, '../../../../..');
  const [,mode,key] = path.relative(base, primary).split(path.sep);
  if (!['local','firebase'].includes(mode) || !/^[a-f0-9]{64}$/.test(key) ||
      primary !== path.join(base,'employees-v1',mode,key,'QingyunSignalPilot','pilot-primary') ||
      !/^persist:qingyun-signal-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(partition)) {
    throw Error('QY52_INVALID_SESSION_SCOPE');
  }
  const name = partition.slice('persist:'.length).toLowerCase();
  const digest = createHash('sha256').update(JSON.stringify([mode,key,name])).digest('hex').slice(0,32);
  const root = path.join(base,'QY52Sessions');
  if (!directoryExists(root)) fs.mkdirSync(root,{mode:0o700});
  const dest = path.join(root,digest);
  if (directoryExists(dest)) return dest;
  const parent = path.join(primary,'Partitions');
  const old = path.join(parent,name);
  if (!directoryExists(parent) || !directoryExists(old)) {
    fs.mkdirSync(dest,{mode:0o700});
    return dest;
  }
  // Publish a complete copy only. Never modify the legacy partition on failure.
  const temp = fs.mkdtempSync(path.join(root,'.copy-'));
  const staging = path.join(temp,'storage');
  try {
    fs.cpSync(path.toNamespacedPath(old),path.toNamespacedPath(staging),{
      recursive:true,force:false,errorOnExist:true,
      filter(src) {
        if (fs.lstatSync(src).isSymbolicLink()) throw Error('QY52_UNSAFE_SESSION_LINK');
        return true;
      }
    });
    fs.renameSync(staging,dest);
    return dest;
  } finally {
    fs.rmSync(temp,{recursive:true,force:true});
  }
}

function sessionFor(primary,partition) {
  const dir = prepareStorage(primary,partition);
  const {session} = require('electron');
  const isolated = session.fromPath(dir);
  if (isolated === session.defaultSession || !isolated.storagePath ||
      path.resolve(isolated.storagePath) !== dir) throw Error('QY52_STORAGE_MISMATCH');
  return isolated;
}

// Only the original pre-React splash gets a diagnostic. Never read chat data,
// bypass the IndexedDB check, reload a linked account or close its host.
const probe = `(async () => {
  const splash = document.querySelector('.app-loading-screen--before-app-load');
  if (!splash) return 'ready';
  const code = await Promise.race([
    Promise.resolve().then(() => indexedDB.databases()).then(() => 'START', () => 'IDB'),
    new Promise(resolve => setTimeout(() => resolve('IDB_TIMEOUT'), 2500))
  ]);
  if (!splash.isConnected) return 'ready';
  const message = splash.querySelector('.message-placeholder') || splash.appendChild(document.createElement('p'));
  message.textContent = 'Signal 启动超时，请关闭此账号后重试。诊断码 QY52-' + code;
  return code;
})()`;
const observedHosts = new WeakSet();
function watch(host,contents,isolated,warn,delay=45000) {
  if (!observedHosts.has(host)) {
    observedHosts.add(host);
    for (const event of ['minimize','hide','restore','close']) {
      host.on(event,()=>warn('[QY52-Fix01] host '+event));
    }
  }
  const prefix = '[QY52-Fix01] '+(isolated?'isolated':'primary')+' view='+contents.id+' ';
  const report = code => warn(prefix+code);
  for (const event of ['did-fail-load','preload-error','unresponsive','render-process-gone']) {
    contents.on(event,()=>report(event));
  }
  // An embedded Signal page must not reposition or resize the desktop host.
  contents.on('content-bounds-updated', event => event.preventDefault());
  const timer = setTimeout(async () => {
    if (contents.isDestroyed()) return;
    let deadline;
    try {
      const status = await Promise.race([
        contents.executeJavaScript(probe),
        new Promise(resolve=>{deadline=setTimeout(()=>resolve('NO_RESPONSE'),5000);})
      ]);
      if (!contents.isDestroyed() && status !== 'ready') {
        report(['START','IDB','IDB_TIMEOUT','NO_RESPONSE'].includes(status)?status:'UNKNOWN');
      }
    } catch {
      if (!contents.isDestroyed()) report('CHECK_FAILED');
    } finally { clearTimeout(deadline); }
  },delay);
  timer.unref();
  contents.once('destroyed',()=>clearTimeout(timer));
}
module.exports = {prepareStorage,sessionFor,watch};
