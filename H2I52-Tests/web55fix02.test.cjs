'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {create,browserAgent,allowed}=require('../H2I53/core/whatsapp.cjs');

test('Fix02 grants persistent storage only to WhatsApp first-party origin',async()=>{
  const id='11223344-1234-1234-1234-123456789012';
  let check,request;
  class BrowserWindow extends EventEmitter {
    constructor(options){
      super();
      assert.equal(options.webPreferences.partition,'persist:qy55-'+id);
      this.webContents=Object.assign(new EventEmitter(),{
        session:{
          setUserAgent:v=>this.sessionUA=v,
          setPermissionCheckHandler:fn=>check=fn,
          setPermissionRequestHandler:fn=>request=fn
        },
        setUserAgent:v=>this.ua=v,setWindowOpenHandler(){}
      });
    }
    show(){} focus(){} isDestroyed(){return false;}
    setTitle(s){this.title=s;}
    async loadURL(url){
      assert.equal(this.ua,this.sessionUA);
      assert.equal(this.ua,'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.6 Safari/537.36');
      assert.equal(url,'https://web.whatsapp.com/');
      this.webContents.emit('did-navigate',{},url,200);
    }
  }
  const win=create({locked:()=>false,accounts:()=>[{id,platformId:'whatsapp',label:'1'}],
    electron:{BrowserWindow,chromeVersion:'140.0.7339.6'}});
  assert.deepEqual(await win.open(id),{ok:true});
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
test('Fix02 preserves existing account partition and only removes Electron token from UA',()=>{
  assert.equal(browserAgent('140.0.7339.6').includes('Electron'),false);
  assert.match(browserAgent('140.0.7339.6'),/Chrome\/140\.0\.7339\.6/);
  assert.equal(allowed('https://web.whatsapp.com/path'),true);
  assert.equal(allowed('https://web.whatsapp.com.evil.example/'),false);
});
