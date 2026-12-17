'use strict';
exports.apply=patch=>{
  patch('app/main.main.ts',[
    ['统一工作台 H2I.53 Fix02','统一工作台 H2I.55'],
    ["import { ChallengeMainHandler } from '../ts/main/challengeMain.main.ts';",''],
    [`const challengeHandler = new ChallengeMainHandler(
  config.has('hardcodedCaptchaForLocalTestingOnly')
    ? config.get<string>('hardcodedCaptchaForLocalTestingOnly')
    : undefined
);`,`const challengeHandler = (require(join(getAppRootDir(),'qingyun-shell','translate','verification.cjs')) as {
  install:(options:unknown)=>{attach:(id:string,view:Electron.WebContents)=>void;handleCaptcha:(value:string)=>void};
}).install({
  ipc,
  open:(url:string)=>shell.openExternal(url),
  active:(id:string,wc:Electron.WebContents)=>qingyunSignalAttached && qingyunSignalAccountId===id && qingyunSignalView?.webContents===wc,
  live:(id:string,wc:Electron.WebContents,starting:boolean)=>!qy52Session.locked() && !qyGuard.denied(id) &&
    qingyunAccountBindingsById.get(id)?.webContentsId===wc.id &&
    (starting || qingyunRuntimeRegistry.getRuntime(id)?.view.webContents===wc),
  record:(stage:string,id:number)=>log.warn('[QY53-Fix03] view='+id+' '+stage),
  notice:(message:string)=>{ void dialog.showMessageBox({type:'warning',title:'Signal 验证',message}).catch(()=>undefined); },
});`],
    [`    viewContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\\/\\//iu.test(url)) { void shell.openExternal(url); }
      return { action: 'deny' };
    });`,`    challengeHandler.attach(profile.id,viewContents);`],
    [`  } else if (route.key === 'captcha') {
    challengeHandler.handleCaptcha(route.args.captchaId);
    // Show window after handling captcha
    showWindow();
`,''],
    ['function handleSignalRoute(route: ParsedSignalRoute) {',`function handleSignalRoute(route: ParsedSignalRoute) {
  if (route.key === 'captcha') {
    challengeHandler.handleCaptcha(route.args.captchaId);
    if (mainWindow) showWindow();
    return;
  }`],
  ]);
};
