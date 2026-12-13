// The private preview is owner-only. A production customer token service must use a separate design.
const hpRewardOrigin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
const hpRewardEffects=['finale','foil','confetti','rain','fireworks','sparkle','burst','arcade','quiet'];
const hpRewardDefaults={effect:'finale',shop:'Flat Out Coffee',reward:'Free regular coffee (demo)',headline:'{name}, you made it!',message:'Thanks for coming back. Your reward: {reward}.',bonus:0};
const hpRewardReply=(data,status=200)=>Response.json(data,{status,headers:{
 'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'
}});
const hpRewardConfigKey='demo-reward-page-v1';
export async function hpRewardConfig(db){
 const row=await db.prepare('SELECT config FROM hp_reward_browser_config WHERE workspace = ?').bind(hpRewardConfigKey).first();
 if(!row)return hpRewardDefaults;
 try{return {...hpRewardDefaults,...JSON.parse(row.config)};}catch{return hpRewardDefaults;}
}
function hpRewardSafeConfig(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(x=>!Object.hasOwn(hpRewardDefaults,x))||!hpRewardEffects.includes(b.effect))return null;
 const bonus=b.bonus??0;if(!Number.isInteger(bonus)||bonus<0||bonus>3)return null;
 const out={effect:b.effect,bonus};
 for(const [key,max] of Object.entries({shop:45,reward:78,headline:80,message:200})){
  const s=b[key];if(typeof s!=='string'||!s.trim()||[...s].length>max||/[\u0000-\u001f\u007f-\u009f]/.test(s))return null;
  out[key]=s.trim();
 }
 return out;
}
async function hpRewardReadBody(request){
 const reader=request.body?.getReader(),d=new TextDecoder('utf-8',{fatal:true});
 if(!reader)return null;
 try{let raw='',size=0;while(true){
  const {done,value}=await reader.read();if(done)break;size+=value.length;
  if(size>3500){void reader.cancel().catch(()=>{});return null;}raw+=d.decode(value,{stream:true});
 }return JSON.parse(raw+d.decode());}catch{return null;}
}
const hpRewardLookup=(db,slot)=>db.prepare('SELECT ticket,status,created_at,redeemed_at FROM hp_reward_browser_claim WHERE slot = ?').bind(slot).first();
const hpRewardView=(row,config)=>({status:row?.status||'not_started',ticket:row?.ticket||null,redeemedAt:row?.redeemed_at||null,config});
const hpRewardChanged=r=>Number(r?.meta?.changes||0)===1;
export async function rewardBrowser(request,env){
 const origin=new URL(request.url).origin,owner=request.headers.get('oai-authenticated-user-id'),site=request.headers.get('sec-fetch-site');
 if(origin!==hpRewardOrigin||(site&&!['same-origin','none'].includes(site)))return hpRewardReply({status:'origin_rejected'},403);
 if(!owner||owner.length>256)return hpRewardReply({status:'sign_in_required'},401);
 if(!env.DB)return hpRewardReply({status:'storage_unavailable'},503);
 const db=env.DB,slot='practice:'+owner;
 try{
  if(request.method==='GET')return hpRewardReply(hpRewardView(await hpRewardLookup(db,slot),await hpRewardConfig(db)));
  if(request.method!=='POST')return hpRewardReply({status:'method_rejected'},405);
  if(request.headers.get('origin')!==origin||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return hpRewardReply({status:'origin_rejected'},403);
  const b=await hpRewardReadBody(request);
  if(!b||typeof b!=='object'||Array.isArray(b)||!['begin','redeem','style'].includes(b.action))return hpRewardReply({status:'invalid_request'},400);
  const allowed=b.action==='style'?['action','config']:b.action==='redeem'?['action','ticket']:['action'];
  if(Object.keys(b).some(k=>!allowed.includes(k)))return hpRewardReply({status:'invalid_request'},400);
  const now=new Date().toISOString();
  if(b.action==='style'){
   const config=hpRewardSafeConfig(b.config);if(!config)return hpRewardReply({status:'invalid_style'},422);
   await db.prepare('INSERT INTO hp_reward_browser_config(workspace,config,updated_at) VALUES (?,?,?) ON CONFLICT(workspace) DO UPDATE SET config=excluded.config,updated_at=excluded.updated_at').bind(hpRewardConfigKey,JSON.stringify(config),now).run();
   return hpRewardReply({status:'saved',config});
  }
  const config=await hpRewardConfig(db);
  if(b.action==='begin'){
   // An open rehearsal is reused across browsers and refreshes; a finished one can be reset on purpose.
   await db.prepare("INSERT INTO hp_reward_browser_claim(slot,ticket,status,created_at) VALUES (?,?,'ready',?) ON CONFLICT(slot) DO UPDATE SET ticket=excluded.ticket,status='ready',created_at=excluded.created_at,redeemed_at=NULL WHERE hp_reward_browser_claim.status='redeemed'").bind(slot,crypto.randomUUID(),now).run();
   return hpRewardReply(hpRewardView(await hpRewardLookup(db,slot),config));
  }
  if(typeof b.ticket!=='string'||!/^[-a-f0-9]{36}$/.test(b.ticket))return hpRewardReply({status:'invalid_ticket'},400);
  const before=await hpRewardLookup(db,slot);
  if(before?.ticket!==b.ticket)return hpRewardReply({status:'stale_ticket'},409);
  const r=await db.prepare("UPDATE hp_reward_browser_claim SET status='redeemed',redeemed_at=? WHERE slot=? AND ticket=? AND status='ready'").bind(now,slot,b.ticket).run();
  const after=await hpRewardLookup(db,slot);
  if(after?.ticket!==b.ticket||after.status!=='redeemed')return hpRewardReply({status:'stale_ticket'},409);
  return hpRewardReply({...hpRewardView(after,config),repeated:!hpRewardChanged(r)});
 }catch{return hpRewardReply({status:'storage_unavailable'},503);}
}
