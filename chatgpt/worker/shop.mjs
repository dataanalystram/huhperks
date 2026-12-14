// Fixed scope behind the existing owner-only Sites perimeter. A public Site must
// not mount this endpoint. Browser-visible headers do not authenticate the owner.
const hpShopOrigin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
const hpShopKey='owner-practice-v1';
const hpShopBodyLimit=48*1024;
const hpShopDefaults=()=>({
 name:'',location:'',region:'ie',address:'',hours:'',instagram:'',website:'',averageSpendMinor:null,currency:'EUR',timeZone:'Europe/Dublin',cooldown:240,
 reviewAfter:3,reviewsOn:false,reviewUrl:'',referralsOn:false,bonus:0,referralLimit:5,
 posterFormat:'a4',posterTheme:'brand',posterHeadline:'',posterSubline:'',
 tabletName:'Main till',tabletRotate:true,team:[],locations:[],nearbyMessage:'',ownerName:''
});
const hpShopResponse=(status,type,view,field)=>Response.json({
 type,...(view?{view}:{}),...(field?{field}:{})
},{
 status,headers:{
  'cache-control':'private, no-store','x-content-type-options':'nosniff',
  'cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer',
  ...(status===405?{allow:'GET, PATCH'}:{})
 }
});
const hpShopPlain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const hpShopText=(max,required=false)=>v=>{
 if(typeof v!=='string'||/[\u0000-\u001f\u007f-\u009f]/.test(v)||[...v].length>max)return undefined;
 const clean=v.trim();return required&&!clean?undefined:clean;
};
const hpShopPick=(...choices)=>v=>choices.includes(v)?v:undefined;
const hpShopInt=(lo,hi)=>v=>Number.isSafeInteger(v)&&v>=lo&&v<=hi?v:undefined;
const hpShopBool=v=>typeof v==='boolean'?v:undefined;
const hpShopCurrencies=new Set(typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('currency'):['EUR','GBP','USD','CAD','AUD','NZD','CHF','INR','JPY','SGD','MXN','AED','PLN','SEK','NOK','DKK','CZK','ZAR']);
function hpShopTimeZone(v){
 if(typeof v!=='string'||v.length>65||!(/^(?:UTC|[a-z][a-z0-9_+-]*(?:\/[a-z][a-z0-9_+-]*)+)$/i.test(v)))return undefined;
 try{new Intl.DateTimeFormat('en',{timeZone:v});return v;}catch{return undefined;}
}
function hpShopWebsite(v){
 if(v==='')return v;
 if(typeof v!=='string'||v.length>400||/[\s\u0000-\u001f\u007f]/.test(v))return undefined;
 try{
  const u=new URL(v);
  if(u.protocol!=='https:'||u.port||u.username||u.password||!/[a-z]{2,}(?:-[a-z\d]+)?$/i.test(u.hostname.split('.').at(-1))||
     !u.hostname.includes('.')||/\.(?:test|invalid|example|localhost|local|internal)$/i.test(u.hostname))return undefined;
  return u.href.length<=400?u.href:undefined;
 }catch{return undefined;}
}
function hpShopReviewLink(v){
 if(v==='')return v;
 if(typeof v!=='string'||v.length>400||/[\s\u0000-\u001f\u007f]/.test(v))return undefined;
 try{
  const u=new URL(v);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return undefined;
  const paths={
   'g.page':/^\/(?:r\/[A-Za-z0-9_-]+|[A-Za-z0-9_-]+)\/review\/?$/,
   'maps.app.goo.gl':/^\/[A-Za-z0-9_-]+\/?$/,
   'maps.google.com':/^\/maps(?:\/|$)/,
   'search.google.com':/^\/local\/writereview\/?$/,
   'business.google.com':/^\/local\/writereview\/?$/,
   'www.google.com':/^\/(?:maps(?:\/|$)|local\/writereview\/?$)/,
   'google.com':/^\/(?:maps(?:\/|$)|local\/writereview\/?$)/,
   'www.google.ie':/^\/(?:maps(?:\/|$)|local\/writereview\/?$)/,
   'google.ie':/^\/(?:maps(?:\/|$)|local\/writereview\/?$)/
  };
  if(!Object.hasOwn(paths,u.hostname)||!paths[u.hostname].test(u.pathname))return undefined;
  for(const key of u.searchParams.keys())if(/^(?:url|continue|redirect(?:_uri|_url)?|next|dest|target)$/i.test(key))return undefined;
  return u.href.length<=400?u.href:undefined;
 }catch{return undefined;}
}
function hpShopRoster(kind){
 const isTeam=kind==='team',third=isTeam?'role':'address',allowed=isTeam?['id','name','role']:['id','name','address','latitude','longitude','message'];
 return v=>{
  if(!Array.isArray(v)||v.length>30)return undefined;
  const names=new Set(),ids=new Set(),out=[];
  for(const row of v){
   if(!hpShopPlain(row)||Object.keys(row).some(key=>!allowed.includes(key))||
      !Object.hasOwn(row,'id')||!Object.hasOwn(row,'name')||!Object.hasOwn(row,third))return undefined;
   if(typeof row.id!=='string'||!/^[-_A-Za-z0-9]{1,72}$/.test(row.id)||ids.has(row.id))return undefined;
   const name=hpShopText(45,true)(row.name),extra=isTeam?hpShopPick('staff','manager')(row.role):hpShopText(120,true)(row.address);
   if(name===undefined||extra===undefined)return undefined;
   const key=name.normalize('NFKC').toLowerCase();
   if(names.has(key))return undefined;
   const val={id:row.id,name,[third]:extra};
   if(!isTeam){
    if(Object.hasOwn(row,'message')){
     const message=hpShopText(90)(row.message);if(message===undefined)return undefined;
     val.message=message;
    }
    const lat=row.latitude,lng=row.longitude,hasPoint=lat!==undefined&&lat!==null||lng!==undefined&&lng!==null;
    if(hasPoint){
     if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return undefined;
     val.latitude=Math.round(lat*1e6)/1e6;val.longitude=Math.round(lng*1e6)/1e6;
    }
   }
   ids.add(row.id);names.add(key);out.push(val);
  }
  return out;
 };
}
const hpShopFields={
 name:hpShopText(45,true),location:hpShopText(45),region:hpShopPick('ie','gb','us'),
 address:hpShopText(120),hours:hpShopText(100),instagram:v=>typeof v==='string'&&/^(?:@?[A-Za-z0-9._]{1,30})?$/.test(v)?v:undefined,website:hpShopWebsite,averageSpendMinor:v=>v===null?null:hpShopInt(0,100000000)(v),
 currency:v=>typeof v==='string'&&hpShopCurrencies.has(v)?v:undefined,timeZone:hpShopTimeZone,cooldown:hpShopPick(0,15,30,60,120,240),
 reviewAfter:hpShopInt(1,30),reviewsOn:hpShopBool,reviewUrl:hpShopReviewLink,
 referralsOn:hpShopBool,bonus:hpShopPick(0,1),referralLimit:hpShopInt(1,30),
 posterFormat:hpShopPick('a4','a5','tent'),posterTheme:hpShopPick('brand','paper','bold'),posterHeadline:hpShopText(80),posterSubline:hpShopText(140),tabletName:hpShopText(45,true),
 tabletRotate:hpShopBool,team:hpShopRoster('team'),locations:hpShopRoster('locations'),
 nearbyMessage:hpShopText(90),ownerName:hpShopText(45)
};
function hpShopValidate(patch){
 if(!hpShopPlain(patch)||!Object.keys(patch).length)return {field:'patch'};
 const clean={};
 for(const [key,value] of Object.entries(patch)){
  if(!Object.hasOwn(hpShopFields,key))return {field:'patch'};
  const result=hpShopFields[key](value);
  if(result===undefined)return {field:key};
  clean[key]=result;
 }
 return {clean};
}
async function hpShopReadBody(request){
 const claimed=request.headers.get('content-length');
 if(claimed!==null&&(!/^\d+$/.test(claimed)||Number(claimed)>hpShopBodyLimit))return {status:413,type:'request_too_large'};
 const reader=request.body?.getReader();
 if(!reader)return {status:400,type:'invalid_request'};
 const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>hpShopBodyLimit){void reader.cancel().catch(()=>{});return {status:413,type:'request_too_large'};}
   raw+=decoder.decode(value,{stream:true});
  }
  return {body:JSON.parse(raw+decoder.decode())};
 }catch{return {status:400,type:'invalid_request'};}
}
async function hpShopRead(db){
 const row=await db.prepare('SELECT revision, snapshot, updated_at FROM hp_shop_workspace WHERE workspace = ?').bind(hpShopKey).first();
 if(!row)return {revision:0,settings:hpShopDefaults(),updatedAt:null};
 if(!Number.isSafeInteger(row.revision)||row.revision<1||typeof row.updated_at!=='string')throw Error('invalid shop snapshot');
 const snapshot=JSON.parse(row.snapshot);
 if(!hpShopPlain(snapshot))throw Error('invalid shop snapshot');
 // Default values can be added later without invalidating older snapshots.
 return {revision:row.revision,settings:{...hpShopDefaults(),...snapshot},updatedAt:row.updated_at};
}
export async function shop(request,env){
 const origin=new URL(request.url).origin;
 if(origin!==hpShopOrigin)return hpShopResponse(403,'origin_not_allowed');
 if(!['GET','PATCH'].includes(request.method))return hpShopResponse(405,'method_not_allowed');
 const headerOrigin=request.headers.get('origin'),fetchSite=request.headers.get('sec-fetch-site');
 if((headerOrigin&&headerOrigin!==origin)||(fetchSite&&fetchSite!=='same-origin'&&fetchSite!=='none'))return hpShopResponse(403,'origin_not_allowed');
 let revision,clean;
 if(request.method==='PATCH'){
  if(headerOrigin!==origin)return hpShopResponse(403,'origin_not_allowed');
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return hpShopResponse(415,'json_required');
  const parsed=await hpShopReadBody(request);
  if(parsed.status)return hpShopResponse(parsed.status,parsed.type);
  const b=parsed.body;
  if(!hpShopPlain(b)||Object.keys(b).length!==2||!Object.hasOwn(b,'revision')||!Object.hasOwn(b,'patch')||!Number.isSafeInteger(b.revision)||b.revision<0)return hpShopResponse(400,'invalid_request');
  const validated=hpShopValidate(b.patch);
  if(validated.field)return hpShopResponse(422,'invalid_field',null,validated.field);
  revision=b.revision;clean=validated.clean;
 }
 if(!env.DB)return hpShopResponse(503,'shop_unavailable');
 try{
  const primary=()=>typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
  const db=primary(),view=await hpShopRead(db);
  if(request.method==='GET')return hpShopResponse(200,'ok',view);
  if(revision!==view.revision)return hpShopResponse(409,'state_changed',view);
  if(revision===Number.MAX_SAFE_INTEGER)return hpShopResponse(503,'shop_unavailable');
  const settings={...view.settings,...clean};
  if(settings.reviewsOn&&!settings.reviewUrl)return hpShopResponse(422,'invalid_field',null,'reviewUrl');
  const next=revision+1,updatedAt=new Date().toISOString(),data=JSON.stringify(settings);
  // One compare-and-set SQL statement; neither a read followed by a blind
  // update nor a client-supplied workspace key can replace the snapshot.
  const changed=revision===0?
   await db.prepare('INSERT INTO hp_shop_workspace (workspace, revision, snapshot, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(workspace) DO NOTHING').bind(hpShopKey,next,data,updatedAt).run():
   await db.prepare('UPDATE hp_shop_workspace SET revision = ?, snapshot = ?, updated_at = ? WHERE workspace = ? AND revision = ?').bind(next,data,updatedAt,hpShopKey,revision).run();
  if(changed.meta?.changes!==1)return hpShopResponse(409,'state_changed',await hpShopRead(primary()));
  return hpShopResponse(200,'saved',{revision:next,settings,updatedAt});
 }catch{return hpShopResponse(503,'shop_unavailable');}
}
