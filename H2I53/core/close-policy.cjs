'use strict';
const path=require('node:path'),fs=require('node:fs');
function policy(app){
  const file=path.join(app.getPath('appData'),'qy56-close.json');
  const valid=v=>['ask','tray','quit'].includes(v);
  function read(){
    try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(valid(v))return v}catch{}
    return 'ask';
  }
  function save(value){
    if(!valid(value))throw Error('Invalid close preference');
    fs.writeFileSync(file,JSON.stringify(value),{mode:0o600});
    return value;
  }
  async function decide(dialog,win,tray){
    const pref=read();
    if(pref==='quit'||(pref==='tray'&&tray))return pref;
    const result=await dialog.showMessageBox(win,{
      title:'青云翻译器',type:'question',message:'关闭工作台后怎么做？',
      detail:tray?'最小化后，账号继续在后台运行。可在系统设置中更改。':'系统托盘暂不可用，是否完全退出？',
      buttons:tray?['最小化到托盘','完全退出','取消']:['完全退出','取消'],
      cancelId:tray?2:1,defaultId:tray?0:1,checkboxLabel:'记住我的选择',checkboxChecked:false
    });
    const v=(tray?['tray','quit']:['quit'])[result.response];
    if(!v)return 'cancel';
    if(result.checkboxChecked)save(v);
    return v;
  }
  return {read,save,decide};
}
module.exports={policy};
