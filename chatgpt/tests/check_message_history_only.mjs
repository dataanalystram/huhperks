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
assert.match(ram,/Monday note/);assert.doesNotMatch(ram,/Other note/);
const worker=(await import('../dist/server/index.js')).default;
const url='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site/api/wallet-message-test';
assert.equal((await worker.fetch(new Request(url),{})).status,404);
assert.equal((await worker.fetch(new Request(url,{method:'POST'}),{})).status,405);
console.log('PASS: bottom composer history retained; Ram sees only his entries; diagnostic UI and deployed endpoint are absent.');
