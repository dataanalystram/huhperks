// Owner-only Sites edge access is mandatory. Do not mount this route publicly.
const hpNativeOrigin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
const hpNativeOauth='https://oauth2.googleapis.com/token';
const hpNativeScope='https://www.googleapis.com/auth/wallet_object.issuer';
const hpNativeId=/^\d{6,32}\.[a-zA-Z0-9_.-]{1,120}$/;
const hpNativeError=(status,code)=>Object.assign(new Error(code),{status,code});
const hpNativeJson=(data,status=200)=>Response.json(data,{status,headers:{
 'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'
}});
function hpNativeConfig(env,now){
 const objectId=env.HP_WALLET_TEST_OBJECT_ID,classId=env.HP_WALLET_TEST_CLASS_ID,ends=Date.parse(env.HP_WALLET_TEST_UNTIL||'');
 if(!env.HP_WALLET_TEST_GOOGLE_JSON||!hpNativeId.test(objectId||'')||!hpNativeId.test(classId||'')||
    objectId.split('.')[0]!==classId.split('.')[0]||!Number.isFinite(ends)||ends<=now||ends>now+86400000)return null;
 try{
  const k=JSON.parse(env.HP_WALLET_TEST_GOOGLE_JSON);
  if(k.type!=='service_account'||k.token_uri!==hpNativeOauth||!/^[-.\w]+@[-.\w]+\.iam\.gserviceaccount\.com$/.test(k.client_email)||
     typeof k.private_key!=='string'||!k.private_key.includes('-----BEGIN PRIVATE KEY-----'))return null;
  let art=null;
  if(env.HP_WALLET_TEST_ART_BASE){
   const u=new URL(env.HP_WALLET_TEST_ART_BASE);
   if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&
       /^[a-z\d][a-z\d.-]*\.[a-z]{2,}$/i.test(u.hostname)&&!/\.(local|internal|localhost)$/i.test(u.hostname)){
    u.pathname=u.pathname.replace(/\/?$/,'/');art=u.href;
   }
  }
  return {objectId,classId,art,key:k};
 }catch{return null;}
}
const hpNativeB64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const hpNativeEnc=new TextEncoder();
const hpNativeClaim=obj=>hpNativeB64(hpNativeEnc.encode(JSON.stringify(obj)));
async function hpNativeSigner(k){
 const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(k.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g,'')),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 return async claims=>{
  const jwt=hpNativeClaim({alg:'RS256',typ:'JWT'})+'.'+hpNativeClaim(claims);
  return jwt+'.'+hpNativeB64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,hpNativeEnc.encode(jwt))));
 };
}
function hpNativeCheck(o,c){
 const n=o?.loyaltyPoints?.balance?.int;
 if(o?.id!==c.objectId||o?.classId!==c.classId||String(o.state).toUpperCase()!=='ACTIVE'||
    !Number.isInteger(n)||n<0||n>9||!o.barcode?.value)throw hpNativeError(409,'test_pass_mismatch');
 return n;
}
async function hpNativeArt(url,expected,fetcher){
 const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok||!/^image\/png(?:;|$)/i.test(r.headers.get('content-type')||''))throw hpNativeError(409,'artwork_not_hosted');
 const reader=r.body?.getReader(),chunks=[];let total=0;
 if(!reader)throw hpNativeError(409,'artwork_not_hosted');
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;
  if(total>1050000){void reader.cancel().catch(()=>{});throw hpNativeError(409,'artwork_not_hosted');}chunks.push(value);
 }
 const data=new Uint8Array(total);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.length;}
 if(total<33||data[0]!==137||data[1]!==80||data[2]!==78||data[3]!==71||
    new DataView(data.buffer).getUint32(16)!==1032||new DataView(data.buffer).getUint32(20)!==352)throw hpNativeError(409,'artwork_not_hosted');
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==expected)throw hpNativeError(409,'artwork_not_hosted');
}
export async function walletTest(request,env,{fetcher=fetch,now=Date.now(),signer=hpNativeSigner}={}){
 const origin=new URL(request.url).origin, sent=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
 if(origin!==hpNativeOrigin||(sent&&sent!==origin)||(site&&!['same-origin','none'].includes(site)))return hpNativeJson({status:'origin_rejected'},403);
 if(!['GET','POST'].includes(request.method))return hpNativeJson({status:'method_rejected'},405);
 const config=hpNativeConfig(env,now);
 if(request.method==='GET')return hpNativeJson({status:config?'configured':'not_configured',artwork:!!config?.art});
 if(sent!==origin||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return hpNativeJson({status:'request_rejected'},403);
 if(!config)return hpNativeJson({status:'not_configured'},503);
 try{
  const reader=request.body?.getReader();let raw='',size=0;const decoder=new TextDecoder('utf-8',{fatal:true});
  if(!reader)throw hpNativeError(400,'request_rejected');
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512){void reader.cancel().catch(()=>{});throw hpNativeError(413,'request_rejected');}raw+=decoder.decode(value,{stream:true});}
  let b;try{b=JSON.parse(raw+decoder.decode());}catch{throw hpNativeError(400,'request_rejected');}
  const action=b?.action, allowed=action==='publish'?['action','balance','sha256']:['action'];
  if(!['inspect','open','publish'].includes(action)||Object.keys(b).some(k=>!allowed.includes(k)))throw hpNativeError(400,'request_rejected');
  let artUrl;
  if(action==='publish'){
   if(!config.art||!Number.isInteger(b.balance)||b.balance<0||b.balance>9||typeof b.sha256!=='string'||!/^[a-f0-9]{64}$/.test(b.sha256))
    throw hpNativeError(409,'artwork_not_hosted');
   artUrl=new URL('huhperks-'+b.sha256.slice(0,24)+'.png',config.art).href;
   await hpNativeArt(artUrl,b.sha256,fetcher);
  }
  const iat=Math.floor(now/1000),sign=await signer(config.key);
  const assertion=await sign({iss:config.key.client_email,aud:hpNativeOauth,scope:hpNativeScope,iat,exp:iat+300});
  const tokenReply=await fetcher(hpNativeOauth,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),redirect:'error',signal:AbortSignal.timeout(9000)});
  if(!tokenReply.ok)throw hpNativeError(502,'google_auth_failed');
  const token=(await tokenReply.json()).access_token;
  if(typeof token!=='string'||!token)throw hpNativeError(502,'google_auth_failed');
  const url='https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/'+encodeURIComponent(config.objectId);
  async function google(method,body){
   const r=await fetcher(url,{method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(9000)});
   if(!r.ok)throw hpNativeError(502,'google_wallet_failed');
   return r.json();
  }
  const before=await google('GET'),balance=hpNativeCheck(before,config);
  if(action==='inspect')return hpNativeJson({status:'verified',balance,artwork:!!config.art});
  if(action==='open'){
   const jwt=await sign({iss:config.key.client_email,aud:'google',typ:'savetowallet',iat,exp:iat+300,origins:[origin],payload:{loyaltyObjects:[{id:config.objectId}]}});
   return hpNativeJson({status:'verified',balance,url:'https://pay.google.com/gp/v/save/'+jwt});
  }
  if(balance!==b.balance)throw hpNativeError(409,'balance_changed');
  if(before.heroImage?.sourceUri?.uri===artUrl)return hpNativeJson({status:'already_current',balance});
  await google('PATCH',{heroImage:{sourceUri:{uri:artUrl},contentDescription:{defaultValue:{language:'en-IE',value:'Loyalty stamp artwork'}}}});
  const after=await google('GET');
  if(hpNativeCheck(after,config)!==balance||JSON.stringify(after.barcode)!==JSON.stringify(before.barcode)||after.heroImage?.sourceUri?.uri!==artUrl)
   throw hpNativeError(409,'readback_mismatch');
  return hpNativeJson({status:'published',balance});
 }catch(e){return hpNativeJson({status:e?.code||'wallet_unverified'},e?.status||502);}
}
