'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {createLocalAuth,validUser} = require('./local-auth.cjs');
const {createFirebaseAuth,readFirebaseConfig} = require('./firebase-auth.cjs');
const {scopeHash} = require('./cloud-workspace.cjs');

const digest = input => createHash('sha256').update(input).digest('hex');
function validate(identity) {
  if (!identity || !['firebase','local'].includes(identity.mode) ||
      typeof identity.key !== 'string' || !/^[0-9a-f]{64}$/.test(identity.key) ||
      typeof identity.label !== 'string' || !identity.label.trim() ||
      identity.label.length > 254 || /[\x00-\x1f\x7f]/.test(identity.label)) {
    throw Error('登录信息无效。');
  }
  return Object.freeze({mode:identity.mode, key:identity.key, label:identity.label});
}

function employeeRoot(base,identity) {
  const {mode,key}=validate(identity);
  return path.join(base,'employees-v1',mode,key);
}

function loadMode(dir) {
  const file = path.join(dir,'firebase-config.json');
  const raw = JSON.parse(fs.readFileSync(file,'utf8'));
  if (raw.enabled === false && raw.offlinePilot === true) return {mode:'local'};
  if(raw.external===true){
    const external=path.dirname(process.execPath);
    if(!fs.existsSync(path.join(external,'firebase-config.json')))return {mode:'local'};
    dir=external;
  }
  const config = readFirebaseConfig(dir);
  if (!config.enabled) throw Error('员工登录配置不完整。');
  return {mode:'firebase', ...config};
}

function createIdentityService({base,config,fetchImpl,onSession}) {
  if (!path.isAbsolute(base)) throw Error('员工目录无效。');
  const cloud = config.mode === 'firebase'
    ? createFirebaseAuth({apiKey: config.apiKey, fetchImpl}) : null;
  if (!cloud && config.mode !== 'local') throw Error('登录模式无效。');
  const owners = new Map();
  let busy = false;
  async function submit(action, username, password) {
    if (busy) throw Error('正在登录，请稍候。');
    if (!['login','register'].includes(action) || typeof username !== 'string' ||
        typeof password !== 'string' || !password || password.length > 256) throw Error('请检查登录信息。');
    const account = username.trim().normalize('NFC').toLowerCase();
    busy = true;
    try {
      if (cloud) {
        if(action==='register'&&onSession){
          const result=await cloud.register(account,password);
          throw Error(result.mailSent?'注册成功，请点击邮箱验证链接后登录。':'注册成功，验证邮件发送失败，请重新发送。');
        }
        if (action !== 'login') throw Error('请使用已有的员工邮箱登录。');
        const info = await cloud.login(account,password);
        if (!info.verified || info.disabled || !info.email || info.email.toLowerCase() !== account) {
          throw Error('请确认员工邮箱已经验证且账号可用。');
        }
        onSession?.({idToken:info.idToken,refreshToken:info.refreshToken},info.uid,info.displayName);
        return validate({mode:'firebase', key:scopeHash(config.projectId,info.uid), label:account});
      }
      if (!validUser(account)) throw Error('本机账号需要 3 至 32 个汉字、字母、数字或常用分隔符。');
      const id = digest('local-account\0'+account);
      const directory = path.join(base,'local-owners',id);
      if (action === 'login' && !fs.existsSync(directory)) throw Error('账号或密码不正确。');
      if (!owners.has(id)) owners.set(id,createLocalAuth(directory));
      const auth = owners.get(id);
      if (action === 'register') auth.register(account,password);
      const verified = auth.login(account,password);
      // A re-created username never inherits a previously deleted account's folder.
      return validate({mode:'local', key:digest('local-v1\0'+id+'\0'+verified.ownerId),label:verified.username});
    } finally {
      busy=false;
    }
  }
  return {submit};
}
module.exports={validate, employeeRoot, loadMode, createIdentityService};
