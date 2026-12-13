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
const encoder=await request('/gifenc-vendor.js?v=1.0.3');
assert.equal(encoder.status,200);
assert.match(encoder.headers.get('content-type'),/^text\/javascript/);
assert.match(await encoder.text(),/GIFEncoder/);
assert.equal((await request('/licenses/gifenc.txt')).status,200);
const stockGifs=(await import('node:fs/promises')).readdir(new URL('../dist/assets/brand-motion/',import.meta.url));
const gifNames=(await stockGifs).filter(path=>path.endsWith('.gif'));
assert.equal(gifNames.length,22,'Every stock artwork choice has a GIF');
for(const name of gifNames){
 const response=await request('/assets/brand-motion/'+name+'?play=1');
 assert.equal(response.status,200,name);
 assert.equal(response.headers.get('content-type'),'image/gif',name);
 assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0,6).toString(),'GIF89a',name);
}
console.log('PASS: all '+gifNames.length+' stock GIFs are served by the Worker with their original MIME type.');
