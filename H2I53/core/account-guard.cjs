'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {randomBytes, createHmac} = require('node:crypto');

function createGuard({ipc, changed, timeout=30000}) {
  const salt = randomBytes(32);
  const identities = new Map();
  const numbers = new Map();
  const states = new Map();
  const blocked = new Set();
  const shutdowns = new WeakMap();
  const routes = new Map();
  const compact = value => {
    if (typeof value !== 'string' || !value) return undefined;
    return createHmac('sha256',salt).update(value.toLowerCase().split('.')[0]).digest('hex');
  };
  function report(id,code,block=false) {
    if (block) blocked.add(id);
    else if (blocked.has(id)) return;
    if (states.get(id)===code) return;
    states.set(id,code);
    changed(id,code,blocked.has(id));
  }
  function assertAllowed(id) {
    if (blocked.has(id)) throw Error('QY53_'+states.get(id));
  }
  function deny(id,code) {
    report(id,code,true);
    assertAllowed(id);
  }
  function claim(id,identity,index=identities) {
    assertAllowed(id);
    const hash=compact(identity);
    if (!hash) return;
    if (index===identities && index.has(id) && index.get(id)!==hash) deny(id,'IDENTITY_CHANGED');
    index.set(id,hash);
    for (const [other,value] of index) {
      if (other!==id && value===hash) {
        report(other,'DUPLICATE',true);
        deny(id,'DUPLICATE');
      }
    }
  }
  async function inspect(id,sql) {
    assertAllowed(id);
    // No keys, tokens or message data. Numbers are compared locally. Signal stores the registration
    // markers as empty strings. Keep only per-process comparison hashes.
    const [user,done,ever,number]=await Promise.all(
      ['uuid_id','chromiumRegistrationDone','chromiumRegistrationDoneEver','number_id']
        .map(k=>sql.sqlRead('getItemById',k))
    );
    const value=user?.value;
    const registered=done?.value==='';
    if (value) claim(id,value);
    if (registered && value && number?.value) claim(id,number.value,numbers);
    if (!value && (registered || ever?.value==='' || identities.has(id))) {
      deny(id,registered?'INCOMPLETE':'UNLINKED');
    }
    if (value && !registered && ever?.value!=='') deny(id,'INCOMPLETE');
    report(id,value?(registered?'LOCAL':'UNLINKED'):'EMPTY');
  }
  // Check all existing profiles without creating views, QR codes, or empty DBs.
  // Use only the app's normal per-account database API. Never borrow a key.
  let scanning=false;
  async function scan(profiles,open,close) {
    if (scanning || routes.size) throw Error('QY53_BUSY');
    scanning=true;
    try {
      for (const p of profiles) {
        if (blocked.has(p.id)) continue;
        let db;
        try {
          const file=path.join(p.profilePath,'sql','db.sqlite');
          const stat=fs.lstatSync(file,{throwIfNoEntry:false});
          if (!stat && p.kind==='isolated' && fs.existsSync(path.join(p.profilePath,'qy-new'))) {
            report(p.id,'EMPTY');
            continue;
          }
          if (!stat || !stat.isFile() || !stat.size) deny(p.id,'MISSING');
          db=await open(p);
          await inspect(p.id,db);
        } catch {
          if (!blocked.has(p.id)) report(p.id,'UNREADABLE',true);
        } finally {
          if (db && p.kind!=='legacy') await close(db);
        }
      }
    } finally { scanning=false; }
  }
  function bind(profile,contents,sql) {
    const {id,profilePath}=profile;
    assertAllowed(id);
    const real=fs.realpathSync.native(profilePath);
    for (const row of routes.values()) {
      if (row.id===id || row.contents===contents || row.contents.id===contents.id ||
          row.contents.session===contents.session || row.sql===sql || path.relative(real,row.real)==='') {
        deny(id,'ROUTE');
      }
    }
    routes.set(id,{id,contents,sql,real,profilePath});
  }
  function verify(id,contents,sql) {
    assertAllowed(id);
    const row=routes.get(id);
    if (!row || row.contents!==contents || row.sql!==sql || contents.isDestroyed()) deny(id,'ROUTE');
  }
  function unbind(id,contents) {
    if (routes.get(id)?.contents===contents) routes.delete(id);
  }
  function confirm(contents,aci,registered,hasSelf) {
    const row=Array.from(routes.values()).find(v=>v.contents===contents);
    if (!row || contents.isDestroyed()) return false;
    const {id}=row;
    try {
      assertAllowed(id);
      if (identities.has(id) && !aci) deny(id,'INCOMPLETE');
      if (aci) claim(id,aci);
      if (aci && hasSelf===false && registered) deny(id,'SELF_MISSING');
      if (aci && registered && hasSelf===true) report(id,'VERIFIED');
      if (aci && !registered) report(id,'UNLINKED');
      return true;
    } catch { return false; }
  }
  function stop(contents) {
    if (shutdowns.has(contents)) return shutdowns.get(contents);
    const job=(async()=>{
      if (contents.isDestroyed()) return;
      const owner=Array.from(routes.values()).find(r=>r.contents===contents);
      const session=contents.session;
      const ok=await new Promise(resolve=>{
        const finish=value=>{
          clearTimeout(timer);
          ipc.removeListener('now-ready-for-shutdown',onReply);
          contents.removeListener('destroyed',gone);
          resolve(value);
        };
        const onReply=(event,error)=>{if (event.sender===contents) finish(!error);};
        const gone=()=>finish(false);
        const timer=setTimeout(()=>finish(false),timeout);
        ipc.on('now-ready-for-shutdown',onReply);
        contents.once('destroyed',gone);
        try { contents.send('get-ready-for-shutdown'); } catch { finish(false); }
      });
      try {
        session.flushStorageData();
        await session.cookies.flushStore();
      } catch { if (owner) report(owner.id,'FLUSH'); }
      if (!ok && owner) report(owner.id,'FLUSH');
    })();
    shutdowns.set(contents,job);
    return job;
  }
  function retire(id) {
    if (!id) return;
    identities.delete(id);
    numbers.delete(id);
    blocked.delete(id);
    states.delete(id);
    for (const other of blocked) {
      if (states.get(other)!=='DUPLICATE') continue;
      const conflict=[identities,numbers].some(index=>index.has(other) &&
        [...index].some(([key,value])=>key!==other && value===index.get(other)));
      if (!conflict) {
        blocked.delete(other);
        report(other,'RECHECK');
      }
    }
  }
  // Read-only check. An activity event must never claim a new identity.
  function owns(id,contents,aci){
    const row=routes.get(id);
    const who=compact(aci);
    return Boolean(who&&who===identities.get(id)&&row?.contents===contents&&
      !contents.isDestroyed()&&!blocked.has(id)&&states.get(id)!=='UNLINKED');
  }
  return {owns,retire,scan,busy:()=>scanning,bind,unbind,inspect,verify,assertAllowed,confirm,stop,
    denied:id=>blocked.has(id), status:id=>states.get(id)};
}
module.exports={createGuard};
