import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const R=runInNewContext(readFileSync(new URL('../dist/program-rules.js',import.meta.url),'utf8')+'\nProgramRules');
function start(kind,patch={}){
 const x=R.validate(kind,{...R.defaults(kind),...patch});assert.ok(x.config,x.error);
 let state=R.empty();
 return {apply(action,args={},success=true){const x2=R.apply(kind,state,action,x.config,args);assert.equal(x2.ok,success,x2.message);if(!success)assert.equal(x2.state,state);state=x2.state;return state;},view(){return R.view(kind,state,x.config);}};
}
assert.equal(R.cents('0.01'),1);assert.equal(R.cents('2.34'),234);assert.equal(R.cents('-1'),null);assert.equal(R.cents('1.001'),null);assert.equal(R.cents('1e3'),null);
{
 const p=start('prepaid',{bonus:'75',bonusCap:'2.25',topup:'20'});
 p.apply('topup',{amount:'19.99'},false);
 const a=p.apply('topup',{amount:'20'});assert.equal(a.paid,2000);assert.equal(a.bonus,225);
 p.apply('spend',{amount:'22.26'},false);const b=p.apply('spend',{amount:'3'});assert.equal(b.paid,1925);assert.equal(b.bonus,0);
}
{
 const m=start('membership',{visits:'2',roll:'one'});
 m.apply('visit',{},false);m.apply('activate');m.apply('activate',{},false);
 assert.equal(m.apply('renew').carry,2);m.apply('visit');assert.equal(m.apply('renew').carry,2);
 for(let i=0;i<4;i++)m.apply('visit');m.apply('visit',{},false);
}
{
 const p=start('pack',{days:'2',visits:'1'});
 p.apply('buy');p.apply('time',{days:'1'});p.apply('visit');p.apply('visit',{},false);
 p.apply('buy');p.apply('time',{days:'2'});p.apply('visit',{},false);assert.equal(p.view()[0],'Expired');
}
{
 const c=start('coupon',{discountType:'fixed',fixed:'10',minimum:'0',days:'1'});
 c.apply('redeem',{amount:'4'},false);c.apply('issue');c.apply('issue',{},false);
 c.apply('redeem',{amount:'4'});c.apply('redeem',{amount:'4'},false);
 const x=start('coupon',{days:'1'});x.apply('issue');x.apply('time',{days:'1'});x.apply('redeem',{amount:'20'},false);
}
{
 const p=start('points',{rate:'3',threshold:'3'});
 p.apply('earn',{amount:'0.99'},false);assert.equal(p.apply('earn',{amount:'1.99'}).points,5);assert.equal(p.apply('redeem').points,2);p.apply('redeem',{},false);
}
{
 assert.ok(R.validate('levels',{...R.defaults('levels'),second:'8',third:'8'}).error);
 const l=start('levels',{second:'1',third:'3'});
 l.apply('visit');assert.equal(l.view()[0],'Regular');l.apply('visit');l.apply('visit');assert.equal(l.view()[0],'VIP');
}
{
 const defaults=R.defaults('wheel');assert.ok(R.validate('wheel',{...defaults,second:defaults.first}).error);
 assert.ok(R.validate('wheel',{...defaults,target:'3'}).error);
 assert.ok(R.validate('wheel',{...defaults,target:'13'}).error);
 const w=start('wheel',{target:'4'});
 w.apply('reveal',{},false);for(let i=0;i<4;i++)w.apply('stamp');w.apply('stamp',{},false);
 assert.equal(w.apply('reveal').last,defaults.first);w.apply('reveal',{},false);
 for(let i=0;i<4;i++)w.apply('stamp');assert.equal(w.apply('reveal').last,defaults.second);
}
console.log('PASS: all seven programme rule sets, successful and blocked actions, money and threshold boundaries');
