/* Private simulation rules, deliberately independent of the Wallet and checkout APIs. */
const ProgramRules=(()=>{
 const fields=(...f)=>f;
 const m=(key,label,value,min=0,max=1000000)=>({key,label,value,type:'money',min,max});
 const n=(key,label,value,min,max)=>({key,label,value,type:'whole',min,max});
 const t=(key,label,value,max=64)=>({key,label,value,type:'text',max});
 const e=(key,label,value,options)=>({key,label,value,type:'choice',options});
 const challengeLayouts=[['weeks','Weeks'],['calendar','Calendar'],['count','Count'],['ring','Ring'],['stamps','Stamps']];
 const daysOfWeek=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 const catalog={
  challenge:{name:'Challenge',color:'#26344e',lead:'Build a daily-visit habit with a reward on completion.',
   tiles:[['Days','Choose how long the challenge runs from the first check-in.',fields(n('length','Days in the challenge','30',7,60))],
    ['Reward','Pick what they earn on the last day.',fields(t('challengeReward','Reward','A free coffee',80))],
    ['When a day counts','Only one check-in can count per day.',fields(e('delay','When a day counts','60',[['0','At the scan'],['15','After 15 minutes'],['30','After 30 minutes'],['45','After 45 minutes'],['60','After an hour'],['90','After 90 minutes'],['120','After two hours']]))],
    ['Rest days','A missed open day uses a rest day. Exceed either allowance and the streak ends.',fields(n('weeklyRest','Rest days per week','1',0,2),n('totalRest','Rest days in the whole challenge','3',0,59))],
    ['Closed days','A scheduled closure does not use a rest day.',fields(...daysOfWeek.map((day,i)=>e('closed'+i,day,'open',[['open','Open'],['closed','Closed']])) )],
    ['Evening reminder','Preview a reminder for a streak at risk. Practice never sends notifications.',fields(e('reminder','Evening reminder','19',[['16','4 pm'],['17','5 pm'],['18','6 pm'],['19','7 pm'],['20','8 pm'],['off','No reminder']]))],
    ['Layout','Same progress, five ways to draw it.',fields(e('layout','Layout','weeks',challengeLayouts))]],
   actions:[['scan','Check in'],['settle','Wait until it counts'],['time','Advance days','days'],['claim','Redeem sample reward']],stat:'Challenge',help:'The rehearsal starts on a Monday. The clock moves only when you advance it. No Wallet updates or reminders are sent.'},

  prepaid:{name:'Prepaid',color:'#504174',lead:'Decide how much customers load, what you add, and how the balance is spent.',
   tiles:[['Top-up','Test the smallest amount you accept.',fields(m('topup','Minimum top-up (€)','20',100),m('sale','Sample purchase (€)','8',1),...['25','50','75','100'].map((v,i)=>({...m('preset'+(i+1),'Top-up amount '+(i+1)+' (€)',v,100),legacy:true})))],['Extra credit','Keep paid credit and promotional credit separate.',fields(n('bonus','Bonus on each top-up (%)','10',0,100),m('bonusCap','Maximum bonus per top-up (€)','5'))]],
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
   tiles:[['Earn points','Choose eligible spend or a fixed award per qualifying visit.',fields(
    {...e('earnMode','How customers earn points','spend',[['spend','By spend'],['visit','Per paid visit']]),legacy:true},n('rate','Points per €1','10',1,1000),m('minimum','Minimum eligible spend (€)','1',0),{...n('visitRate','Points per paid visit','10',1,1000),legacy:true})],
   ['Redeem reward','Set one to five reward tiers. Higher tiers need more points.',fields(
    {...e('tierCount','Number of reward tiers','1',Array.from({length:5},(_,i)=>[String(i+1),String(i+1)])),legacy:true},
    n('threshold','Points needed','200',1,10000000),t('reward','Reward','Free coffee'),
    ...Array.from({length:4},(_,i)=>[{...n('tier'+(i+2)+'Cost','Tier '+(i+2)+' points',String(300+i*100),1,10000000),legacy:true},{...t('tier'+(i+2)+'Name','Tier '+(i+2)+' reward',['Free pastry','Free lunch','Double treat','Gift box'][i]),legacy:true}]).flat())]],
   actions:[['earn','Record sample spend','money'],['redeem','Use points for reward']],stat:'Points balance',help:'Spend awards are rounded down per purchase. A redemption deducts only the selected tier’s cost.'},
  levels:{name:'Levels',color:'#2d6354',lead:'Make each milestone and its perk obvious before a customer joins.',
   tiles:[['Second level','Reward a first repeat milestone.',fields(n('second','Visits to level 2','3',1,999),t('secondName','Level 2 name','Regular'),t('secondPerk','Level 2 perk','Free size upgrade'))],['Third level','Give frequent customers something distinct.',fields(n('third','Visits to level 3','8',2,1000),t('thirdName','Level 3 name','VIP'),t('thirdPerk','Level 3 perk','Free pastry with a coffee'))]],
   actions:[['visit','Record qualifying visit']],stat:'Current level',help:'The demo uses cumulative visits. Tiers have to be strictly increasing.'},
  wheel:{name:'Spin to win',color:'#67517d',lead:'Rehearse a prize reveal after a full stamp card. No paid entry or real prize.',
   tiles:[['Qualifying visits','A full card unlocks one sample reveal.',fields(n('target','Stamps to unlock','6',4,12),{type:'choice',key:'joiningStamp',label:'First stamp free',value:'off',options:[['off','No'],['on','Yes']],legacy:true},{type:'optional',key:'tagline',label:'Line under the stamps',value:'',max:70,legacy:true})],['Prize examples','Choose two to six prizes and their relative frequency. This is a practice wheel.',fields()]],
   actions:[['stamp','Record qualifying visit'],['reveal','Reveal a sample prize']],stat:'Qualification',help:'This rehearses the weighted settings and awards nothing.'}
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
 const frequencies={very:4,often:3,sometimes:2,rarely:1};
 const prizeDefault=[{name:'Free coffee',frequency:'very'},{name:'Free pastry',frequency:'sometimes'},{name:'Free upgrade',frequency:'rarely'}];
 const prizeRows=d=>Array.isArray(d?.prizes)?d.prizes:d?.countPrizes!==undefined?Array.from({length:Math.min(6,whole(d.countPrizes)??0)},(_,i)=>({name:d['prize'+i],frequency:d['frequency'+i]})):typeof d?.first==='string'?[d.first,d.second,d.third].map((name,i)=>({name,frequency:prizeDefault[i].frequency})):prizeDefault.map(x=>({...x}));
 const weights=rows=>{const values=rows.map(x=>frequencies[x.frequency]||1), total=values.reduce((a,b)=>a+b,0);let run=0;return values.map((n,i)=>{const start=run/total;run+=n;return {...rows[i],start,end:run/total,weight:n,percent:Math.round(run/total*100)-Math.round(start*100)};});};
 function defaults(kind){return {...Object.fromEntries(getFields(kind).map(f=>[f.key,f.value])),...(kind==='wheel'?{prizes:prizeRows()}:null)};}

 function validate(kind,draft){
  if(!own(catalog,kind))return {error:'Unknown programme.'};
  const source=draft&&typeof draft==='object'?draft:{};
  const config={},raw={};
  for(const f of getFields(kind)){
   const tier=kind==='points'?Number(f.key.match(/^tier([2-5])/i)?.[1]||0):0;
   const unused=kind==='coupon'&&(f.key==='fixed'&&source.discountType==='percent'||f.key==='percent'&&source.discountType==='fixed')||kind==='points'&&((source.earnMode==='visit'&&['rate','minimum'].includes(f.key))||(source.earnMode!=='visit'&&f.key==='visitRate')||tier>Number(source.tierCount??1));
   const v=String((unused?f.value:source[f.key]??(f.legacy?f.value:null))??'').trim();raw[f.key]=v;
   if(f.type==='whole'||f.type==='money'){
    const result=f.type==='money'?cents(v):whole(v);if(result===null||result<f.min||result>f.max){
     const fmt=f.type==='money'?money:String;
     return {error:f.label+' must be from '+fmt(f.min)+' to '+fmt(f.max)+'.',field:f.key};
    }config[f.key]=result;
   }else if(f.type==='choice'){
    if(!f.options.some(x=>x[0]===v))return {error:'Choose an option for '+f.label+'.',field:f.key};config[f.key]=v;
   }else{
    if((!v&&f.type!=='optional')||v.length>f.max)return {error:f.label+' must be '+(f.type==='optional'?'at most ':'1–')+f.max+' characters.',field:f.key};config[f.key]=v;
   }
  }
  if(kind==='challenge'){
   if(config.totalRest>=config.length)return {error:'Total rest days must be fewer than the challenge days.',field:'totalRest'};
   config.closed=daysOfWeek.map((_,i)=>config['closed'+i]==='closed');
   if(config.closed.every(Boolean))return {error:'Leave at least one weekday open.',field:'closed0'};
  }
  if(kind==='levels'&&config.third<=config.second)return {error:'Level 3 must require more visits than level 2.',field:'third'};
  if(kind==='prepaid'){
   config.presets=[config.preset1,config.preset2,config.preset3,config.preset4];
   const bad=config.presets.findIndex((v,i)=>i>0&&v<=config.presets[i-1]);
   if(bad!==-1)return {error:'Preset top-up amounts must increase with no duplicates.',field:'preset'+(bad+1)};
  }
  if(kind==='points'){
   config.tiers=[{cost:config.threshold,name:config.reward}];
   for(let i=2;i<=Number(config.tierCount);i++){
    const cost=config['tier'+i+'Cost'], name=config['tier'+i+'Name'];
    if(cost<=config.tiers.at(-1).cost)return {error:'Each reward tier must cost more than the previous one.',field:'tier'+i+'Cost'};
    if(config.tiers.some(x=>x.name.toLowerCase()===name.toLowerCase()))return {error:'Use a different reward name for each tier.',field:'tier'+i+'Name'};
    config.tiers.push({cost,name});
   }
  }
  if(kind==='wheel'){
   if(source.countPrizes!==undefined&&(whole(source.countPrizes)===null||whole(source.countPrizes)<2||whole(source.countPrizes)>6))return {error:'Keep two to six sample prizes.',field:'countPrizes'};
   const rows=prizeRows(source);
   if(rows.length<2||rows.length>6)return {error:'Keep two to six sample prizes.',field:'countPrizes'};
   const used=new Set(), prizes=[];
   for(let i=0;i<rows.length;i++){
    const name=String(rows[i]?.name??'').trim(), frequency=rows[i]?.frequency;
    if(!name||name.length>36)return {error:'Give each prize a name up to 36 characters.',field:'prize'+i};
    if(used.has(name.toLowerCase()))return {error:'Give each sample prize a different name.',field:'prize'+i};
    if(!own(frequencies,frequency))return {error:'Choose a frequency for each prize.',field:'frequency'+i};
    used.add(name.toLowerCase());prizes.push({name,frequency});
   }
   raw.prizes=prizes;config.prizes=weights(prizes);
  }
  return {config,raw};
 }
 function empty(){return {paid:0,bonus:0,visits:0,points:0,day:0,issued:false,redeemed:false,issueDay:0,carry:0,current:0,reveals:0,last:''};}
 const expired=(s,c)=>s.issued&&s.day-s.issueDay>=c.days;
 function apply(kind,old,action,c,args={}){
  const s={...old}, ok=(message)=>({ok:true,state:s,message}),no=(message)=>({ok:false,state:old,message});
  if(!own(catalog,kind)||!catalog[kind].actions.some(x=>x[0]===action))return no('That action isn’t available for this card.');
  const amount=cents(args.amount),duration=whole(args.days);
  if(['topup','spend','earn','redeem'].includes(action)&&['prepaid','coupon','points'].includes(kind)&&!(kind==='points'&&(action==='redeem'||action==='earn'&&c.earnMode==='visit'))&&(amount===null||amount<=0||amount>1000000))return no('Enter an amount between €0.01 and €10,000.00.');
  if(kind==='challenge'){
   const closed=day=>c.closed[day%7];
   const pending=s.pendingDay===s.day;
   const complete=()=>{s.progress=s.day-s.issueDay+1;s.pendingDay=null;s.countedDay=s.day;if(s.progress>=c.length)s.ready=true;return ok(s.ready?'Sample challenge complete. Reward ready.':'Day '+s.progress+' counted.');};
   if(action==='claim'){
    if(!s.ready||s.redeemed)return no(s.redeemed?'Reward already redeemed.':'Finish the challenge first.');
    s.redeemed=true;return ok('Sample reward redeemed: '+c.challengeReward+'.');
   }
   if(action==='time'){
    if(duration===null||duration<1||duration>730)return no('Advance by 1–730 days.');
    const end=s.day+duration;
    while(s.day<end){
     if(s.issued&&!s.ready){
      const offset=s.day-s.issueDay, week=Math.floor(offset/7);
      if(week!==s.restWeek){s.restWeek=week;s.weekRestUsed=0;}
      if(!closed(s.day)&&s.countedDay!==s.day&&s.pendingDay!==s.day){
       if(s.restUsed>=c.totalRest||s.weekRestUsed>=c.weeklyRest){s.issued=false;s.progress=0;s.broken=true;}
       else{s.restUsed++;s.weekRestUsed++;}
      }
      if(s.issued){
       s.progress=offset+1;
       if(s.progress>=c.length)s.ready=true;
      }
     }
     s.pendingDay=null;s.day++;
    }
    return ok(s.ready?'Sample challenge complete. Reward ready.':s.broken?'Streak ended. The next check-in starts a new challenge.':'Sample day '+(s.day+1)+'.');
   }
   if(s.ready)return no('This challenge is already complete.');
   if(closed(s.day))return no('The shop is closed. No check-in or rest day is needed.');
   if(action==='settle')return pending?complete():no('No check-in is waiting.');
   if(pending||s.countedDay===s.day)return no('This day already has a check-in.');
   if(!s.issued)Object.assign(s,{issued:true,issueDay:s.day,progress:0,restWeek:0,restUsed:0,weekRestUsed:0,broken:false});
   if(c.delay==='0')return complete();
   s.pendingDay=s.day;return ok('Check-in recorded. It counts after '+c.delay+' minutes.');
  }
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
     if(c.earnMode==='visit'){s.points+=c.visitRate;return ok('Earned '+c.visitRate+' points for one paid visit.');}
     if(amount<c.minimum)return no('Eligible spend must be at least '+money(c.minimum)+'.');
     const points=Math.floor(amount*c.rate/100);s.points+=points;return ok('Earned '+points+' points.');
    }
    {const idx=args.tier===undefined||args.tier===''?0:whole(args.tier),tier=c.tiers[idx];
     if(!tier)return no('Choose an available reward tier.');
     if(s.points<tier.cost)return no('Not enough points for '+tier.name+'.');
     s.points-=tier.cost;return ok('Sample reward redeemed: '+tier.name+'.');}
   case 'levels':
    s.visits++;return ok(s.visits===c.third?'Reached '+c.thirdName+': '+c.thirdPerk+'.':s.visits===c.second?'Reached '+c.secondName+': '+c.secondPerk+'.':'Recorded visit '+s.visits+'.');
   case 'wheel':
    if(action==='stamp'){
     if(s.visits>=c.target)return no('A reveal is already unlocked. Use it before adding another stamp.');
     s.visits++;return ok(s.visits===c.target?'Ready to reveal a sample prize.':s.visits+' of '+c.target+' stamps.');
    }
    if(s.visits<c.target)return no('The stamp card is not full.');
    const draw=typeof args.quantile==='number'&&args.quantile>=0&&args.quantile<1?args.quantile:[.08,.60,.92,.31,.74,.98][s.reveals%6];
    const index=c.prizes.findIndex(p=>draw<p.end);s.lastIndex=index;s.last=c.prizes[index].name;s.reveals++;s.visits=0;return ok('Sample prize revealed: '+s.last+'. No prize was issued.');
  }
  return no('Unknown action.');
 }
 function view(kind,s,c){
  if(kind==='challenge')return [(s.progress||0)+' / '+c.length,s.redeemed?'Redeemed':s.ready?'Reward ready':s.pendingDay===s.day?'Counts after '+c.delay+' min':s.broken?'Streak ended':c.closed[s.day%7]?'Shop closed':s.countedDay===s.day?'Today counted':'Check in today'];
  if(kind==='prepaid')return [money(s.paid+s.bonus),'Paid '+money(s.paid)+' · extra '+money(s.bonus)];
  if(kind==='membership')return [s.issued?String(s.current+s.carry):'Not started',money(c.price)+' per '+c.period+' · '+s.carry+' carried visit(s)'];
  if(kind==='pack')return [expired(s,c)?'Expired':s.issued?String(s.visits):'Not issued',s.issued?'Issued on day '+s.issueDay+' · expires at start of day '+(s.issueDay+c.days):c.visits+' visits · '+c.days+' days'];
  if(kind==='coupon')return [s.redeemed?'Redeemed':expired(s,c)?'Expired':s.issued?'Ready':'Not issued',(c.discountType==='fixed'?money(c.fixed):String(c.percent)+'%')+' off · minimum '+money(c.minimum)];
  if(kind==='points'){const n=c.tiers.find(t=>t.cost>s.points);return [String(s.points),n?n.cost+' points unlock '+n.name:c.tiers.length+' reward tier(s) available'];}
  if(kind==='levels')return [s.visits>=c.third?c.thirdName:s.visits>=c.second?c.secondName:'Starter',s.visits>=c.third?c.thirdPerk:s.visits>=c.second?c.secondPerk:c.second+' visits unlock '+c.secondName];
  return [s.visits+' / '+c.target,s.last?'Last sample prize: '+s.last:'One reveal per full sample card'];
 }
 function start(kind,c){const s=empty();if(kind==='wheel'&&c?.joiningStamp==='on')s.visits=1;return s;}
 return {catalog,challengeLayouts,daysOfWeek,apply,view,defaults,validate,empty,start,cents,money,prizeRows,weights};
})();
