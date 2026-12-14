import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(new URL('../dist/merchant-operations.js',import.meta.url),'utf8').split("document.addEventListener('input'")[0];
const deskDay=(d)=>new Date(d).toISOString().slice(0,10);
const profilePurchase=e=>e.type==='stamp'&&!e.void&&Number.isInteger(e.cents)&&e.cents>=0&&['EUR','GBP','USD'].includes(e.currency);
const profileSpent=x=>x.filter(profilePurchase).reduce((a,e)=>{a[e.currency]=(a[e.currency]||0)+e.cents;return a;},{});
const report=runInNewContext(js+'\nhpOpsReport',{deskDay,profilePurchase,profileSpent});
const ev=(id,day,extra={})=>({id,time:day+'T12:00:00Z',type:'stamp',...extra});
const rows=[
 ev('a','2026-10-30'),ev('a','2026-11-29',{cents:1000,currency:'EUR'}),ev('a','2026-12-01',{cents:200,currency:'GBP'}),
 ev('a','2026-12-02'),ev('a','2026-12-03',{type:'redeem'}),ev('a','2026-12-04',{type:'redeem',void:true}),
 ev('b','2026-11-06'),ev('b','2026-12-07'),ev('b','2026-12-08',{cents:250,currency:'EUR'}),
 ev('c','2026-12-02',{cents:345,currency:'EUR'}),ev('c','2026-12-03',{void:true,cents:555,currency:'EUR'}),
 ev('c','2026-12-04',{type:'void'}),ev('d','2026-12-05',{cents:0,currency:'USD'}),ev('future','2027-01-01'),ev('join','2026-12-06',{type:'join'})
].reverse();
const r=report({events:rows},30,'2026-12-10');
assert.equal(r.start,'2026-11-11');assert.equal(r.prev,'2026-10-12');
assert.equal(r.eligible,2);assert.equal(r.repeated,1,'return at exactly 30 days counts, 31 does not');assert.equal(r.rewards,1);
assert.equal(r.regulars,1);assert.equal(r.active,4);assert.equal(r.returning,2);assert.equal(r.newPeople,2);assert.equal(r.voided,1);
assert.equal(r.joins,1);assert.equal(r.visits,7);assert.equal(r.previousVisits,2);assert.equal(r.amountCount,5);
assert.equal(JSON.stringify(r.spent),JSON.stringify({EUR:1595,GBP:200,USD:0}));
assert.equal(r.buckets.reduce((sum,x)=>sum+x.visits,0),r.visits);assert.equal(r.buckets.reduce((sum,x)=>sum+x.previous,0),r.previousVisits);
const e=report({events:[]},7,'2026-12-10');assert.equal(e.buckets.length,7);assert.equal(e.eligible,0);assert.equal(e.visits,0);
console.log('PASS: retention cohort maturity/boundaries, period reconciliation, first/previous visits, voids, future exclusion and separate currency totals.');
const edge=[
 ev('joined','2026-11-24',{type:'join'}),ev('joined','2026-11-25',{serial:1,cycle:1,quantity:3,balanceAfter:3,goal:6,cents:1000,currency:'EUR'}),
 ev('joined','2026-11-25',{serial:1,cycle:1,quantity:3,balanceAfter:3,goal:6,cents:1000,currency:'EUR'}),
 ev('joined','2026-11-25',{serial:2,cycle:1,quantity:3,balanceAfter:6,goal:6}),
 ev('joined','2026-11-26',{serial:3,void:true,cents:500,currency:'EUR'}),ev('joined','2026-11-26',{serial:3,cents:500,currency:'EUR'}),
 ev('joined','2026-11-26',{serial:3,type:'void'}),
 ev('redeemed','2026-11-21',{serial:4,cycle:1,balanceAfter:6,goal:6}),ev('redeemed','2026-11-22',{type:'redeem',cycle:1}),
 ev('redeemed','2026-11-22',{type:'redeem',cycle:1}),
 ev('same','2026-11-08',{serial:5}),ev('same','2026-11-08',{serial:6}),
 ev('partial','2026-11-10',{serial:7}),ev('late','2026-10-25',{serial:8}),ev('late','2026-12-01',{serial:9}),
];
const data={events:edge,members:{joined:{balance:6,cycle:1,redeemed:false},redeemed:{balance:6,cycle:1,redeemed:true},legacy:{balance:6,cycle:1,redeemed:false}}};
const e30=report(data,30,'2026-12-10',30,6);
assert.equal(e30.visits,4);
assert.equal(e30.amountCount,1);
assert.equal(e30.spent.EUR,1000);
assert.equal(e30.earned,2);assert.equal(e30.rewards,1);
assert.equal(e30.waiting.length,2);assert.equal(e30.waiting[0].age,15);assert.equal(e30.waiting[1].age,null);
assert.equal(e30.oldWaiting.length,1);
assert.equal(e30.cohortRows[0].joined,1);assert.equal(e30.cohortRows[0].first,1);assert.equal(e30.cohortRows[0].second,0);
assert.equal(e30.eligible,2);assert.equal(e30.repeated,0);
assert(!e30.mature.find(x=>x.id==='partial'));
const e60=report(data,90,'2026-12-31',60,6);
assert(e60.mature.find(x=>x.id==='late')?.returned);
console.log('PASS: checkout replay and voids, same-day exclusions, partial-day maturity, 60-day returns, sign-up funnel and reward-cycle reconciliation.');
assert.equal(e30.stamps,8,'three stamps are counted per confirmed multi-stamp checkout rather than one visit');
