/* Reference-informed practice merchant operations. No live Wallet, payments or messaging. */
const hpOpsGlyph=(type)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({scan:'<path d="M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 12h10"/>',search:'<circle cx="10.5" cy="10.5" r="5.6"/><path d="m15 15 5 5"/>',arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>'}[type]||'')+'</svg>';
const hpOpsTime=(t)=>{if(!t||!Number.isFinite(Date.parse(t)))return 'Not visited';const age=Math.max(0,Date.now()-Date.parse(t));if(age<60000)return 'Just now';if(age<3600000)return Math.floor(age/60000)+' min ago';if(age<86400000)return Math.floor(age/3600000)+' h ago';if(age<172800000)return 'Yesterday';return savedDate(t,true);};
const hpOpsShift=(date,delta)=>{const a=new Date(date+'T12:00:00Z');a.setUTCDate(a.getUTCDate()+delta);return a.toISOString().slice(0,10)};
const hpOpsCode=(person)=>person?.code||demoPeople.find(x=>x.id===person?.id)?.code||profileCards[person?.id]||'';
const hpOpsPractice=(d,id)=>d.members[id]||null;
const hpOpsVisit=(e)=>e.type==='stamp'&&!e.void;
const hpOpsWheel=(p)=>'<span class="hp-ops-wheel">'+deskShopGlyph(p)+'</span>';
const hpOpsLiveRow=(data)=>'<p class="hp-ops-caption">'+data+'</p>';
const hpOpsEventNames={join:'New card',stamp:'Paid visit',redeem:'Reward given',void:'Stamp corrected',cycle:'New card cycle'};
function hpOpsActivity(d,events){
 return events.length?'<ol class="hp-ops-events">'+events.map(e=>{
   const person=demoPeople.find(x=>x.id===e.id);
   return '<li><span><strong>'+esc(person?.name||'Practice member')+'</strong><span>'+esc(e.type==='stamp'&&e.quantity>1?e.quantity+' stamps':e.type==='join'&&e.welcomeStamp===1?'New card · 1 welcome stamp':hpOpsEventNames[e.type]||'Activity')+(e.void?' · voided':'')+'</span></span><time datetime="'+esc(e.time)+'">'+esc(hpOpsTime(e.time))+'</time></li>';
 }).join('')+'</ol>':'<p class="hp-ops-caption" role="status">No practice activity recorded yet.</p>';
}
let hpOpsFind='';
function hpOpsCounterRows(d,p){
 const q=hpOpsFind.toLowerCase().trim();
 const people=demoPeople.filter(x=>!q||[x.name,hpOpsCode(x),hpOpsPractice(d,x.id)?.email,hpOpsPractice(d,x.id)?.phone].filter(Boolean).join(' ').toLowerCase().includes(q));
 return people.length?people.map(x=>{
  const m=hpOpsPractice(d,x.id), last=d.events.find(e=>e.id===x.id&&hpOpsVisit(e));
  return '<button type="button" class="hp-ops-counter-member" data-desk-person="'+esc(x.id)+'" aria-pressed="'+(x.id===d.id)+'"><span><strong>'+esc(x.name)+'</strong><small>'+esc(m?(last?hpOpsTime(last.time):'Card saved'):'Sample card not saved')+'</small></span>'+(m&&rdy(m,p)?'<span class="hp-ops-badge is-ready">Reward ready</span>':m?'<span class="hp-ops-badge">'+m.balance+'/'+p.count+' stamps</span>':'')+'</button>';
 }).join(''):'<p class="hp-ops-caption" role="status">No practice customers match.</p>';
}
let hpCounterWalletDevice='';
function hpOpsCounterWallet(p,person,member){
 const platform=hpCounterWalletDevice||deskCardView;
 const balance=Math.max(0,Math.min(p.count,member?.balance||0));
 return '<section class="hp-ops-counter-preview" aria-labelledby="counter-wallet-title"><div class="hp-ops-counter-preview-head"><h3 id="counter-wallet-title">Customer Wallet preview</h3><div role="group" aria-label="Counter Wallet platform">'+[['android','Google Wallet'],['apple','Apple Wallet']].map(([key,title])=>'<button type="button" data-hp-ops-wallet="'+key+'" aria-pressed="'+(platform===key)+'">'+title+'</button>').join('')+'</div></div><div class="hp-ops-counter-device">'+studioFrame(studioAppearance(p),{editor:true,interactive:false,googleViewport:true,platform,balance,redeemed:!!member?.redeemed,memberName:person.name,memberCode:hpOpsCode(person)||'Practice card',illustrativeQr:true})+'</div><p class="hp-ops-caption">'+(member?'Shows the selected practice card using your saved design. No Wallet pass is changed.':'Preview only. This practice card hasn’t been saved yet.')+'</p></section>';
}
function huhOpsCounter(d,p){
 const pick=demoPeople.find(x=>x.id===d.id)||demoPeople[0],member=deskMember(d,pick.id),open=d.open;
 const tx=open?.id===pick.id?open:null,blocked=open?.status==='ready'&&open.id!==pick.id,full=member&&member.balance>=p.count;
 const latest=member&&d.events.find(e=>e.id===pick.id&&hpOpsVisit(e)&&e.cycle===member.cycle);
 const today=d.events.filter(e=>deskDay(e.time)===deskDay());
 const trail=d.events.slice(0,10);
 return '<section class="hp-ops hp-ops-counter"><h1 class="sr-only" tabindex="-1">Counter</h1><div class="hp-ops-counter-grid"><div class="hp-ops-counter-left">'+
 '<button type="button" class="hp-ops-scan" data-hp-ops-scan><span class="hp-ops-scan-icon">'+hpOpsGlyph('scan')+'</span><span><strong>Scan a card</strong><small>Try a sample card code. It won’t stamp until you confirm payment.</small></span></button>'+
 '<a class="hp-ops-station-link" href="#station"><span class="hp-ops-station-icon">'+hpOpsGlyph('scan')+'</span><span><strong>Counter tablet</strong><small>Show a new practice QR every 20 seconds</small></span><span aria-hidden="true">›</span></a>'+
 '<section class="hp-ops-card hp-ops-counter-today"><div class="hp-ops-section-title"><h2>Today at the counter</h2>'+deskLink('Rehearse a visit','rehearsal',true)+'</div><dl class="hp-ops-till-stats">'+[['Visits',today.filter(hpOpsVisit).length],['New cards',today.filter(e=>e.type==='join').length],['Rewards given',today.filter(e=>e.type==='redeem').length]].map(([label,n])=>'<div><dt>'+label+'</dt><dd>'+deskNum(n)+'</dd></div>').join('')+'</dl><h3>Recent activity</h3>'+hpOpsActivity(d,trail)+'</section></div>'+
 '<div class="hp-ops-counter-right"><section class="hp-ops-card hp-ops-finder"><h2>Find a customer</h2><label class="hp-ops-search">'+hpOpsGlyph('search')+'<input type="search" id="hp-ops-counter-search" value="'+esc(hpOpsFind)+'" maxlength="160" placeholder="Name or card number" aria-label="Find a customer"></label><div id="hp-ops-counter-members" aria-live="polite">'+hpOpsCounterRows(d,p)+'</div></section>'+
 '<section id="hp-ops-checkout" class="hp-ops-card counter-controls" tabindex="-1"><div class="hp-ops-section-title"><div><p class="hp-ops-kicker">Selected customer</p><h2>'+esc(pick.name)+'</h2></div><span class="hp-ops-badge">'+esc(hpOpsCode(pick)||'Practice card')+'</span></div>'+
 '<div class="desk-counter-flow">'+(!member?'<h3>Save their practice card</h3>'+hpOpsLiveRow('This creates a demo member. No stamp is added.')+deskButton('Save sample customer card','join'):'<h3>'+member.balance+' / '+p.count+' stamps</h3>'+hpOpsLiveRow(esc(p.rule))+
 (member.redeemed?'<p class="desk-pill">Reward redeemed</p>'+deskButton('Start next reward cycle','cycle',{alt:true}):full?'<p class="hp-ops-badge is-ready">Reward ready</p><div class="desk-actions">'+deskButton('Redeem reward','redeem')+'</div>':tx?.status==='ready'?'<p>Checkout #'+tx.serial+' is open. Confirm only after the qualifying visit is paid.</p><div class="desk-actions">'+deskButton('Confirm paid visit','stamp')+deskButton('Cancel open checkout','cancel',{alt:true})+'</div>':tx?.status==='stamped'?'<p>Checkout #'+tx.serial+' is recorded.</p><div class="desk-actions">'+deskButton('Recorded','stamp',{off:true})+deskButton('Open next checkout','checkout',{alt:true})+'</div>':'<p>No checkout open for this member.</p>'+(blocked?'<div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-desk-open-person="'+esc(open.id)+'">Return to open checkout</button>'+deskButton('Cancel open checkout','cancel',{alt:true})+'</div>':deskButton('Open checkout','checkout')))+
 (latest&&!member.redeemed?'<div class="desk-quiet-action">'+deskButton('Undo last stamp','undo',{alt:true})+'</div>':''))+'</div>'+
 hpOpsCounterWallet(p,pick,member)+(full&&!member.redeemed?celebrationMoment(p,celebrationSaved(),celebrationJustUnlocked,pick.name.split(' ')[0],member.visits):'')+'</section></div></div>'+
 '<dialog class="hp-ops-dialog" id="hp-ops-scan-dialog" aria-labelledby="hp-ops-scan-title"><form id="hp-ops-scan-form"><h2 id="hp-ops-scan-title">Scan a practice card</h2><p>Use your camera or enter a card number such as <b>'+esc(hpOpsCode(pick)||'HP-0248')+'</b>. Finding a card does not add a stamp.</p><div class="hp-ops-camera"><video data-hp-ops-video playsinline muted autoplay hidden aria-label="Private camera preview"></video><button type="button" class="desk-btn desk-btn-alt" data-hp-ops-camera>Enable camera</button><p class="hp-ops-camera-status" aria-live="polite" data-hp-ops-camera-status></p></div><label>Card number<input name="code" required maxlength="45" autocomplete="off"></label><p class="hp-ops-error" role="status" data-hp-ops-scan-error></p><div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-hp-ops-close-scan>Cancel</button><button type="submit" class="desk-btn">Find card</button></div></form></dialog></section>';
}
const hpOpsCsv=(name,rows)=>{
 const cell=v=>'"'+String(v??'').replace(/^[\u0000-\u0020]*[=+\-@]|\u0009|\u000d/g,(x,i)=>i===0?"'"+x:' ').replace(/"/g,'""')+'"';
 const file=new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
};
let hpOpsDays=30,hpOpsWeek='',hpOpsReturnDays=30,hpOpsCustomRange=null;
function hpOpsRange(start,end,today){
 const valid=date=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&date>='1900-01-01'&&Number.isFinite(Date.parse(date))&&hpOpsShift(date,0)===date;
 if(!valid(start)||!valid(end)||start>end||end>today)return null;
 return {start,end,days:1+(Date.parse(end)-Date.parse(start))/86400000};
}
function hpOpsReportSelection(today){
 return hpOpsCustomRange&&hpOpsRange(hpOpsCustomRange.start,hpOpsCustomRange.end,today)
  ||{start:hpOpsShift(today,1-hpOpsDays),end:today,days:hpOpsDays};
}
function hpOpsSelectedReport(source,today){
 const range=hpOpsReportSelection(today);
 return hpOpsReport(source.ledger,range.days,range.end,hpOpsReturnDays,source.goal,today);
}
function hpOpsDateDialog(report,today){
 const date=(label,name,value)=>'<label>'+label+'<input type="date" name="'+name+'" value="'+value+'" min="1900-01-01" max="'+today+'" required></label>';
 return '<dialog class="hp-ops-dialog hp-num-date-dialog" id="hp-num-date-dialog" aria-labelledby="hp-num-date-title"><form id="hp-num-date-form"><h2 id="hp-num-date-title">Custom date range</h2><p>Choose the first and last day to include.</p><div class="hp-num-date-fields">'+date('Start date','start',report.start)+date('End date','end',report.end)+'</div><p class="hp-ops-error" role="status" data-hp-num-date-error></p><div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-hp-num-date-cancel>Cancel</button><button type="submit" class="desk-btn">Apply dates</button></div></form></dialog>';
}
const hpOpsSampleGoal=6;
let hpOpsSampleCache;
function hpOpsSampleLedger(end){
 if(hpOpsSampleCache?.end===end)return hpOpsSampleCache;
 const members={},events=[];
 let sequence=1,seed=108021;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const int=(lo,hi)=>lo+Math.floor(random()*(hi-lo+1));
 const time=(day,h,m=0)=>day+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00Z';
 for(let i=1;i<=1000;i++){
  const id='sample-'+String(i).padStart(4,'0'),age=int(0,179),joined=hpOpsShift(end,-age);
  const m=members[id]={visits:0,balance:0,cycle:1,redeemed:false,practice:true};
  events.push({id,type:'join',time:time(joined,11,int(0,50))});
  const lane=random();
  if(lane<.11)continue;
  const length=lane<.29?1:lane<.46?int(2,5):lane<.64?int(2,8):int(10,26);
  let day=hpOpsShift(joined,lane<.80?int(0,8):int(0,17)),locked=false;
  for(let attempt=0;attempt<length&&day<=end&&!locked;attempt++){
   const serial=sequence++,at=time(day,day===end?12:int(13,20),int(0,59));
   const e={id,type:'stamp',time:at,serial,quantity:1,cycle:m.cycle,goal:hpOpsSampleGoal};
   if(random()<.89){e.currency='EUR';e.cents=([360,395,450,475,550,625,720,850,1020,1240][int(0,9)])+int(0,4)*10;}
   if(random()<.017){
    events.push({...e,void:true},{id,type:'void',time:time(day,21,30),serial,cycle:m.cycle});
   }else{
    m.visits++;
    if(!locked){
     m.balance++;
     e.balanceAfter=m.balance;
     if(m.balance===hpOpsSampleGoal){
      const redeemOn=hpOpsShift(day,int(1,12));
      if(random()<.63&&redeemOn<=end){
       events.push({id,type:'redeem',time:time(redeemOn,12,20),cycle:m.cycle});
       m.balance=0;m.cycle++;
       events.push({id,type:'cycle',time:time(redeemOn,12,21),cycle:m.cycle});
       day=redeemOn;
      }else locked=true;
     }
    }
    events.push(e);
   }
   day=hpOpsShift(day,lane<.46?int(7,46):lane<.64?int(3,14):int(4,17));
  }
 }
 return hpOpsSampleCache={end,members,events};
}
function hpOpsNumbersSource(practice,goal,end,hash){
 const sample=hash==='#dashboard/numbers/sample';
 return {sample,ledger:sample?hpOpsSampleLedger(end):practice,goal:sample?hpOpsSampleGoal:goal};
}
function hpOpsSampleLabel(id){
 return /^sample-\d{4}$/.test(id)?'Sample customer '+Number(id.slice(7)):null;
}
function hpOpsOrderedEvents(events,end){
 return (events||[]).filter(e=>e.id&&e.time&&Number.isFinite(Date.parse(e.time)))
  .map(e=>({...e,day:deskDay(e.time)})).filter(e=>e.day<=end).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
}
function hpOpsValidPaid(items){
 // A voided original checkout remains void even if another copy appears in the ledger.
 const key=e=>e.id+':'+e.serial;
 const voidKeys=new Set(items.filter(e=>['void','stamp'].includes(e.type)&&(e.type==='void'||e.void)&&Number.isInteger(e.serial)).map(key));
 const seen=new Set();
 return items.filter(e=>{
  if(!hpOpsVisit(e))return false;
  if(!Number.isInteger(e.serial))return true;
  const k=key(e);if(voidKeys.has(k)||seen.has(k))return false;seen.add(k);return true;
 });
}
function hpOpsLastPaid(events,end=deskDay()){
 const map=new Map();
 for(const event of hpOpsValidPaid(hpOpsOrderedEvents(events,end)))map.set(event.id,event);
 return map;
}
function hpOpsReport(d,days=hpOpsDays,end=deskDay(),returnDays=hpOpsReturnDays,goal=0,asOf=end){
 const start=hpOpsShift(end,1-days),prev=hpOpsShift(start,-days),prevEnd=hpOpsShift(start,-1);
 const items=hpOpsOrderedEvents(d.events,asOf),paid=hpOpsValidPaid(items);
 const within=(e,a,b)=>e.day>=a&&e.day<=b;
 const period=paid.filter(e=>within(e,start,end)),previous=paid.filter(e=>within(e,prev,prevEnd)),events=items.filter(e=>within(e,start,end));
 const counts=entries=>new Set(entries.map(e=>e.id));
 const known=new Map();
 for(const event of paid){if(!known.has(event.id))known.set(event.id,[]);known.get(event.id).push(event);}
 const customers=counts(period),earlier=counts(previous);
 let returning=0,newPeople=0,regulars=0;
 // Today is a partial day. Historical end dates, by contrast, are complete.
 const firstEnd=hpOpsShift(end,-returnDays-(end===asOf?1:0)),firstStart=hpOpsShift(firstEnd,1-days);
 const prevFirstStart=hpOpsShift(firstStart,-days),prevFirstEnd=hpOpsShift(firstStart,-1);
 const mature=[],priorMature=[],joinByMember=new Map();
 for(const e of items)if(e.type==='join'&&!e.void&&!joinByMember.has(e.id))joinByMember.set(e.id,e);
 const cohorts=new Map();
 for(const [id,join] of joinByMember){
  if(!within(join,start,end))continue;
  const w=hpOpsShift(join.day,-((new Date(join.day+'T12:00:00Z').getUTCDay()+6)%7));
  const row=cohorts.get(w)||{week:w,joined:0,first:0,second:0,customers:[]};
  const since=(known.get(id)||[]).filter(e=>Date.parse(e.time)>=Date.parse(join.time));
  const first=since[0],second=first&&since.find(e=>e.day>first.day);
  row.joined++;if(first)row.first++;if(second)row.second++;
  row.customers.push({id,first:first?.day,second:second?.day});cohorts.set(w,row);
 }
 for(const [id,list] of known){
  const first=list[0],second=list.find(e=>e.day>first.day),fourth=list[3];
  if(customers.has(id)){if(first.day<start)returning++;else newPeople++;}
  if(fourth&&within(fourth,start,end))regulars++;
  const row={id,first:first.day,second:second?.day,returned:!!second&&second.day<=hpOpsShift(first.day,returnDays)};
  if(within(first,firstStart,firstEnd))mature.push(row);
  else if(within(first,prevFirstStart,prevFirstEnd))priorMature.push(row);
 }
 const earned=new Map(),redeemed=new Map();
 const cycleKey=e=>e.id+':'+e.cycle;
 for(const e of paid)if(Number.isInteger(e.cycle)&&Number.isInteger(e.goal)&&e.goal>0&&e.balanceAfter>=e.goal&&!earned.has(cycleKey(e)))earned.set(cycleKey(e),e);
 let legacyRedeemed=0;
 for(const e of items)if(e.type==='redeem'&&!e.void){
  if(!Number.isInteger(e.cycle)){if(within(e,start,end))legacyRedeemed++;continue;}
  if(!redeemed.has(cycleKey(e)))redeemed.set(cycleKey(e),e);
 }
 const waiting=[];
 for(const [id,m] of Object.entries(d.members||{})){
  if(!(goal>0&&m.balance>=goal&&!m.redeemed))continue;
  const at=earned.get(cycleKey({id,cycle:m.cycle}));
  const age=at&&!redeemed.has(cycleKey(at))?Math.round((Date.parse(asOf+'T12:00:00Z')-Date.parse(at.day+'T12:00:00Z'))/86400000):null;
  waiting.push({id,age});
 }
 waiting.sort((a,b)=>(b.age??-1)-(a.age??-1)||a.id.localeCompare(b.id));
 const buckets=[],step=days<=7?1:7*Math.ceil(days/91);
 for(let day=start;day<=end;day=hpOpsShift(day,step)){
  const right=[hpOpsShift(day,step-1),end].sort()[0];
  const old=hpOpsShift(day,-days),oldRight=hpOpsShift(right,-days);
  buckets.push({day,right,visits:period.filter(e=>within(e,day,right)).length,previous:previous.filter(e=>within(e,old,oldRight)).length});
 }
 const corrected=new Set();
 const voided=events.filter(e=>{
  if(e.type!=='void'||e.void)return false;
  if(!Number.isInteger(e.serial))return true;
  const k=e.id+':'+e.serial;if(corrected.has(k))return false;
  corrected.add(k);return true;
 }).length;
 const cohortRows=[...cohorts.values()].sort((a,b)=>b.week.localeCompare(a.week));
 return {start,end,prev,prevEnd,firstStart,firstEnd,prevFirstStart,prevFirstEnd,returnDays,
 mature,priorMature,eligible:mature.length,repeated:mature.filter(x=>x.returned).length,cohortRows,waiting,
 oldWaiting:waiting.filter(x=>x.age!==null&&x.age>=14),
 earned:[...earned.values()].filter(e=>within(e,start,end)).length,
 events,stamps:period.reduce((n,e)=>n+(Number.isInteger(e.quantity)&&[1,2,3].includes(e.quantity)?e.quantity:1),0),visits:period.length,previousVisits:previous.length,active:customers.size,
 returning,newPeople,prior:earlier.size,regulars,buckets,spent:profileSpent(period),amountCount:period.filter(profilePurchase).length,
 joins:cohortRows.reduce((n,x)=>n+x.joined,0),
 rewards:[...redeemed.values()].filter(e=>within(e,start,end)).length+legacyRedeemed,
 voided};
}
function hpOpsClass(member,last,end=deskDay()){
 if(!member.visits)return 'new';
 const gap=last?Math.round((Date.parse(end+'T12:00:00Z')-Date.parse(deskDay(last.time)+'T12:00:00Z'))/86400000):0;
 if(gap>60)return 'lapsed';
 if(gap>30)return 'at_risk';
 if(member.visits>=4)return 'regular';
 if(member.visits>=2)return 'returning';
 return 'new';
}
const hpOpsSegments=[['regular','Regulars'],['returning','Coming back'],['new','New'],['at_risk','Slipping away'],['lapsed','Gone quiet']];
const hpOpsSegmentHelp={regular:'4 or more paid visits',returning:'2–3 paid visits',new:'0–1 paid visits',at_risk:'Last paid visit 31–60 days ago',lapsed:'Last paid visit 61+ days ago'};
const hpOpsSegmentHref=(key,sample=false)=>deskHref('customers/'+(sample?'sample/':'')+key);
const hpOpsPeoplePageSize=10,hpOpsPeopleLists=new Map();
const hpOpsPeopleSearch=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
function hpOpsPeoplePage(rows,query='',page=1){
 const terms=hpOpsPeopleSearch(query).split(/\s+/).filter(Boolean);
 const matches=terms.length?rows.filter(row=>terms.every(term=>row.search.includes(term))):rows;
 const total=matches.length,pages=Math.max(1,Math.ceil(total/hpOpsPeoplePageSize));
 const current=Math.min(pages,Math.max(1,Number.isInteger(page)?page:1));
 const offset=(current-1)*hpOpsPeoplePageSize;
 return {current,pages,total,from:total?offset+1:0,to:Math.min(total,offset+hpOpsPeoplePageSize),rows:matches.slice(offset,offset+hpOpsPeoplePageSize)};
}
function hpOpsPeopleRows(view){
 if(!view.rows.length)return '<p class="hp-ops-caption hp-num-people-empty">'+(view.query?'No customers match your search.':'No customers in this breakdown.')+'</p>';
 return '<ul class="hp-num-people">'+view.rows.map(x=>'<li>'+(x.href?'<a href="'+esc(x.href)+'">'+esc(x.label)+'</a>':'<span>'+esc(x.label)+'</span>')+'<span>'+x.detail+'</span></li>').join('')+'</ul>';
}
function hpOpsPeopleRange(v){return v.total?'Showing '+deskNum(v.from)+'–'+deskNum(v.to)+' of '+deskNum(v.total)+' '+(v.total===1?'customer':'customers'):'0 customers';}
function hpOpsPeopleView(state){
 const view=hpOpsPeoplePage(state.rows,state.query,state.page);state.page=view.current;view.query=hpOpsPeopleSearch(state.query);return view;
}
function hpOpsNumberPeople(key,rows,render,scope){
 const prior=hpOpsPeopleLists.get(key),keep=prior?.scope===scope;
 const state={scope,query:keep?prior.query:'',page:keep?prior.page:1,rows:rows.map(x=>{
  const person=demoPeople.find(person=>person.id===x.id);
  const label=person?.name||hpOpsSampleLabel(x.id)||'Practice customer';
  return {label,href:person?profileHref(encodeURIComponent(x.id)):'',detail:render(x),search:hpOpsPeopleSearch([label,x.id,person?hpOpsCode(person):''].join(' '))};
 })};
 hpOpsPeopleLists.set(key,state);
 if(!rows.length)return '<p class="hp-ops-caption hp-num-people-empty">No customers in this breakdown.</p>';
 const v=hpOpsPeopleView(state);
 const title=key==='cohort'?'Search return cohort':'Search customers with rewards waiting';
 const area=key==='cohort'?'Return cohort':'Rewards waiting';
 const pager=(where,live)=>'<nav class="hp-num-pager" aria-label="'+area+' pagination ('+where+')">'+
 '<button type="button" class="desk-btn desk-btn-alt" data-hp-people-page="-1" '+(v.current===1?'disabled':'')+' aria-label="Previous page"><span aria-hidden="true">‹</span></button>'+
 '<span class="hp-num-page-position" '+(live?'aria-live="polite" aria-atomic="true" ':'')+'data-hp-people-position>Page '+v.current+' of '+v.pages+'</span>'+
 '<button type="button" class="desk-btn desk-btn-alt" data-hp-people-page="1" '+(v.current===v.pages?'disabled':'')+' aria-label="Next page"><span aria-hidden="true">›</span></button></nav>';
 return '<div class="hp-num-people-panel" data-hp-people="'+key+'">'+
 '<div class="hp-num-people-head"><div class="hp-num-people-tools"><label for="hp-num-people-'+key+'">'+title+'</label><input id="hp-num-people-'+key+'" data-hp-people-search type="search" maxlength="100" placeholder="Name or card number" autocomplete="off" value="'+esc(state.query)+'"></div>'+pager('top',true)+'</div>'+
 '<div class="hp-num-people-range" data-hp-people-range>'+hpOpsPeopleRange(v)+'</div><div data-hp-people-results>'+hpOpsPeopleRows(v)+'</div>'+
 '<div class="hp-num-people-footer"><span aria-hidden="true" data-hp-people-range>'+hpOpsPeopleRange(v)+'</span>'+pager('bottom',false)+'</div></div>';
}
function hpOpsRefreshPeople(panel){
 const state=panel&&hpOpsPeopleLists.get(panel.dataset.hpPeople);if(!state)return;
 const v=hpOpsPeopleView(state);
 panel.querySelector('[data-hp-people-results]').innerHTML=hpOpsPeopleRows(v);
 panel.querySelectorAll('[data-hp-people-range]').forEach(x=>x.textContent=hpOpsPeopleRange(v));
 panel.querySelectorAll('[data-hp-people-position]').forEach(x=>x.textContent='Page '+v.current+' of '+v.pages);
 panel.querySelectorAll('[data-hp-people-page="-1"]').forEach(x=>x.disabled=v.current===1);
 panel.querySelectorAll('[data-hp-people-page="1"]').forEach(x=>x.disabled=v.current===v.pages);
}

function hpOpsNiceVisitScale(buckets){
 const peak=Math.max(0,...buckets.flatMap(b=>[b.visits,b.previous])), raw=Math.max(1,peak/4);
 const power=10**Math.floor(Math.log10(raw));
 const step=Math.ceil([1,2,2.5,3,4,5,6,8,10].find(n=>n*power>=raw)*power);
 return [step*4,step*3,step*2,step,0];
}
function hpOpsRatio(n,d){return d>0?Math.round(n/d*100):null;}
function hpOpsRateDifference(n,d,previous,base){
 return d>0&&base>0?Math.round((n/d-previous/base)*1000)/10:null;
}
function huhOpsNumbers(d,p){
 const today=deskDay(),source=hpOpsNumbersSource(d,p.count,today,location.hash),sample=source.sample;
 d=source.ledger;
 const report=hpOpsSelectedReport(source,today),custom=hpOpsCustomRange!==null;
 const ticks=hpOpsNiceVisitScale(report.buckets),peak=ticks[0],selected=report.buckets.find(x=>x.day===hpOpsWeek)||report.buckets.at(-1),rate=report.eligible?Math.round(report.repeated/report.eligible*100):null;
 const distribution=Object.fromEntries(hpOpsSegments.map(([k])=>[k,0]));
 const lastById=hpOpsLastPaid(d.events,today);
 for(const [id,m] of Object.entries(d.members))distribution[hpOpsClass(m,lastById.get(id),today)]++;
 const cards=Object.keys(d.members).length,amounts=Object.entries(report.spent).sort(([a],[b])=>a.localeCompare(b)),horizon=report.returnDays;
 const lines={
 'hp-num-retention':'<path d="M5 10a7 7 0 1 1 1.4 7.6M5 5v5h5"/>',
 'hp-num-visit-trend':'<path d="M5 19v-5m7 5V9m7 10V5"/>',
 'hp-num-rewards':'<path d="M4 10h16v4H4zm2 4v7h12v-7m-6-4v11m0-11H8a2 2 0 1 1 2-2c0 1 2 2 2 2Zm0 0h4a2 2 0 1 0-2-2c0 1-2 2-2 2Z"/>'
 };
 const changeLabel={'hp-num-retention':'View return details','hp-num-visit-trend':'View visit trend','hp-num-rewards':'View rewards'};
 const arrow='<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4"/></svg>';
 const returnGauge=rate===null?'':'<span class="hp-num-gauge" aria-hidden="true"><svg viewBox="0 0 126 78"><path d="M12 65a51 51 0 0 1 102 0" pathLength="100"/>'+(rate>0?'<path class="hp-num-gauge-value" d="M12 65a51 51 0 0 1 102 0" pathLength="100" stroke-dasharray="'+rate+' 100"/>':'')+'</svg></span>';
 const metric=(title,val,sub,tone,section)=>'<article class="hp-ops-number" data-tone="'+tone+'"><div class="hp-num-metric-top"><h2>'+title+'</h2><span class="hp-num-metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+lines[section]+'</svg></span></div><strong>'+val+'</strong>'+(section==='hp-num-retention'?returnGauge:'')+'<small>'+sub+'</small><button type="button" class="hp-num-jump" data-hp-num-jump="'+section+'">'+changeLabel[section]+arrow+'</button></article>';
 const fmt=day=>savedDate(day+'T12:00:00Z',true);
 const dateRange=(start,end)=>{
  if(start.slice(0,4)!==today.slice(0,4)||end.slice(0,4)!==today.slice(0,4)){
   const full=new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
   return full.format(new Date(start+'T12:00:00Z'))+(start===end?'':' to '+full.format(new Date(end+'T12:00:00Z')));
  }
  return fmt(start)+(start===end?'':' to '+fmt(end));
 };
 const label=b=>esc(fmt(b.day)+(b.day===b.right?'':' to '+fmt(b.right)));
 const old=report.oldWaiting.length,eligible=report.eligible,repeat=report.repeated;
 const priorReturn=report.priorMature.filter(x=>x.returned).length,priorN=report.priorMature.length;
 const joins=report.cohortRows.reduce((n,x)=>n+x.joined,0), first=report.cohortRows.reduce((n,x)=>n+x.first,0), second=report.cohortRows.reduce((n,x)=>n+x.second,0);
 const brandIcons={regular:'<path d="m12 3 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',returning:lines['hp-num-retention'],new:'<path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="9"/>',at_risk:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',lapsed:'<path d="M19.5 15A8 8 0 0 1 9 4.5a8.1 8.1 0 1 0 10.5 10.5Z"/>'};
 const glyph=path=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
 const pctText=(n,d)=>new Intl.NumberFormat('en-IE',{style:'percent',maximumFractionDigits:1}).format(n/d);
 const share=n=>cards?pctText(n,cards)+' of cards':'No saved cards';
 const stage=(title,n,previous,i)=>{
  const stepRate=hpOpsRatio(n,previous),fill=i===0?(n?100:0):stepRate??0;
  const comparison=i===0?'All cards saved in period':stepRate===null?'No customers at the previous step':stepRate+'% of '+(i===1?'saved cards':'first visitors');
  return '<li class="hp-num-stage" data-stage="'+i+'"><div class="hp-num-stage-head"><span class="hp-num-step">0'+(i+1)+'</span><span>'+title+'</span><strong>'+deskNum(n)+'</strong></div><div class="hp-num-stage-track" aria-hidden="true"><i style="width:'+fill+'%"></i></div><small>'+comparison+'</small></li>';
 };
 const cohort=(title,dates,n,base,foot)=>{const pct=hpOpsRatio(n,base);
  return '<div class="hp-num-cohort"><span class="hp-num-cohort-label">'+title+'</span><span>'+dates+'</span><div class="hp-num-cohort-value"><strong>'+(pct===null?'—':pctText(n,base))+'</strong><span>'+(base?deskNum(n)+' of '+deskNum(base)+' returned':'No eligible customers')+'</span></div><div class="hp-num-cohort-track" aria-hidden="true"><i style="width:'+(pct??0)+'%"></i></div>'+(foot?'<small>'+foot+'</small>':'')+'</div>';
 };
 const pp=hpOpsRateDifference(repeat,eligible,priorReturn,priorN);
 const comparison=pp===null?'Not enough history to compare':pp===0?'No change vs previous cohort':(pp>0?'+':'−')+Math.abs(pp).toLocaleString('en-IE')+' percentage points vs previous cohort';
 const metricPair=(title,n)=>'<div><dt>'+title+'</dt><dd>'+deskNum(n)+'</dd></div>';
 const wasOpen=id=>root.querySelector('[data-numbers-mode="'+(sample?'sample':'practice')+'"] #'+id)?.open===true;
 const detail=(id,title,content)=>'<details class="hp-num-detail" id="'+id+'" '+(wasOpen(id)?'open':'')+'><summary>'+title+'</summary>'+content+'</details>';
 const peopleScope=(sample?'sample':'practice')+':'+today;
 const cohortScope=peopleScope+':'+report.start+':'+report.end;
 const rewardsOpen=root.querySelector('[data-numbers-mode="'+(sample?'sample':'practice')+'"] #hp-num-reward-people:not([hidden])')!==null;
 const rewardsList=hpOpsNumberPeople('rewards',report.waiting,x=>x.age===null?'Earned date not recorded':x.age===0?'Unlocked today':x.age+' days waiting',peopleScope);

 return '<section class="hp-ops hp-ops-numbers hp-num-editorial hp-num-instrument" aria-label="Practice loyalty analytics" data-numbers-mode="'+(sample?'sample':'practice')+'">'+
 '<div class="hp-num-bento-heading"><header class="hp-ops-report-head"><div class="hp-num-hero-copy"><span class="hp-num-kicker">Loyalty report</span><span class="hp-num-mode-tag">'+(sample?'Fictional sample':'Practice data')+'</span><h1 tabindex="-1">'+(sample?'Numbers for 1,000 customers':'Your numbers')+'</h1><p class="hp-num-intro">'+(sample?'Six months of fictional shop activity.':'Visits, return rates and rewards at a glance.')+'</p></div></header>'+
 '<div class="hp-num-utility"><div class="hp-num-window"><span>Reporting period</span><strong>'+esc(dateRange(report.start,report.end))+'</strong><small>vs '+esc(dateRange(report.prev,report.prevEnd))+(report.end===today?' · Today is partial':'')+'</small></div>'+
 '<div class="hp-num-tools"><div class="hp-ops-period" role="group" aria-label="Period">'+[7,30,90].map(days=>'<button type="button" data-hp-ops-days="'+days+'" aria-pressed="'+(!custom&&hpOpsDays===days)+'">'+days+' days</button>').join('')+'<button type="button" data-hp-num-date aria-pressed="'+custom+'" aria-haspopup="dialog" aria-controls="hp-num-date-dialog">Custom</button></div><button type="button" class="hp-ops-download" data-hp-ops-csv="report">'+hpOpsGlyph('download')+'Export CSV</button></div>'+hpOpsDateDialog(report,today)+'</div></div>'+
  '<div class="hp-ops-number-grid hp-num-key-metrics">'+metric(horizon+'-day second visit',rate===null?'—':rate+'%',eligible?repeat+' of '+eligible+' eligible first-time loyalty customers':'No first visits with a full '+horizon+'-day follow-up','lime','hp-num-retention')+metric('Paid visits',deskNum(report.visits),deskNum(report.active)+' unique '+(report.active===1?'customer':'customers')+' · '+deskNum(report.previousVisits)+' '+(report.previousVisits===1?'visit':'visits')+' in the previous period','ink','hp-num-visit-trend')+metric('Rewards waiting now',report.waiting.length,old?old+' waiting for 14 days or more':'Snapshot of all practice cards','lavender','hp-num-rewards')+'</div>'+
 '<div class="hp-num-sample-bar"><div><strong>'+ (sample?'You’re viewing fictional data':'Explore a populated example')+'</strong><p>'+(sample?'The sample is separate. Your practice data is unchanged.':'See six months of activity from 1,000 fictional customers.')+'</p></div><a class="desk-btn desk-btn-alt" href="#dashboard/numbers'+(sample?'':'/sample')+'">'+(sample?'Back to practice numbers':'Try 1,000 sample customers')+arrow+'</a></div>'+
 '<div class="hp-num-insights">'+
 '<section class="hp-ops-card hp-num-trend-tile" id="hp-num-visit-trend" tabindex="-1"><div class="hp-ops-section-title"><div><h2>Visit trend</h2></div><span class="hp-num-trend-total"><strong>'+deskNum(report.visits)+'</strong><small>paid visits in period</small></span></div><p class="hp-num-legend"><span>Current</span><span>Previous</span></p><div class="hp-num-plot"><div class="hp-num-axis" aria-hidden="true">'+ticks.map(n=>'<span>'+deskNum(n)+'</span>').join('')+'</div><div class="hp-ops-chart hp-num-chart" role="group" aria-label="Paid visits compared with previous period">'+report.buckets.map(b=>'<button type="button" style="--level:'+(b.visits/peak*100)+'%;--prior:'+(b.previous/peak*100)+'%" data-hp-ops-week="'+b.day+'" data-zero-current="'+(b.visits===0)+'" data-zero-prior="'+(b.previous===0)+'" aria-pressed="'+(b===selected)+'" aria-label="'+label(b)+': '+b.visits+' visits, previous '+b.previous+'"><span class="hp-num-plot-count">'+deskNum(b.visits)+'</span><span class="hp-num-bars" aria-hidden="true"><i></i><i></i></span><small>'+esc(fmt(b.day))+'</small></button>').join('')+'</div></div><div class="hp-num-selection" aria-live="polite"><div><strong>'+label(selected)+'</strong><small>'+(selected.right===today?'Includes today (partial day)':'Selected interval')+'</small></div><div><span>Current</span><b>'+deskNum(selected.visits)+'</b></div><div><span>Previous</span><b>'+deskNum(selected.previous)+'</b></div></div></section>'+
 '<section class="hp-ops-card hp-num-funnel-tile"><h2>From card to second visit</h2><p class="hp-ops-caption">Cards saved in this period, tracked through today.</p><ol class="hp-num-stages">'+stage('Card saved',joins,0,0)+stage('First paid visit',first,joins,1)+stage('Second paid visit',second,first,2)+'</ol>'+
 (joins?detail('hp-num-join-cohorts','See weekly sign-up cohorts','<table class="hp-num-cohorts"><thead><tr><th scope="col">Week of</th><th scope="col">Saved</th><th scope="col">First</th><th scope="col">Second</th></tr></thead><tbody>'+report.cohortRows.map(x=>'<tr><th scope="row">'+esc(fmt(x.week))+'</th><td>'+x.joined+'</td><td>'+x.first+'</td><td>'+x.second+'</td></tr>').join('')+'</tbody></table>'):'<p class="hp-ops-caption">No cards were first saved in this period.</p>')+'</section>'+
 '</div>'+
 '<section class="hp-num-quick-groups" aria-labelledby="hp-num-quick-title"><div class="hp-ops-section-title"><div><h2 id="hp-num-quick-title">Find a customer group</h2></div><p class="hp-ops-caption">Current snapshot</p></div><div class="hp-num-quick-links">'+hpOpsSegments.map(([key,text])=>'<a href="'+hpOpsSegmentHref(key,sample)+'" data-segment="'+key+'"><span class="hp-num-group-top"><i>'+glyph(brandIcons[key])+'</i>'+arrow+'</span><span class="hp-num-group-label">'+text+'</span><strong>'+deskNum(distribution[key])+'</strong><span class="hp-num-group-share">'+share(distribution[key])+'</span><small>'+hpOpsSegmentHelp[key]+'</small></a>').join('')+'</div></section>'+
 '<div class="hp-ops-report-grid">'+
 '<section class="hp-ops-card hp-num-span" id="hp-num-retention" tabindex="-1"><div class="hp-ops-section-title"><div><h2>Do customers come back?</h2></div><div class="hp-num-horizon" role="group" aria-label="Return window">'+[30,60].map(n=>'<button type="button" data-hp-num-return="'+n+'" aria-pressed="'+(horizon===n)+'">'+n+' days</button>').join('')+'</div></div><div class="hp-num-retention-note"><span class="hp-num-delta"'+(pp===null?' data-missing':'')+'>'+esc(comparison)+'</span><p class="hp-ops-caption">Only customers with a full follow-up window count.</p></div><div class="hp-num-cohort-compare">'+
 cohort('Current cohort',esc(fmt(report.firstStart)+' to '+fmt(report.firstEnd)),repeat,eligible,eligible?deskNum(eligible-repeat)+' did not return within '+horizon+' days':'')+
 cohort('Previous cohort',esc(fmt(report.prevFirstStart)+' to '+fmt(report.prevFirstEnd)),priorReturn,priorN,'')+'</div>'+
 detail('hp-num-cohort-people','See customers behind this rate ('+eligible+')',hpOpsNumberPeople('cohort',report.mature,x=>esc((x.returned?'Returned '+fmt(x.second):'No return in '+horizon+' days')+' · first visit '+fmt(x.first)),cohortScope+':'+horizon))+'</section>'+
 '<section class="hp-ops-card hp-num-reward-tile" id="hp-num-rewards" tabindex="-1"><h2>Reward activity</h2><p class="hp-ops-caption">Unlocked and redeemed count separate events.</p><dl class="hp-num-ops"><div><dt>Unlocked in period</dt><dd>'+report.earned+'</dd></div><div><dt>Redeemed in period</dt><dd>'+report.rewards+'</dd></div><div><dt>Waiting now</dt><dd>'+report.waiting.length+'</dd></div><div><dt>Of those, waiting 14+ days</dt><dd>'+old+'</dd></div></dl>'+
 '<button type="button" class="hp-num-waiting-open" data-hp-rewards-people="open" aria-expanded="'+rewardsOpen+'" aria-controls="hp-num-reward-people">See customers with rewards waiting ('+report.waiting.length+')'+arrow+'</button></section>'+
 '<section class="hp-ops-card hp-num-spend-tile"><h2>Recorded spend</h2>'+(amounts.length?'<ul class="hp-num-spend">'+amounts.map(([c,v])=>'<li><strong>'+esc(profileCurrency(v,c))+'</strong><span>'+c+'</span></li>').join('')+'</ul>':'<p class="hp-ops-spend">Not recorded</p>')+'<p class="hp-ops-caption">'+report.amountCount+' of '+report.visits+' visits have an entered amount. This isn’t total sales.</p><div class="hp-num-funnel">'+funnelCoverage(report.amountCount,report.visits)+'</div><p class="hp-ops-caption">Currencies are reported separately.</p></section>'+
 '<section class="hp-ops-card hp-num-span hp-num-waiting-panel" id="hp-num-reward-people" aria-labelledby="hp-num-waiting-title" '+(rewardsOpen?'':'hidden')+'><div class="hp-ops-section-title"><h2 id="hp-num-waiting-title" tabindex="-1">Customers with rewards waiting</h2><button class="desk-btn desk-btn-alt" type="button" data-hp-rewards-people="close">Close list</button></div>'+rewardsList+'</section>'+
 '<section class="hp-ops-card hp-ops-segments hp-num-mix-tile"><div class="hp-ops-section-title"><h2>Customer mix now</h2><span>'+deskNum(cards)+(sample?' fictional customers':' practice '+(cards===1?'card':'cards'))+'</span></div><div class="hp-ops-mix" aria-hidden="true">'+hpOpsSegments.filter(([key])=>distribution[key]).map(([key])=>'<i data-segment="'+key+'" style="flex-grow:'+distribution[key]+'"></i>').join('')+'</div><ul>'+hpOpsSegments.map(([key,text])=>'<li><a href="'+hpOpsSegmentHref(key,sample)+'"><span><i data-segment="'+key+'"></i>'+text+'</span><strong>'+deskNum(distribution[key])+'<small>'+share(distribution[key])+'</small></strong></a></li>').join('')+'</ul></section>'+
 '<section class="hp-ops-card hp-num-counter-tile"><h2>At the counter</h2><dl class="hp-num-ops">'+metricPair('First-time loyalty visitors',report.newPeople)+metricPair('Previously visited',report.returning)+metricPair('Reached fourth paid visit',report.regulars)+metricPair('Visits corrected',report.voided)+'</dl></section>'+
 '<details class="hp-ops-card hp-num-method"><summary>How these numbers are worked out</summary><p>'+(sample?'Uses a separate fictional dataset with a six-stamp reward and roughly six months of history. No practice or live records are included.':'Uses this browser’s Stamps practice ledger and the shop’s local calendar.')+' Confirmed checkouts count once, even if several stamps were issued. Voided visits are excluded. “First visit” means the first confirmed visit recorded here, not necessarily a customer’s first-ever shop visit. The change in return rates is calculated before rounding. Earned dates are shown only when a valid checkout recorded the completed card cycle. Other card types, campaign impact and real sales aren’t included.</p></details></div></section>';
}
function funnelCoverage(entered,total){
 return '<div><span>Amount coverage</span><span class="hp-num-funnel-track" aria-hidden="true"><i style="width:'+(total?Math.round(100*entered/total):0)+'%"></i></span><strong>'+(total?Math.round(100*entered/total)+'%':'—')+'</strong></div>';
}
document.addEventListener('input',e=>{
 if(e.target.matches('[data-hp-people-search]')){
  const panel=e.target.closest('[data-hp-people]'),state=hpOpsPeopleLists.get(panel?.dataset.hpPeople);
  if(state){state.query=e.target.value.slice(0,100);state.page=1;hpOpsRefreshPeople(panel);}
  return;
 }
 if(e.target.id!=='hp-ops-counter-search')return;
 hpOpsFind=e.target.value;
 const x=root.querySelector('#hp-ops-counter-members');if(x)x.innerHTML=hpOpsCounterRows(getDesk(),deskProgram());
});
let hpOpsScanSession=null;
function hpOpsStopCamera(dialog){
 const scan=hpOpsScanSession;if(!scan||(dialog&&dialog!==scan.dialog))return;
 hpOpsScanSession=null;clearTimeout(scan.timer);scan.watch.disconnect();
 if(scan.stream)for(const track of scan.stream.getTracks())track.stop();
 scan.video.pause();scan.video.srcObject=null;scan.video.hidden=true;
 scan.button.disabled=false;scan.button.textContent='Enable camera';
}
function hpOpsReadPracticeCard(input){
 if(typeof input!=='string')return null;
 const value=input.trim();
 const code=value===hpPracticeUrl('counter')?hpPracticeMember.code:value.toUpperCase();
 return /^[A-Z0-9-]{1,45}$/.test(code)?demoPeople.find(x=>hpOpsCode(x)&&hpOpsCode(x).toUpperCase()===code)||null:null;
}
function hpOpsAcceptScan(dialog,input){
 const person=hpOpsReadPracticeCard(input);if(!person)return false;
 hpOpsStopCamera(dialog);
 const d=getDesk();d.id=person.id;putDesk();deskNotice='Practice card found. No stamp was added.';dialog.close();drawDesk();root.querySelector('#hp-ops-checkout')?.focus();return true;
}
async function hpOpsStartCamera(dialog){
 const status=dialog.querySelector('[data-hp-ops-camera-status]');
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
  status.textContent='Camera access is not available in this browser. Open the secure preview in your browser, or enter the card number below.';return;
 }
 if(typeof globalThis.jsQR!=='function'){
  status.textContent='The scanner did not load. Refresh the page, or enter the card number below.';return;
 }
 hpOpsStopCamera();
 const video=dialog.querySelector('video'),button=dialog.querySelector('[data-hp-ops-camera]');
 const scan={dialog,video,button,watch:new MutationObserver(()=>{
  if(!dialog.isConnected||!dialog.open)hpOpsStopCamera(dialog);
 })};
 scan.watch.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
 hpOpsScanSession=scan;button.disabled=true;status.textContent='Waiting for camera permission…';
 try{
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:960},height:{ideal:720}},audio:false});
  if(hpOpsScanSession!==scan||!dialog.isConnected||!dialog.open){for(const track of stream.getTracks())track.stop();return;}
  scan.stream=stream;video.srcObject=stream;video.hidden=false;await video.play();
  if(hpOpsScanSession!==scan)return;
  button.textContent='Stop camera';button.disabled=false;
  status.textContent='Point the camera at the practice card QR. The image stays on this device.';
  for(const track of stream.getVideoTracks())track.addEventListener('ended',()=>{
   if(hpOpsScanSession!==scan)return;
   hpOpsStopCamera(dialog);status.textContent='The camera stopped. Enable it again or enter the card number.';
  },{once:true});
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw new Error('Camera frames unavailable');
  const read=()=>{
   if(hpOpsScanSession!==scan)return;
   if(!dialog.open||!dialog.isConnected){hpOpsStopCamera(dialog);return;}
   if(video.readyState>=2&&video.videoWidth&&video.videoHeight){
    try{
     const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
     const w=Math.round(video.videoWidth*scale),h=Math.round(video.videoHeight*scale);
     if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
     ctx.drawImage(video,0,0,w,h);
     const found=globalThis.jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'attemptBoth'});
     ctx.clearRect(0,0,w,h);
     if(found?.data){
      if(hpOpsAcceptScan(dialog,found.data))return;
      status.textContent='That QR is not a HuhPerks practice card. Try the practice QR or enter a card number.';
     }
    }catch{hpOpsStopCamera(dialog);status.textContent='Camera scanning failed. Try again or enter the card number.';return;}
   }
   scan.timer=setTimeout(read,150);
  };
  read();
 }catch(error){
  if(hpOpsScanSession!==scan)return;
  hpOpsStopCamera(dialog);
  status.textContent=error?.name==='NotAllowedError'||error?.name==='SecurityError'?'Camera access was blocked. Allow camera access in your browser, or enter the card number below.':'Could not start the camera. Check that it is available, or enter the card number below.';
 }
}
window.addEventListener('pagehide',()=>hpOpsStopCamera());
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden||!hpOpsScanSession)return;
 const dialog=hpOpsScanSession.dialog;hpOpsStopCamera(dialog);
 dialog.querySelector('[data-hp-ops-camera-status]').textContent='Camera paused while the page was hidden. Enable it again to keep scanning.';
});
document.addEventListener('submit',e=>{
 const f=e.target;
 if(f.id==='hp-num-date-form'){
  e.preventDefault();
  const data=new FormData(f),today=deskDay(),range=hpOpsRange(data.get('start'),data.get('end'),today);
  if(!range){
   f.querySelector('[data-hp-num-date-error]').textContent='Choose a start date on or before the end date.';
   f.elements.end.focus();return;
  }
  hpOpsCustomRange=range;hpOpsWeek='';
  f.closest('dialog').close();
  drawDesk();root.querySelector('[data-hp-num-date]')?.focus({preventScroll:true});return;
 }
 if(f.id!=='hp-ops-scan-form')return;e.preventDefault();
 if(!hpOpsAcceptScan(f.closest('dialog'),String(new FormData(f).get('code')||'')))f.querySelector('[data-hp-ops-scan-error]').textContent='No practice card matches that number.';
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.hpRewardsPeople){
  const panel=root.querySelector('#hp-num-reward-people'),opener=root.querySelector('[data-hp-rewards-people="open"]');
  if(!panel||!opener)return;
  const open=b.dataset.hpRewardsPeople==='open'&&panel.hidden;
  panel.hidden=!open;opener.setAttribute('aria-expanded',String(open));
  (open?panel.querySelector('h2'):opener)?.focus();
  if(open)panel.scrollIntoView({block:'start'});
  return;
 }
 if(b.hasAttribute('data-hp-people-page')){
  const panel=b.closest('[data-hp-people]'),state=hpOpsPeopleLists.get(panel?.dataset.hpPeople);
  if(!state||b.disabled)return;
  state.page+=Number(b.dataset.hpPeoplePage);
  hpOpsRefreshPeople(panel);
  if(b.disabled)b.closest('nav')?.querySelector('[data-hp-people-page]:not([disabled])')?.focus({preventScroll:true});
  return;
 }
 if(b.dataset.hpOpsWallet){
  const platform=b.dataset.hpOpsWallet;
  if(!['android','apple'].includes(platform))return;
  const preview=b.closest('.hp-ops-counter-preview');
  if(!preview)return;
  hpCounterWalletDevice=platform;
  const d=getDesk(),person=demoPeople.find(x=>x.id===d.id)||demoPeople[0];
  preview.outerHTML=hpOpsCounterWallet(deskProgram(),person,deskMember(d,person.id));
  root.querySelector('[data-hp-ops-wallet="'+platform+'"]')?.focus({preventScroll:true});return;
 }
 if(b.hasAttribute('data-hp-ops-scan')){
  const dialog=root.querySelector('#hp-ops-scan-dialog');
  if(dialog&&!dialog.open){dialog.addEventListener('close',()=>hpOpsStopCamera(dialog),{once:true});dialog.showModal();}
  return;
 }
 if(b.hasAttribute('data-hp-ops-camera')){
  const dialog=b.closest('dialog');
  if(hpOpsScanSession?.dialog===dialog){hpOpsStopCamera(dialog);dialog.querySelector('[data-hp-ops-camera-status]').textContent='Camera stopped.';}
  else void hpOpsStartCamera(dialog);return;
 }
 if(b.hasAttribute('data-hp-ops-close-scan')){const dialog=b.closest('dialog');hpOpsStopCamera(dialog);dialog.close();return;}
 if(b.hasAttribute('data-hp-num-date')){
  const dialog=root.querySelector('#hp-num-date-dialog');
  if(dialog&&!dialog.open){
   dialog.querySelector('form').reset();
   dialog.querySelector('[data-hp-num-date-error]').textContent='';
   dialog.showModal();
  }
  return;
 }
 if(b.hasAttribute('data-hp-num-date-cancel')){b.closest('dialog').close();return;}
 if(b.dataset.hpOpsDays){
  const n=Number(b.dataset.hpOpsDays);if(![7,30,90].includes(n))return;
  hpOpsCustomRange=null;hpOpsDays=n;hpOpsWeek='';drawDesk();root.querySelector('[data-hp-ops-days="'+n+'"]')?.focus();return;
 }
 if(b.dataset.hpNumReturn){
  const n=Number(b.dataset.hpNumReturn);if(![30,60].includes(n))return;
  hpOpsReturnDays=n;drawDesk();root.querySelector('[data-hp-num-return="'+n+'"]')?.focus();return;
 }
 if(b.dataset.hpNumJump){
  const section=document.getElementById(b.dataset.hpNumJump);
  if(section){section.focus({preventScroll:true});section.scrollIntoView({block:'start'});}
  return;
 }
 if(b.dataset.hpOpsWeek){hpOpsWeek=b.dataset.hpOpsWeek;drawDesk();root.querySelector('[data-hp-ops-week="'+hpOpsWeek+'"]')?.focus();return;}
 if(b.dataset.hpOpsCsv==='report'){
  const today=deskDay(),source=hpOpsNumbersSource(getDesk(),deskProgram().count,today,location.hash);
  const r=hpOpsSelectedReport(source,today);
  const suffix=hpOpsCustomRange?r.start+'_to_'+r.end:hpOpsDays+'-days';
  hpOpsCsv('huhperks-'+(source.sample?'sample-1000':'practice')+'-report-'+suffix+'.csv',[
   ['Mode','Start date','End date','Confirmed visits','Previous visits','Active customers','New visitors','Previously visited','New regulars','Rewards given','Visits corrected','New cards','Visits with amount','Rewards earned','Rewards waiting now','Waiting 14+ days'],
   [source.sample?'Fictional sample (1,000 customers)':'Practice',r.start,r.end,r.visits,r.previousVisits,r.active,r.newPeople,r.returning,r.regulars,r.rewards,r.voided,r.joins,r.amountCount,r.earned,r.waiting.length,r.oldWaiting.length],[],
   ['Cohort','First visits from','First visits to','Return window days','Eligible first visits','Second visit within window'],
   ['Current',r.firstStart,r.firstEnd,r.returnDays,r.eligible,r.repeated],
   ['Previous',r.prevFirstStart,r.prevFirstEnd,r.returnDays,r.priorMature.length,r.priorMature.filter(x=>x.returned).length],[],
   ['Join week','Cards saved','First paid visit','Second paid visit'],...r.cohortRows.map(x=>[x.week,x.joined,x.first,x.second]),[],
   ['Interval start','Interval end','Confirmed visits','Previous interval'],...r.buckets.map(x=>[x.day,x.right,x.visits,x.previous]),[],
   ['Recorded currency','Recorded spend minor'],...Object.entries(r.spent)
  ]);return;
 }
});

/* The station QR is a private rehearsal, not a stamp credential. */
let hpStationTimer=0;
function hpStopStation(){
 clearTimeout(hpStationTimer);hpStationTimer=0;
}
function hpStationTick(){
 const frame=root.querySelector('[data-station-timer]');
 if(!frame)return;
 const now=Date.now(),slot=hpStationSlot(now);
 const ms=(slot+1)*hpStationInterval-now;
 if(frame.dataset.slot!==String(slot)){
  const url=hpPracticeOrigin+'/'+hpStationHash(slot);
  const svg=hpPracticeQrForUrl(url),image=frame.querySelector('img');
  frame.dataset.slot=String(slot);
  if(svg)image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  frame.querySelector('a').href=hpStationHash(slot);
 }
 frame.style.setProperty('--station-progress',(ms/hpStationInterval*100)+'%');
 frame.querySelector('[data-station-seconds]').textContent=Math.ceil(ms/1000)+'s';
 hpStationTimer=setTimeout(hpStationTick,Math.min(ms,250));
}
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&location.hash==='#station'){hpStopStation();hpStationTick();}
});
function hpRenderStation(){
 const p=deskProgram(),hash=location.hash;
 if(hash!=='#station'){
  const status=hpStationState(hash);
  const title={current:'Practice code scanned',fixed:'Fixed practice code scanned',expired:'This code has expired',invalid:'That code isn’t valid'}[status];
  const copy={current:'This confirms the counter code is current. Staff still confirm any paid practice visit. No stamp was added.',fixed:'This fixed code checks the camera and private practice page only. No stamp was added.',expired:'Ask the counter tablet for its latest code and scan again.',invalid:'Scan the QR shown on the counter tablet.'}[status];
  root.innerHTML='<section class="hp-station hp-station-checkin"><article><div class="hp-station-brand-mark">'+hpMerchantBranding(p)+'</div><p class="hp-station-kicker">PRIVATE PRACTICE</p><h1>'+title+'</h1><p>'+copy+'</p><a class="hp-station-button" href="'+(['current','fixed'].includes(status)?'#dashboard/counter/scan/HP-TEST-RAM':'#station')+'">'+(['current','fixed'].includes(status)?'Open practice checkout':'Back to counter display')+'</a></article></section>';
  return;
 }
 root.innerHTML='<section class="hp-station"><header><div class="hp-station-brand"><span class="hp-station-brand-mark">'+hpMerchantBranding(p)+'</span><strong>'+esc(p.name)+'</strong></div><div><a class="hp-station-button" href="#dashboard/counter">Staff counter</a><a href="#dashboard/shop">Exit</a></div></header><main><section class="hp-station-stamp"><p class="hp-station-kicker">PRIVATE PRACTICE</p><h1>Scan for your stamp</h1><p>Open your phone camera and point it here.</p><div class="hp-station-qr" data-station-timer><a aria-label="Open the current practice stamp code"><img width="360" height="360" alt="Rotating practice stamp QR"></a><div aria-hidden="true"><span></span></div><small>New code in <b data-station-seconds>20s</b></small></div><p class="hp-station-note">The code changes every 20 seconds. This test doesn’t award real stamps.</p></section><aside><h2>New here?</h2><p>'+p.count+' paid visits unlock '+esc(p.reward)+'.</p><a href="#join-preview" aria-label="Open practice join page">'+hpPracticeQrImage('join','Practice joining QR')+'</a><p class="hp-station-note">This join code stays the same.</p></aside></main></section>';
 hpStationTick();
}
