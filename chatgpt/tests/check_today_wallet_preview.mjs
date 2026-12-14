import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(new URL('../dist/desk.js',import.meta.url),'utf8');
const fn=js.slice(js.indexOf('function deskTodayCard('),js.indexOf('function deskToday(d,p)'));
let options;
const today=runInNewContext(fn+'\ndeskTodayCard',{
 deskMember:(d,id)=>d.members[id]||null,
 demoPeople:[{id:'maya',name:'Maya C.'},{id:'ari',name:'Ari K.'}],
 studioFrame:(p,o)=>{options={...o};assert.equal(p.name,'Open Shelf Books');return '<article class="studio-pass">Sample Card</article>';}
});
const program={name:'Open Shelf Books',count:7};
const d={id:'maya',members:{ari:{balance:3},maya:{balance:1}}};
const output=today(d,program);
assert.match(output,/^<a class="arcade-card-shelf" href="#dashboard\/card" aria-label="Open Your card">.*<\/a>$/);
assert.equal(options.platform,'apple');
assert.equal(options.balance,1);
assert.equal(options.memberName,'Maya C.');
assert.equal(options.memberCode,'HP-SAMPLE');
assert.equal(options.illustrativeQr,true);
assert.equal(options.interactive,false);
assert.equal(options.rewardEmbedded,true);
today({...d,id:'unknown'},program);
assert.equal(options.memberName,'Ari K.');
assert.equal(options.balance,3);
today({members:{}},program);
assert.equal(options.memberName,'Sample member');
assert.equal(options.balance,0);
today({id:'maya',members:{maya:{balance:11,redeemed:true}}},program);
assert.equal(options.balance,7);
assert.equal(options.redeemed,true);
console.log('PASS: Today opens Your card and shows selected demo progress using the read-only Wallet face and illustrative QR.');
