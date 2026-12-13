import assert from 'node:assert/strict';
import site from '../dist/server/index.js';
const origin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
const request=(href)=>site.fetch(new Request(new URL(href,origin)),{});
const index=await request('/');assert.equal(index.status,200);
const html=await index.text();
const urls=[...html.matchAll(/\b(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)].map(m=>m[1]);
assert(urls.some(x=>x.startsWith('spin-customer.js?')));
assert(urls.some(x=>x.startsWith('spin-customer.css?')));
for(const url of urls){
 const r=await request(url);
 assert.equal(r.status,200,'Expected the Worker to serve '+url);
 assert.match(r.headers.get('content-type'),/^(?:text\/javascript|text\/css)/);
 assert((await r.text()).length>0,url+' is empty');
}
const js=await request(urls.find(x=>x.startsWith('spin-customer.js?')));
assert.match(await js.text(),/function renderSpinCustomer\(/);
console.log('PASS: all '+urls.length+' hosted scripts and styles, including the Spin route assets, are in the worker bundle.');
