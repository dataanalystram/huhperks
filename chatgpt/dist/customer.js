/* Fictional customer detail; the merchant ledger preview remains separate. */
const profileCards={maya:'HP-0248',ari:'HP-0249',leo:'HP-0250'};
const profileFilters=[['all','All'],['visits','Visits'],['rewards','Rewards'],['purchases','Purchases']];
const profileIcons={
 visits:'<path d="M5 4h6v6H8v3H4V8h1zm10 6h5v5h1v5h-5v-3h-3v-4h2z"/>',
 rewards:'<path d="M3 9h18v5H3zm2 5v8h14v-8M12 9v13m0-13C5 9 5 2 9 3c2 0 3 6 3 6zm0 0c7 0 7-7 3-6-2 0-3 6-3 6z"/>',
 purchases:'<path d="M8 3h8v2h3v3h2v8h-2v3h-3v2H8v-2H5v-3H3V8h2V5h3zm4 5v8"/>',
 joined:'<path d="M5 5h14v15H5zm0 5h14M8 3v4m8-4v4"/>',
 wallet:'<path d="M3 6h16v13H3zm16 4h3v5h-7v-5zm-2 2.5h.2"/>',
 birthday:'<path d="M4 13h16v8H4zm2-3v3m6-4v4m6-3v3M5 16c2 4 5-2 7 0s5 2 7 0"/>',
 arrow:'<path d="M6 18 18 6M6 6h12v12"/>',
 other:'<path d="M6 4h12v16H6zm3 5h6m-6 4h6m-6 4h3"/>'
};
const profileIcon=k=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(profileIcons[k]||profileIcons.other)+'</svg>';
let profileFilter='all',profileCurrent='',profilePending=null;
const profileId=()=>location.hash.split('/')[2]||'';
const profileHref=id=>'#dashboard/customer/'+id;
const savedDate=(iso,short=false)=>new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'short',...(short?{}:{year:'numeric'}),timeZone:deskRegion()[2]}).format(new Date(iso));
const profileCurrency=(cents,currency)=>new Intl.NumberFormat('en-IE',{style:'currency',currency}).format(cents/100);
const profilePurchase=e=>e.type==='stamp'&&!e.void&&Number.isInteger(e.cents)&&e.cents>=0&&['EUR','GBP','USD'].includes(e.currency);
const profileSpent=events=>events.reduce((a,e)=>{if(profilePurchase(e))a[e.currency]=(a[e.currency]||0)+e.cents;return a;},{});
function profileEvents(d,id){return d.events.filter(e=>e.id===id);}
function profileHistory(events,p){
 const rows=events.filter(e=>profileFilter==='all'||profileFilter==='visits'&&['stamp','void'].includes(e.type)||profileFilter==='rewards'&&['redeem','cycle'].includes(e.type)||profileFilter==='purchases'&&profilePurchase(e));
 const render=e=>{
  const label={stamp:e.void?'Paid visit voided':'Paid visit',void:'Stamp correction',join:e.welcomeStamp===1?'Card saved · 1 welcome stamp':'Card saved',redeem:'Reward redeemed',cycle:'New reward cycle'}[e.type]||'Activity';
  const desc=e.type==='stamp'?[Number.isInteger(e.balanceAfter)?e.balanceAfter+' of '+(e.goal||p.count)+' stamps':(e.quantity||1)+' stamp',profilePurchase(e)?profileCurrency(e.cents,e.currency):''].filter(Boolean).join(' · '):'';
  const kind=e.type==='redeem'||e.type==='cycle'?'rewards':e.type==='stamp'?(profileFilter==='purchases'?'purchases':'visits'):'other';
  const when=deskDay(e.time)===deskDay()?'Today':savedDate(e.time,true);
  return '<li><span class="profile-timeline-icon" data-kind="'+kind+'">'+profileIcon(kind)+'</span><div><strong>'+esc(label)+'</strong>'+(desc?'<small>'+esc(desc)+'</small>':'')+'</div><time datetime="'+esc(e.time)+'">'+esc(when)+'</time></li>';
 };
 return rows.length?'<ol class="profile-timeline">'+rows.map(render).join('')+'</ol>':'<p class="desk-empty">No '+({all:'activity',visits:'visits',rewards:'reward activity',purchases:'recorded purchases'}[profileFilter])+' yet for this card.</p>';
}
function deskCustomer(d,p){
 const id=profileId(),person=demoPeople.find(x=>x.id===id),m=person&&d.members[id];
 if(!m)return deskHeading('Customer card','Card not found','This practice card isn’t in this browser.',deskLink('Back to customers','customers',true));
 if(profileCurrent!==id){profileCurrent=id;profileFilter='all';}
 const events=profileEvents(d,id),visits=events.filter(e=>e.type==='stamp'&&!e.void),rewardCount=events.filter(e=>e.type==='redeem').length,last=visits[0],joined=events.find(e=>e.type==='join');
 const amounts=Object.entries(profileSpent(events));
 const spend=amounts.length?amounts.map(([currency,cents])=>profileCurrency(cents,currency)).join(' + '):'Not recorded';
 const style=[['visits','Visits',m.visits,'View visits'],['rewards','Rewards used',rewardCount,'View rewards'],['purchases','Spend with you',spend,'View purchases']];
 const sectionHeader='<div class="profile-head"><a class="profile-crumb" href="#dashboard/customers"><span aria-hidden="true">‹</span> Customers</a><div>'+deskAvatar(person)+'<h1 tabindex="-1">'+esc(person.name)+'</h1><span class="desk-pill">'+(m.visits>=10?'VIP':m.visits>=4?'Regular':m.visits>=2?'Returning':'Practice member')+'</span></div></div>';
 const count=p.count,n=Math.min(m.balance,count);
 const cardart=renderStampArt({...p.t,mark:p.mark==='custom'?undefined:p.mark},p.color,p.look,n,count,m.redeemed,undefined,p.design,p.name,logo);
 const card='<section class="desk-panel profile-card-panel"><h2>Loyalty card</h2><div class="profile-pass"><div class="profile-brand"><strong>'+esc(p.name)+'</strong><span class="profile-brand-mark" aria-hidden="true">'+hpMerchantBranding(p)+'</span></div>'+cardart+(n===count&&!m.redeemed?celebrationMoment(p,celebrationSaved(),celebrationJustUnlocked,person.name.split(' ')[0],m.visits):'')+'<div class="profile-card-progress"><strong>'+n+' of '+count+' stamps</strong><span>'+esc(m.redeemed?'Redeemed':p.reward)+'</span></div></div><div class="profile-number"><label for="profile-card-number">Card number</label><input id="profile-card-number" readonly value="'+esc(hpOpsCode(person)||profileCards[id]||'Practice card')+'"><button class="desk-btn desk-btn-alt" type="button" data-profile-action="copy">Copy</button></div><p id="profile-copy-result" class="sr-only" role="status"></p></section>';
 const blocked=d.open?.status==='ready'&&d.open.id!==id;
 let stamps='<div class="profile-stamp-buttons">'+[1,2,3].map(q=>'<button type="button" class="desk-btn '+(q===1?'':'desk-btn-alt')+'" data-profile-qty="'+q+'" aria-label="Review '+q+' '+(q===1?'stamp':'stamps')+'" '+(n+q>count||blocked?'disabled':'')+'>'+(q===1?'+1 stamp':'+'+q)+'</button>').join('')+'</div>';
 if(m.redeemed)stamps='<button type="button" class="desk-btn" data-profile-action="cycle">Start next reward cycle</button>';
 else if(n===count)stamps='<button type="button" class="desk-btn" data-profile-action="redeem">Redeem reward</button>';
 const till='<section class="desk-panel profile-till"><h2>At the till</h2>'+stamps+'<div class="profile-till-hint"><p>'+(blocked?'Finish the other open checkout first.':m.redeemed?'Reward already redeemed.':n===count?'Reward ready.':'Review after payment.')+'</p><button class="profile-plain" type="button" data-profile-action="view">View card</button></div><button class="profile-delete" type="button" data-profile-action="delete">Delete card</button></section>';
 const metrics='<div class="profile-kpis" aria-label="Customer activity shortcuts">'+style.map(([k,label,value,act])=>'<button type="button" data-profile-filter="'+k+'" data-profile-kpi aria-pressed="'+(k===profileFilter)+'"><span class="profile-kpi-icon">'+profileIcon(k)+'</span><span class="profile-kpi-text"><span>'+label+'</span><strong>'+esc(value)+'</strong></span><small>'+act+'<span aria-hidden="true">'+profileIcon('arrow')+'</span></small></button>').join('')+'</div>';
 const detail=(key,value,symbol)=>'<div>'+profileIcon(symbol)+'<dl><dt>'+key+'</dt><dd>'+esc(value)+'</dd>'+(symbol==='birthday'?'<dd><button class="profile-plain profile-birthday-edit" type="button" data-profile-action="birthday" aria-label="Edit birthday">Edit</button></dd>':'')+'</dl></div>';
 const member='<section class="desk-panel profile-details"><h2>Member details</h2><div>'+detail('Joined',joined?savedDate(joined.time):'Not recorded','joined')+detail('Birthday',m.birthday||'Not shared','birthday')+detail('Wallet',m.wallet||'Not connected','wallet')+'</div></section>';
 const history='<section class="desk-panel profile-history"><div><div><h2 tabindex="-1" id="profile-activity-heading">What happened</h2><p>'+(last?'Last visit '+(deskDay(last.time)===deskDay()?'today':esc(savedDate(last.time,true))):'No paid visits yet.')+'</p></div><div class="desk-filter" role="group" aria-label="Filter customer activity">'+profileFilters.map(([k,l])=>'<button type="button" data-profile-filter="'+k+'" aria-pressed="'+(k===profileFilter)+'">'+l+'</button>').join('')+'</div></div><div id="profile-activity" aria-live="polite">'+profileHistory(events,p)+'</div></section>';
 return '<section class="hp-ops hp-ops-profile">'+sectionHeader+'<div class="profile-bento"><div class="profile-left">'+card+till+'</div><div class="profile-right">'+metrics+member+history+(id==='ram'&&globalThis.huhProfileMessageHistory?globalThis.huhProfileMessageHistory(person.name):'')+'</div></div><dialog class="profile-dialog" id="profile-dialog" aria-labelledby="profile-dialog-title"><div id="profile-dialog-body"></div></dialog></section>';
}
function profileLoadMaya(){
 const d=getDesk(),p=deskProgram();
 if(!d.members.maya&&p.count>=2){
  const one=new Date(Date.now()-86400000*7).toISOString(),now=new Date().toISOString();
  d.members.maya={balance:2,visits:2,cycle:1,redeemed:false,birthday:'18 May',wallet:'Google Wallet preview'};
  const currency=deskRegion()[1];
  deskEvent(d,'join','maya',{time:one});deskEvent(d,'stamp','maya',{time:one,serial:d.sequence++,cycle:1,quantity:1,balanceAfter:1,goal:p.count,cents:450,currency});
  deskEvent(d,'stamp','maya',{time:now,serial:d.sequence++,cycle:1,quantity:1,balanceAfter:2,goal:p.count,cents:450,currency});
  putDesk();
 }
 profileFilter='all';location.hash=profileHref('maya').slice(1);
}
function profileDialog(action,qty=0){
 const d=getDesk(),p=deskProgram(),id=profileId(),m=d.members[id],person=demoPeople.find(x=>x.id===id);
 const dialog=root.querySelector('#profile-dialog'),box=root.querySelector('#profile-dialog-body');
 if(!m||!person||!dialog||!box)return;
 if(action==='stamp'&&(![1,2,3].includes(qty)||m.redeemed||m.balance+qty>p.count||d.open?.status==='ready'&&d.open.id!==id))return;
 profilePending={id,action,qty,balance:m.balance,cycle:m.cycle,count:p.count,currency:deskRegion()[1],serial:d.open?.serial??null};
 if(action==='birthday'){
  const today=new Date(),months=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat('en-IE',{month:'long',timeZone:'UTC'}).format(Date.UTC(2000,i,1)));
  const old=months.map((month,i)=>[i+1,month]).find(([,month])=>String(m.birthday||'').endsWith(' '+month));
  const options=(values,current)=>values.map(([value,label])=>'<option value="'+value+'"'+(value===current?' selected':'')+'>'+label+'</option>').join('');
  box.innerHTML='<form id="profile-form"><h2 id="profile-dialog-title">Edit birthday</h2><p>Day and month only. Saved in this browser’s practice workspace.</p><div class="profile-birthday-fields"><label>Day<select name="birthdayDay" aria-label="Day" data-native-select>'+options(Array.from({length:31},(_,i)=>[i+1,i+1]),old?Number(m.birthday.split(' ')[0]):today.getDate())+'</select></label><label>Month<select name="birthdayMonth" aria-label="Month" data-native-select>'+options(months.map((month,i)=>[i+1,month]),old?old[0]:today.getMonth()+1)+'</select></label></div><p role="status" id="profile-birthday-status"></p><div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-profile-action="close">Cancel</button><button type="submit" class="desk-btn">Save birthday</button></div></form>';
  dialog.showModal();
  return;
 }
 const title={stamp:'Review '+qty+' '+(qty===1?'stamp':'stamps'),delete:'Delete this practice card?',view:'Customer card preview',redeem:'Confirm reward redemption',cycle:'Start the next reward cycle?'}[action];
 const content={stamp:'<p>'+esc(person.name)+' · <strong>'+m.balance+' of '+p.count+' → '+(m.balance+qty)+' of '+p.count+' stamps</strong></p><p>This records one paid visit. Confirm only after payment.</p><label>Purchase amount, optional ('+profilePending.currency+')<input name="amount" inputmode="decimal" type="number" min="0" max="99999.99" step="0.01" placeholder="Not recorded"></label>',
 delete:'<p>Remove '+esc(person.name)+'’s practice card and its practice activity from this browser. No real card or Wallet pass is affected.</p>',
 view:studioFrame(p,{platform:'android',balance:Math.min(m.balance,p.count),redeemed:m.redeemed})+'<p>Preview only. No live Wallet pass is connected.</p>',
 redeem:'<p>Mark '+esc(p.reward)+' as handed over to '+esc(person.name)+'.</p>',
 cycle:'<p>Start a new card '+(m.nextBonus?'with up to '+Number(m.nextBonus)+' thank-you stamps':'with zero stamps')+'. Previous visits and rewards stay in the timeline.</p>'}[action];
 box.innerHTML='<form id="profile-form"><h2 id="profile-dialog-title">'+title+'</h2>'+content+'<div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-profile-action="close" autofocus>'+(action==='view'?'Close':'Cancel')+'</button>'+(action==='view'?'':'<button type="submit" class="desk-btn '+(action==='delete'?'profile-confirm-delete':'')+'">'+({stamp:'Confirm paid visit',delete:'Delete practice card',redeem:'Confirm redemption',cycle:'Start next cycle'}[action])+'</button>')+'</div></form>';
 dialog.showModal();
}
async function profileCopy(){
 const input=root.querySelector('#profile-card-number'),status=root.querySelector('#profile-copy-result'),button=root.querySelector('[data-profile-action="copy"]');
 if(!input||!status||!button)return;
 try{await navigator.clipboard.writeText(input.value);if(!button.isConnected)return;button.textContent='Copied';status.textContent='Card number copied.';}
 catch{input.focus();input.select();button.textContent='Copy number';status.textContent='Card number selected. Use your device’s copy command.';}
}
document.addEventListener('click',e=>{
 if(location.hash.startsWith('#dashboard/customer/')&&e.target.closest('a[href="#dashboard/counter"]')){
  const d=getDesk(),id=profileId();
  if(d.members[id]){d.id=id;putDesk();}
  return;
 }
 const b=e.target.closest('button');
 if(!b)return;
 if(b.hasAttribute('data-profile-example')&&location.hash==='#dashboard/customers'){profileLoadMaya();return;}
 if(!location.hash.startsWith('#dashboard/customer/'))return;
 if(b.dataset.profileFilter){
  profileFilter=b.dataset.profileFilter;
  for(const ctl of root.querySelectorAll('[data-profile-filter]'))ctl.setAttribute('aria-pressed',String(ctl.dataset.profileFilter===profileFilter));
  const box=root.querySelector('#profile-activity');if(box)box.innerHTML=profileHistory(profileEvents(getDesk(),profileId()),deskProgram());
  if(b.hasAttribute('data-profile-kpi')&&matchMedia('(max-width:760px)').matches)root.querySelector('#profile-activity-heading')?.scrollIntoView({block:'start'});
  return;
 }
 if(b.dataset.profileQty){profileDialog('stamp',Number(b.dataset.profileQty));return;}
 const action=b.dataset.profileAction;
 if(action==='copy')profileCopy();
 else if(action==='close'){profilePending=null;root.querySelector('#profile-dialog')?.close();}
 else if(['view','delete','redeem','cycle','birthday'].includes(action))profileDialog(action);
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='profile-form')return;
 e.preventDefault();
 const review=profilePending,d=getDesk(),p=deskProgram(),id=profileId(),m=d.members[id];
 if(!review||!m||review.id!==id)return;
 if(review.action==='birthday'){
  const fields=new FormData(e.target),day=Number(fields.get('birthdayDay')),month=Number(fields.get('birthdayMonth'));
  const date=new Date(Date.UTC(2000,month-1,day));
  if(!Number.isInteger(day)||!Number.isInteger(month)||month<1||month>12||date.getUTCDate()!==day||date.getUTCMonth()!==month-1){
   root.querySelector('#profile-birthday-status').textContent='Choose a valid day for this month.';return;
  }
  profilePending=null;
  m.birthday=new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'long',timeZone:'UTC'}).format(date);
  putDesk();
  root.querySelector('#profile-dialog')?.close();
  drawDesk(true);
  root.querySelector('[data-profile-action="birthday"]')?.focus({preventScroll:true});
  return;
 }
 profilePending=null;
 const valid=review.balance===m.balance&&review.cycle===m.cycle&&review.count===p.count&&review.currency===deskRegion()[1]&&review.serial===(d.open?.serial??null);
 if(!valid){deskNotice='This card changed while you were reviewing. Nothing was added.';drawDesk(true);return;}
 if(review.action==='delete'){
  delete d.members[id];d.events=d.events.filter(ev=>ev.id!==id);if(d.open?.id===id)d.open=null;
  putDesk();location.hash='dashboard/customers';return;
 }
 const previous=d.id;d.id=id;
 let result;
 if(review.action==='stamp'&&(!d.open||d.open.status!=='ready'||d.open.id===id)){
  const raw=String(new FormData(e.target).get('amount')||''), cents=raw===''?null:Math.round(Number(raw)*100);
  if(cents===null||Number.isSafeInteger(cents)&&cents>=0&&cents<=9999999){
   if(d.open?.status!=='ready')deskTransition(d,p,'checkout');
   result=deskTransition(d,p,'stamp',{quantity:review.qty,cents,currency:review.currency});
  }
 }else if(['redeem','cycle'].includes(review.action))result=deskTransition(d,p,review.action);
 d.id=previous;
 if(result)putDesk();
 deskNotice=result||'The action couldn’t be recorded. Nothing was added.';
 celebrationJustUnlocked=!!result&&review.action==='stamp'&&m.balance===p.count;
 drawDesk();celebrationJustUnlocked=false;const status=root.querySelector('.desk-notice');status?.setAttribute('tabindex','-1');status?.focus({preventScroll:true});
});
/* Reference-style directory over the same private ledger. */
let hpOpsCustomerRoute='',hpOpsCustomerGroup='all';
const hpOpsCustomerActions=[['all','Any visit or reward status'],['ready','Reward ready'],['today','Here today'],['repeat','Repeat guests'],['vip','VIP']];
function hpOpsCustomerGroupHref(key='all',sample=false){
 return key==='all'?deskHref(sample?'customers/sample':'customers'):hpOpsSegmentHref(key,sample);
}
function hpOpsCustomerMode(hash){
 const parts=String(hash).split('?')[0].split('/'),sample=parts[2]==='sample',key=parts[sample?3:2];
 return {sample,group:hpOpsSegments.some(([id])=>id===key)?key:'all'};
}
function hpOpsCustomerList(d,p){
 const end=deskDay(),source=deskCustomerSamples?hpOpsSampleLedger(end):d,events=source.events,ordered=hpOpsOrderedEvents(events,end),paid=hpOpsValidPaid(ordered),lastById=hpOpsLastPaid(events,end),byId=new Map();
 for(const event of paid){if(!byId.has(event.id))byId.set(event.id,[]);byId.get(event.id).push(event);}
 const directory=deskCustomerSamples?Object.entries(source.members).map(([id,m],i)=>({...m,id,name:hpOpsSampleLabel(id),code:'HP-'+String(i+1).padStart(4,'0'),mark:'S',tone:['violet','coral','green'][i%3],fixture:true})):deskDirectory(d,p);
 return directory.map(x=>{
  const last=lastById.get(x.id),spend=Object.entries(profileSpent(byId.get(x.id)||[])).map(([cur,c])=>profileCurrency(c,cur)).join(' + ');
  return {...x,code:x.code||hpOpsCode(x)||x.id,tier:x.visits>=10?'VIP':x.visits>=4?'Regular':'',segment:hpOpsClass(x,last,end),email:x.email||'',phone:x.phone||x.whatsapp||'',spend,last:last?Date.parse(last.time):0,today:!!last&&deskDay(last.time)===end,lastLabel:last?hpOpsTime(last.time):'No paid visit'};
 });
}
const hpOpsCustomerGoal=(x,p)=>x.fixture?hpOpsSampleGoal:p.count;
const hpOpsCustomerReady=(x,p)=>x.balance>=hpOpsCustomerGoal(x,p)&&!x.redeemed;
const hpOpsCustomerMatches=(x,p,key)=>{
 if(key==='all')return true;
 if(key==='ready')return hpOpsCustomerReady(x,p);
 if(key==='today')return x.today;
 if(key==='repeat')return x.visits>=2;
 if(key==='vip')return x.visits>=10;
 return x.segment===key;
};
function hpOpsCustomerFiltered(d,p){
 const q=hpOpsPeopleSearch(deskSearch);
 const list=hpOpsCustomerList(d,p).filter(x=>hpOpsCustomerMatches(x,p,hpOpsCustomerGroup)&&hpOpsCustomerMatches(x,p,deskFilter)&&(!q||hpOpsPeopleSearch([x.name,x.code,x.email,x.phone].join(' ')).includes(q)));
 return list.sort((a,b)=>deskCustomerSort==='name'?a.name.localeCompare(b.name):deskCustomerSort==='stamps'?b.balance-a.balance||b.last-a.last:b.last-a.last);
}
function hpOpsCustomerContent(d,p){
 const list=hpOpsCustomerFiltered(d,p),size=deskPageSize,pages=Math.max(1,Math.ceil(list.length/size));
 deskCustomerPage=Math.min(pages,Math.max(1,deskCustomerPage));
 const start=(deskCustomerPage-1)*size,rows=list.slice(start,start+size);
 if(!rows.length)return '<p class="hp-ops-directory-empty" role="status">0 customers match. Try a different group, filter or search.</p>';
 return '<div class="hp-ops-directory-labels" aria-hidden="true"><span>Customer</span><span>Visits</span><span>Last visit</span><span>Recorded spend</span><span>Card progress</span></div><ul class="customer-rows hp-ops-directory-rows">'+rows.map(x=>{
  const progress=Math.max(0,Math.min(100,Math.round(100*x.balance/hpOpsCustomerGoal(x,p))))||0;
  const balance=hpOpsCustomerReady(x,p)?'<b class="hp-ops-badge is-ready">Reward ready</b>':'<small>'+x.balance+'/'+hpOpsCustomerGoal(x,p)+' stamps</small><span class="hp-ops-dir-track" aria-hidden="true"><i style="width:'+progress+'%"></i></span>';
  const avatar='<span class="hp-ops-dir-avatar" data-tone="'+esc(x.tone||'green')+'" aria-hidden="true">'+esc(x.mark||x.name.slice(0,1))+'</span>';
  const info='<span class="hp-ops-dir-person">'+avatar+'<span class="hp-ops-dir-name"><strong>'+esc(x.name)+'</strong>'+(x.tier?'<span class="hp-ops-badge">'+esc(x.tier)+'</span>':'')+'<small>'+esc(x.code)+'</small></span></span><span class="hp-ops-dir-visits">'+x.visits+' '+(x.visits===1?'visit':'visits')+'</span><span class="hp-ops-dir-last">'+esc(x.lastLabel)+'</span><span class="hp-ops-dir-spend">'+(x.spend?'<span class="sr-only">Recorded spend </span>'+esc(x.spend):'<span aria-hidden="true">—</span><span class="sr-only">No spend recorded</span>')+'</span><span class="hp-ops-dir-reward">'+balance+'</span>';
  return '<li>'+(x.fixture?'<span class="hp-ops-directory-main">'+info+'</span>':'<a class="hp-ops-directory-main" href="'+profileHref(encodeURIComponent(x.id))+'">'+info+'</a><button type="button" class="hp-ops-directory-counter" data-desk-open-person="'+esc(x.id)+'" aria-label="Open '+esc(x.name)+' at counter" title="Open at counter">'+hpOpsGlyph('arrow')+'</button>')+'</li>';
 }).join('')+'</ul><div class="customer-pagination"><p role="status">'+(start+1)+'–'+(start+rows.length)+' of '+deskNum(list.length)+'</p><div><button type="button" class="desk-btn desk-btn-alt" data-customer-page="-1" '+(deskCustomerPage===1?'disabled':'')+'>Previous</button><button type="button" class="desk-btn desk-btn-alt" data-customer-page="1" '+(deskCustomerPage===pages?'disabled':'')+'>Next</button></div></div>';
}
function huhOpsCustomers(d,p){
 if(hpOpsCustomerRoute!==location.hash){
  const next=hpOpsCustomerMode(location.hash);
  deskCustomerSamples=next.sample;hpOpsCustomerGroup=next.group;deskFilter='all';deskCustomerPage=1;deskSearch='';
  hpOpsCustomerRoute=location.hash;
 }
 const list=hpOpsCustomerList(d,p),defs=[['all','All'],...hpOpsSegments],selectedLabel=defs.find(([key])=>key===hpOpsCustomerGroup)?.[1]||'All';
 const groups=defs.map(([key,label])=>'<button type="button" data-hp-ops-customer-group="'+key+'" data-desk-filter="'+key+'" aria-pressed="'+(hpOpsCustomerGroup===key)+'">'+label+' <span>'+deskNum(list.filter(x=>hpOpsCustomerMatches(x,p,key)).length)+'</span></button>').join('');
 const scoped=list.filter(x=>hpOpsCustomerMatches(x,p,hpOpsCustomerGroup));
 const controls=hpOpsCustomerActions.map(([key,label])=>'<option value="'+key+'" '+(deskFilter===key?'selected':'')+'>'+label+(key==='all'?'':' ('+deskNum(scoped.filter(x=>hpOpsCustomerMatches(x,p,key)).length)+')')+'</option>').join('');
 const total=deskNum(list.length)+' '+(list.length===1?'customer':'customers');
 return '<section class="hp-ops hp-ops-directory"><header class="hp-ops-directory-head"><div class="hp-ops-directory-intro"><p class="hp-ops-directory-kicker">LOYALTY DIRECTORY</p><h1 tabindex="-1">Customers</h1><p><strong>'+total+'</strong><span> · '+(deskCustomerSamples?'Sample data':'Practice workspace')+'</span></p></div><div class="hp-ops-directory-header-actions"><button type="button" class="hp-ops-download" data-hp-ops-csv="customers" '+(deskCustomerSamples?'disabled':'')+'>'+hpOpsGlyph('download')+'Download the list</button></div></header>'+
 '<section class="hp-ops-directory-panel" aria-label="Customer list">'+
 '<div class="hp-ops-directory-tools"><label class="hp-ops-search">'+hpOpsGlyph('search')+'<input id="desk-search" type="search" aria-label="Find a customer by name, phone, email or card number" placeholder="Find a name or card number" maxlength="160" value="'+esc(deskSearch)+'"></label><label class="hp-ops-sort">Sort by<select id="desk-customer-sort" aria-label="Sort customers">'+[['recent','Recent visit'],['name','Name'],['stamps','Most stamps']].map(([value,label])=>'<option value="'+value+'" '+(deskCustomerSort===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label class="hp-ops-sort hp-customers-status">Visit or reward status<select id="hp-ops-customer-status">'+controls+'</select></label></div>'+
 '<p class="hp-customers-group-label" id="hp-customers-group-label">Quick groups</p><div class="hp-ops-directory-filters" role="group" aria-labelledby="hp-customers-group-label">'+groups+'</div><p class="hp-customers-group-note"><strong>'+esc(selectedLabel)+'</strong> · '+deskNum(scoped.length)+' '+(scoped.length===1?'customer':'customers')+(hpOpsSegmentHelp[hpOpsCustomerGroup]?' · '+esc(hpOpsSegmentHelp[hpOpsCustomerGroup]):'')+'</p><div id="hp-ops-customer-results">'+hpOpsCustomerContent(d,p)+'</div></section><div class="hp-ops-directory-foot"><p class="hp-ops-caption">Spend reflects only amounts recorded on confirmed practice visits.</p><div class="hp-ops-directory-examples">'+
 (!deskCustomerSamples&&!d.members.maya?'<button class="desk-btn desk-btn-alt" type="button" data-profile-example>Open Maya’s example</button>':'')+
 '<button type="button" class="desk-btn desk-btn-alt" data-customer-fixtures aria-pressed="'+deskCustomerSamples+'">'+(deskCustomerSamples?'Back to practice customers':'Try 1,000 sample customers')+'</button>'+(deskCustomerSamples?'<small>Generated samples cannot be changed at the till or exported.</small>':'')+'</div></div></section>';
}
function hpOpsRefreshCustomers(){
 const results=root.querySelector('#hp-ops-customer-results');
 if(results)results.innerHTML=hpOpsCustomerContent(getDesk(),deskProgram());
}
document.addEventListener('input',e=>{if(e.target.id==='desk-search')hpOpsRefreshCustomers();});
document.addEventListener('change',e=>{
 if(e.target.id==='desk-customer-sort')hpOpsRefreshCustomers();
 if(e.target.id==='hp-ops-customer-status'){deskFilter=e.target.value;deskCustomerPage=1;hpOpsRefreshCustomers();}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b||!location.hash.startsWith('#dashboard/customers'))return;
 if(b.dataset.customerPage){hpOpsRefreshCustomers();root.querySelector('[data-customer-page="'+b.dataset.customerPage+'"]:not(:disabled)')?.focus();}
 if(b.dataset.hpOpsCsv!=='customers')return;
 if(deskCustomerSamples){deskNotice='Generated sample contacts cannot be exported. Switch back to practice customers first.';drawDesk();return;}
 hpOpsCsv('huhperks-practice-customers.csv',[['Mode','Name','Card number','Confirmed visits','Stamps','Reward ready','Recorded spend'],...hpOpsCustomerFiltered(getDesk(),deskProgram()).map(x=>['Practice',x.name,x.code,x.visits,x.balance,rdy(x,deskProgram())?'Yes':'No',x.spend])]);
});
