// PCM conversion is shared by both isolated renderers. The renderer sends PCM directly to the main process.
async function qyVoiceBytes(src:string):Promise<Uint8Array>{
  if(!/^(blob:|attachment:|data:audio\/)/.test(src))throw Error('source');
  const response=await fetch(src,{redirect:'error'});
  if(!response.ok||Number(response.headers.get('content-length'))>16000000)throw Error('size');
  const raw=await response.arrayBuffer();
  if(raw.byteLength>16000000)throw Error('size');
  const decoded=await new OfflineAudioContext(1,1,16000).decodeAudioData(raw);
  const samples=decoded.getChannelData(0);
  if(!samples.length||samples.length>16000*480)throw Error('duration');
  const bytes=new Uint8Array(44+samples.length*2);
  const view=new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('RIFF    WAVEfmt '));
  bytes.set(new TextEncoder().encode('data'),36);
  view.setUint32(4,bytes.length-8,true);
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,16000,true);
  view.setUint32(28,32000,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  view.setUint32(40,bytes.length-44,true);
  samples.forEach((v,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,v))*32767,true));
  return bytes;
}
