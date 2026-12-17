'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {create}=require('../H2I53/core/whatsapp.cjs');
test('WA Fix01 sets both agents before navigation, reports HTTP failures and reuses login partition',async t=>{
  const fs=require('node:fs'),path=require('node:path');
  const base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wa-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const app={getPath:()=>path.join(base,'employees-v1','local','a'.repeat(64),'QingyunSignalPilot','pilot-primary')};
  const session={fromPath:storagePath=>({storagePath})};
  const id='11223344-1234-1234-1234-123456789012';
  const windows=[],statuses=[400,200];
  class BrowserWindow extends EventEmitter {
    constructor(options){
      super();windows.push(this);
      const dir=options.webPreferences.session.storagePath;
      assert.equal(path.dirname(dir),path.join(base,'WA55'));
      assert.match(path.basename(dir),/^[a-f0-9]{32}$/);
      this.dir=dir;
      this.webContents=Object.assign(new EventEmitter(),{
        session:{setUserAgent:v=>this.sessionUA=v,setPermissionCheckHandler(){},setPermissionRequestHandler(){}},
        setUserAgent:v=>this.ua=v,setWindowOpenHandler(){}
      });
    }
    show(){} focus(){} isDestroyed(){return false;}
    setTitle(s){this.title=s;}
    async loadURL(url){
      assert.equal(this.ua,this.sessionUA);
      assert.match(this.ua,/Chrome\/140\.0\.7339\.6 Safari/);
      assert.equal(url,'https://web.whatsapp.com/');
      this.webContents.emit('did-navigate',{},url,statuses.shift());
    }
  }
  const web=create({locked:()=>false,accounts:()=>[{id,platformId:'whatsapp',label:'1'}],
    electron:{app,session,BrowserWindow,chromeVersion:'140.0.7339.6'}});
  assert.deepEqual(await web.open(id),{ok:false,status:400});
  assert.match(windows[0].title,/HTTP 400/);
  assert.deepEqual(await web.open(id),{ok:true});
  assert.doesNotMatch(windows[0].title,/HTTP/);
  assert.deepEqual(await web.open(id),{ok:true});
  assert.equal(windows.length,1);
  windows[0].emit('closed');
  statuses.push(200);
  await web.open(id);
  assert.equal(windows[1].dir,windows[0].dir);
  windows[1].emit('closed');
  app.getPath=()=>path.join(base,'employees-v1','local','b'.repeat(64),'QingyunSignalPilot','pilot-primary');
  statuses.push(200);
  await web.open(id);
  assert.notEqual(windows[2].dir,windows[0].dir);
});

