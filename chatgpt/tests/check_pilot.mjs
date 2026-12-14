/* node scripts/build-worker.mjs && node tests/check_pilot.mjs
   Install miniflare separately; MINIFLARE_MODULE can point to its entry file. */
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const {Miniflare,convertV4MiniflareOptions=(x)=>x}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const dir=await mkdtemp(join(tmpdir(),'hp-d1-'));
const base='https://huhperks.test',url=base+'/api/pilot-checkout';
const start=()=>new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:resolve('dist/server/index.js'),d1Databases:{DB:'hp-test'},d1Persist:dir,resourcePersistencePath:dir,compatibilityDate:'2026-01-10'}));
let mf=start();
const identity='staff-practice-owner';
async function req(who=identity,body=null,origin=base){
 const headers={};
 if(who)headers['oai-authenticated-user-id']=who;
 if(body){headers.origin=origin;headers['content-type']='application/json';}
 const response=await mf.dispatchFetch(url,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 return {status:response.status,...await response.json()};
}
const op=(action,view)=>({action,revision:view.revision,checkoutId:view.checkoutId});
const ok=async(action,view)=>{
 const result=await req(identity,op(action,view));assert.equal(result.status,200,JSON.stringify(result));return result.view;
};
try{
 const db=await mf.getD1Database('DB');
 await db.prepare(await readFile('drizzle/0000_pilot_checkout.sql','utf8')).run();
 assert.equal((await req(null)).status,401);
 let {view}=await req();
 const fresh=view, other='different-owner';
 assert.equal(view.balance,0);
 assert.equal((await req(identity,op('join',view),'https://other.test')).status,403);
 assert.equal((await req(identity,{...op('join',view),padding:'x'.repeat(800)})).status,413);
 view=await ok('join',view); assert.equal(view.balance,0);
 assert.equal((await req(identity,op('join',fresh))).status,409);
 view=await ok('open',view); assert.equal(view.balance,0);
 assert.equal((await req(identity,{...op('stamp',view),checkoutId:null})).status,409);
 view=await ok('cancel',view); assert.equal(view.balance,0);
 assert.equal((await req(identity,op('stamp',view))).status,409);
 for(let i=1;i<=view.goal;i++){
   view=await ok('open',view);
   const writes=await Promise.all([req(identity,op('stamp',view)),req(identity,op('stamp',view))]);
   assert.deepEqual(writes.map(x=>x.status).sort(),[200,409]);
   view=(await req()).view;
   assert.equal(view.balance,i);
   assert.equal(view.events.filter(e=>e.action==='stamp').length,i);
   assert.equal((await req(identity,op('stamp',view))).status,409);
 }
 const redemptions=await Promise.all([req(identity,op('redeem',view)),req(identity,op('redeem',view))]);
 assert.deepEqual(redemptions.map(x=>x.status).sort(),[200,409]);
 assert.equal((await req()).view.events.filter(e=>e.action==='redeem').length,1);
 assert.equal((await req(other)).view.balance,0);
 assert.equal((await req(other)).view.events.length,0);
 await mf.dispose();mf=start();
 const postRestart=await req(); assert.equal(postRestart.status,200,JSON.stringify(postRestart)); const persisted=postRestart.view;
 assert.equal(persisted.balance,6);
 assert.equal(persisted.phase,'redeemed');
 view=await ok('restart',persisted);assert.equal(view.balance,0);
 for(const path of ['/','/desk.js','/assets/templates.webp','/assets/join-preview-qr.svg']){
   assert.equal((await mf.dispatchFetch(base+path)).status,200,path);
 }
 assert.equal((await mf.dispatchFetch(base+'/worker/pilot.mjs')).status,404);
 console.log('Worker/D1: sign-in, identity isolation, same-origin writes, no stamp on join or cancel, six concurrent double-submits, single redemption, restart persistence and static assets pass.');
}
finally{await mf.dispose();await rm(dir,{recursive:true,force:true});}
