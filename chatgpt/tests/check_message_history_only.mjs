import assert from 'node:assert/strict';
globalThis.localStorage={getItem(key){
 if(key==='hp:merchant-messages:v1')return JSON.stringify({queue:[
  {id:'ordinary',title:'Monday note',text:'Fictional note',people:['Ram'],count:1,stamp:Date.now(),eligibleAt:Date.now(),expiresAt:Date.now()+3600000},
  {id:'other',title:'Other note',text:'Theo only',people:['Theo'],count:1,stamp:Date.now(),eligibleAt:Date.now(),expiresAt:Date.now()+3600000}
 ]});
 return null;
}};
await import('../dist/merchant-messaging.js');
const messages=globalThis.huhMerchantMessages({},{name:'Demo'}),ram=globalThis.huhProfileMessageHistory('Ram');
for(const view of [messages,ram])assert.doesNotMatch(view,/Two-minute test|Add to Google Wallet|Request Android alert|data-wallet-test-panel/);
assert.match(messages,/<h2>Message history<\/h2>/);assert.match(messages,/Monday note/);assert.match(messages,/Other note/);
assert.match(ram,/<h2 id="hp-member-message-title">Messages<\/h2>/);assert.match(ram,/View history/);assert.doesNotMatch(ram,/<header class="hp-member-message-head"/);assert.match(ram,/Monday note/);assert.doesNotMatch(ram,/Other note/);
const worker=(await import('../dist/server/index.js')).default;
const url='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site/api/wallet-message-test';
assert.equal((await worker.fetch(new Request(url),{})).status,404);
assert.equal((await worker.fetch(new Request(url,{method:'POST'}),{})).status,405);
console.log('PASS: bottom composer history retained; Ram sees only his entries; diagnostic UI and deployed endpoint are absent.');
const {profileMessagePage,profileMessageState}=globalThis.huhMerchantPracticeRules;
const now=Date.now();
const fixture=Array.from({length:13},(_,i)=>({id:'m'+i,title:'Fixture '+i,text:'Example',people:['Ram'],count:1,stamp:now+i,eligibleAt:now+i,expiresAt:now+3600000}));
const thirteen=[{...fixture[12],id:'not-ram',people:['Theo']},...fixture];
const first=profileMessagePage(thirteen,'Ram',1),second=profileMessagePage(thirteen,'Ram',2),last=profileMessagePage(thirteen,'Ram',99);
assert.deepEqual([first.first,first.last,first.total,first.entries[0].id],[1,5,13,'m12']);
assert.deepEqual([second.first,second.last,second.entries[0].id],[6,10,'m7']);
assert.deepEqual([last.page,last.first,last.last,last.entries.length],[3,11,13,3]);
assert.equal(new Set([...first.entries,...second.entries,...last.entries].map(x=>x.id)).size,13);
assert.equal(profileMessagePage([],'Ram',99).first,0);
const multi={...fixture[0],people:['Ram','Theo']};
assert.equal(profileMessageState(multi,[multi],now+1,{Ram:true},'Ram'),'Hidden by preference');
assert.equal(profileMessageState(multi,[multi],now+1,{Ram:true},'Theo'),'Current');
globalThis.localStorage={getItem(key){return key==='hp:merchant-messages:v1'?JSON.stringify({queue:thirteen}):null;}};
const middle=globalThis.huhProfileMessageHistory('Ram',2),end=globalThis.huhProfileMessageHistory('Ram',3);
assert.match(middle,/Showing 6–10 of 13/);
assert.match(middle,/>‹ Newer</);assert.match(middle,/>Older ›</);
assert.doesNotMatch(middle,/Fixture 12|not-ram|data-wallet-test-panel/);
assert.match(end,/Showing 11–13 of 13/);
assert.match(end,/data-hp-page-dir="older" disabled/);
console.log('PASS: stable five-message pages, no omitted records, correct range and boundary controls, and per-customer status.');
