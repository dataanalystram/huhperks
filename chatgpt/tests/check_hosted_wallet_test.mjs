import assert from 'node:assert/strict';
import {walletTest} from '../worker/wallet-test.mjs';
const site='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site',path='/api/wallet-test', now=Date.now();
const env={
 HP_WALLET_TEST_GOOGLE_JSON:JSON.stringify({type:'service_account',token_uri:'https://oauth2.googleapis.com/token',client_email:'test@wallet-demo.iam.gserviceaccount.com',private_key:'-----BEGIN PRIVATE KEY----- fake test fixture'}),
 HP_WALLET_TEST_OBJECT_ID:'999999.test-pass',HP_WALLET_TEST_CLASS_ID:'999999.test-class',
 HP_WALLET_TEST_UNTIL:new Date(now+7200000).toISOString(),
 HP_WALLET_TEST_ART_BASE:'https://example-art.chatgpt.site/coffee/'
};
const png=new Uint8Array(33);png.set([137,80,78,71]);const dv=new DataView(png.buffer);dv.setUint32(16,1032);dv.setUint32(20,352);
const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',png)),b=>b.toString(16).padStart(2,'0')).join('');
const art=env.HP_WALLET_TEST_ART_BASE+'huhperks-'+sha256.slice(0,24)+'.png';
const pass={state:'active',id:env.HP_WALLET_TEST_OBJECT_ID,classId:env.HP_WALLET_TEST_CLASS_ID,loyaltyPoints:{balance:{int:2}},barcode:{value:'never expose this'},heroImage:{sourceUri:{uri:'https://old.invalid/hero.png'}}};
const calls=[],claims=[];
const signer=async()=>async payload=>{claims.push(payload);return 'a.b.c';};
let pngGood=true,patchCount=0;
const fetcher=async (url,opt={})=>{
 calls.push([url,opt.method]);
 if(url===art)return pngGood?new Response(png,{headers:{'content-type':'image/png'}}):new Response('not public',{status:401});
 if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'not-a-real-token'});
 assert.equal(url,'https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/'+env.HP_WALLET_TEST_OBJECT_ID);
 if(opt.method==='PATCH'){patchCount++;const p=JSON.parse(opt.body);assert.deepEqual(Object.keys(p),['heroImage']);Object.assign(pass,p);}
 return Response.json(pass);
};
const req=(data,origin=site)=>new Request(site+path,data?{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)}:{});
const run=(d,e=env,o=site)=>walletTest(req(d,o),e,{fetcher,now,signer});
assert.deepEqual(await (await run()).json(),{status:'configured',artwork:true});
assert.equal((await (await run(null,{...env,HP_WALLET_TEST_UNTIL:new Date(now-1).toISOString()})).json()).status,'not_configured');
assert.equal((await run({action:'inspect'},env,'https://else.invalid')).status,403);
assert.equal(calls.length,0);
assert.deepEqual(await (await run({action:'inspect'})).json(),{status:'verified',balance:2,artwork:true});
const open=await (await run({action:'open'})).json();assert.equal(open.url,'https://pay.google.com/gp/v/save/a.b.c');
assert.deepEqual(claims.at(-1).payload,{loyaltyObjects:[{id:pass.id}]});
assert.equal(JSON.stringify(open).includes(pass.barcode.value),false);
assert.equal((await run({action:'open',objectId:'999999.other'})).status,400);
assert.equal((await run({action:'publish',balance:3,sha256})).status,409);
pngGood=false;assert.equal((await run({action:'publish',balance:2,sha256})).status,409);pngGood=true;
assert.equal(patchCount,0);
assert.deepEqual(await (await run({action:'publish',balance:2,sha256})).json(),{status:'published',balance:2});
assert.equal((await (await run({action:'publish',balance:2,sha256})).json()).status,'already_current');
assert.equal(patchCount,1);
pass.classId='999999.wrong-class';assert.equal((await run({action:'open'})).status,409);assert.equal(patchCount,1);
console.log('PASS: hosted test config/expiry, no cross-site actions, pinned Wallet object, signed-open claims, artwork digest, unchanged balance and QR, no repeated patch.');
