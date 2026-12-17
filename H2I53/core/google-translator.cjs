/* Google Cloud Translation Basic v2, explicit opt-in only; key RAM only. */
'use strict';
const ENDPOINT = 'https://translation.googleapis.com/language/translate/v2';
function validateConfig(value) {
  if (!value || typeof value.key!=='string' || !/^[A-Za-z0-9_-]{20,250}$/.test(value.key.trim())) throw new Error('Google Cloud API Key 格式无效');
  return {key:value.key.trim()};
}
function safeText(text) {
  if (typeof text!=='string' || !text.trim() || text.length>4000) throw new Error('翻译文字需在 1 到 4000 字符内');
  return text;
}
function safeLang(lang, fallback) {
  if (lang===undefined || lang===null || lang==='auto') return fallback;
  if (typeof lang!=='string' || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(lang)) throw new Error('语言代码无效');
  return lang;
}
async function translateGoogle(text, config, from='auto', to='zh-CN', fetcher=fetch) {
  const payload=safeText(text);
  if (!config?.key) throw new Error('尚未配置 Google Cloud Translation API Key');
  const target=safeLang(to,'zh-CN');
  const source=safeLang(from,'');
  const body={q:payload,target,format:'text'};
  if (source) body.source=source;
  const resp=await fetcher(ENDPOINT,{
    method:'POST',headers:{'Content-Type':'application/json; charset=utf-8','x-goog-api-key':config.key},
    body:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'
  });
  if (!resp.ok) throw new Error('Google Cloud Translation 请求失败，HTTP '+resp.status+'（检查 API 是否启用、密钥、额度与网络）');
  const json=await resp.json();
  const result=json?.data?.translations?.[0]?.translatedText;
  if(typeof result!=='string'||!result.trim()||result.length>14000) throw new Error('Google Cloud 未返回有效译文');
  return result;
}
module.exports={ENDPOINT,validateConfig,safeText,safeLang,translateGoogle};
