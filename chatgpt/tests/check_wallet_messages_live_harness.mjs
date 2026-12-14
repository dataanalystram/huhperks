import assert from 'node:assert/strict';
import {testMessage} from '../scripts/check-wallet-messages-live.mjs';
const now=Date.UTC(2026,11,14,2),runId='ab63826b-e9f1-4794-a38d-027b8301ed42';
const objectId='12345678.one_saved_demo',classId='12345678.form_and_fringe_demo';
const original={id:objectId,classId,state:'ACTIVE',hasUsers:true,accountId:'fictional',barcode:{value:'not-real'},loyaltyPoints:{balance:{int:2}},heroImage:{sourceUri:{uri:'https://example.test/hero.png'}},messages:[{id:'another',header:'Leave alone',body:'Original'}]};
const fixture=({fault,initial}={})=>{
 let current=structuredClone(initial??original),writes=[],reserved=new Set();
 const run=(action,o={})=>testMessage({action,runId,objectId,classId,now,reserve:async m=>{if(reserved.has(m))throw Error('already reserved');reserved.add(m);},
  request:async(method,body,sub='')=>{
   if(method==='GET')return structuredClone(current);
   writes.push([method,body,sub]);
   if(method==='POST'){
    if(fault==='timeout-before')throw Error('timeout');
    current.messages.push({...body.message,messageType:body.message.messageType==='TEXT'?'text':'textAndNotify'});
    if(fault==='timeout-after')throw Error('timeout');
    if(fault==='drift')current.loyaltyPoints.balance.int++;
   }else if(method==='PATCH')current.messages=structuredClone(body.messages);
   return structuredClone(current);
  },...o});
 return {run,writes,current:()=>current};
};
const f=fixture();
assert.equal((await f.run('inspect')).saved,true);
for(const mode of ['silent','notify']){
 assert.equal((await f.run(mode)).status,'message-verified-by-google');
 assert.equal((await f.run(mode)).status,'already-present-no-resend');
}
assert.deepEqual(f.writes.map(([verb,b,sub])=>[verb,b.message.messageType,sub]),[['POST','TEXT','/addMessage'],['POST','TEXT_AND_NOTIFY','/addMessage']]);
assert.equal(f.writes[0][1].message.displayInterval.end.date,'2026-12-14T03:00:00.000Z');
for(const mode of ['silent','notify']){
 assert.equal((await f.run('remove-'+mode)).status,'removed-verified-by-google');
 assert.equal((await f.run('remove-'+mode)).status,'already-absent');
}
assert.deepEqual(f.current(),original);
await assert.rejects(f.run('inspect',{classId:'12345678.production'}),/existing demo/);
await assert.rejects(f.run('inspect',{objectId:'12345678.different'}),/exact active/);
await assert.rejects(fixture({initial:{...original,hasUsers:false}}).run('notify'),/exact active/);
const full=fixture({initial:{...original,messages:Array.from({length:10},(_,i)=>({id:String(i)}))}});
await assert.rejects(full.run('notify'),/No message space/);
assert.equal(full.writes.length,0);
const before=fixture({fault:'timeout-before'});
await assert.rejects(before.run('notify'),/Do not retry/);
await assert.rejects(before.run('notify'),/reserved/);
assert.equal(before.writes.length,1);
const after=fixture({fault:'timeout-after'});
assert.equal((await after.run('notify')).status,'message-verified-by-google');
assert.equal(after.writes.length,1);
await assert.rejects(fixture({fault:'drift'}).run('notify'),/read-back differed/);
console.log('PASS: silent and push payloads, expiry, no-resend, cleanup, test pin and capacity, timeout reconciliation, and pass-field drift.');
