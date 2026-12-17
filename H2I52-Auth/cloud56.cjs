'use strict';
const {readGatewayConfig}=require('./cloud-gateway-client.cjs');
const path=require('node:path');
const {createCloudGatewayClient}=require('./cloud-gateway-client.cjs');
function connect(session,auth,fetchImpl=fetch,url=readGatewayConfig(require('./firebase-config.json').external?path.dirname(process.execPath):__dirname).url) {
  let expires=Date.now()+3000000,refreshing;
  async function getAccessToken(){
    if(Date.now()>=expires){
      refreshing??=auth.refreshSession(session.refreshToken).then(next=>{
        session=next;
        expires=Date.now()+3000000;
      }).finally(()=>{refreshing=null});
      await refreshing;
    }
    return session.idToken;
  }
  const gateway=createCloudGatewayClient({url,getAccessToken,fetchImpl});
  async function sync(body){
    const r=await fetchImpl(url+'/v1/settings',{
      method:body?'PUT':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+await getAccessToken(),'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined
    });
    if(r.status===409)throw Error('conflict');
    if(!r.ok)throw Error('sync');
    const data=await r.json();
    if(!Number.isSafeInteger(data.version)||data.version<0)throw Error('sync');
    return data;
  }
  return {...gateway,sync};
}
module.exports={connect};
