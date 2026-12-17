/* Official DeepL REST translation. Requests are made only in Electron main. */
'use strict';
const BASE_FREE='https://api-free.deepl.com';
const BASE_PAID='https://api.deepl.com';
const MAX_INPUT=4000; // compatible with existing composer and Windows cache
function validateKey(value){
  if(typeof value!=='string')throw new Error('请输入完整的 DeepL API Key');
  const key=value.trim();
  if(!/^[A-Za-z0-9:_-]{20,250}$/.test(key))throw new Error('DeepL API Key 格式无效，请粘贴完整密钥');
  return key;
}
function preferredBase(key){return key.endsWith(':fx')?BASE_FREE:BASE_PAID;}
function validBase(base){if(![BASE_FREE,BASE_PAID].includes(base))throw new Error('不支持的 DeepL 官方地址');return base;}
function mapLang(value,{target=false}={}){
  if(value===undefined || value===null || value==='auto')return target?'ZH':undefined;
  if(typeof value!=='string')throw Error('语言代码无效');
  const s=value.toUpperCase().replace('_','-');
  const mapped=s==='ZH-CN'||s==='ZH-HANS'||s==='ZH-HANT'?'ZH':s;
  if(!/^[A-Z]{2,3}(?:-[A-Z]{2,4})?$/.test(mapped))throw Error('语言代码无效');
  if(target && mapped==='EN')return 'EN-US';
  return mapped;
}
function validateText(text){
  if(typeof text!=='string'||!text.trim()||text.length>MAX_INPUT)throw Error('DeepL 待翻译内容须为 1 至 4000 字符');
  return text;
}
function httpError(response){
  const code=Number(response?.status)||0;
  if(code===401||code===403)return Error('DeepL 密钥被拒绝（HTTP '+code+'）；请确认完整密钥与计划');
  if(code===429)return Error('DeepL 当前请求过于频繁（429），请稍后重试');
  if(code===456)return Error('DeepL 免费额度已用完（456），请在账户中查看用量');
  if(code===413)return Error('DeepL 请求文本过长（413）');
  if(code>=500)return Error('DeepL 服务器暂时不可用（HTTP '+code+'）');
  return Error('DeepL 请求失败，HTTP '+code);
}
async function testKey(key, fetcher=fetch){
  const secret=validateKey(key);
  const first=preferredBase(secret),bases=[first,first===BASE_FREE?BASE_PAID:BASE_FREE];
  for(const base of bases){
    let response;
    try{response=await fetcher(base+'/v2/usage',{
      method:'GET',headers:{Authorization:'DeepL-Auth-Key '+secret},
      signal:AbortSignal.timeout(10000),redirect:'error'
    });}catch(_){throw Error('无法连接 DeepL，请检查网络或代理设置');}
    if(response.ok){
      // For Developer plans response schema can vary; the OK response is sufficient.
      return {base,verified:true};
    }
    if([401,403,404].includes(response.status)&&base!==bases[bases.length-1])continue;
    throw httpError(response);
  }
  throw Error('DeepL 密钥验证失败');
}
async function translateDeepL(text,profile,source='auto',target='zh',fetcher=fetch){
  const input=validateText(text);
  const key=validateKey(profile?.key);
  const base=validBase(profile?.base||preferredBase(key));
  const dest=mapLang(target,{target:true});
  const src=mapLang(source);
  // Preserve paragraph breaks. An API request may hold up to 50 separate text items.
  const fragments=input.split(/(\r\n|\n|\r)/);
  const indices=[];
  const lines=[];
  for(let i=0;i<fragments.length;i++){
    if(/^(?:\r\n|\n|\r)$/.test(fragments[i])||!fragments[i].trim())continue;
    indices.push(i);lines.push(fragments[i]);
  }
  for(let offset=0;offset<lines.length;offset+=50){
    const batch=lines.slice(offset,offset+50);
    const body={text:batch,target_lang:dest,preserve_formatting:true};
    if(src)body.source_lang=src;
    let response;
    try{response=await fetcher(base+'/v2/translate',{
      method:'POST',headers:{'Content-Type':'application/json; charset=utf-8',Authorization:'DeepL-Auth-Key '+key},
      body:JSON.stringify(body),signal:AbortSignal.timeout(18000),redirect:'error'
    });}catch(_){throw Error('DeepL 翻译网络超时或连接失败');}
    if(!response.ok)throw httpError(response);
    let json;
    try{json=await response.json();}catch(_){throw Error('DeepL 返回了无效数据');}
    const translated=json?.translations;
    if(!Array.isArray(translated)||translated.length!==batch.length||
       translated.some(x=>typeof x?.text!=='string'||!x.text.trim()||x.text.length>14000))throw Error('DeepL 未返回完整的译文');
    for(let j=0;j<batch.length;j++)fragments[indices[offset+j]]=translated[j].text;
  }
  const result=fragments.join('');
  if(!result.trim()||result.length>14000)throw Error('DeepL 译文长度异常');
  return result;
}
module.exports={BASE_FREE,BASE_PAID,MAX_INPUT,validateKey,preferredBase,validBase,mapLang,validateText,testKey,translateDeepL};
