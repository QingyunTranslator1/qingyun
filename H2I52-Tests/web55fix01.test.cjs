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
  const sender=Object.assign(new EventEmitter(),{getZoomFactor:()=>1});
  const children=new Set();
  const host=Object.assign(new EventEmitter(),{webContents:sender,isDestroyed:()=>false,
    getContentSize:()=>[1200,800],contentView:{
      addChildView:v=>children.add(v),removeChildView:v=>children.delete(v)}});
  const BrowserWindow={fromWebContents:()=>host};
  class WebContentsView extends EventEmitter {
    constructor(options){
      super();windows.push(this);
      const dir=options.webPreferences.session.storagePath;
      assert.equal(path.dirname(dir),path.join(base,'WA55'));
      assert.match(path.basename(dir),/^[a-f0-9]{32}$/);
      this.dir=dir;
      this.webContents=Object.assign(new EventEmitter(),{
        session:{setUserAgent:v=>this.sessionUA=v,setPermissionCheckHandler(){},setPermissionRequestHandler(){}},
        send(){},isDestroyed:()=>false,loadURL:url=>this.loadURL(url),
        close:()=>this.webContents.emit('destroyed'),
        setUserAgent:v=>this.ua=v,setWindowOpenHandler(){}
      });
    }
    setBounds(rect){this.bounds=rect;}

    async loadURL(url){
      assert.equal(this.ua,this.sessionUA);
      assert.match(this.ua,/Chrome\/140\.0\.7339\.6 Safari/);
      assert.equal(url,'https://web.whatsapp.com/');
      this.webContents.emit('did-navigate',{},url,statuses.shift());
    }
  }
  const second='21223344-1234-1234-1234-123456789012';
  const web=create({locked:()=>false,accounts:()=>[id,second].map(id=>({id,platformId:'whatsapp',label:id})),
    electron:{app,session,BrowserWindow,WebContentsView,chromeVersion:'140.0.7339.6'}});
  assert.deepEqual(await web.open(id,sender),{ok:false,status:400});

  assert.deepEqual(await web.open(id,sender),{ok:true});
  const bounds={x:410,y:140,width:900,height:700};
  web.layout(id,bounds,sender);
  assert.deepEqual(windows[0].bounds,{x:410,y:140,width:790,height:660});
  assert.ok(children.has(windows[0]));
  web.layout(null,null,sender);
  assert.equal(children.size,0);
  web.layout(id,bounds,sender);
  assert.deepEqual(await web.open(id,sender),{ok:true});
  assert.equal(windows.length,1);
  web.close(id);
  assert.equal(children.size,0);
  statuses.push(200);
  await web.open(id,sender);
  assert.equal(windows[1].dir,windows[0].dir);
  web.close(id);
  app.getPath=()=>path.join(base,'employees-v1','local','b'.repeat(64),'QingyunSignalPilot','pilot-primary');
  statuses.push(200);
  await web.open(id,sender);
  assert.notEqual(windows[2].dir,windows[0].dir);
  await t.test('Fix04 switches embedded accounts without overlapping or closing the active chat',async()=>{
    web.layout(id,bounds,sender);
    statuses.push(200);
    await web.open(second,sender);
    web.layout(second,bounds,sender);
    assert.notEqual(windows[2].dir,windows[3].dir);
    assert.deepEqual([...children],[windows[3]]);
    web.layout(id,bounds,sender);
    web.close(second);
    assert.deepEqual([...children],[windows[2]]);
    host.emit('closed');
    assert.equal(children.size,0);
  });
});

