import assert from 'node:assert/strict';
import {walletTest} from '../worker/wallet-test.mjs';
const origin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
const now=Date.now(),objectId='999999.owned-test-card',classId='999999.form_and_fringe_demo';
const env={HP_WALLET_TEST_GOOGLE_JSON:JSON.stringify({type:'service_account',token_uri:'https://oauth2.googleapis.com/token',client_email:'test@wallet-demo.iam.gserviceaccount.com',private_key:'-----BEGIN PRIVATE KEY----- fake test fixture'}),HP_WALLET_TEST_OBJECT_ID:objectId,HP_WALLET_TEST_CLASS_ID:classId,HP_WALLET_TEST_UNTIL:new Date(now+7200000).toISOString()};
let pass={id:objectId,classId,accountId:'fictional',state:'ACTIVE',loyaltyPoints:{label:'Stamps',balance:{int:2}},barcode:{value:'never expose'},heroImage:{sourceUri:{uri:'https://art.invalid/demo.png'}},linksModuleData:{uris:[{id:'hp_browser_reward',uri:origin+'/reward',description:'Your card online'}]}},writes=0;
const original=structuredClone(pass),fetcher=async(url,opt)=>{
 if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'disposable'});
 assert.match(url,/walletobjects.googleapis.com/);
 if(opt.method==='PATCH'){writes++;const body=JSON.parse(opt.body);assert.deepEqual(Object.keys(body),['linksModuleData']);Object.assign(pass,body);}
 return Response.json(pass);
};
const run=(action,user='owner',extra={},e=env,sent=origin)=>walletTest(new Request(origin+'/api/wallet-test',{method:'POST',headers:{origin:sent,'content-type':'application/json',...(user?{'oai-authenticated-user-id':user}:{})},body:JSON.stringify({action,...extra})}),e,{fetcher,now,signer:async()=>async()=> 'a.b.c'});
assert.equal((await run('install_spin_demo_link','')).status,403);
assert.equal((await run('install_spin_demo_link','owner',{url:'https://else.invalid'})).status,400);
assert.equal((await run('install_spin_demo_link','owner',{},env,'https://else.invalid')).status,403);
assert.equal((await run('install_spin_demo_link','owner',{},{...env,HP_WALLET_TEST_CLASS_ID:'999999.other'})).status,403);
assert.equal(writes,0);
assert.deepEqual(await (await run('install_spin_demo_link')).json(),{status:'spin_demo_link_installed',balance:2});
assert.equal(pass.linksModuleData.uris[1].uri,origin+'/#spin-rehearsal');
assert.deepEqual(pass.linksModuleData.uris[0],original.linksModuleData.uris[0]);
assert.deepEqual(pass.barcode,original.barcode);
assert.deepEqual(pass.heroImage,original.heroImage);
assert.equal((await run('install_spin_demo_link')).status,200);assert.equal(writes,1);
assert.deepEqual(await (await run('remove_spin_demo_link')).json(),{status:'spin_demo_link_removed',balance:2});
assert.deepEqual(pass,original);
assert.equal((await run('remove_spin_demo_link')).status,200);assert.equal(writes,2);
console.log('PASS: authenticated owner demo-only Spin link, idempotent install/remove, same balance, QR, hero and original reward URL.');
