'use strict';
const fs=require('node:fs');
const {transcribeWav}=require('../H2I53/core/voice-engine.cjs');
const [, ,root,fixture]=process.argv;
(async()=>{
  // Upstream samples may carry LIST metadata before the PCM data.
  const raw=fs.readFileSync(fixture);
  let pcm,fmt;
  for(let pos=12;pos+8<=raw.length;){
    const kind=raw.toString('ascii',pos,pos+4),size=raw.readUInt32LE(pos+4);
    if(kind==='fmt ')fmt=raw.subarray(pos+8,pos+24);
    if(kind==='data')pcm=raw.subarray(pos+8,pos+8+size);
    pos+=8+size+(size%2);
  }
  if(!fmt||!pcm)throw Error('Unexpected speech fixture');
  const header=Buffer.alloc(44);
  header.write('RIFF');header.writeUInt32LE(pcm.length+36,4);
  header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);fmt.copy(header,20);
  header.write('data',36);header.writeUInt32LE(pcm.length,40);
  const {transcript}=await transcribeWav(Buffer.concat([header,pcm]),root);
  if(!/country|americans|ask not|fellow/i.test(transcript))throw Error('Voice adapter smoke failed');
})().catch(err=>{console.error(err.message);process.exitCode=1});
