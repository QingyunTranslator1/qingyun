'use strict';

// A signalcaptcha callback has no workspace account ID. Allow one browser
// handoff at a time and remember its exact originating frame, not the selection.
const {createHash}=require('node:crypto');
const chat = 'https://signalcaptchas.org/challenge/generate.html';
const registration = 'https://signalcaptchas.org/registration/generate.html';
function install({ipc,open,active,live,notice,record}) {
  const views=new Map();
  const delivered=new Set();
  let handoff;
  function valid(row,starting=false) {
    const wc=row.view;
    if (wc.isDestroyed() || views.get(wc)!==row || !live(row.id,wc,starting)) return false;
    const url=new URL(wc.getURL());
    return url.protocol==='file:' && url.pathname.endsWith('/background.html');
  }
  ipc.on('challenge:request',(event,request)=>{
    const row=views.get(event.sender);
    if (!row || event.senderFrame!==event.sender.mainFrame ||
        !Number.isSafeInteger(request?.seq) || request.seq<0 || !valid(row,true)) return;
    row.pending.add(request.seq);
    record('request',row.view.id);
  });
  function clear(row) {
    row.pending.clear();
    // Do not reassign an outstanding browser response to another window.
    if (handoff?.row===row) handoff.discard=true;
  }
  async function navigate(row,url) {
    const wc=row.view;
    if (!valid(row) || !active(row.id,wc)) return;
    if (url!==chat && url!==registration) {
      if (/^https?:\/\//iu.test(url) && new URL(url).hostname!=='signalcaptchas.org') {
        await open(url);
      }
      return;
    }
    if (!row.pending.size) {
      record('missing-request',wc.id);
      notice('未找到当前窗口的验证请求，请返回 Signal 检查验证状态。');
      return;
    }
    if (handoff) {
      notice('已有验证页面正在等待返回。请先完成原验证。若已关闭该页面，请关闭旧验证标签页并重启工作台。');
      return;
    }
    const attempt={row,frame:wc.mainFrame,seq:[...row.pending],discard:false};
    handoff=attempt;
    record('browser-request',wc.id);
    try {
      await open(url);
      record('browser-dispatched',wc.id);
    } catch {
      if (handoff!==attempt) return;
      handoff=undefined;
      record('browser-failed',wc.id);
      notice('无法打开官方验证网页，请检查系统默认浏览器。当前账号已保留。');
    }
  }
  function attach(id,view) {
    const row={id,view,pending:new Set()};
    views.set(view,row);
    const number=view.id;
    function route(url) {
      void navigate(row,url).catch(()=>record('navigation-failed',number));
    }
    view.on('will-navigate',(event,url)=>{
      event.preventDefault();
      route(event.url || url);
    });
    view.setWindowOpenHandler(({url})=>{
      route(url);
      return {action:'deny'};
    });
    // Only a committed main-frame replacement invalidates the previous
    // document. A cancelled navigation to the browser must keep its waiter.
    view.on('did-navigate',()=>clear(row));
    view.on('unresponsive',()=>record('unresponsive',number));
    view.on('render-process-gone',(_event,details)=>{
      clear(row);
      record('renderer-gone '+details.reason+' exit='+details.exitCode,number);
    });
    view.once('destroyed',()=>{ clear(row); views.delete(view); });
  }
  function handleCaptcha(captcha) {
    const attempt=handoff;
    if (!attempt || typeof captcha!=='string' || !captcha) return;
    const digest=createHash('sha256').update(captcha).digest('hex');
    if (delivered.has(digest)) return;
    delivered.add(digest);
    if (delivered.size>64) delivered.delete(delivered.values().next().value);
    handoff=undefined;
    const {row,frame,seq,discard}=attempt;
    try {
      if (discard || !valid(row) || frame!==row.view.mainFrame) {
        record('stale-return',0);
        return;
      }
      for (const n of seq) {
        if (row.pending.delete(n)) row.view.send('challenge:response',{seq:n,data:{captcha}});
      }
      record('returned',row.view.id);
    } catch { record('return-failed',0); }
  }
  return {attach,handleCaptcha};
}
module.exports={install};
