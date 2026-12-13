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
   return '<li><span><strong>'+esc(person?.name||'Practice member')+'</strong><span>'+esc(e.type==='stamp'&&e.quantity>1?e.quantity+' stamps':hpOpsEventNames[e.type]||'Activity')+(e.void?' · voided':'')+'</span></span><time datetime="'+esc(e.time)+'">'+esc(hpOpsTime(e.time))+'</time></li>';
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
function huhOpsCounter(d,p){
 const pick=demoPeople.find(x=>x.id===d.id)||demoPeople[0],member=deskMember(d,pick.id),open=d.open;
 const tx=open?.id===pick.id?open:null,blocked=open?.status==='ready'&&open.id!==pick.id,full=member&&member.balance>=p.count;
 const latest=member&&d.events.find(e=>e.id===pick.id&&hpOpsVisit(e)&&e.cycle===member.cycle);
 const today=d.events.filter(e=>deskDay(e.time)===deskDay());
 const trail=d.events.slice(0,10);
 return '<section class="hp-ops hp-ops-counter"><h1 class="sr-only" tabindex="-1">Counter</h1><div class="hp-ops-counter-grid"><div class="hp-ops-counter-left">'+
 '<button type="button" class="hp-ops-scan" data-hp-ops-scan><span class="hp-ops-scan-icon">'+hpOpsGlyph('scan')+'</span><span><strong>Scan a card</strong><small>Try a sample card code. It won’t stamp until you confirm payment.</small></span></button>'+
 '<section class="hp-ops-card hp-ops-counter-today"><div class="hp-ops-section-title"><h2>Today at the counter</h2>'+deskLink('Rehearse a visit','rehearsal',true)+'</div><dl class="hp-ops-till-stats">'+[['Visits',today.filter(hpOpsVisit).length],['New cards',today.filter(e=>e.type==='join').length],['Rewards given',today.filter(e=>e.type==='redeem').length]].map(([label,n])=>'<div><dt>'+label+'</dt><dd>'+deskNum(n)+'</dd></div>').join('')+'</dl><h3>Recent activity</h3>'+hpOpsActivity(d,trail)+'</section></div>'+
 '<div class="hp-ops-counter-right"><section class="hp-ops-card hp-ops-finder"><h2>Find a customer</h2><label class="hp-ops-search">'+hpOpsGlyph('search')+'<input type="search" id="hp-ops-counter-search" value="'+esc(hpOpsFind)+'" maxlength="160" placeholder="Name or card number" aria-label="Find a customer"></label><div id="hp-ops-counter-members" aria-live="polite">'+hpOpsCounterRows(d,p)+'</div></section>'+
 '<section id="hp-ops-checkout" class="hp-ops-card counter-controls" tabindex="-1"><div class="hp-ops-section-title"><div><p class="hp-ops-kicker">Selected customer</p><h2>'+esc(pick.name)+'</h2></div><span class="hp-ops-badge">'+esc(hpOpsCode(pick)||'Practice card')+'</span></div>'+
 '<div class="desk-counter-flow">'+(!member?'<h3>Save their practice card</h3>'+hpOpsLiveRow('This creates a demo member. No stamp is added.')+deskButton('Save sample customer card','join'):'<h3>'+member.balance+' / '+p.count+' stamps</h3>'+hpOpsLiveRow(esc(p.rule))+
 (member.redeemed?'<p class="desk-pill">Reward redeemed</p>'+deskButton('Start next reward cycle','cycle',{alt:true}):full?'<p class="hp-ops-badge is-ready">Reward ready</p><div class="desk-actions">'+deskButton('Redeem reward','redeem')+'</div>':tx?.status==='ready'?'<p>Checkout #'+tx.serial+' is open. Confirm only after the qualifying visit is paid.</p><div class="desk-actions">'+deskButton('Confirm paid visit','stamp')+deskButton('Cancel open checkout','cancel',{alt:true})+'</div>':tx?.status==='stamped'?'<p>Checkout #'+tx.serial+' is recorded.</p><div class="desk-actions">'+deskButton('Recorded','stamp',{off:true})+deskButton('Open next checkout','checkout',{alt:true})+'</div>':'<p>No checkout open for this member.</p>'+(blocked?'<div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-desk-open-person="'+esc(open.id)+'">Return to open checkout</button>'+deskButton('Cancel open checkout','cancel',{alt:true})+'</div>':deskButton('Open checkout','checkout')))+
 (latest&&!member.redeemed?'<div class="desk-quiet-action">'+deskButton('Undo last stamp','undo',{alt:true})+'</div>':''))+'</div>'+
 '<div class="hp-ops-counter-preview">'+deskArt(p,member?.balance||0)+(full&&!member.redeemed?celebrationMoment(p,celebrationSaved(),celebrationJustUnlocked,pick.name.split(' ')[0],member.visits):'')+'</div></section></div></div>'+
 '<dialog class="hp-ops-dialog" id="hp-ops-scan-dialog" aria-labelledby="hp-ops-scan-title"><form id="hp-ops-scan-form"><h2 id="hp-ops-scan-title">Enter a practice card number</h2><p>No camera or live Wallet connection. Use a sample code such as <b>'+esc(hpOpsCode(pick)||'HP-0248')+'</b>. Looking up a code never adds a stamp.</p><label>Card number<input name="code" required maxlength="45" autocomplete="off"></label><p class="hp-ops-error" role="status"></p><div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-hp-ops-close-scan>Cancel</button><button type="submit" class="desk-btn">Find card</button></div></form></dialog></section>';
}
const hpOpsCsv=(name,rows)=>{
 const cell=v=>'"'+String(v??'').replace(/^[\u0000-\u0020]*[=+\-@]|\u0009|\u000d/g,(x,i)=>i===0?"'"+x:' ').replace(/"/g,'""')+'"';
 const file=new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
};
let hpOpsDays=30,hpOpsWeek='';
function hpOpsReport(d,days=hpOpsDays){
 const end=deskDay(),start=hpOpsShift(end,1-days),prev=hpOpsShift(start,-days);
 const within=(e,a,b)=>{if(!e.time||!Number.isFinite(Date.parse(e.time)))return false;const day=deskDay(e.time);return day>=a&&day<=b};
 const paid=d.events.filter(hpOpsVisit);
 const period=paid.filter(e=>within(e,start,end)),previous=paid.filter(e=>within(e,prev,hpOpsShift(start,-1))),events=d.events.filter(e=>within(e,start,end));
 const counts=entries=>Object.fromEntries(entries.reduce((m,e)=>m.set(e.id,(m.get(e.id)||0)+1),new Map()));
 const customers=counts(period),earlier=counts(previous);
 const active=Object.keys(customers).length,returning=Object.values(customers).filter(n=>n>=2).length;
 const regulars=Object.values(d.members).length?Object.keys(customers).filter(id=>{
   const visits=paid.filter(e=>e.id===id).sort((a,b)=>a.time.localeCompare(b.time));
   return visits[3]&&within(visits[3],start,end);
 }).length:0;
 const week0=hpOpsShift(start,-new Date(start+'T12:00:00Z').getUTCDay()),buckets=[];
 for(let day=week0;day<=end;day=hpOpsShift(day,7)){
  const right=hpOpsShift(day,6);buckets.push({day,visits:period.filter(e=>within(e,day,right)).length});
 }
 return {start,end,events,visits:period.length,active,returning,prior:Object.keys(earlier).length,regulars,buckets,spent:profileSpent(period),rewards:events.filter(e=>e.type==='redeem').length};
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
function huhOpsNumbers(d,p){
 const report=hpOpsReport(d),peak=Math.max(1,...report.buckets.map(b=>b.visits)),selected=report.buckets.find(x=>x.day===hpOpsWeek)||report.buckets.at(-1),rate=report.active?Math.round(report.returning/report.active*100):null;
 const distribution=Object.fromEntries(hpOpsSegments.map(([k])=>[k,0]));
 for(const [id,m] of Object.entries(d.members))distribution[hpOpsClass(m,d.events.find(e=>e.id===id&&hpOpsVisit(e)))]++;
 const cards=Object.keys(d.members).length, documented=Object.entries(report.spent).map(([c,v])=>profileCurrency(v,c)).join(' + ')||'Not recorded';
 const metric=(title,val,sub,tone)=>'<article class="hp-ops-number" data-tone="'+tone+'"><h2>'+title+'</h2><strong>'+val+'</strong><small>'+sub+'</small></article>';
 return '<section class="hp-ops hp-ops-numbers"><header class="hp-ops-report-head"><a href="'+deskHref('today')+'">‹ Today</a><h1 tabindex="-1">Your numbers</h1><div class="hp-ops-period" role="group" aria-label="Period">'+[7,30,90].map(days=>'<button type="button" data-hp-ops-days="'+days+'" aria-pressed="'+(hpOpsDays===days)+'">'+days+' days</button>').join('')+'<button type="button" class="hp-ops-download" data-hp-ops-csv="report">'+hpOpsGlyph('download')+'Download</button></div>'+hpOpsWheel(p)+'</header>'+
 '<div class="hp-ops-number-grid">'+metric('New regulars',report.regulars,'Came for the fourth time','lime')+metric('Brought back','—','No message attribution connected','ink')+metric('Come again',rate===null?'—':rate+'%',report.returning+' repeat visitors in this period','sage')+metric('People who came',report.active,(report.active-report.prior>0?'+':'')+(report.active-report.prior)+' vs previous period','paper')+'</div>'+
 '<div class="hp-ops-report-grid"><section class="hp-ops-card"><div class="hp-ops-section-title"><h2>Visits a week</h2><span class="desk-metric hp-ops-visit-total"><span>Paid visits</span> <strong>'+report.visits+'</strong> <small>in '+hpOpsDays+' days</small></span></div><div class="hp-ops-chart" aria-label="Weekly paid visits">'+report.buckets.map(b=>'<button type="button" style="--level:'+Math.round(b.visits/peak*100)+'%" data-hp-ops-week="'+b.day+'" aria-pressed="'+(b===selected)+'" aria-label="Week of '+esc(savedDate(b.day+'T12:00:00Z',true))+': '+b.visits+' visits"><span>'+b.visits+'</span><b></b><small>'+esc(savedDate(b.day+'T12:00:00Z',true))+'</small></button>').join('')+'</div><p class="hp-ops-caption">Week of '+esc(savedDate(selected.day+'T12:00:00Z',true))+': '+selected.visits+' paid '+(selected.visits===1?'visit':'visits')+'</p></section>'+
 '<section class="hp-ops-card hp-ops-segments"><div class="hp-ops-section-title"><h2>Your customers</h2><span>'+cards+' practice '+(cards===1?'card':'cards')+'</span></div><div class="hp-ops-mix" aria-hidden="true">'+hpOpsSegments.filter(([key])=>distribution[key]).map(([key])=>'<i data-segment="'+key+'" style="flex-grow:'+distribution[key]+'"></i>').join('')+'</div><ul>'+hpOpsSegments.map(([key,label])=>'<li><a href="'+deskHref('customers/'+key)+'"><span><i data-segment="'+key+'"></i>'+label+'</span><strong>'+distribution[key]+'</strong></a></li>').join('')+'</ul></section>'+
 '<section class="hp-ops-card"><h2>Recorded spend</h2><p class="hp-ops-spend">'+esc(documented)+'</p><p class="hp-ops-caption">Amounts entered on confirmed practice visits only. Missing visit amounts are not estimated. Different currencies are not added together.</p></section>'+
 '<section class="hp-ops-card"><h2>Reward activity</h2><p class="hp-ops-spend">'+report.rewards+'</p><p class="hp-ops-caption">Rewards handed over during this period. Practice activity only.</p></section></div></section>';
}
document.addEventListener('input',e=>{
 if(e.target.id!=='hp-ops-counter-search')return;
 hpOpsFind=e.target.value;
 const x=root.querySelector('#hp-ops-counter-members');if(x)x.innerHTML=hpOpsCounterRows(getDesk(),deskProgram());
});
document.addEventListener('submit',e=>{
 const f=e.target;if(f.id!=='hp-ops-scan-form')return;e.preventDefault();
 const value=String(new FormData(f).get('code')||'').trim().toUpperCase();
 const p=demoPeople.find(x=>hpOpsCode(x)&&hpOpsCode(x).toUpperCase()===value);
 if(!p){f.querySelector('[role=status]').textContent='No practice card matches that number.';return;}
 const d=getDesk();d.id=p.id;putDesk();deskNotice='Practice card found. No stamp was added.';f.closest('dialog').close();drawDesk();root.querySelector('#hp-ops-checkout')?.focus();
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-hp-ops-scan')){root.querySelector('#hp-ops-scan-dialog')?.showModal();return;}
 if(b.hasAttribute('data-hp-ops-close-scan')){b.closest('dialog')?.close();return;}
 if(b.dataset.hpOpsDays){
  const n=Number(b.dataset.hpOpsDays);if(![7,30,90].includes(n))return;
  hpOpsDays=n;hpOpsWeek='';drawDesk();root.querySelector('[data-hp-ops-days="'+n+'"]')?.focus();return;
 }
 if(b.dataset.hpOpsWeek){hpOpsWeek=b.dataset.hpOpsWeek;drawDesk();root.querySelector('[data-hp-ops-week="'+hpOpsWeek+'"]')?.focus();return;}
 if(b.dataset.hpOpsCsv==='report'){
  const r=hpOpsReport(getDesk());
  hpOpsCsv('huhperks-practice-report-'+hpOpsDays+'-days.csv',[['Mode','Start date','End date','Confirmed visits','People who came','Repeat visitors','New regulars','Rewards given'],['Practice',r.start,r.end,r.visits,r.active,r.returning,r.regulars,r.rewards],[],['Week of','Confirmed visits'],...r.buckets.map(x=>[x.day,x.visits]),[],['Recorded currency','Recorded spend minor'],...Object.entries(r.spent)]);return;
 }
});
