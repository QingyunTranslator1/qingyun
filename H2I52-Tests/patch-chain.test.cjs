'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { stripTypeScriptTypes } = require('node:module');
const {apply} = require('../H2I52-Build/apply.cjs');

const lab = path.resolve(__dirname, '..');
const patch = name => path.join(lab,'H2I52-Patches',name+'.cjs');
// Exercise actual host patch fragments offline. The synthetic upstream stubs
// below only supply anchors, not a substitute for Signal or its type checks.
for (const newline of ['\n','\r\n']) {
  test('offline host patch chain and builder ' + JSON.stringify(newline), t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'qy51-build-'));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const main=path.join(root,'app/main.main.ts');
    const shell=path.join(root,'qingyun-shell');
    for(const dir of ['app','ts','qingyun-shell']) fs.mkdirSync(path.join(root,dir));
    fs.writeFileSync(path.join(root,'ts/background.preload.ts'),"import lodash from 'lodash';\nwindow.startApp = startApp;\n");
    const old=fs.readFileSync(patch('h2i48-patch'),'utf8').replaceAll('\r\n','\n');
    const literal=old.split('const runtime = [')[1].split("].join('\\n');")[0];
    const host=vm.runInNewContext('['+literal+']',{}, {timeout:1000}).join('\n');
    const input=[
      "import { randomBytes, randomUUID } from 'node:crypto';",
      'let qingyunSignalView: WebContentsView | undefined;',
      'let qingyunSignalAccountId: string | undefined;',
      "let qingyunSignalWebPreferences: BrowserWindowConstructorOptions['webPreferences'];",
      'let qingyunSignalStartPromise: Promise<void> | undefined;',
      'let qingyunSignalAttached = false;',
      'let qingyunWorkspaceIpcRegistered = false;',
      'let qingyunSignalProfileOwnerId: string | undefined;',
      'let qingyunSignalProfileLabel: string | undefined;',
      'let mainWindowCreated = false;',
      host,
      'if (OS.isWindows()) {}',
      "mainWindow.setTitle('青云翻译器 · 统一工作台');",
      ...Array(5).fill('new BrowserWindow(options);'),
      'async function fakeUpstream() {',
      '    qingyunDisposeSignalView();',
      '      qingyunSignalView?.webContents.send(event);',
      '  sqlChannels.initialize(sql);',
      '    await sql.close();',
      '  await qingyunRunH2I48Smoke();',
      '}'
    ].join('\n');
    fs.writeFileSync(main,input.replaceAll('\n',newline));
    for (const script of ['h2i49-patch-main','h2i50-shell-patch','h2i50-audit']) {
      execFileSync(process.execPath,[patch(script),root,lab],{stdio:'pipe'});
    }
    apply(root);
    const code=fs.readFileSync(main,'utf8');
    stripTypeScriptTypes(code);
    assert.ok(fs.existsSync(path.join(shell,'employee','fix01.cjs')));
    assert.ok(code.includes("webPreferences.session = qyFix.sessionFor(app.getPath('userData'), profile.partition)"));
    assert.ok(code.includes("qyFix.watch(hostWindow, viewContents"));
    assert.ok(code.includes("if (focused) { view.webContents.focus(); }"));
    assert.ok(!code.includes("viewContents.send('set-window-focus', true)"));
    assert.match(code,/randomUUID: \(\) => qingyunWorkspace.allocateProfileId/);
    assert.match(code,/restoreSignalAccount\(profile.label, profile.id\)/);
    assert.match(code,/addSignalAccount\(name, groupId,/);
    assert.match(code,/changeRunning\(String\(id\), true/);
    assert.match(code,/changeRunning\(String\(id\), false/);
    assert.equal(code.split('qingyunWorkspace.backToList();').length,4);
    assert.doesNotMatch(code,/qingyunWorkspace\.(startAccount|stopAccount)\(account.id\)/);
    assert.throws(()=>apply(root),/unexpected source/);
    const {UnifiedWorkspace}=require(path.join(shell,'workspace.cjs'));
    assert.equal(new UnifiedWorkspace(root).snapshot().version,3);
    for (const version of [44,48,49]) {
      const file='h2i'+version+'-pilot-builder.cjs';
      fs.copyFileSync(path.join(lab,'H2I52-Base'+version,file),path.join(root,file));
    }
    fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({build:{win:{},files:[],directories:{}}}));
    const cfg=require(path.join(root,'h2i52-pilot-builder.cjs'));
    assert.ok(cfg.files.includes('qingyun-shell/**'));
    assert.equal(cfg.extraMetadata.main,'qingyun-shell/employee/bootstrap.cjs');
    assert.ok(fs.existsSync(path.join(root,cfg.extraMetadata.main)));
    assert.match(code,/qy52Session\.locked\(\)/);
    assert.match(code,/qy52Session\.logout\(\(\) => qingyunRuntimeRegistry\.stopAll\(\)\)/);
    assert.equal(cfg.appId,'com.qingyun.translator.desktop');
    assert.ok(cfg.files.includes('h2i49/**'));
    assert.equal(cfg.productName,'青云翻译器');
    assert.equal(cfg.extraMetadata.productName,cfg.productName);
    const workflow=fs.readFileSync(path.join(lab,'.github/workflows/H2I52-Windows.yml'),'utf8');
    assert.ok(workflow.includes(cfg.directories.output+'/win-unpacked/'+cfg.win.executableName+'.exe'));
    for (const [,file] of workflow.matchAll(/qingyun-lab\/([\w./-]+\.cjs)/g)) {
      assert.ok(fs.existsSync(path.join(lab,file)),file);
    }
  });
}
