'use strict';
const byId=id=>document.getElementById(id);
let action='login';
async function setup(){
  const mode=await window.employee.mode();
  if (!['firebase','local'].includes(mode)) throw Error();
  if(mode==='firebase'){
    byId('cloudTools').hidden=false;
    for(const [id,cmd] of Object.entries({signup:'register',reset:'reset',resend:'resend',legacy:'localLogin'})){
      byId(id).onclick=async()=>{
        if(byId('submit').disabled)return;
        const name=byId('name').value.trim(),pw=byId('password').value;
        if(!name||(!pw&&cmd!=='reset')){byId('message').textContent='请先填写账号和密码，注册密码至少 12 位。';return}
        byId('submit').disabled=true;
        byId('password').value='';
        try{const r=await window.employee.submit(cmd,name,cmd==='reset'?'':pw);byId('message').textContent=r.message||''}
        catch{byId('message').textContent='连接失败'}
        finally{byId('submit').disabled=false}
      };
    }
  }
  const local=mode==='local';
  byId('badge').textContent=local?'本机测试 · 数据独立':'员工工作区';
  byId('label').textContent=local?'本机账号':'员工邮箱';
  byId('name').type=local?'text':'email';
  byId('name').maxLength=local?32:254;
  byId('password').maxLength=local?128:256;
  byId('name').placeholder=local?'请输入本机测试账号':'请输入已验证的邮箱';
  byId('toggle').hidden=!local;
  function render(){
    const create=action==='register';
    byId('title').textContent=create?'创建本机测试账号':(local?'本机登录':'员工登录');
    byId('help').textContent=create?'账号至少 3 个字符，密码至少 10 位。':
      (local?'仅在本机使用，与云端员工账号分开。':'请使用已验证的员工邮箱和密码。');
    byId('toggle').textContent=create?'已有本机账号，返回登录':'创建本机测试账号';
    byId('submit').textContent=create?'创建并进入工作区':'登录工作区';
    byId('password').value='';
    byId('message').textContent='';
  }
  render();
  byId('toggle').onclick=()=>{action=action==='register'?'login':'register';render();};
  byId('form').onsubmit=async e=>{
    e.preventDefault();
    if(byId('submit').disabled)return;
    byId('submit').disabled=byId('toggle').disabled=true;
    byId('message').textContent='';
    try{
      const reply=window.employee.submit(action,byId('name').value,byId('password').value);
      byId('password').value='';
      const result=await reply;
      if(result?.ok)return;
      byId('message').textContent=result?.message||'登录未完成。';
    }catch{byId('message').textContent='无法连接登录窗口，请关闭后重试。';}
    byId('submit').disabled=byId('toggle').disabled=false;
  };
  byId('submit').disabled=false;
}
setup().catch(()=>{byId('message').textContent='无法加载登录配置。';});
