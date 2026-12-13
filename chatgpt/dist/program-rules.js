/* Private simulation rules, deliberately independent of the Wallet and checkout APIs. */
const ProgramRules=(()=>{
 const fields=(...f)=>f;
 const m=(key,label,value,min=0,max=1000000)=>({key,label,value,type:'money',min,max});
 const n=(key,label,value,min,max)=>({key,label,value,type:'whole',min,max});
 const t=(key,label,value,max=64)=>({key,label,value,type:'text',max});
 const e=(key,label,value,options)=>({key,label,value,type:'choice',options});
 const catalog={
  prepaid:{name:'Prepaid',color:'#504174',lead:'Decide how much customers load, what you add, and how the balance is spent.',
   tiles:[['Top-up','Test the smallest amount you accept.',fields(m('topup','Minimum top-up (€)','20',100),m('sale','Sample purchase (€)','8',1))],['Extra credit','Keep paid credit and promotional credit separate.',fields(n('bonus','Bonus on each top-up (%)','10',0,100),m('bonusCap','Maximum bonus per top-up (€)','5'))]],
   actions:[['topup','Simulate top-up','money'],['spend','Simulate purchase','money']], stat:'Available balance', help:'Demo purchases use bonus credit before paid credit. No real credit is created.'},
  membership:{name:'Membership',color:'#2d6455',lead:'Set a recurring price and a visit allowance, then rehearse the renewal.',
   tiles:[['Price & renewal','How often the allowance renews.',fields(m('price','Price per cycle (€)','30',100),e('period','Billing cycle','month',[['month','Monthly'],['week','Weekly']]))],['Visits & rollover','What the member can use each cycle.',fields(n('visits','Included visits per cycle','4',1,100),e('roll','Unused visits','none',[['none','Reset at renewal'],['one','Carry into the next cycle only']]))]],
   actions:[['activate','Start sample membership'],['visit','Use one visit'],['renew','Simulate renewal']],stat:'Visits available',help:'Renewal is manual in this demo. It does not collect money or schedule recurring billing.'},
  pack:{name:'Visit pack',color:'#83523c',lead:'Set the pack price, number of sessions and validity window.',
   tiles:[['Pack','Set the bundle size and price.',fields(m('price','Pack price (€)','60',100),n('visits','Visits in the pack','10',1,100))],['Validity','Test what happens at expiry.',fields(n('days','Valid for days','90',1,730),t('service','Eligible service','Standard class'))]],
   actions:[['buy','Issue sample pack'],['visit','Use one visit'],['time','Advance days','days']],stat:'Visits remaining',help:'The expiry day is exclusive. A new pack is a separate purchase, not an automatic renewal.'},
  coupon:{name:'Coupon',color:'#8a4c42',lead:'Create one clear offer, then test eligibility and a second redemption.',
   tiles:[['Offer','Choose a percentage or fixed amount.',fields(e('discountType','Discount type','percent',[['percent','Percentage'],['fixed','Fixed amount']]),n('percent','Percentage off','20',1,100),m('fixed','Fixed discount (€)','5',1))],['Eligibility','Set a minimum spend and validity window.',fields(m('minimum','Minimum eligible order (€)','10'),n('days','Valid for days','14',1,365))]],
   actions:[['issue','Issue sample coupon'],['redeem','Test eligible order','money'],['time','Advance days','days']],stat:'Coupon status',help:'One redemption per sample coupon. Savings can never exceed the order amount.'},
  points:{name:'Points',color:'#384f83',lead:'Set how customers earn points and what they can unlock.',
   tiles:[['Earn points','Eligible spend only.',fields(n('rate','Points per €1','10',1,1000),m('minimum','Minimum eligible spend (€)','1',0))],['Redeem reward','Set the points cost and the reward description.',fields(n('threshold','Points needed','200',1,10000000),t('reward','Reward','Free coffee'))]],
   actions:[['earn','Record sample spend','money'],['redeem','Use points for reward']],stat:'Points balance',help:'Points are rounded down per purchase. A redemption deducts the configured points cost.'},
  levels:{name:'Levels',color:'#2d6354',lead:'Make each milestone and its perk obvious before a customer joins.',
   tiles:[['Second level','Reward a first repeat milestone.',fields(n('second','Visits to level 2','3',1,999),t('secondName','Level 2 name','Regular'),t('secondPerk','Level 2 perk','Free size upgrade'))],['Third level','Give frequent customers something distinct.',fields(n('third','Visits to level 3','8',2,1000),t('thirdName','Level 3 name','VIP'),t('thirdPerk','Level 3 perk','Free pastry with a coffee'))]],
   actions:[['visit','Record qualifying visit']],stat:'Current level',help:'The demo uses cumulative visits. Tiers have to be strictly increasing.'},
  wheel:{name:'Spin to win',color:'#67517d',lead:'Rehearse a prize reveal after a full stamp card. No paid entry or real prize.',
   tiles:[['Qualifying visits','A full card unlocks one sample reveal.',fields(n('target','Stamps to unlock','6',4,12))],['Prize examples','Rotate through these in the demo; live odds are not configured.',fields(t('first','Prize 1','Free coffee'),t('second','Prize 2','Free pastry'),t('third','Prize 3','Free upgrade'))]],
   actions:[['stamp','Record qualifying visit'],['reveal','Reveal a sample prize']],stat:'Qualification',help:'This prototype cycles through configured sample prizes. It is not random and awards nothing.'}
 };
 const own=(o,k)=>Object.hasOwn(o,k);
 const money=c=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(c/100);
 function cents(v){
  const x=String(v??'').trim();if(!/^\d{1,7}(\.\d{1,2})?$/.test(x))return null;
  const [whole,fraction='']=x.split('.');
  return Number(whole)*100+Number((fraction+'00').slice(0,2));
 }
 function whole(v){
  const x=String(v??'').trim();return /^\d{1,8}$/.test(x)?Number(x):null;
 }
 function getFields(kind){return catalog[kind].tiles.flatMap(x=>x[2]);}
 function defaults(kind){return Object.fromEntries(getFields(kind).map(f=>[f.key,f.value]));}
 function validate(kind,draft){
  if(!own(catalog,kind))return {error:'Unknown programme.'};
  const source=draft&&typeof draft==='object'?draft:{};
  const config={},raw={};
  for(const f of getFields(kind)){
   const unused=kind==='coupon'&&(f.key==='fixed'&&source.discountType==='percent'||f.key==='percent'&&source.discountType==='fixed');
   const v=String((unused?f.value:source[f.key])??'').trim();raw[f.key]=v;
   if(f.type==='whole'||f.type==='money'){
    const result=f.type==='money'?cents(v):whole(v);if(result===null||result<f.min||result>f.max){
     const fmt=f.type==='money'?money:String;
     return {error:f.label+' must be from '+fmt(f.min)+' to '+fmt(f.max)+'.',field:f.key};
    }config[f.key]=result;
   }else if(f.type==='choice'){
    if(!f.options.some(x=>x[0]===v))return {error:'Choose an option for '+f.label+'.',field:f.key};config[f.key]=v;
   }else{
    if(!v||v.length>f.max)return {error:f.label+' must be 1–'+f.max+' characters.',field:f.key};config[f.key]=v;
   }
  }
  if(kind==='levels'&&config.third<=config.second)return {error:'Level 3 must require more visits than level 2.',field:'third'};
  if(kind==='wheel'&&new Set([config.first,config.second,config.third].map(x=>x.toLowerCase())).size<3)return {error:'Enter three different sample prizes.',field:'third'};
  return {config,raw};
 }
 function empty(){return {paid:0,bonus:0,visits:0,points:0,day:0,issued:false,redeemed:false,issueDay:0,carry:0,current:0,reveals:0,last:''};}
 const expired=(s,c)=>s.issued&&s.day-s.issueDay>=c.days;
 function apply(kind,old,action,c,args={}){
  const s={...old}, ok=(message)=>({ok:true,state:s,message}),no=(message)=>({ok:false,state:old,message});
  if(!own(catalog,kind)||!catalog[kind].actions.some(x=>x[0]===action))return no('That action isn’t available for this card.');
  const amount=cents(args.amount),duration=whole(args.days);
  if(['topup','spend','earn','redeem'].includes(action)&&['prepaid','coupon','points'].includes(kind)&&!(kind==='points'&&action==='redeem')&&(amount===null||amount<=0||amount>1000000))return no('Enter an amount between €0.01 and €10,000.00.');
  if(action==='time'){
   if(duration===null||duration<1||duration>730)return no('Advance by 1–730 days.');
   s.day+=duration;
   return ok('Sample day '+s.day+(expired(s,c)?'. This card has expired.':'.'));
  }
  switch(kind){
   case 'prepaid':
    if(action==='topup'){
     if(amount<c.topup)return no('Minimum top-up: '+money(c.topup)+'.');
     const bonus=Math.min(c.bonusCap,Math.floor(amount*c.bonus/100));
     s.paid+=amount;s.bonus+=bonus;
     return ok('Added '+money(amount)+' paid credit and '+money(bonus)+' extra credit.');
    }
    if(amount>s.paid+s.bonus)return no('Not enough balance. No credit was deducted.');
    {const bonus=Math.min(s.bonus,amount);s.bonus-=bonus;s.paid-=amount-bonus;}
    return ok('Sample purchase: '+money(amount)+'. New balance '+money(s.paid+s.bonus)+'.');
   case 'membership':
    if(action==='activate'){if(s.issued)return no('Membership is already active.');s.issued=true;s.current=c.visits;return ok('Membership started. Demo price '+money(c.price)+' per '+c.period+'.');}
    if(!s.issued)return no('Start a sample membership first.');
    if(action==='renew'){
     s.carry=c.roll==='one'?s.current:0;s.current=c.visits;return ok('Sample cycle renewed. '+s.carry+' visit(s) carried into this cycle.');
    }
    if(s.carry+s.current<1)return no('No visits left in this cycle.');
    if(s.carry>0)s.carry--;else s.current--;
    return ok('One visit used. '+(s.carry+s.current)+' remaining this cycle.');
   case 'pack':
    if(action==='buy'){if(s.issued&&!expired(s,c)&&s.visits>0)return no('Use the remaining visits or let the sample pack expire first.');s.issued=true;s.issueDay=s.day;s.visits=c.visits;return ok('Sample pack issued: '+c.visits+' visits for '+money(c.price)+'.');}
    if(!s.issued)return no('Issue a sample pack first.');
    if(expired(s,c))return no('This pack expired. No visit was deducted.');
    if(!s.visits)return no('No visits left in the pack.');
    return ok('One '+c.service.toLowerCase()+' visit used. '+(--s.visits)+' remaining.');
   case 'coupon':
    if(action==='issue'){if(s.issued)return no('This sample customer already received a coupon. Start a new simulation to try another.');s.issued=true;s.issueDay=s.day;return ok('Sample coupon issued.');}
    if(!s.issued)return no('Issue a sample coupon first.');
    if(s.redeemed)return no('Already redeemed. No discount applied.');
    if(expired(s,c))return no('This coupon expired. No discount applied.');
    if(amount<c.minimum)return no('Order must be at least '+money(c.minimum)+'.');
    s.redeemed=true;
    {const saving=Math.min(amount,c.discountType==='fixed'?c.fixed:Math.floor(amount*c.percent/100));
     return ok('Applied '+money(saving)+' discount. Sample total '+money(amount-saving)+'.');}
   case 'points':
    if(action==='earn'){
     if(amount<c.minimum)return no('Eligible spend must be at least '+money(c.minimum)+'.');
     const points=Math.floor(amount*c.rate/100);s.points+=points;return ok('Earned '+points+' points.');
    }
    if(s.points<c.threshold)return no('Not enough points for '+c.reward+'.');
    s.points-=c.threshold;return ok('Sample reward redeemed: '+c.reward+'.');
   case 'levels':
    s.visits++;return ok(s.visits===c.third?'Reached '+c.thirdName+': '+c.thirdPerk+'.':s.visits===c.second?'Reached '+c.secondName+': '+c.secondPerk+'.':'Recorded visit '+s.visits+'.');
   case 'wheel':
    if(action==='stamp'){
     if(s.visits>=c.target)return no('A reveal is already unlocked. Use it before adding another stamp.');
     s.visits++;return ok(s.visits===c.target?'Ready to reveal a sample prize.':s.visits+' of '+c.target+' stamps.');
    }
    if(s.visits<c.target)return no('The stamp card is not full.');
    s.last=[c.first,c.second,c.third][s.reveals%3];s.reveals++;s.visits=0;return ok('Sample prize revealed: '+s.last+'. No prize was issued.');
  }
  return no('Unknown action.');
 }
 function view(kind,s,c){
  if(kind==='prepaid')return [money(s.paid+s.bonus),'Paid '+money(s.paid)+' · extra '+money(s.bonus)];
  if(kind==='membership')return [s.issued?String(s.current+s.carry):'Not started',money(c.price)+' per '+c.period+' · '+s.carry+' carried visit(s)'];
  if(kind==='pack')return [expired(s,c)?'Expired':s.issued?String(s.visits):'Not issued',s.issued?'Issued on day '+s.issueDay+' · expires at start of day '+(s.issueDay+c.days):c.visits+' visits · '+c.days+' days'];
  if(kind==='coupon')return [s.redeemed?'Redeemed':expired(s,c)?'Expired':s.issued?'Ready':'Not issued',(c.discountType==='fixed'?money(c.fixed):String(c.percent)+'%')+' off · minimum '+money(c.minimum)];
  if(kind==='points')return [String(s.points),c.threshold+' points unlock '+c.reward];
  if(kind==='levels')return [s.visits>=c.third?c.thirdName:s.visits>=c.second?c.secondName:'Starter',s.visits>=c.third?c.thirdPerk:s.visits>=c.second?c.secondPerk:c.second+' visits unlock '+c.secondName];
  return [s.visits+' / '+c.target,s.last?'Last sample prize: '+s.last:'One reveal per full sample card'];
 }
 return {catalog,apply,view,defaults,validate,empty,cents,money};
})();
