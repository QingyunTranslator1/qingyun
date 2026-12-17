'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {create}=require('../H2I53/core/whatsapp.cjs');
test('WA Fix01 sets both agents before navigation, reports HTTP failures and reuses login partition',async()=>{
  const id='11223344-1234-1234-1234-123456789012';
  const windows=[],statuses=[400,200];
  class BrowserWindow extends EventEmitter {
    constructor(options){
      super();windows.push(this);
      assert.equal(options.webPreferences.partition,'persist:qy55-'+id);
      this.webContents=Object.assign(new EventEmitter(),{
        session:{setUserAgent:v=>this.sessionUA=v,setPermissionCheckHandler(){},setPermissionRequestHandler(){}},
        setUserAgent:v=>this.ua=v,setWindowOpenHandler(){}
      });
    }
    show(){} focus(){} isDestroyed(){return false;}
    setTitle(s){this.title=s;}
    async loadURL(url){
      assert.equal(this.ua,this.sessionUA);
      assert.match(this.ua,/Chrome\\/140\\.0\\.7339\\.6 Safari/);
      assert.equal(url,'https://web.whatsapp.com/');
      this.webContents.emit('did-navigate',{},url,statuses.shift());
    }
  }
  const web=create({locked:()=>false,accounts:()=>[{id,platformId:'whatsapp',label:'1'}],
    electron:{BrowserWindow,chromeVersion:'140.0.7339.6'}});
  assert.deepEqual(await web.open(id),{ok:false,status:400});
  assert.match(windows[0].title,/HTTP 400/);
  assert.deepEqual(await web.open(id),{ok:true});
  assert.doesNotMatch(windows[0].title,/HTTP/);
  assert.deepEqual(await web.open(id),{ok:true});
  assert.equal(windows.length,1);
});
