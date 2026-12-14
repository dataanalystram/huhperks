import {birthdayDemoDay,runBirthdayDemo} from './wallet-birthday.mjs';
import {hpRewardConfig} from './reward-browser.mjs';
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
 const objectId=env.HP_WALLET_TEST_OBJECT_ID?.trim(),classId=env.HP_WALLET_TEST_CLASS_ID?.trim(),ends=Date.parse(env.HP_WALLET_TEST_UNTIL?.trim()||'');
 if(!env.HP_WALLET_TEST_GOOGLE_JSON)return {error:'missing_google_json'};
 if(!hpNativeId.test(objectId||'')||!hpNativeId.test(classId||'')||objectId.split('.')[0]!==classId.split('.')[0])return {error:'invalid_pass_configuration'};
 if(!Number.isFinite(ends)||ends<=now||ends>now+86400000)return {error:'invalid_test_window'};
 try{
  let k=JSON.parse(env.HP_WALLET_TEST_GOOGLE_JSON.trim());
  if(typeof k==='string')k=JSON.parse(k);
  if(!k||k.type!=='service_account'||k.token_uri!==hpNativeOauth||!/^[-.\w]+@[-.\w]+\.iam\.gserviceaccount\.com$/.test(k.client_email||'')||
     typeof k.private_key!=='string'||!k.private_key.includes('-----BEGIN PRIVATE KEY-----'))return {error:'invalid_google_json'};
  let art=null;
  if(env.HP_WALLET_TEST_ART_BASE){
   const u=new URL(env.HP_WALLET_TEST_ART_BASE);
   if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&
       /^[a-z\d][a-z\d.-]*\.[a-z]{2,}$/i.test(u.hostname)&&!/\.(local|internal|localhost)$/i.test(u.hostname)){
    u.pathname=u.pathname.replace(/\/?$/,'/');art=u.href;
   }
  }
  const resetDigest=env.HP_WALLET_REWARD_RESET_SHA256,resetBalance=Number(env.HP_WALLET_REWARD_RESET_BALANCE??0);
  const resetArt=art&&typeof resetDigest==='string'&&/^[a-f0-9]{64}$/.test(resetDigest)&&Number.isInteger(resetBalance)&&resetBalance>=0&&resetBalance<=3?{balance:resetBalance,digest:resetDigest,url:new URL('huhperks-'+resetDigest.slice(0,24)+'.png',art).href}:null;
  return {objectId,classId,art,resetArt,key:k};
 }catch{return {error:'invalid_google_json'};}
}

const hpNativeB64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const hpNativeEnc=new TextEncoder();
const hpNativeFetch=(...args)=>fetch(...args);
const hpNativeSignal=ms=>typeof AbortSignal.timeout==='function'?AbortSignal.timeout(ms):undefined;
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
 const r=await fetcher(url,{redirect:'manual',signal:hpNativeSignal(8000)});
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
const hpMessageTestTitle='HuhPerks two-minute test';
const hpMessageTestBody={silent:'Ram’s private Wallet test. This note does not request an alert.',notify:'Ram’s private Wallet test. No action needed.'};
const hpMessageTestCanon=x=>Array.isArray(x)?x.map(hpMessageTestCanon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,hpMessageTestCanon(x[k])])):x;
const hpMessageTestSame=(a,b)=>JSON.stringify(hpMessageTestCanon(a))===JSON.stringify(hpMessageTestCanon(b));
const hpMessageTestRest=o=>Object.fromEntries(Object.entries(o).filter(([k])=>k!=='messages'&&k!=='version'));
const hpMessageTestMode=t=>String(t).toLowerCase().replaceAll('_','');
const hpMessageTestRead=async(db,now,config)=>{
 const q=await db.prepare('SELECT id,mode,result,started_ms,expires_ms FROM hp_wallet_message_test ORDER BY started_ms DESC,id DESC LIMIT 20').bind().all();
 return hpNativeJson({status:'history',nativeAvailable:!config.error&&config.classId.endsWith('.form_and_fringe_demo'),serverNow:now,rows:q.results??[]});
};
async function hpMessageTestReserve(db,id,mode,now){
 return db.prepare("INSERT OR IGNORE INTO hp_wallet_message_test(id,mode,result,started_ms,expires_ms) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM hp_wallet_message_test WHERE (mode = ? AND expires_ms > ?) OR (? = 'notify' AND mode = 'notify' AND started_ms > ?))")
  .bind(id,mode,mode==='practice'?'practice':'pending',now,now+120000,mode,now,mode,now-86400000).run();
}
export async function walletMessageTest(request,env,deps={}){
 const now=deps.now??Date.now(),origin=new URL(request.url).origin,sent=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
 if(origin!==hpNativeOrigin||(sent&&sent!==origin)||(site&&!['same-origin','none'].includes(site))||!request.headers.get('oai-authenticated-user-id'))
  return hpNativeJson({status:'owner_required'},403);
 if(!['GET','POST'].includes(request.method))return hpNativeJson({status:'method_rejected'},405);
 if(!env.DB)return hpNativeJson({status:'storage_unavailable'},503);
 const cfg=hpNativeConfig(env,now);
 try{
  if(request.method==='GET')return await hpMessageTestRead(env.DB,now,cfg);
  if(sent!==origin||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return hpNativeJson({status:'request_rejected'},403);
  const clone=request.clone(),reader=clone.body?.getReader();
  if(!reader)return hpNativeJson({status:'request_rejected'},400);
  const pref=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>256){void reader.cancel().catch(()=>{});return hpNativeJson({status:'request_rejected'},413);}raw+=pref.decode(value,{stream:true});}
  let b;try{b=JSON.parse(raw+pref.decode());}catch{return hpNativeJson({status:'request_rejected'},400);}
  if(!b||Array.isArray(b)||Object.keys(b).length!==2||!['practice','silent','notify'].includes(b.mode)||typeof b.id!=='string'||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(b.id))return hpNativeJson({status:'request_rejected'},400);
  if(b.mode!=='practice'&&(cfg.error||!cfg.classId.endsWith('.form_and_fringe_demo')))return hpNativeJson({status:'native_not_configured'},503);
  const old=await env.DB.prepare('SELECT mode FROM hp_wallet_message_test WHERE id=?').bind(b.id).first();
  if(old)return old.mode===b.mode?await hpMessageTestRead(env.DB,now,cfg):hpNativeJson({status:'request_rejected'},409);
  if(b.mode==='practice'){
   const r=await hpMessageTestReserve(env.DB,b.id,b.mode,now);
   if(Number(r.meta?.changes)!==1)return hpNativeJson({status:'active_test'},409);
   return await hpMessageTestRead(env.DB,now,cfg);
  }
  const internal=new Request(hpNativeOrigin+'/api/wallet-test',{method:'POST',headers:{origin:hpNativeOrigin,'content-type':'application/json','oai-authenticated-user-id':'private-test'},body:JSON.stringify({action:'wallet_message_demo',id:b.id,mode:b.mode})});
  const result=await walletTest(internal,env,{...deps,now,messageDemo:true});
  if(!result.ok)return result;
  return await hpMessageTestRead(env.DB,now,cfg);
 }catch{return hpNativeJson({status:'test_unavailable'},503);}
}
// The Messages card calls this function only via its own same-origin path.
export async function walletBirthdayDemo(request,env,deps={}){
 const now=deps.now??Date.now(),origin=new URL(request.url).origin,sent=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
 const visitor=request.headers.get('oai-authenticated-user-id');
 if(origin!==hpNativeOrigin||(sent&&sent!==origin)||(site&&!['same-origin','none'].includes(site))||!visitor||
  visitor!==env.HP_WALLET_BIRTHDAY_OWNER)return hpNativeJson({status:'unavailable'},404);
 if(!['GET','POST'].includes(request.method))return hpNativeJson({status:'method_rejected'},405);
 const day=birthdayDemoDay(now),cfg=hpNativeConfig(env,now);
 const from=String(env.HP_WALLET_BIRTHDAY_FROM??''),sha=String(env.HP_WALLET_BIRTHDAY_ART_SHA??'');
 if(env.HP_WALLET_BIRTHDAY_DAY!==day||cfg.error||!cfg.classId.endsWith('.form_and_fringe_demo')||
   !env.DB||!cfg.art||!/^\d$/.test(from)||Number(from)>8||!/^([a-f0-9]{64})$/.test(sha))return hpNativeJson({status:'unavailable'},404);
 const art=new URL('huhperks-'+sha.slice(0,24)+'.png',cfg.art).href;
 try{
  if(request.method==='GET'){
   const r=await env.DB.prepare('SELECT phase FROM hp_birthday_demo WHERE slot = ?').bind(cfg.objectId+':'+day.slice(0,4)).first();
   return hpNativeJson({status:r?.phase||'ready'});
  }
  if(sent!==origin)return hpNativeJson({status:'request_rejected'},403);
  return walletTest(request,env,{...deps,now,birthday:{day,art,sha,start:Number(from)}});
 }catch{return hpNativeJson({status:'unavailable'},503);}
}
export async function walletTest(request,env,{fetcher=hpNativeFetch,now=Date.now(),signer=hpNativeSigner,messageDemo=false,birthday=null}={}){
 const origin=new URL(request.url).origin, sent=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
 if(origin!==hpNativeOrigin||(sent&&sent!==origin)||(site&&!['same-origin','none'].includes(site)))return hpNativeJson({status:'origin_rejected'},403);
 if(!['GET','POST'].includes(request.method))return hpNativeJson({status:'method_rejected'},405);
 const config=hpNativeConfig(env,now);
 if(request.method==='GET')return hpNativeJson(config.error?{status:'not_configured',artwork:false,reason:config.error}:{status:'configured',artwork:!!config.art});
 if(sent!==origin||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return hpNativeJson({status:'request_rejected'},403);
 if(config.error)return hpNativeJson({status:'not_configured',reason:config.error},503);
 let stage='request';
 try{
  const reader=request.body?.getReader();let raw='',size=0;const decoder=new TextDecoder('utf-8',{fatal:true});
  if(!reader)throw hpNativeError(400,'request_rejected');
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512){void reader.cancel().catch(()=>{});throw hpNativeError(413,'request_rejected');}raw+=decoder.decode(value,{stream:true});}
  let b;try{b=JSON.parse(raw+decoder.decode());}catch{throw hpNativeError(400,'request_rejected');}
  if(birthday&&(!b||Array.isArray(b)||Object.keys(b).length!==3||b.action!=='birthday_demo'||b.bonus!==1||
    typeof b.wording!=='string'||!b.wording.trim()||b.wording.length>180||/[<>\x00-\x1f]/.test(b.wording)))throw hpNativeError(400,'request_rejected');
  const action=b?.action, allowed=birthday?['action','wording','bonus']:action==='wallet_message_demo'&&messageDemo?['action','id','mode']:action==='publish'?['action','balance','sha256']:['action'];
  if(!birthday&&!(action==='wallet_message_demo'&&messageDemo)&&!['inspect','open','publish','name_test_ram','install_spin_demo_link','remove_spin_demo_link','install_reward_link','wallet_reward_state','redeem_wallet_reward'].includes(action)||Object.keys(b).some(k=>!allowed.includes(k)))throw hpNativeError(400,'request_rejected');
  let artUrl;
  if(action==='publish'){
   if(!config.art||!Number.isInteger(b.balance)||b.balance<0||b.balance>9||typeof b.sha256!=='string'||!/^[a-f0-9]{64}$/.test(b.sha256))
    throw hpNativeError(409,'artwork_not_hosted');
   artUrl=new URL('huhperks-'+b.sha256.slice(0,24)+'.png',config.art).href;
   stage='artwork_fetch';await hpNativeArt(artUrl,b.sha256,fetcher);
  }
  const isSpinLink=['install_spin_demo_link','remove_spin_demo_link'].includes(action);
  if(isSpinLink&&(!request.headers.get('oai-authenticated-user-id')||!config.classId.endsWith('.form_and_fringe_demo')))
   throw hpNativeError(403,'test_pass_mismatch');
  stage='test_key_signing';const iat=Math.floor(now/1000),sign=await signer(config.key);
  const assertion=await sign({iss:config.key.client_email,aud:hpNativeOauth,scope:hpNativeScope,iat,exp:iat+300});
  stage='google_oauth';
  const form=new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}).toString();
  const tokenReply=await fetcher(hpNativeOauth,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:form,redirect:'manual',signal:hpNativeSignal(9000)});
  if(!tokenReply.ok)throw hpNativeError(502,'google_auth_failed');
  const token=(await tokenReply.json()).access_token;
  if(typeof token!=='string'||!token)throw hpNativeError(502,'google_auth_failed');
  const url='https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/'+encodeURIComponent(config.objectId);
  async function google(method,body,subpath=''){
   const headers={authorization:'Bearer '+token,accept:'application/json'};
   const opt={method,headers,redirect:'manual',signal:hpNativeSignal(9000)};
   if(body){headers['content-type']='application/json';opt.body=JSON.stringify(body);}
   const r=await fetcher(url+subpath,opt);
   if(!r.ok)throw Object.assign(hpNativeError(502,'google_wallet_failed'),{upstream:r.status});
   return r.json();
  }
  const openLink=async (balance)=>{
   stage='open_link_signing';const jwt=await sign({iss:config.key.client_email,aud:'google',typ:'savetowallet',iat,exp:iat+300,origins:[origin],payload:{loyaltyObjects:[{id:config.objectId}]}});
   return hpNativeJson({status:balance===null?'link_signed_unverified':'verified',...(balance===null?{}:{balance}),url:'https://pay.google.com/gp/v/save/'+jwt});
  };
  stage='google_object';let before;
  try{before=await google('GET');}
  catch(e){if(action==='open'&&!e?.status)return await openLink(null);throw e;}
  const balance=hpNativeCheck(before,config);
  if(birthday){
   if(before.hasUsers!==true||before.accountName!=='Ram')throw hpNativeError(409,'test_pass_mismatch');
   return hpNativeJson(await runBirthdayDemo({db:env.DB,objectId:config.objectId,day:birthday.day,now,google,before,start:birthday.start,
    art:birthday.art,verifyArt:url=>hpNativeArt(url,birthday.sha,fetcher),body:b.wording.trim()}));
  }
  if(action==='wallet_message_demo'){
   if(!messageDemo||!config.classId.endsWith('.form_and_fringe_demo')||before.hasUsers!==true)throw hpNativeError(409,'test_pass_mismatch');
   const prior=Array.isArray(before.messages)?before.messages:[];
   if(prior.length>=10)throw hpNativeError(409,'test_pass_full');
   const started=now,expiry=new Date(started+120000).toISOString(),id='hp_app_qa_'+b.id;
   const record=await hpMessageTestReserve(env.DB,b.id,b.mode,started);
   if(Number(record.meta?.changes)!==1)throw hpNativeError(409,'active_test');
   const m={id,header:hpMessageTestTitle,body:hpMessageTestBody[b.mode],messageType:b.mode==='notify'?'TEXT_AND_NOTIFY':'TEXT',displayInterval:{end:{date:expiry}}};
   let result='unverified';
   try{await google('POST',{message:m},'/addMessage');}catch(e){if(e.upstream>=400&&e.upstream<500&&e.upstream!==408)result='failed';}
   if(result!=='failed'){
    try{
     const after=await google('GET'),rows=Array.isArray(after.messages)?after.messages:[],ours=rows.filter(x=>x.id===id);
     if(hpNativeCheck(after,config)===balance&&ours.length===1&&ours[0].header===m.header&&ours[0].body===m.body&&
      hpMessageTestMode(ours[0].messageType)===hpMessageTestMode(m.messageType)&&Date.parse(ours[0].displayInterval?.end?.date)===Date.parse(expiry)&&
      hpMessageTestSame(hpMessageTestRest(before),hpMessageTestRest(after))&&hpMessageTestSame(prior,rows.filter(x=>x.id!==id)))result='accepted';
    }catch{}
   }
   await env.DB.prepare('UPDATE hp_wallet_message_test SET result=? WHERE id=?').bind(result,b.id).run();
   return hpNativeJson({status:result,balance});
  }
  if(isSpinLink){
   const id='hp_spin_rehearsal';
   const link={id,uri:origin+'/#spin-rehearsal',description:'Try Spin to Win (test)'};
   const install=action==='install_spin_demo_link',links=before.linksModuleData||{},list=Array.isArray(links.uris)?links.uris:[];
   const current=list.filter(item=>item.id===id);
   if((!install&&!current.length)||(install&&current.length===1&&current[0].uri===link.uri&&current[0].description===link.description))
    return hpNativeJson({status:install?'spin_demo_link_installed':'spin_demo_link_removed',balance});
   const other=list.filter(item=>item.id!==id),uris=install?[...other,link]:other;
   await google('PATCH',{linksModuleData:{...links,uris}});
   const after=await google('GET'),read=after?.linksModuleData?.uris||[];
   if(hpNativeCheck(after,config)!==balance||after.accountId!==before.accountId||
      JSON.stringify(after.barcode)!==JSON.stringify(before.barcode)||JSON.stringify(after.heroImage)!==JSON.stringify(before.heroImage)||
      other.some(item=>!read.some(x=>x.id===item.id&&x.uri===item.uri&&x.description===item.description))||
      (install?!read.some(x=>x.id===id&&x.uri===link.uri&&x.description===link.description):read.some(x=>x.id===id)))
    throw hpNativeError(409,'readback_mismatch');
   return hpNativeJson({status:install?'spin_demo_link_installed':'spin_demo_link_removed',balance});
  }
  if(action==='inspect')return hpNativeJson({status:'verified',balance,artwork:!!config.art});
  if(action==='open')return await openLink(balance);
  if(['install_reward_link','wallet_reward_state','redeem_wallet_reward'].includes(action)){
   if(!config.classId.endsWith('.form_and_fringe_demo'))throw hpNativeError(409,'test_pass_mismatch');
   if(action==='install_reward_link'){
    const link={id:'hp_browser_reward',uri:origin+'/reward',description:'Your card online'};
    const links=before.linksModuleData||{},list=Array.isArray(links.uris)?links.uris:[];
    if(list.some(x=>x.id===link.id&&x.uri===link.uri&&x.description===link.description))return hpNativeJson({status:'already_current',balance});
    const uris=[...list.filter(x=>x.id!==link.id),link];
    await google('PATCH',{linksModuleData:{...links,uris}});
    const after=await google('GET');
    if(hpNativeCheck(after,config)!==balance||after.accountId!==before.accountId||
       JSON.stringify(after.barcode)!==JSON.stringify(before.barcode)||!after.linksModuleData?.uris?.some(x=>x.id===link.id&&x.uri===link.uri))
       throw hpNativeError(409,'readback_mismatch');
    return hpNativeJson({status:'reward_link_installed',balance});
   }
   if(!env.DB)throw hpNativeError(503,'storage_unavailable');
   const slot='wallet:'+config.objectId,db=env.DB,pageConfig=await hpRewardConfig(db),newBalance=pageConfig.bonus??0;
   const claim=async()=>db.prepare('SELECT ticket,status,created_at,redeemed_at,next_balance,image_uri FROM hp_reward_browser_claim WHERE slot = ?').bind(slot).first();
   const receiptMatches=(o,row)=>o.loyaltyPoints?.balance?.int===row.next_balance&&o.textModulesData?.some(x=>x.id==='hp_browser_receipt'&&x.body===row.ticket)&&o.heroImage?.sourceUri?.uri===row.image_uri;
   let row=await claim();
   if(row?.status==='pending'&&receiptMatches(before,row)){
    await db.prepare("UPDATE hp_reward_browser_claim SET status='redeemed',redeemed_at=? WHERE slot=? AND ticket=? AND status='pending'").bind(new Date(now).toISOString(),slot,row.ticket).run();row=await claim();
   }
   const state=row?.status==='redeemed'?'redeemed':row?.status==='pending'?'pending':balance===9?(config.resetArt?.balance===newBalance?'ready':'ready_blocked'):'earning';
   if(action==='wallet_reward_state'||state==='redeemed'||state==='pending')return hpNativeJson({status:state,balance,redeemedAt:row?.redeemed_at||null});
   if(!request.headers.get('oai-authenticated-user-id'))throw hpNativeError(401,'sign_in_required');
   if(state!=='ready')throw hpNativeError(409,state);
   await hpNativeArt(config.resetArt.url,config.resetArt.digest,fetcher);
   const modules=Array.isArray(before.textModulesData)?before.textModulesData:[],noReceipt=modules.filter(x=>x.id!=='hp_browser_receipt');
   if(noReceipt.length>=10)throw hpNativeError(409,'no_space_for_receipt');
   const ticket=crypto.randomUUID();
   const lock=await db.prepare("INSERT OR IGNORE INTO hp_reward_browser_claim(slot,ticket,status,created_at,next_balance,image_uri) VALUES (?,?,'pending',?,?,?)").bind(slot,ticket,new Date(now).toISOString(),newBalance,config.resetArt.url).run();
   if(Number(lock?.meta?.changes||0)!==1)return hpNativeJson({status:'pending',balance});
   const heading=x=>String(x.header??'').trim().toLowerCase();
   const textModulesData=noReceipt.map(x=>heading(x)==='stamps'?{...x,body:newBalance+' of 9'}:heading(x)==='to go'?{...x,body:(9-newBalance)+' more stamps'}:x);
   textModulesData.push({id:'hp_browser_receipt',header:'Test reward receipt',body:ticket});
   await google('PATCH',{loyaltyPoints:{...before.loyaltyPoints,balance:{int:newBalance}},textModulesData,heroImage:{sourceUri:{uri:config.resetArt.url},contentDescription:{defaultValue:{language:'en-IE',value:newBalance+' of nine stamps on your new card'}}}});
   const after=await google('GET');
   if(hpNativeCheck(after,config)!==newBalance||after.accountId!==before.accountId||
      JSON.stringify(after.barcode)!==JSON.stringify(before.barcode)||!receiptMatches(after,{ticket,next_balance:newBalance,image_uri:config.resetArt.url}))
      throw hpNativeError(409,'readback_mismatch');
   const redeemedAt=new Date(now).toISOString();
   await db.prepare("UPDATE hp_reward_browser_claim SET status='redeemed',redeemed_at=? WHERE slot=? AND ticket=? AND status='pending'").bind(redeemedAt,slot,ticket).run();
   return hpNativeJson({status:'redeemed',balance:newBalance,redeemedAt});
  }
  if(action==='name_test_ram'){
   // An owner-only, pinned demo action; no arbitrary names, object IDs or customer data.
   if(!config.classId.endsWith('.form_and_fringe_demo'))throw hpNativeError(409,'test_pass_mismatch');
   const modules=Array.isArray(before.textModulesData)?before.textModulesData:[];
   const existing=modules.find(m=>m.id==='hp_test_member_name');
   if(before.accountName==='Ram'&&existing?.body==='Ram')return hpNativeJson({status:'already_current',balance,memberName:'Ram'});
   if(!existing&&modules.length>=10)throw hpNativeError(409,'no_space_for_member_name');
   const member={id:'hp_test_member_name',header:'Member name',body:'Ram'};
   const textModulesData=existing?modules.map(m=>m.id===member.id?member:m):[member,...modules];
   await google('PATCH',{accountName:'Ram',textModulesData});
   const after=await google('GET');
   if(hpNativeCheck(after,config)!==balance||after.accountId!==before.accountId||
      JSON.stringify(after.barcode)!==JSON.stringify(before.barcode)||after.heroImage?.sourceUri?.uri!==before.heroImage?.sourceUri?.uri||
      after.accountName!=='Ram'||!after.textModulesData?.some(m=>m.id===member.id&&m.body==='Ram'))
    throw hpNativeError(409,'readback_mismatch');
   return hpNativeJson({status:'member_named',balance,memberName:'Ram'});
  }
  if(balance!==b.balance)throw hpNativeError(409,'balance_changed');
  if(before.heroImage?.sourceUri?.uri===artUrl)return hpNativeJson({status:'already_current',balance});
  await google('PATCH',{heroImage:{sourceUri:{uri:artUrl},contentDescription:{defaultValue:{language:'en-IE',value:'Loyalty stamp artwork'}}}});
  const after=await google('GET');
  if(hpNativeCheck(after,config)!==balance||JSON.stringify(after.barcode)!==JSON.stringify(before.barcode)||after.heroImage?.sourceUri?.uri!==artUrl)
   throw hpNativeError(409,'readback_mismatch');
  return hpNativeJson({status:'published',balance});
 }catch(e){
  const message=String(e?.message||'').toLowerCase();
  const reason=e?.name==='TimeoutError'||e?.name==='AbortError'?'timeout':/not allowed|blocked|forbidden|external|restricted|denied|allowlist/.test(message)?'runtime_restriction':/invocation/.test(message)?'invalid_runtime_call':/body|argument/.test(message)?'invalid_request_encoding':/network|fetch|connection|dns/.test(message)?'network_error':'unknown';
  return hpNativeJson(e?.status?{status:e.code}:{status:'wallet_unverified',stage,reason},e?.status||502);
 }
}
