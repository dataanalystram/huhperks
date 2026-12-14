import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {shop} from '../worker/shop.mjs';
const dir=await mkdtemp(join(tmpdir(),'hpshop-')),file=join(dir,'shop.sqlite');
let sql=new DatabaseSync(file);
const origin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
let firstPrimary=0;
const env={DB:{withSession(mode){assert.equal(mode,'first-primary');firstPrimary++;return this;},
 prepare(query){return {bind(...values){return {
  async first(){return sql.prepare(query).get(...values)||null;},
  async run(){return {meta:sql.prepare(query).run(...values)};}
 };}};}
}};
const request=(method='GET',body,override={})=>{
 const headers=method==='PATCH'?{origin,'content-type':'application/json'}:{};
 for(const [k,v] of Object.entries(override.headers||{})){if(v===null)delete headers[k];else headers[k]=v;}
 return new Request((override.origin||origin)+'/api/shop-workspace',{
  method,headers,...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})
 });
};
const get=async(...args)=>{const r=await shop(request(...args),env);
 assert.equal(r.headers.get('cache-control'),'private, no-store');
 assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin');
 assert.equal(r.headers.get('access-control-allow-origin'),null);
 return {status:r.status,...await r.json()};
};
const patch=(revision,patch,extra)=>get('PATCH',{revision,patch},extra);
try{
 const before=await get();assert.equal(before.status,503);assert.equal(before.type,'shop_unavailable');
 sql.exec(await readFile(new URL('../drizzle/0001_shop_workspace.sql',import.meta.url),'utf8'));
 assert.equal((await get()).view.revision,0);
 assert.equal((await get()).view.settings.currency,'EUR');
 assert.equal((await get('GET',undefined,{origin:'https://public.test'})).status,403);
 assert.equal((await get('GET',undefined,{headers:{origin:'https://third-party.test'}})).status,403);
 assert.equal((await get('GET',undefined,{headers:{'sec-fetch-site':'same-site'}})).status,403);
 assert.equal((await get('POST')).status,405);
 assert.equal((await patch(0,{name:'Coffee'}, {headers:{origin:null}})).status,403);
 assert.equal((await patch(0,{name:'Coffee'}, {headers:{origin:'https://third-party.test'}})).status,403);
 assert.equal((await patch(0,{name:'Coffee'}, {headers:{'content-type':'application/jsonx'}})).status,415);
 assert.equal((await get('PATCH','{')).status,400);
 assert.equal((await get('PATCH','x'.repeat(48*1024+1))).status,413);
 assert.equal((await patch(0,{checkoutWorkspace:'someone else'})).status,422);
 assert.equal((await patch(0,JSON.parse('{"__proto__":{"bad":true}}'))).status,422);
 for(const invalid of [{name:''},{name:'x'.repeat(46)},{region:'XX'},{website:'javascript:alert(1)'},{website:'https://abc:abc@example.com'},
  {averageSpendMinor:1.75},{currency:'BOGUS'},{timeZone:'Mars/Olympus'},{posterFormat:'gif'},{posterTheme:'custom'},
  {reviewsOn:true},{reviewUrl:'https://g.page.attack.test/r/demo/review'},{reviewUrl:'https://www.google.com/url?q=https://evil.test'},
  {referralLimit:31},{team:[{id:'one',name:'A',role:'owner'}]},{team:[{id:'one',name:'A',role:'staff',email:'a@example.org'}]},
  {team:[{id:'one',name:'A',role:'staff'},{id:'two',name:'a',role:'manager'}]},
  {locations:[{id:'one',name:'A',address:'Street',latitude:72}]},{locations:[{id:'one',name:'A',address:'Street',latitude:92,longitude:10}]},
  {locations:[{id:'one',name:'A',address:'Street',latitude:'1',longitude:10}]}
 ])assert.equal((await patch(0,invalid)).status,422,JSON.stringify(invalid));
 const initRace=await Promise.all([patch(0,{name:'Coffee'}),patch(0,{name:'Bakery'})]);
 assert.deepEqual(initRace.map(x=>x.status).sort(),[200,409]);
 let cur=(await get()).view;assert.equal(cur.revision,1);assert.equal(typeof cur.updatedAt,'string');
 const rich={
  name:'Huh Café',location:'Dublin',region:'ie',address:'Main street',hours:'9–17',website:'https://huhperks.example.org',
  averageSpendMinor:1200,currency:'GBP',timeZone:'Europe/London',cooldown:30,
  reviewAfter:5,reviewsOn:true,reviewUrl:'https://search.google.com/local/writereview?placeid=test',
  referralsOn:true,bonus:1,referralLimit:7,posterFormat:'tent',posterTheme:'bold',posterHeadline:'Drop by',posterSubline:'A free treat',
  tabletName:'Main counter',tabletRotate:false,team:[{id:'a',name:'Rae',role:'manager'}],
  locations:[{id:'w',name:'West',address:'West street',latitude:51.0330018,longitude:-6.6,message:'Come in'},{id:'e',name:'East',address:'East street'}],
  nearbyMessage:'Stop by',ownerName:'Owner'
 };
 const richResult=await patch(1,rich);assert.equal(richResult.status,200,JSON.stringify(richResult));
 let {settings}=richResult.view;assert.equal(settings.name,rich.name);assert.equal(settings.website,rich.website+'/');
 assert.equal(settings.locations[0].latitude,51.033002);assert.equal(settings.locations[0].message,'Come in');
 assert.equal(Object.hasOwn(settings.locations[1],'latitude'),false);
 assert.equal(settings.averageSpendMinor,1200);assert.equal(settings.currency,'GBP');assert.equal(settings.timeZone,'Europe/London');
 assert.equal(settings.reviewUrl,rich.reviewUrl);assert.equal(settings.reviewAfter,5);
 assert.equal(settings.referralsOn,true);assert.equal(settings.referralLimit,7);
 assert.equal(settings.posterTheme,'bold');assert.equal(settings.posterSubline,'A free treat');
 assert.equal(settings.team[0].role,'manager');
 const updateRace=await Promise.all([patch(2,{region:'gb'}),patch(2,{region:'us'})]);
 assert.deepEqual(updateRace.map(x=>x.status).sort(),[200,409]);
 assert.equal((await get()).view.revision,3);
 assert.equal((await patch(3,{reviewUrl:''})).status,422);
 const disabled=await patch(3,{reviewsOn:false,reviewUrl:'',team:[],locations:[]});assert.equal(disabled.status,200);
 assert.equal(disabled.view.revision,4);assert.deepEqual(disabled.view.settings.team,[]);
 sql.close();sql=new DatabaseSync(file);
 const after=(await get()).view;assert.deepEqual(after,disabled.view);
 assert.ok(firstPrimary>=10);
 assert.throws(()=>sql.exec("INSERT INTO hp_shop_workspace VALUES ('other',1,'{}','2026-03-14T01:00:00.000Z')"));
 console.log('PASS: SQLite-backed owner workspace, safe origin/body, all settings validation, create/update CAS races, deletion and restart persistence.');
}finally{sql.close();await rm(dir,{recursive:true,force:true});}
