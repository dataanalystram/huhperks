import assert from 'node:assert/strict';
await import('../dist/merchant-messaging.js');
const {match,campaign,qualify}=globalThis.huhMerchantPracticeRules;
assert.deepEqual(match('all').map(x=>x.name),['Ram','Theo','Noor']);
assert.deepEqual(match('lapsed').map(x=>x.name),['Theo']);
const stamp=new Date(2026,11,13,22,15).valueOf();
const v={audience:'all',title:'A warm welcome',text:'Thanks for visiting',delivery:'now',when:'',offerUntil:'',quietFrom:'21:00',quietTo:'08:00',weekly:'1'};
const q=campaign(v,stamp).event;
assert.equal(q.eligibleAt,new Date(2026,11,14,8).valueOf()); assert.equal(q.quiet,true);
assert.equal(q.status,'Simulated');assert.equal(q.count,3);
assert.match(campaign(v,stamp,[q]).error,/weekly limit/);
assert.match(campaign({...v,offerUntil:'2026-12-13'},stamp).error,/offer ends/);
assert.match(campaign({...v,offerUntil:'last year'},stamp).error,/expiry/);
assert.match(campaign({...v,delivery:'later',when:'2026-12-13T10:00'},stamp).error,/future/);
assert.equal(campaign({...v,title:' '.repeat(5)},stamp).event.title,'Shop update');
assert.match(campaign({...v,text:'  '},stamp).error,/Write a message/);
assert.match(campaign({...v,offerUntil:'2026-02-30'},stamp).error,/valid offer expiry/);
const nearMidnight=new Date(2026,11,13,23,59,59,500).valueOf();
const endsToday=campaign({...v,quietFrom:'00:00',quietTo:'00:00',offerUntil:'2026-12-13'},nearMidnight).event;
assert.equal(endsToday.expiresAt,new Date(2026,11,14,0).valueOf());
assert.equal(campaign({...v,audience:'regulars',quietFrom:'09:00',quietTo:'16:00'},new Date(2026,11,13,13,15).valueOf()).event.eligibleAt,new Date(2026,11,13,16).valueOf());
const referral={code:'practice-first',joined:true,awarded:false},paid={id:'sale1',paid:true,priorPaid:0,payer:'sample-friend'};
assert.match(qualify({...referral,joined:false},paid,true,1,5).error,/join/);
assert.match(qualify(referral,paid,false,1,5).error,/Turn on/);
assert.match(qualify(referral,{...paid,paid:false},true,1,5).error,/first paid/);
assert.match(qualify(referral,{...paid,priorPaid:1},true,1,5).error,/first paid/);
assert.match(qualify(referral,{...paid,payer:'sample-inviter'},true,1,5).error,/first paid/);
assert.match(qualify(referral,paid,true,1,3,3).error,/cap/);
const receipt=qualify(referral,paid,true,1,5);
assert.deepEqual(receipt.bonuses,{friend:1,inviter:1});
assert.match(qualify(receipt.state,paid,true,1,5).error,/already/);
assert.match(qualify(receipt.state,{...paid,id:'sale2'},true,1,5).error,/already/);
assert.equal(referral.awarded,false);
console.log('PASS: opted-in audience, quiet hours, weekly limit, schedule and offer validation; referral first purchase, cap, duplicate block and one stamp apiece.');
const accepted=globalThis.huhMerchantPracticeRules.referralAccepted;
assert.equal(accepted({claimed:2,joined:true,awarded:true}),2);
assert.equal(accepted({claimed:2,joined:true,awarded:false}),3);
assert.equal(accepted({claimed:2,accepted:4,joined:false}),4);
const {walletHistory,walletPromotion,walletHistoryState,underWalletLimit}=globalThis.huhMerchantPracticeRules;
const at=Date.UTC(2026,11,13,12),D=864e5;
const rows=walletHistory({queue:[
 {id:'replacement',title:'New',people:['Ram'],eligibleAt:at+D,stamp:at,expiresAt:at+2*D},
 {id:'older',title:'Old',people:['Ram'],eligibleAt:at,stamp:at,expiresAt:at+7*D}
]});
assert.equal(walletPromotion(rows,'Ram',at-1),null);
assert.equal(walletPromotion(rows,'Ram',at).id,'older');
assert.equal(walletPromotion(rows,'Ram',at+D).id,'replacement');
assert.equal(walletPromotion(rows,'Ram',at+D,true),null);
assert.equal(walletPromotion(rows,'Ram',at+2*D),null,'older promotion must not revive');
const removed=rows.map(x=>x.id==='replacement'?{...x,withdrawnAt:at+1.5*D}:x);
assert.equal(walletPromotion(removed,'Ram',at+1.5*D),null);
assert.equal(walletHistoryState(removed[0],removed,at+1.5*D),'Withdrawn');
assert.equal(walletHistoryState(rows[0],rows,at+D,{Ram:true}),'Hidden by preference');
assert.equal(walletHistoryState(rows[1],rows,at+D),'Replaced');
assert.equal(walletHistoryState(rows[0],rows,at),'Scheduled');
assert.equal(walletPromotion(rows,'Theo',at+D),null);
assert.equal(underWalletLimit('Ram',at-2*D,rows.slice(0,1),1),false,'later scheduled send reserves its slot');
assert.equal(underWalletLimit('Ram',at-6*D,rows.slice(0,1),1),true,'exact 7-day separation is allowed');
assert.equal(walletHistory({queue:[{stamp:at,eligibleAt:at} ]})[0].expiresAt,at+7*D);
console.log('PASS: rolling cap with future reservations, expiry and no revival, withdrawal, preferences and legacy history.');
assert.equal(campaign({...v,offerUntil:'2026-12-20',offerKind:'percent',offerValue:'20',offerItem:'pastries'},stamp).event.offer,'20% off pastries');
assert.equal(campaign({...v,offerUntil:'2026-12-20',offerKind:'amount',offerValue:'5,50'},stamp).event.offer,'€5.50 off');
assert.equal(campaign({...v,offerUntil:'2026-12-20',offerKind:'free',offerItem:'a pastry'},stamp).event.offer,'Free: a pastry');
assert.equal(campaign({...v,offerUntil:'2026-12-20',offerKind:'bonus',offerValue:'2'},stamp).event.offer,'2 bonus stamps');
assert.match(campaign({...v,offerUntil:'2026-12-20',offerKind:'free',offerItem:''},stamp).error,/free/);
assert.match(campaign({...v,offerUntil:'2026-12-20',offerKind:'percent',offerValue:'101'},stamp).error,/100%/);
assert.match(campaign({...v,offerUntil:'2026-12-20',offerKind:'amount',offerValue:'0'},stamp).error,/greater/);
assert.match(campaign({...v,offerUntil:'2026-12-20',offerKind:'bonus',offerValue:'4'},stamp).error,/1 to 3/);
assert.equal(campaign({...v,audience:'ready'},stamp).event.count,1);
console.log('PASS: all four sample offer types persist with validated terms; extra audience stays opt-in.');

const DURATION=86400000, base=Date.UTC(2026,11,14,12), daytime={...v,quietFrom:'00:00',quietTo:'00:00'};
const expires=x=>campaign({...daytime,...x},base).event;
assert.equal(expires({}).expiresAt,base+7*DURATION);
assert.equal(expires({defaultKeepDays:'3'}).expiresAt,base+3*DURATION);
assert.equal(expires({defaultKeepDays:'3',keepDays:'1'}).expiresAt,base+DURATION);
assert.match(campaign({...daytime,keepDays:'0'},base).error,/valid time/);
assert.match(campaign({...daytime,offerKind:'free',offerItem:'a pastry'},base).error,/last day/);
const offer=expires({offerKind:'free',offerItem:'a pastry',offerUntil:'2026-12-14'});
assert.equal(offer.expiresAt,new Date(2026,11,15).getTime());
const future=expires({delivery:'later',when:new Date(base+6*DURATION).toISOString(),keepDays:'3'});
assert.equal(future.expiresAt,future.eligibleAt+3*DURATION);
const saved={...future,id:'offer-1'};
assert.equal(walletHistoryState(saved,[saved],saved.expiresAt),'Expired');
const canceled={...saved,withdrawnAt:base};
assert.equal(walletHistoryState(canceled,[canceled],base),'Withdrawn');
assert.equal(walletPromotion([canceled],'Ram',saved.eligibleAt),null);
console.log('PASS: default and per-message expiry, required offer last day, effective delivery-based timing, exact expiration and early cancellation.');

const activeBirthday={id:'birthday-preview',title:'Happy birthday!',text:'Happy birthday from your favourite shop!',offer:'1 bonus stamp',people:['Ram'],stamp:base,eligibleAt:base,expiresAt:base+DURATION};
globalThis.localStorage={getItem:k=>k==='hp:merchant-messages:v1'?JSON.stringify({queue:[activeBirthday]}):null};
try {
 const render=globalThis.huhWalletUpdates;
 const sample={reward:'Free croissant'};
 assert.match(render(sample,{now:base}),/Happy birthday!/);
 assert.equal(render(sample,{now:base,showPromotion:false}),'');
 const reward=render(sample,{now:base,showPromotion:false,ready:true});
 assert.match(reward,/Free croissant/);
 assert.doesNotMatch(reward,/SHOP UPDATE|Happy birthday!|bonus stamp/);
} finally {
 delete globalThis.localStorage;
}
console.log('PASS: an active birthday promotion stays out of design previews without hiding earned rewards or changing other views.');

const shop={name:'Open Shelf Books'};
globalThis.localStorage={getItem:()=>null};
try {
 for(const [audience,selection] of [['all',''],['regulars','Regulars'],['new','New members'],['ready','Reward waiting']]){
  localStorage.getItem=k=>k==='hp:merchant-messages:v1'?JSON.stringify({draft:{audience,text:'My draft'}}):null;
  const html=globalThis.huhMerchantMessages({},shop);
  assert.match(html,/data-hp-more aria-expanded="false" aria-controls="hp-more-audiences"/);
  assert.match(html,/id="hp-more-audiences" role="group" aria-label="More audiences" hidden/);
  assert.ok(html.includes('name="audience" value="'+audience+'"'));
  assert.ok(html.includes(selection?'data-hp-more-selection > · '+selection+'</span>':'data-hp-more-selection hidden></span>'));
 }
} finally { delete globalThis.localStorage; }
console.log('PASS: More starts collapsed without hiding the saved audience choice or changing recipients.');
