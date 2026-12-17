'use strict';
// Reusable, deliberately small decision engine. Never silently turn a failed
// translation into a send attempt. The FINAL outgoing content is checked.
const CHINESE = /[\p{Script=Han}\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/u;
const ALLOWED_ENGINES = new Set(['deepl','google','local']);
function hasChinese(text){return typeof text==='string' && CHINESE.test(text);}
function normalize(config){
  return {
    sendAutoOn:config?.sendAutoOn!==false,
    sendPreviewOn:config?.sendPreviewOn!==false,
    blockChinese:config?.blockChinese!==false,
    sendEngine:ALLOWED_ENGINES.has(config?.sendEngine)?config.sendEngine:'deepl'
  };
}
function initialDecision(text,config){
  const p=normalize(config);
  if(typeof text!=='string'||!text.trim())return 'empty';
  if(!hasChinese(text))return 'send-original'; // English: no request or extra confirmation
  if(p.sendAutoOn)return 'translate-before-send';
  return p.blockChinese?'block':'send-original';
}
function translatedDecision(translated,config){
  if(typeof translated!=='string'||!translated.trim()||translated.length>4000)return 'block';
  if(normalize(config).blockChinese&&hasChinese(translated))return 'block';
  return normalize(config).sendPreviewOn?'preview':'ready-to-send';
}
module.exports={hasChinese,normalize,initialDecision,translatedDecision};
