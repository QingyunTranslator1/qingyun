'use strict';
const el=id=>document.getElementById(id);
async function setup(){
  const api=window.employee,mode=await api.mode();
  if(!['firebase','local'].includes(mode))throw Error();
  const local=mode==='local',name=el('name'),pw=el('password'),msg=el('message');
  const submit=el('submit'),account=el('account'),remember=el('remember'),auto=el('auto');
  let saved=!local&&api.saved?await api.saved():{};
  const username=el('username');
  let action='login';
  name.value=saved.email||'';
  account.checked=true;
  remember.checked=!!saved.remember;
  auto.checked=!!saved.auto;
  name.type=local?'text':'email';
  name.maxLength=local?32:254;
  name.placeholder=local?'请输入本机测试账号':'请输入已验证的邮箱';
  el('label').textContent=local?'本机账号':'员工邮箱';
  el('badge').textContent=local?'本机测试 · 数据独立':'员工工作区';
  el('cloudTools').hidden=local;
  el('toggle').hidden=!local;
  function showPassword(visible){
    for(const f of [pw,el('next'),el('again')])f.type=visible?'text':'password';
    el('reveal').textContent=visible?'隐藏':'显示';
    el('reveal').setAttribute?.('aria-pressed',String(visible));
  }
  el('reveal').onclick=()=>showPassword(pw.type==='password');
  const canResume=()=>saved.remember&&saved.email===name.value.trim().toLowerCase()&&remember.checked&&action==='login';
  function refresh(){
    pw.required=!canResume();
    pw.autocomplete=action==='register'?'new-password':'current-password';
    pw.maxLength=action==='register'&&!local?128:256;
    pw.placeholder=action==='register'&&!local?'设置 6 至 128 位密码':canResume()?'已保存登录凭证，可直接登录':action==='change'?'输入当前密码':'请输入密码';
  }
  function render(){
    const changing=action==='change',create=action==='register';
    el('title').textContent=changing?'修改密码':create?(local?'创建本机测试账号':'注册青云账号'):local?'本机登录':'员工登录';
    el('help').textContent=changing?'验证当前密码后设置新密码。':create?(local?'账号至少 3 个字符，密码至少 10 位。':'请填写新邮箱并设置密码，注册后会发送验证邮件。'):local?'仅在本机使用。':'使用已验证的邮箱登录。首次使用请点击注册。';
    el('newFields').hidden=!changing;
    el('usernameFields').hidden=local||changing;
    el('usernameHint').textContent=create?'1–32 个字符，可用表情':'选填，填写可设置或修改显示名';
    username.required=create&&!local;
    username.value='';
    el('choices').hidden=local||changing||create;
    el('badge').textContent=local?'本机测试 · 数据独立':create?'新账号':'员工工作区';
    el('label').textContent=local?'本机账号':create?'注册邮箱':'员工邮箱';
    name.placeholder=local?'请输入本机测试账号':create?'输入要注册的新邮箱':'请输入已验证的邮箱';
    el('signup').textContent=create?'返回登录':'注册';
    el('change').hidden=create;
    el('form').hidden=false;
    el('change').textContent=changing?'返回登录':'修改密码';
    for(const id of ['signup','reset','resend','legacy'])el(id).hidden=changing||(create&&id!=='signup');
    el('toggle').textContent=create?'已有本机账号，返回登录':'创建本机测试账号';
    submit.textContent=changing?'确认修改':create?(local?'创建并进入工作区':'注册并发送验证邮件'):'登录工作区';
    pw.value=el('next').value=el('again').value=msg.textContent='';
    showPassword(false);
    refresh();
  }
  function toggle(next){if(!submit.disabled){action=action===next?'login':next;render()}}
  let priorEmail='';
  el('signup').onclick=()=>{
    if(local||submit.disabled)return;
    if(action==='register'){
      action='login';name.value=priorEmail;
    }else{
      priorEmail=name.value;
      action='register';name.value='';
    }
    render();
    name.focus?.();
  };
  el('toggle').onclick=()=>toggle('register');
  el('change').onclick=()=>toggle('change');
  function verification(show){
    el('verification').hidden=!show;

    el('cloudTools').hidden=local||show;
    action='login';
    render();
    el('form').hidden=show;
    el('badge').textContent=show?'注册成功':'员工工作区';
    if(show){
      el('title').textContent='请验证邮箱';
      el('help').textContent='点击邮件中的链接完成验证，再回到这里登录。';
      el('verifyEmail').textContent=name.value.trim();
    }
  }
  el('verifyAgain').onclick=()=>run('resend');
  el('verifiedLogin').onclick=()=>{
    if(submit.disabled)return;
    verification(false);
    pw.focus?.();
  };
  el('backLogin').onclick=()=>{
    if(submit.disabled)return;
    name.value='';
    name.oninput();
    verification(false);
    name.focus?.();
  };
  async function forget(){
    if(saved.email){
      const reply=await api.submit('forget','','');
      if(!reply?.ok)msg.textContent='未能清除本机记录，请重试。';
      else saved={};
    }
    refresh();
  }
  account.onchange=()=>{if(!account.checked){remember.checked=auto.checked=false;void forget()}};
  remember.onchange=()=>{if(remember.checked)account.checked=true;else{auto.checked=false;void forget()}refresh()};
  auto.onchange=()=>{if(auto.checked)remember.checked=account.checked=true;else if(saved.auto)void forget();refresh()};
  name.oninput=()=>{username.value='';if(name.value.trim().toLowerCase()!==saved.email){remember.checked=auto.checked=false}refresh()};
  async function run(cmd){
    if(submit.disabled)return;
    const user=name.value.trim(),password=pw.value;
    const msg=el('verification').hidden===false?el('verifyStatus'):el('message');
    if(cmd==='login'&&canResume()&&!password)cmd='resume';
    if(!user){msg.textContent=local?'请填写账号。':'请填写邮箱。';return}
    if(!local&&cmd==='register'&&password.length<6){msg.textContent='注册密码至少 6 位。';return}
    if(!password&&!['reset','resume','resend'].includes(cmd)){msg.textContent='请输入密码。';return}
    if(cmd==='change'&&el('next').value!==el('again').value){msg.textContent='两次输入的新密码不一致。';return}
    const displayName=!local&&['login','register','resume'].includes(cmd)?username.value.trim():'';
    if(cmd==='register'&&!local&&!displayName){msg.textContent='请填写用户名。';return}
    submit.disabled=el('toggle').disabled=true;
    for(const input of [name,username,pw,remember,auto,account])input.disabled=true;
    msg.textContent=cmd==='resume'?'正在恢复登录…':'正在处理…';
    try{
      const reply=api.submit(cmd,user,cmd==='reset'?'':password,{
        displayName,account:account.checked,remember:remember.checked,auto:auto.checked,
        next:cmd==='change'?el('next').value:undefined
      });
      pw.value=el('next').value=el('again').value='';
      showPassword(false);
      const result=await reply;
      if(cmd==='register'&&!local&&result?.registered){
        remember.checked=auto.checked=false;
        verification(true);
        el('verifyStatus').textContent=(result.profileSaved===false?'用户名未保存，登录时请补填。':'')+(result.mailSent?'验证邮件已发送。没收到请检查垃圾邮件，10 分钟内可直接重发。':'验证邮件发送失败，请点击重发验证邮件。');
      }else if(result?.ok&&cmd==='change'){
        saved={};remember.checked=auto.checked=false;action='login';render();
        msg.textContent='密码已修改，请用新密码登录。';
      }else if(!result?.ok){
        if(cmd==='resume'){saved={};auto.checked=remember.checked=false;refresh()}
        msg.textContent=result?.message||'登录未完成。';
      }
    }catch{msg.textContent='无法连接登录窗口，请关闭后重试。'}
    finally{
      for(const input of [name,username,pw,remember,auto,account,submit,el('toggle')])input.disabled=false;
    }
  }
  for(const [id,cmd] of Object.entries({reset:'reset',resend:'resend',legacy:'localLogin'}))
    el(id).onclick=()=>run(cmd);
  el('form').onsubmit=e=>{e.preventDefault();return run(action)};
  render();
  submit.disabled=false;
  if(saved.auto&&canResume())await run('resume');
}
setup().catch(()=>{el('message').textContent='无法加载登录配置。';});
