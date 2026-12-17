'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {create,browserAgent,allowed}=require('../H2I53/core/whatsapp.cjs');

test('Fix02 grants persistent storage only to WhatsApp first-party origin',async t=>{
  const fs=require('node:fs'),path=require('node:path');
  const base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wa55-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const app={getPath(name){
    assert.equal(name,'userData');
    return path.join(base,'employees-v1','local','a'.repeat(64),'QingyunSignalPilot','pilot-primary');
  }};
  const session={fromPath:storagePath=>({storagePath})};
  const id='11223344-1234-1234-1234-123456789012';
  let check,request;
  const sender=Object.assign(new EventEmitter(),{getZoomFactor:()=>1});
  const children=new Set();
  const host=Object.assign(new EventEmitter(),{webContents:sender,isDestroyed:()=>false,
    getContentSize:()=>[1200,800],contentView:{
      addChildView:v=>children.add(v),removeChildView:v=>children.delete(v)}});
  const BrowserWindow={fromWebContents:()=>host};
  class WebContentsView extends EventEmitter {
    constructor(options){
      super();
      assert.equal(options.webPreferences.partition,undefined);
      const isolated=options.webPreferences.session;
      assert.equal(path.dirname(isolated.storagePath),path.join(base,'WA55'));
      this.webContents=Object.assign(new EventEmitter(),{
        session:Object.assign(isolated,{
          setUserAgent:v=>this.sessionUA=v,
          setPermissionCheckHandler:fn=>check=fn,
          setPermissionRequestHandler:fn=>request=fn
        }),
        isDestroyed:()=>false,loadURL:url=>this.loadURL(url),
        close:()=>this.webContents.emit('destroyed'),
        setUserAgent:v=>this.ua=v,setWindowOpenHandler(){}
      });
    }
    setBounds(rect){this.bounds=rect;}

    async loadURL(url){
      assert.equal(this.ua,this.sessionUA);
      assert.equal(this.ua,'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.6 Safari/537.36');
      assert.equal(url,'https://web.whatsapp.com/');
      this.webContents.emit('did-navigate',{},url,200);
    }
  }
  const win=create({locked:()=>false,accounts:()=>[{id,platformId:'whatsapp',label:'1'}],
    electron:{app,session,BrowserWindow,WebContentsView,chromeVersion:'140.0.7339.6'}});
  assert.deepEqual(await win.open(id,sender),{ok:true});
  assert.equal(check({},'persistent-storage','https://web.whatsapp.com'),true);
  assert.equal(check({},'persistent-storage','https://evil.example'),false);
  assert.equal(check({},'notifications','https://web.whatsapp.com'),false);
  let granted;
  request({},'persistent-storage',v=>granted=v,{requestingUrl:'https://web.whatsapp.com/'});
  assert.equal(granted,true);
  request({},'persistent-storage',v=>granted=v,{requestingUrl:'https://evil.example/'});
  assert.equal(granted,false);
  request({},'media',v=>granted=v,{requestingUrl:'https://web.whatsapp.com/'});
  assert.equal(granted,false);
});
test('Fix02 checks the WhatsApp origin and Chromium UA',()=>{
  assert.equal(browserAgent('140.0.7339.6').includes('Electron'),false);
  assert.match(browserAgent('140.0.7339.6'),/Chrome\/140\.0\.7339\.6/);
  assert.equal(allowed('https://web.whatsapp.com/path'),true);
  assert.equal(allowed('https://web.whatsapp.com.evil.example/'),false);
});

