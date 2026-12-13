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
 const defaults=R.defaults('wheel');
 assert.equal(R.validate('wheel',defaults).config.prizes.map(x=>x.percent).join(','),'57,29,14');
 assert.ok(R.validate('wheel',{...defaults,prizes:[defaults.prizes[0],defaults.prizes[0]]}).error);
 assert.ok(R.validate('wheel',{...defaults,prizes:[defaults.prizes[0]]}).error);
 assert.ok(R.validate('wheel',{...defaults,prizes:Array.from({length:7},(_,i)=>({name:'Prize '+i,frequency:'often'}))}).error);
 const two=R.validate('wheel',{...defaults,prizes:[{name:'One',frequency:'rarely'},{name:'Two',frequency:'very'}]}).config;
 assert.equal(two.prizes.map(x=>x.percent).join(','),'20,80');
 assert.equal(R.apply('wheel',{...R.empty(),visits:two.target},'reveal',two,{quantile:.18}).state.last,'One');
 assert.equal(R.apply('wheel',{...R.empty(),visits:two.target},'reveal',two,{quantile:.20}).state.last,'Two');
 assert.ok(R.validate('wheel',{...defaults,target:'3'}).error);
 assert.ok(R.validate('wheel',{...defaults,target:'13'}).error);
 const w=start('wheel',{target:'4'});
 w.apply('reveal',{},false);for(let i=0;i<4;i++)w.apply('stamp');w.apply('stamp',{},false);
 assert.equal(w.apply('reveal').last,defaults.prizes[0].name);w.apply('reveal',{},false);
 for(let i=0;i<4;i++)w.apply('stamp');assert.equal(w.apply('reveal').last,defaults.prizes[1].name);
}
{
 const prior={rate:'10',minimum:'1',threshold:'200',reward:'Free coffee'};
 const migrated=R.validate('points',prior);assert.equal(migrated.config.earnMode,'spend');assert.equal(migrated.config.tiers.length,1);
 const first={...prior,earnMode:'visit',visitRate:'15',threshold:'10',tierCount:'3',tier2Cost:'20',tier2Name:'Free bagel',tier3Cost:'30',tier3Name:'Free lunch'};
 const cfg=R.validate('points',first).config;assert.equal(cfg.tiers.length,3);
 assert.match(R.validate('points',{...first,tier3Cost:'8'}).error,/cost more/);
 assert.match(R.validate('points',{...first,tier3Name:'free bagel'}).error,/different/);
 const source=R.apply('points',R.empty(),'earn',cfg).state;
 assert.equal(source.points,15);
 assert.equal(R.apply('points',source,'redeem',cfg,{tier:'3'}).ok,false);
 assert.equal(R.apply('points',source,'redeem',cfg,{tier:'1'}).ok,false);
 const earned=R.apply('points',source,'earn',cfg).state;
 const redeemed=R.apply('points',earned,'redeem',cfg,{tier:'1'});
 assert.equal(redeemed.state.points,10);assert.match(redeemed.message,/Free bagel/);
 const top={topup:'20',sale:'8',bonus:'10',bonusCap:'5'};
 assert.equal(R.validate('prepaid',top).config.presets.join(','),'2500,5000,7500,10000');
 assert.match(R.validate('prepaid',{...top,preset2:'5'}).error,/increase/);
 assert.match(R.validate('prepaid',{...top,preset4:'x'}).error,/amount 4/);
 const cfgPre=R.validate('prepaid',{...top,preset4:'120'}).config;
 const load=R.apply('prepaid',R.empty(),'topup',cfgPre,{amount:'120'});
 assert.equal(load.state.paid,12000);assert.equal(load.state.bonus,500);
}
console.log('PASS: all seven programme rule sets, successful and blocked actions, money and threshold boundaries');
const welcomeSpinConfig=R.validate('wheel',{...R.defaults('wheel'),joiningStamp:'on',tagline:'Choose your next treat'}).config;
assert.equal(R.start('wheel',welcomeSpinConfig).visits,1);
assert.equal(welcomeSpinConfig.tagline,'Choose your next treat');
const nextSpin=R.apply('wheel',{...R.start('wheel',welcomeSpinConfig),visits:welcomeSpinConfig.target},'reveal',welcomeSpinConfig);
assert.equal(nextSpin.state.visits,0,'The joining stamp applies once, not every spin');
{
 const c=start('challenge',{length:'7',delay:'60',weeklyRest:'1',totalRest:'1',closed1:'closed',layout:'calendar'});
 c.apply('claim',{},false);
 c.apply('scan');assert.match(c.view()[1],/60 min/);assert.equal(c.view()[0],'0 / 7');
 c.apply('scan',{},false);c.apply('settle');c.apply('settle',{},false);assert.equal(c.view()[0],'1 / 7');
 c.apply('time',{days:'1'});c.apply('scan',{},false);assert.equal(c.view()[1],'Shop closed');
 c.apply('time',{days:'1'});c.apply('time',{days:'1'});c.apply('time',{days:'1'});assert.equal(c.view()[1],'Streak ended');
 c.apply('scan');c.apply('settle');assert.equal(c.view()[0],'1 / 7');
}
{
 const c=start('challenge',{length:'7',delay:'0',weeklyRest:'0',totalRest:'0'});
 for(let i=0;i<7;i++){c.apply('scan');if(i<6)c.apply('time',{days:'1'});}
 assert.equal(c.view()[1],'Reward ready');c.apply('claim');c.apply('claim',{},false);assert.equal(c.view()[1],'Redeemed');
 assert.ok(R.validate('challenge',{...R.defaults('challenge'),length:'7',totalRest:'7'}).error);
 console.log('Challenge: delayed/duplicate check-in, closure, rest allowance, restart and one-time reward verified.');
}
