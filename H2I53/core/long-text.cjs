'use strict';
// Bound the size of each provider call. Keep paragraph boundaries out of
// adjacent requests so a provider cannot add padding around a split.
const compact=text=>text.replace(/\r\n?/g,'\n').replace(/\n(?:[^\S\n]*\n)+/gu,'\n\n').trim();
function split(text,limit){
  const parts=[];
  while(text.length>limit){
    const head=text.slice(0,limit);
    let end=head.lastIndexOf('\n');
    if(end<limit/3){
      end=0;
      for(const match of head.matchAll(/[。！？.!?；;]\s*|\s+/gu))end=match.index+match[0].length;
      if(end<limit/3)end=limit;
    }
    if(/[\ud800-\udbff]/.test(head[end-1]))end--;
    const piece=text.slice(0,end).trimEnd();
    const rest=text.slice(end).trimStart();
    const gap=text.slice(piece.length,text.length-rest.length);
    parts.push({piece,gap:gap.includes('\n')?gap:' '});
    text=rest;
  }
  if(text)parts.push({piece:text,gap:''});
  return parts;
}
async function translateWeb(req,current,translate){
  const draft=req.direction==='draft';
  if(typeof req.text!=='string'||req.text.length>12000)return {blocked:true};
  let input=draft?compact(req.text):req.text;
  let prefix='',suffix='';
  // Preserve English salutations and signatures verbatim. Only split off
  // complete lines, not names embedded in a Chinese sentence.
  if(draft){
    const lines=input.split('\n');
    const start=lines.findIndex(line=>/\p{Script=Han}/u.test(line));
    if(start<0)return {blocked:true};
    const end=lines.findLastIndex(line=>/\p{Script=Han}/u.test(line));
    if(start)prefix=lines.slice(0,start).join('\n')+'\n';
    if(end<lines.length-1)suffix='\n'+lines.slice(end+1).join('\n');
    input=lines.slice(start,end+1).join('\n');
  }
  const limit=draft?1100:4000;
  const parts=input.length<=limit?[{piece:input,gap:''}]:split(compact(input),limit);
  let assembled='';
  for(const {piece,gap} of parts){
    if(!current())return {inactive:true};
    if(!(draft?/\p{Script=Han}/u:/[a-z]/i).test(piece)){
      assembled+=piece+gap;
      continue;
    }
    const answer=await translate({...req,text:piece});
    if(!answer?.text)return answer||{error:true};
    if(!current())return {inactive:true};
    assembled+=compact(answer.text)+gap;
  }
  assembled=prefix+assembled+suffix;
  if(!assembled.trim()||assembled.length>60000||draft&&/\p{Script=Han}/u.test(assembled))return {blocked:true};
  return {text:compact(assembled)};
}
module.exports={compact,split,translateWeb};
