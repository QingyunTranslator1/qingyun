'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');

function fix01(root,patch) {
  const main='app/main.main.ts';
  const source=fs.readFileSync(path.join(root,main),'utf8');
  const from=source.indexOf('async function requestShutdown() {');
  const to=source.indexOf('function getWindowDebugInfo()',from);
  assert(from>0 && to>from);
  patch(main,[
    ['统一工作台 H2I.53','统一工作台 H2I.53 Fix01'],
    ['type QingyunWorkspaceRuntime = {',`type QingyunWorkspaceRuntime = {
  diagnostic: (id:string, code:string, blocked:boolean)=>void;`],
    ['    resolve: (webContentsId: number) => MainSQL;',`    resolve: (webContentsId: number) => MainSQL;
    resolveEntry: (webContentsId:number)=>{accountId:string;sql:MainSQL};`],
    ['const qingyunSignalProfiles = qingyunProfileRegistry.list();',`const qyGuard = (require(join(rootDir,'qingyun-shell','translate','account-guard.cjs')) as {
  createGuard: (options:{ipc:typeof ipc;changed:(id:string,code:string,blocked:boolean)=>void})=>{
    inspect:(id:string,db:MainSQL)=>Promise<void>;
    busy:()=>boolean;
    scan:(profiles:ReadonlyArray<{id:string;profilePath:string;kind:string}>,
      open:(p:{id:string;profilePath:string;kind:string})=>Promise<MainSQL>,
      close:(db:MainSQL)=>Promise<void>)=>Promise<void>;
    bind:(profile:{id:string;profilePath:string},contents:Electron.WebContents,db:MainSQL)=>void;
    unbind:(id:string,contents:Electron.WebContents)=>void;
    verify:(id:string,contents:Electron.WebContents,db:MainSQL)=>void;
    confirm:(contents:Electron.WebContents,aci:unknown,registered:boolean,self?:boolean)=>boolean;
    assertAllowed:(id:string)=>void;
    owns:(id:string,contents:Electron.WebContents,aci:unknown)=>boolean;
    denied:(id:string)=>boolean;
    stop:(contents:Electron.WebContents)=>Promise<void>;
  };
}).createGuard({ipc,changed:(id,code,blocked)=>{
  qingyunWorkspace.diagnostic(id,code,blocked);
  if (blocked) {
    if (qingyunSignalAccountId===id) qingyunDetachSignalView();
    const runtime=qingyunRuntimeRegistry.getRuntime(id);
    if (runtime) {
      void qingyunWorkspace.changeRunning(id,false,qingyunStopSignalView,qingyunAttachSignalView)
        .catch(()=>log.warn('QY53 account shutdown needs attention'))
        .finally(()=>qyRefreshCards());
    }
  }
  qyRefreshCards();
}});
function qyRefreshCards():void {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('h2i50:account-profile-updated');
  }
}
ipc.handle('qy53:identity',(event,aci:unknown,registered:boolean,self?:boolean)=>{
  if (event.senderFrame!==event.sender.mainFrame || !new URL(event.sender.getURL()).pathname.endsWith('/background.html')) return false;
  return qyGuard.confirm(event.sender,aci,registered,self);
});
const qingyunSignalProfiles = qingyunProfileRegistry.list();`],
    ['  const activeSql = accountSql;',`  const activeSql = accountSql;
    await qyGuard.inspect(profile.id,activeSql);`],
    ["    const accountSession = viewContents.session;",`    const accountSession = viewContents.session;
    qyGuard.bind(profile,viewContents,activeSql);
    qy53.watchSignal(profile.id,viewContents,(aci:unknown)=>{
      if (!qyGuard.owns(profile.id,viewContents,aci)) return false;
      const binding=qingyunAccountBindingsById.get(profile.id);
      const route=qingyunSqlRouter.resolveEntry(viewContents.id);
      return binding?.webContentsId===viewContents.id && binding.session===viewContents.session &&
        binding.sql===activeSql && route.accountId===profile.id && route.sql===activeSql &&
        qingyunRuntimeRegistry.getRuntime(profile.id)?.view.webContents===viewContents;
    });
    viewContents.once('destroyed',()=>qyGuard.unbind(profile.id,viewContents));`],
    ['    await safeLoadURL(view, signalUrl);',`    await safeLoadURL(view, signalUrl);
    qyGuard.assertAllowed(profile.id);`],
    ["        closeStage = 'close-signal-renderer';",`        closeStage = 'close-signal-renderer';
        await qyGuard.stop(viewContents);`],
    ['    if (accountWebContents && !accountWebContents.isDestroyed()) { accountWebContents.close(); }',`    if (accountWebContents) qyGuard.unbind(profile.id,accountWebContents);
    if (accountWebContents && !accountWebContents.isDestroyed()) { accountWebContents.close(); }`],
    ['  if (qingyunSignalView && qingyunSignalView !== view && qingyunSignalAttached) {',`  qyGuard.verify(accountId,view.webContents,runtime.sql);
  const binding=qingyunAccountBindingsById.get(accountId);
  const route=qingyunSqlRouter.resolveEntry(view.webContents.id);
  if (route.accountId!==accountId || route.sql!==runtime.sql || binding?.webContentsId!==runtime.webContentsId ||
      binding.session!==view.webContents.session || binding.sql!==runtime.sql) {
    qingyunDetachSignalView();
    throw Error('QY53_ROUTE');
  }
  if (qingyunSignalView && qingyunSignalView !== view && qingyunSignalAttached) {`],
    ['    if (!profile || typeof profile !== "object") { return; }',`    if (!profile || typeof profile !== "object" || qyGuard.denied(accountId) ||
        qingyunRuntimeRegistry.getRuntime(accountId)!==runtime) { return; }`],
    ["    'employee': async () => qy52Session.summary(),",`    'employee': async () => qy52Session.summary(),
    'check-associations': async () => {
      if (qingyunRuntimeRegistry.snapshot().accounts.some(a=>a.state!=='stopped')) throw Error('QY53_BUSY');
      await qyGuard.scan(qingyunProfileRegistry.list(),async p=>{
        if (p.kind==='legacy') {
          const result=await sqlInitPromise;
          if (!result || result.error) throw Error('QY53_PRIMARY');
          return sql;
        }
        const key=qingyunProfileRegistry.getSqlKey(p.id);
        const db=new MainSQL(1);
        try {
          await db.initialize({appVersion:app.getVersion(),cdn0Url:config.get<string>('cdn.0'),
            configDir:p.profilePath,key,logger:log});
          return db;
        } catch {
          await db.close().catch(()=>undefined);
          throw Error('QY53_UNREADABLE');
        }
      },db=>db.close());
      return qingyunWorkspace.snapshot();
    },`],
    ["      if (!qingyunTrustedShell(event)) { return { ok: false, code: 'DENIED' }; }",`      if (!qingyunTrustedShell(event)) { return { ok: false, code: 'DENIED' }; }
      if (qyGuard.busy() && !['snapshot','employee'].includes(name)) return {ok:false,code:'QY53_BUSY'};`],
    ['  await qingyunRuntimeRegistry.start(accountId);',`  qyGuard.assertAllowed(accountId);
  await qingyunRuntimeRegistry.start(accountId);
  if (qyGuard.denied(accountId)) {
    await qingyunRuntimeRegistry.stop(accountId);
    qyGuard.assertAllowed(accountId);
  }`],
    ["    'start-account': async id => qingyunWorkspace.changeRunning(String(id), true, qingyunStartSignalView, qingyunAttachSignalView),",`    'start-account': async id => {
      const key=String(id);
      const account=qingyunWorkspace.getAccount(key);
      if (account.platformId!=='signal') throw Error('H2I50_PLATFORM_ADAPTER_NOT_CONNECTED');
      qyGuard.assertAllowed(key);
      if (qingyunSignalAccountId!==key) qingyunDetachSignalView();
      qingyunWorkspace.selectAccount(key);
      if (qingyunWorkspace.isRunning(key,'signal')) {
        qingyunAttachSignalView(key);
        return qingyunWorkspace.snapshot();
      }
      return qingyunWorkspace.changeRunning(key,true,qingyunStartSignalView,qingyunAttachSignalView);
    },`],
    ['      qingyunWorkspace.selectAccount(String(id));',`      if (account.platformId==='signal') qyGuard.assertAllowed(account.id);
      qingyunWorkspace.selectAccount(String(id));`],
    [source.slice(from,to),`async function requestShutdown():Promise<void> {
  await Promise.all(qingyunRuntimeRegistry.snapshot().accounts.map(async ({id})=>{
    const runtime=qingyunRuntimeRegistry.getRuntime(id);
    if (runtime) await qyGuard.stop(runtime.view.webContents);
  }));
}

`],
    ["ipc.on('get-config', async event => {",`ipc.on('get-config', async event => {
  // Startup config is synchronous to the renderer. Bind to the sender before
  // awaiting theme resolution, never use the currently selected account.
  const sender=event.sender;
  let profileDir=app.getPath('userData');
  let owner:string|undefined;
  try { owner=qingyunSqlRouter.resolveEntry(sender.id).accountId; }
  catch {
    if (sender.getURL().split('?')[0]?.endsWith('/background.html')) {
      event.returnValue=null;
      return;
    }
  }
  if (owner) {
    const b=qingyunAccountBindingsById.get(owner);
    if (!b || sender.session!==b.session || b.sql!==qingyunSqlRouter.resolve(sender.id)) {
      event.returnValue=null;
      return;
    }
    profileDir=qingyunProfileRegistry.getAccount(owner).profilePath;
  }`],
    ["    rendererLogFilePath: join(app.getPath('userData'), 'logs', 'app.log'),",
     "    rendererLogFilePath: join(profileDir, 'logs', 'app.log'),"],
    ["    userDataPath: app.getPath('userData'),","    userDataPath: profileDir,"],
    ["    failureStage = 'switch-to-signal-platform';",`    failureStage = 'four-account-isolation';
    const more = [qingyunProfileRegistry.createAccount('CI account C'),qingyunProfileRegistry.createAccount('CI account D')];
    const extra = [];
    for (const p of more) {
      qingyunWorkspace.createAccount(p.label,'default','signal',p.id);
      extra.push(await qingyunRuntimeRegistry.start(p.id));
    }
    const all = [firstRuntime,secondRuntime,...extra];
    const ids = [firstId,secondId,...more.map(p=>p.id)];
    const values = ['account-a','account-b','account-c','account-d'];
    for (const [i,r] of all.entries()) {
      const id=ids[i];
      const value=values[i];
      if (!id || !value) throw Error('H2I49_FIX01_TEST_DATA');
      qyGuard.verify(id,r.view.webContents,r.sql);
      if (i>=2) await r.sql.sqlWrite('createOrUpdateItem',{id:'preferred-video-input-device',value});
    }
    const observed = await Promise.all(all.map(async r=>{
      const db=qingyunSqlRouter.resolve(r.view.webContents.id);
      return (await db.sqlRead('getItemById','preferred-video-input-device'))?.value;
    }));
    report.fourAccountsIsolated=new Set(all.map(r=>r.view.webContents.session)).size===4 &&
      new Set(all.map(r=>r.sql)).size===4 && observed.every((value,i)=>value===values[i]);
    for (const p of more) await qingyunRuntimeRegistry.stop(p.id);
    failureStage = 'switch-to-signal-platform';`]
  ]);
  patch('ts/background.preload.ts',[
    ['    first = false;\n\n    restoreRemoteConfigFromStorage({',`    first = false;
    if (!await ipcRenderer.invoke('qy53:identity',itemStorage.user.getAci(),Registration.isDone())) return;

    restoreRemoteConfigFromStorage({`],
    ['    if (isCoreDataValid && Registration.everDone()) {',`    if (!await ipcRenderer.invoke('qy53:identity',itemStorage.user.getAci(),Registration.isDone(),isCoreDataValid)) return;
    if (isCoreDataValid && Registration.everDone()) {`],
    ["  accountManager.addEventListener('endRegistration', () => {",`  accountManager.addEventListener('endRegistration', () => {
    void ipcRenderer.invoke('qy53:identity',itemStorage.user.getAci(),Registration.isDone()).catch(()=>undefined);`]
  ]);
}
module.exports={fix01};
