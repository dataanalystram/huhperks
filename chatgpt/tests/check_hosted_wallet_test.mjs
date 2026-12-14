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
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const pkcs8=Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64');
const ephemerallyGeneratedPem='-----BEGIN PRIVATE KEY-----\n'+pkcs8+'\n-----END PRIVATE KEY-----';
const realSignerEnv={...env,HP_WALLET_TEST_GOOGLE_JSON:JSON.stringify({...JSON.parse(env.HP_WALLET_TEST_GOOGLE_JSON),private_key:ephemerallyGeneratedPem})};
pass.classId=env.HP_WALLET_TEST_CLASS_ID;
const validateJwt=async jwt=>{
 const [h,b,s]=jwt.split('.');
 assert.equal(JSON.parse(Buffer.from(h,'base64url')).alg,'RS256');
 assert.equal(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pair.publicKey,Buffer.from(s,'base64url'),Buffer.from(h+'.'+b)),true);
 return JSON.parse(Buffer.from(b,'base64url'));
};
const saved=await walletTest(req({action:'open'}),realSignerEnv,{now,fetcher:async(url,opt)=>{
 if(url==='https://oauth2.googleapis.com/token'){
  const jwt=await validateJwt(new URLSearchParams(opt.body).get('assertion'));assert.equal(jwt.aud,url);
 }
 return fetcher(url,opt);
}});
assert.equal(saved.status,200);
const signedLink=(await saved.json()).url;
assert.deepEqual((await validateJwt(signedLink.split('/').at(-1))).payload,{loyaltyObjects:[{id:pass.id}]});
console.log('PASS: native WebCrypto verifies both real RSA signatures with a disposable generated key.');
const noRead=async(url,opt)=>{
 if(url.includes('walletobjects.googleapis.com'))throw new TypeError('network request failed');
 return fetcher(url,opt);
};
assert.deepEqual(await (await walletTest(req({action:'open'}),env,{now,fetcher:noRead,signer})).json(),{status:'link_signed_unverified',url:'https://pay.google.com/gp/v/save/a.b.c'});
assert.equal((await walletTest(req({action:'inspect'}),env,{now,fetcher:noRead,signer})).status,502);
assert.equal(patchCount,1);
const memberEnv={...env,HP_WALLET_TEST_CLASS_ID:'999999.form_and_fringe_demo'};
const beforeMember={...pass,classId:memberEnv.HP_WALLET_TEST_CLASS_ID,accountId:'fictional-id',textModulesData:[{id:'unchanged',header:'Keep this',body:'Existing detail'}]};
let memberObject=structuredClone(beforeMember);
let profileWrites=0;
const memberFetch=async(url,opt)=>{
 if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'disposable'});
 if(opt.method==='PATCH'){
  const body=JSON.parse(opt.body);assert.deepEqual(Object.keys(body),['accountName','textModulesData']);profileWrites++;
  memberObject={...memberObject,...body};
 }
 return Response.json(memberObject);
};
const memberRun=()=>walletTest(req({action:'name_test_ram'}),memberEnv,{now,fetcher:memberFetch,signer});
assert.deepEqual(await (await memberRun()).json(),{status:'member_named',balance:2,memberName:'Ram'});
assert.equal(memberObject.textModulesData.at(-1).id,'unchanged');
assert.deepEqual(memberObject.barcode,beforeMember.barcode);
assert.equal((await (await memberRun()).json()).status,'already_current');assert.equal(profileWrites,1);
console.log('PASS: test-member name update is pinned, preserves barcode/artwork/balance, and is idempotent.');
