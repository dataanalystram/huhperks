/* Private rehearsal: no network, notification APIs, or member writes. */
(() => {
 const prefsKey='hp:wallet-update-preferences:v1';
 const DAY=864e5, keepDays=['1','3','7'], cleanupKey='hp:message-cleanup-default:v1';
 const expiryOptions=(selected,inherit)=> (inherit?'<option value=""'+(!selected?' selected':'')+'>Use default ('+inherit+' day'+(inherit==='1'?'':'s')+')</option>':'')+keepDays.map(x=>'<option value="'+x+'"'+(x===selected?' selected':'')+'>'+x+' day'+(x==='1'?'':'s')+'</option>').join('');
 const shopKeepDays=()=>{const v=read(cleanupKey,'7');return keepDays.includes(v)?v:'7';};
 const key='hp:merchant-messages:v1',autoKey='hp:message-automation-practice:v1', referralKey='hp:referral-rehearsal:v1';
 const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}};
 const write=(k,value)=>{try{localStorage.setItem(k,JSON.stringify(value));return true;}catch{return false;}};
 const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const audiences=[['all','Everyone'],['close','Close to a reward'],['lapsed','Not seen in a month'],['regulars','Regulars'],['new','New members'],['ready','Reward waiting']];
 const extraAudiences=audiences.slice(3);
 const moreAudienceLabel=group=>extraAudiences.find(([key])=>key===group)?.[1]||'';
 const people=[
  {name:'Ram',regulars:true,close:true,opted:true},{name:'Theo',lapsed:true,opted:true,ready:true},
  {name:'Sam',regulars:true,lapsed:true,opted:false},{name:'Noor',close:true,opted:true,new:true}
 ];
 const match=(group,optInOnly=true)=>people.filter(x=>(group==='all'||x[group])&&(!optInOnly||x.opted));
 const defaults={audience:'all',title:'',text:'',delivery:'now',when:'',offerUntil:'',offerKind:'',offerValue:'',offerItem:'',keepDays:'',quietFrom:'21:00',quietTo:'08:00',weekly:'1'};
 const templates={welcome:['Glad you joined','Your loyalty card is ready for your next visit.'],reward:['You’re nearly there','Your next visit could unlock your reward.'],return:['See you soon?','We’d love to see you again when you’re nearby.']};
 const offerKinds={percent:['Percent off','20'],amount:['Amount off','5'],free:['Something free',''],bonus:['Bonus stamps','1']};
 function previewClockParts(now=new Date(),locale,options={}){
  const date=new Intl.DateTimeFormat(locale,{weekday:'long',day:'numeric',month:'long',...options}).format(now);
  const fields=new Intl.DateTimeFormat(locale,{hour:'numeric',minute:'2-digit',...options}).formatToParts(now);
  const start=fields.findIndex(x=>x.type==='hour'),end=fields.findIndex(x=>x.type==='minute');
  return {date,face:fields.slice(Math.min(start,end),Math.max(start,end)+1).map(x=>x.value).join(''),period:fields.find(x=>x.type==='dayPeriod')?.value||''};
 }
 let previewClockTimer;
 function refreshPreviewClock(){
  clearTimeout(previewClockTimer);
  const clock=document.querySelector('[data-hp-preview-clock]');
  if(!clock)return;
  const now=new Date(),current=previewClockParts(now);
  clock.querySelector('[data-clock-date]').textContent=current.date;
  clock.querySelector('[data-clock-face]').textContent=current.face;
  const period=clock.querySelector('[data-clock-period]');period.textContent=current.period;period.hidden=!current.period;
  clock.querySelector('time').dateTime=now.toISOString();
  previewClockTimer=setTimeout(refreshPreviewClock,60000-now.getTime()%60000+25);
 }
 const cap=s=>String(s||'').trim(); const referralEmpty=()=>({code:'',joined:false,awarded:false,purchase:''});
 function qualify(state,event,enabled,bonus,limit,claimed=0){
  if(!enabled||bonus!==1)return {state,error:'Turn on Bring a friend and save a one-stamp bonus first.'};
  if(!state.joined)return {state,error:'The friend needs to join before a purchase can qualify.'};
  if(state.awarded)return {state,error:'This friend’s first purchase already earned the bonus.'};
  if(claimed>=limit)return {state,error:'This member has reached their referral cap.'};
  if(!event?.id||event.paid!==true||event.priorPaid!==0||event.payer!=='sample-friend')return {state,error:'Only the friend’s first paid purchase qualifies.'};
  return {state:{...state,awarded:true,purchase:event.id},bonuses:{inviter:1,friend:1}};
 }
 function offerTerms(v){
  if(!v.offerKind)return {text:''};
  if(!Object.hasOwn(offerKinds,v.offerKind))return {error:'Choose an offer type.'};
  const item=cap(v.offerItem),value=cap(v.offerValue);
  if(item.length>55)return {error:'Keep the offer description under 56 characters.'};
  if(v.offerKind==='free')return item?{text:'Free: '+item}:{error:'Enter what the customer gets for free.'};
  if(v.offerKind==='amount'){
   if(!/^\d{1,4}([.,]\d{1,2})?$/.test(value)||Number(value.replace(',','.'))<=0)return {error:'Enter a valid euro amount greater than zero.'};
   const euro=new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR',minimumFractionDigits:2});
   return {text:euro.format(Number(value.replace(',','.')))+' off'+(item?' '+item:'')};
  }
  if(!/^\d{1,3}$/.test(value))return {error:'Enter a whole number for this offer.'};
  const n=Number(value);
  if(v.offerKind==='percent')return n>=1&&n<=100?{text:n+'% off'+(item?' '+item:'')}:{error:'Choose a discount from 1% to 100%.'};
  return n>=1&&n<=3?{text:n+' bonus '+(n===1?'stamp':'stamps')}:{error:'Choose 1 to 3 bonus stamps.'};
 }
 function parseExpiry(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const [y,m,d]=value.split('-').map(Number),day=offerDate(y,m-1,d);
  if(!y||day.getFullYear()!==y||day.getMonth()!==m-1||day.getDate()!==d)return null;
  return day;
 }
 function offerSummary(v){
  const text=offerTerms(v).text||'';
  const ends=parseExpiry(v.offerUntil);
  return text+(text&&ends&&Number.isFinite(ends.getTime())?' · Until '+new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'short'}).format(ends):'');
 }
 function messageTimes(values,stamp=Date.now()){
  const expiry=parseExpiry(values.offerUntil);
  if(values.offerUntil&&!expiry)return {error:'Choose a valid offer expiry.'};
  if(values.offerKind&&!expiry)return {error:'Choose the offer’s last day before queuing.'};
  const keep=values.keepDays||values.defaultKeepDays||'7';
  if(!keepDays.includes(keep))return {error:'Choose a valid time to keep this message.'};
  const expires=expiry?expiry.setHours(24,0,0,0):Infinity;
  const requested=values.delivery==='later'?Date.parse(values.when):stamp;
  if(!Number.isFinite(requested)||(values.delivery==='later'&&requested<=stamp))return {error:'Choose a future practice send time.'};
  const t=new Date(requested),padded=n=>String(n).padStart(2,'0'), clock=padded(t.getHours())+':'+padded(t.getMinutes()), a=values.quietFrom,b=values.quietTo;
  const quiet=a===b?false:a<b?clock>=a&&clock<b:clock>=a||clock<b;
  if(quiet){if(a>b&&clock>=a)t.setDate(t.getDate()+1);const [hr,min]=b.split(':').map(Number);t.setHours(hr,min,0,0);}
  if(expires<=t.getTime())return {error:'The offer ends before the simulated delivery time.'};
  return {eligibleAt:t.getTime(),expiresAt:Math.min(t.getTime()+Number(keep)*DAY,expires),quiet};
 }
 function campaign(values,stamp=Date.now(),history=[],paused={}){
  if(!audiences.some(([v])=>v===values.audience)||!['now','later'].includes(values.delivery))return {error:'Choose a valid audience and delivery time.'};
  if(!cap(values.text)||cap(values.text).length>180)return {error:'Write a message up to 180 characters.'};
  if(cap(values.title).length>55)return {error:'Keep the title under 56 characters.'};
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.quietFrom)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.quietTo)||!['1','2','3'].includes(String(values.weekly)))return {error:'Choose valid quiet hours and a weekly limit.'};
  const offer=offerTerms(values);if(offer.error)return {error:offer.error};
  const {error,eligibleAt,expiresAt,quiet}=messageTimes(values,stamp);if(error)return {error};
  const names=match(values.audience).filter(x=>!paused[x.name]&&underWalletLimit(x.name,eligibleAt,history,Number(values.weekly))).map(x=>x.name);
  if(!names.length)return {error:'No opted-in practice members are eligible under this weekly limit.'};
  return {event:{title:cap(values.title)||'Shop update',text:cap(values.text),offer:offer.text,audience:values.audience,people:names,count:names.length,stamp,eligibleAt,expiresAt,quiet,status:'Simulated'}};
 }
 function underWalletLimit(name,target,history,max){
  const times=[target,...history.filter(x=>x.people?.includes(name)&&Number.isFinite(x.eligibleAt)&&(!Number.isFinite(x.withdrawnAt)||x.withdrawnAt>=x.eligibleAt)&&Math.abs(x.eligibleAt-target)<7*DAY).map(x=>x.eligibleAt)].sort((a,b)=>a-b);
  let start=0;
  for(let i=0;i<times.length;i++){while(times[i]-times[start]>=7*DAY)start++;if(i-start+1>max)return false;}
  return true;
 }
 function walletHistory(box){
  const events=Array.isArray(box.queue)?box.queue:[];
  return events.filter(x=>x&&Number.isFinite(x.eligibleAt)).map((x,i)=>({...x,id:x.id||'legacy-'+x.stamp+'-'+(events.length-i),expiresAt:Number.isFinite(x.expiresAt)?x.expiresAt:x.eligibleAt+7*DAY}));
 }
 function walletCandidate(rows,name,now){
  // Select newest first; an expired or withdrawn update must not revive its predecessor.
  return rows.filter(x=>x.people?.includes(name)&&x.eligibleAt<=now&&!(Number.isFinite(x.withdrawnAt)&&x.withdrawnAt<x.eligibleAt)).sort((a,b)=>b.eligibleAt-a.eligibleAt||b.stamp-a.stamp)[0];
 }
 function walletPromotion(rows,name,now=Date.now(),paused=false){
  const newest=walletCandidate(rows,name,now);
  return newest&&!paused&&!Number.isFinite(newest.withdrawnAt)&&newest.expiresAt>now?newest:null;
 }
 function walletHistoryState(x,rows,now,paused={}){
  if(Number.isFinite(x.withdrawnAt))return 'Withdrawn';
  if(x.eligibleAt>now)return 'Scheduled';
  if(x.expiresAt<=now)return 'Expired';
  if(x.people?.some(name=>walletPromotion(rows,name,now,!!paused[name])?.id===x.id))return 'Current';
  if(x.people?.some(name=>paused[name]&&walletPromotion(rows,name,now)?.id===x.id))return 'Hidden by preference';
  return 'Replaced';
 }
 function walletCurrent(p,{person='Ram',ready=false,now=Date.now(),showPromotion=true}={}){
  const promo=showPromotion?walletPromotion(walletHistory(read(key,{})),person,now,!!read(prefsKey,{})[person]):null;
  return (ready?'<article><small>READY TO USE</small><strong>'+safe(p.reward)+'</strong><p>Show your card at the counter to redeem.</p></article>':'')+
   (promo?'<article><small>SHOP UPDATE</small><strong>'+safe(promo.title)+'</strong><p>'+safe(promo.text)+'</p>'+(promo.offer?'<p class="hp-practice-offer-line">'+safe(promo.offer)+' · Practice offer</p>':'')+'<time datetime="'+new Date(promo.expiresAt).toISOString()+'">Until '+safe(dt(promo.expiresAt))+'</time></article>':'');
 }
 const memberPages=new Map(), profilePageSize=5;
 function profileMessagePage(rows,person,requested=1){
  const list=rows.filter(x=>x.people?.includes(person)).sort((a,b)=>(b.stamp??b.eligibleAt)-(a.stamp??a.eligibleAt)||String(b.id).localeCompare(String(a.id)));
  const total=list.length,pages=Math.max(1,Math.ceil(total/profilePageSize));
  const page=Math.min(pages,Math.max(1,Number.isSafeInteger(requested)?requested:1));
  const start=(page-1)*profilePageSize;
  return {page,pages,total,first:total?start+1:0,last:Math.min(start+profilePageSize,total),entries:list.slice(start,start+profilePageSize)};
 }
 const profileMessageState=(x,rows,now,prefs,person)=>walletHistoryState({...x,people:[person]},rows,now,prefs);
 globalThis.huhProfileMessageHistory=(person,requested=memberPages.get(person)||1)=>{
  const rows=walletHistory(read(key,{})),now=Date.now(),prefs=read(prefsKey,{}),p=profileMessagePage(rows,person,requested);
  const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>';
  const list=p.entries.map(x=>{
   const state=profileMessageState(x,rows,now,prefs,person);
   return '<li data-hp-history-row="'+safe(x.id)+'"><span class="hp-member-message-icon" aria-hidden="true">'+icon+'</span><div class="hp-member-message-copy"><strong>'+safe(x.title)+'</strong><p>'+safe(x.text)+'</p><small>Logged '+safe(dt(x.stamp))+' <span aria-hidden="true">·</span> Hidden after '+safe(dt(x.expiresAt))+'</small></div><b class="hp-wallet-history-state hp-member-message-status" data-state="'+safe(state)+'">'+safe(state)+'</b></li>';
  }).join('');
  const count=p.total?'Showing '+p.first+'–'+p.last+' of '+p.total:'';
  const controls=p.total?'<footer class="hp-member-message-footer"><span role="status" tabindex="-1" data-hp-member-page-range>'+count+'</span>'+
   (p.pages>1?'<nav aria-label="Message history pages"><button type="button" class="desk-btn desk-btn-alt" data-hp-member-page="'+(p.page-1)+'" data-hp-page-dir="newer" '+(p.page<=1?'disabled':'')+'>‹ Newer</button><button type="button" class="desk-btn desk-btn-alt" data-hp-member-page="'+(p.page+1)+'" data-hp-page-dir="older" '+(p.page>=p.pages?'disabled':'')+'>Older ›</button></nav>':'')+'</footer>':'';
  return '<section class="desk-panel hp-member-message-history" data-hp-member-history="'+safe(person)+'" aria-labelledby="hp-member-message-title"><div class="hp-member-message-head"><div class="hp-member-heading"><h2 id="hp-member-message-title">Messages</h2>'+(p.total?'<span class="hp-member-total">'+p.total+' in history</span>':'')+'</div><a class="hp-member-history-link" href="#message-history" data-hp-open-history>View history <span aria-hidden="true">›</span></a></div>'+
   (p.total?'<ul class="hp-member-message-rows" aria-label="Messages to '+safe(person)+'">'+list+'</ul>'+controls:'<div class="hp-member-message-empty"><span class="hp-member-message-icon" aria-hidden="true">'+icon+'</span><div><strong>No messages for '+safe(person)+' yet</strong><p>Messages to this customer will appear here.</p></div></div>')+'</section>';
 };
 if(typeof document!=='undefined')setInterval(refreshCampaignHistory,1000);
 globalThis.huhWalletUpdates=(p,options)=>{
  const current=walletCurrent(p,options);
  if(!current)return '';
  return '<div class="hp-pass-updates" aria-label="Current updates">'+current+'</div>';
 };
 globalThis.huhWalletCustomer=()=>{
  const d=getDesk(),p=deskProgram(),member=deskMember(d,'ram'),prefs=read(prefsKey,{});
  const ready=!!member&&!member.redeemed&&member.balance>=p.count;
  const current=walletCurrent(p,{ready});
  root.innerHTML='<section class="hp-wallet-customer"><header><span>CUSTOMER VIEW · PRIVATE PRACTICE</span><h1 tabindex="-1">Wallet updates</h1><p>'+safe(p.name)+' · Ram’s practice card</p></header><main><section><h2>What’s current</h2><div class="hp-wallet-current" data-hp-current aria-live="polite">'+(current||'<p>No current updates.</p>')+'</div></section><section><h2>Manage updates</h2><p>Turning off promotions does not hide a reward you’ve earned.</p><label><input type="checkbox" data-hp-wallet-promos '+(!prefs.Ram?'checked':'')+'> Show shop promotions in this practice view</label><p data-hp-wallet-pref-result role="status"></p></section><a href="#dashboard/messages">Back to practice Messages</a></main></section>';
  clearTimeout(walletRefresh);
  const refresh=()=>{
   const pane=root.querySelector('[data-hp-current]');
   if(location.hash!=='#wallet-updates'||!pane)return;
   const body=walletCurrent(p,{ready})||'<p>No current updates.</p>';
   if(body!==pane.dataset.body){pane.innerHTML=body;pane.dataset.body=body;}
   walletRefresh=setTimeout(refresh,1000);
  };
  refresh();
 };
 let walletRefresh=0;
 const dt=n=>new Date(n).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
 function cleanupSummary(values){
  const t=messageTimes(values);
  return t.error?t.error:'Hidden from the card on '+dt(t.expiresAt)+'.';
 }
 function refreshCampaignHistory(){
  const nodes=document.querySelectorAll('[data-hp-history-row]');
  if(!nodes.length)return;
  const rows=walletHistory(read(key,{})),now=Date.now(),prefs=read(prefsKey,{}),byId=new Map(rows.map(x=>[x.id,x]));
  for(const el of nodes){
   const x=byId.get(el.dataset.hpHistoryRow);if(!x)continue;
   const person=el.closest('[data-hp-member-history]')?.dataset.hpMemberHistory, state=person?profileMessageState(x,rows,now,prefs,person):walletHistoryState(x,rows,now,prefs),pill=el.querySelector('.hp-wallet-history-state');
   if(!pill||pill.dataset.state===state)continue;
   pill.dataset.state=state;pill.textContent=state;
   const action=el.querySelector('[data-hp-withdraw]');
   if(action){if(['Current','Hidden by preference','Scheduled'].includes(state))action.textContent=state==='Scheduled'?'Cancel scheduled test':'Hide from customer view';else action.remove();}
  }
  const metrics=document.querySelectorAll('.hp-campaign-history .hp-archive-numbers dd');
  if(metrics.length===3){
   const states=rows.map(x=>walletHistoryState(x,rows,now,prefs));
   for(const [i,state] of [[1,'Current'],[2,'Scheduled']]){const n=String(states.filter(v=>v===state).length);if(metrics[i].textContent!==n)metrics[i].textContent=n;}
  }
 }
 function deliveryHint(draft,box,paused){
  if(!cap(draft.text))return '';
  const {event,error}=campaign(draft,Date.now(),walletHistory(box),paused);
  if(error)return error;
  if(event.quiet)return 'Quiet hours move this test to '+dt(event.eligibleAt)+'.';
  if(draft.delivery==='later')return 'Test preview: '+dt(event.eligibleAt)+' · '+event.count+' eligible.';
  return event.count+' eligible for this test.';
 }

 function birthdayDemoStatus(box,state){
  const copy={accepted:'Google accepted the birthday note and confirmed one stamp. Phone alert delivery isn’t confirmed.',reserved:'This test has already started. Do not retry.',stamp_uncertain:'The Wallet stamp could not be verified. No retry was sent.',stamped:'One stamp was verified. The birthday alert isn’t verified yet.',alert_uncertain:'One stamp was verified. Google did not confirm the note; it will not be sent again automatically.',unexpected_balance:'The demo pass balance differs from the prepared artwork. Nothing was changed.',pass_requires_review:'This demo pass needs review before a test can run.',pass_changed:'The pass changed before sending. Nothing was changed.'};
  box.hidden=false;
  box.querySelector('button').hidden=state!=='ready';
  box.querySelector('[role=status]').textContent=copy[state]||'';
 }
 async function checkBirthdayDemo(){
  const box=document.querySelector('[data-hp-birthday-wallet]');
  if(!box||box.dataset.checked)return;
  box.dataset.checked='yes';
  try{
   const r=await fetch('/api/wallet-birthday-demo',{credentials:'same-origin',cache:'no-store'});
   if(r.ok&&box.isConnected)birthdayDemoStatus(box,(await r.json()).status);
  }catch{/* Keeping the test control hidden is intentional. */}
 }
 globalThis.huhMerchantMessages=(_d,p)=>{
  if(typeof document!=='undefined')queueMicrotask(checkBirthdayDemo);
  const clock=previewClockParts();
  if(typeof document!=='undefined')queueMicrotask(refreshPreviewClock);
  const box=read(key,{}),shopDays=shopKeepDays(),v={...defaults,...box.draft,defaultKeepDays:shopDays};
  const field=(name,title,type,attr='')=>'<label>'+title+'<input name="'+name+'" type="'+type+'" '+attr+' value="'+safe(v[name])+'"></label>';
  const rows=walletHistory(box),now=Date.now(),paused=read(prefsKey,{});
  const states=rows.map(x=>walletHistoryState(x,rows,now,paused));
  const historyIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>';
  const date=(n)=>Number.isFinite(n)&&!Number.isNaN(new Date(n).getTime())?'<time datetime="'+new Date(n).toISOString()+'">'+safe(dt(n))+'</time>':'Date unavailable';
  const queue=rows.map((x,i)=>{
   const state=states[i],active=['Scheduled','Current','Hidden by preference'].includes(state);
   return '<li data-hp-history-row="'+safe(x.id)+'"><span class="hp-archive-glyph">'+historyIcon+'</span><div class="hp-archive-copy"><strong>'+safe(x.title)+'</strong><p>'+safe(x.text)+'</p>'+(x.offer?'<p class="hp-practice-offer-line">'+safe(x.offer)+'</p>':'')+'<span>'+x.count+' fictional recipient'+(x.count===1?'':'s')+(x.quiet?' · Held for quiet hours':'')+'</span></div><div class="hp-archive-meta"><span class="hp-wallet-history-state" data-state="'+safe(state)+'">'+state+'</span><span>Logged '+date(x.stamp)+'</span><span>Simulated delivery '+date(x.eligibleAt)+'</span><span>Hidden after '+date(x.expiresAt)+'</span>'+(x.withdrawnAt?'<span>Withdrawn '+date(x.withdrawnAt)+'</span>':'')+(active?'<button type="button" class="desk-btn desk-btn-alt" data-hp-withdraw="'+safe(x.id)+'">'+(state==='Scheduled'?'Cancel scheduled test':'Hide from customer view')+'</button>':'')+'</div></li>';
  }).join('');
  const history='<article id="message-history" tabindex="-1" class="desk-panel hp-campaign-history"><div class="hp-wallet-history-head"><div><h2>Message history</h2><p>Messages queued from this composer. Live campaigns are not enabled.</p></div><a class="desk-btn desk-btn-alt" href="#wallet-updates">Open customer view <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 12 12 4M5 4h7v7"/></svg></a></div>'+
   '<dl class="hp-archive-numbers">'+[['Logged',rows.length],['Current',states.filter(x=>x==='Current').length],['Scheduled',states.filter(x=>x==='Scheduled').length]].map(([label,n])=>'<div><dt>'+label+'</dt><dd>'+n+'</dd></div>').join('')+'</dl><p data-hp-history-status role="status"></p>'+
   (queue?'<ul class="hp-archive-rows" aria-label="Practice message log">'+queue+'</ul>':'<div class="hp-archive-empty"><span class="hp-archive-glyph">'+historyIcon+'</span><div><h3>No messages queued yet</h3><p>Messages queued from the composer will appear here, including expired and withdrawn ones.</p></div><a href="#hp-campaign-form" data-hp-compose>Back to composer <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M8 13V3M4 7l4-4 4 4"/></svg></a></div>')+
   '<details class="hp-wallet-policy"><summary>How Wallet updates work</summary><ul><li>Stamp changes update the balance, not the message log.</li><li>Redeeming clears the ready notice; the checkout stays in activity.</li><li>Only the latest eligible promotion appears. It hides at the earlier of the chosen expiry and the offer’s last day. Older promotions do not return.</li><li>Customers can pause promotions without losing rewards. Withdrawn promotions stay in this log.</li><li>No native Wallet message or push is sent.</li></ul></details></article>';
  const auto=read(autoKey,{});
  const autoTile=(id,title,copy,trigger)=>{
   const a=auto[id]||{}, enabled=Boolean(a.enabled);
   return '<form class="hp-message-auto" data-hp-auto="'+id+'"><div class="hp-auto-heading"><h3>'+title+'</h3><label class="hp-auto-switch"><input type="checkbox" name="enabled" aria-label="Enable '+title.toLowerCase()+' practice draft" '+(enabled?'checked':'')+'><span aria-hidden="true"></span></label></div><p>'+trigger+'</p><label class="hp-auto-wording">Message<textarea name="wording" maxlength="180">'+safe(a.wording??copy)+'</textarea></label>'+(id==='birthday'?'<label class="hp-auto-bonus">Bonus stamps<input name="bonus" type="number" min="0" max="3" value="'+safe(a.bonus??1)+'"></label>':'')+(id==='birthday'?'<div class="hp-birthday-wallet-demo" data-hp-birthday-wallet hidden><p>Ram’s Google Wallet demo only. The test adds one stamp and shows a birthday note for two minutes.</p><button class="desk-btn desk-btn-alt" type="button" data-hp-birthday-wallet-run>Test on Ram’s Wallet</button><p role="status"></p></div>':'')+'<div class="hp-campaign-buttons"><button type="submit" class="desk-btn desk-btn-alt">Save automation draft</button><button type="button" class="desk-btn desk-btn-alt" data-hp-auto-preview>Load in composer</button></div><p role="status"></p></form>';
  };
  const memberCount=match(v.audience).filter(x=>!paused[x.name]).length;
  const showOffer=Boolean(v.offerUntil||Object.hasOwn(offerKinds,v.offerKind)),offerData=offerSummary(v),readyCopy=deliveryHint(v,box,paused);
  const moreLabel=moreAudienceLabel(v.audience);
  const audienceBtn=([k,n])=>'<button type="button" data-hp-audience="'+k+'" aria-pressed="'+(v.audience===k)+'">'+n+' <span aria-hidden="true">'+match(k).filter(x=>!paused[x.name]).length+'</span></button>';
  const toolIcon=(path)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
  // This is a sample pass-update banner, not an operating-system notification.
  const previewColor=(x,fallback)=>/^#[\da-f]{6}$/i.test(x||'')?x:fallback;
  const passTint=previewColor(p.design?.mode==='legacy'?p.color:p.design?.base,'#282440');
  const iconTint=previewColor(p.design?.fill||p.color,'#d8fa3e');
  const mark=p.mark==='custom'?p.t?.id:p.mark;
  const markPath=typeof stampSymbols!=='undefined'&&Object.hasOwn(stampSymbols,mark)?stampSymbols[mark]:'';
  const initials=String(p.name||'').trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()||'HP';
  const passMark=typeof studioLogoSafe==='function'&&studioLogoSafe(p.branding)
   ?'<img src="'+safe(p.branding)+'" alt="">'
   :markPath?toolIcon(markPath):safe(initials);
  const eventTime=(v.delivery==='later'?'Sample lock screen · Scheduled':'Sample lock screen');
  const miniPass='<span class="hp-device-mini-pass" aria-hidden="true"><i></i><span>'+safe(p.name)+'</span><b>● ● ○</b><em></em></span>';
  return '<section class="hp-campaign"><div class="hp-campaign-grid">'+
   '<form id="hp-campaign-form" class="desk-panel"><div class="hp-campaign-title"><h1>New message</h1><div class="hp-compose-title-side"><button type="button" class="hp-compose-jump" data-hp-compose-jump="preview" aria-controls="hp-campaign-phone">Preview</button></div></div>'+
   '<div class="hp-campaign-composer"><input type="hidden" name="audience" value="'+safe(v.audience)+'"><input type="hidden" name="delivery" value="'+(v.delivery==='later'?'later':'now')+'">'+
   '<div class="hp-compose-audience-top"><span>Audience</span><span id="hp-compose-recipients">'+memberCount+' '+(memberCount===1?'recipient':'recipients')+'</span></div>'+
   '<div class="hp-choose-audience"><div class="hp-campaign-audiences" role="group" aria-label="Choose an audience">'+audiences.slice(0,3).map(audienceBtn).join('')+'<button type="button" data-hp-more aria-expanded="false" aria-controls="hp-more-audiences">More<span data-hp-more-selection '+(moreLabel?'':'hidden')+'>'+safe(moreLabel?' · '+moreLabel:'')+'</span><span class="hp-more-caret" aria-hidden="true">⌄</span></button></div><div class="hp-campaign-audiences hp-more-audiences" id="hp-more-audiences" role="group" aria-label="More audiences" hidden>'+extraAudiences.map(audienceBtn).join('')+'</div></div>'+
   '<p id="hp-campaign-aud" class="hp-campaign-audience-label" aria-live="polite" aria-atomic="true">'+memberCount+' opted-in fictional members</p>'+
   '<div class="hp-compose-writing"><div id="hp-compose-title-field" hidden>'+field('title','Title','text','maxlength="55" placeholder="Optional"')+'</div>'+
   '<label><span class="hp-compose-sr">Message</span><textarea name="text" maxlength="180" rows="3" placeholder="Write something worth coming back for">'+safe(v.text)+'</textarea></label><span id="hp-compose-length" aria-hidden="true">'+String(v.text||'').length+' / 180</span></div>'+
   '<div class="hp-compose-tools"><div class="hp-campaign-buttons hp-campaign-presets" aria-label="Message templates"><button type="button" data-hp-campaign-template="welcome">Welcome</button><button type="button" data-hp-campaign-template="reward">Almost there</button><button type="button" data-hp-campaign-template="return">Come back</button></div><button type="button" data-hp-toggle="title" class="hp-compose-title-toggle" aria-controls="hp-compose-title-field" aria-expanded="false">'+(v.title?'Edit title':'Add title')+'</button></div>'+
   '<div class="hp-compose-extras"><div id="hp-campaign-offer" '+(showOffer?'':'hidden')+'><div class="hp-compose-panel-head"><h2>The offer</h2><button type="button" class="hp-remove-offer" data-hp-remove-offer>Remove offer</button></div><fieldset class="hp-offer-kinds"><legend>Offer type</legend>'+Object.entries(offerKinds).map(([k,[n]])=>'<label><input type="radio" name="offerKind" value="'+k+'" '+(v.offerKind===k?'checked':'')+'><span>'+n+'</span></label>').join('')+'</fieldset><div class="hp-offer-detail-grid"><label id="hp-offer-value-row" '+(v.offerKind==='free'?'hidden':'')+'><span id="hp-offer-value-label">'+safe(({percent:'Discount (%)',amount:'Amount in euros',bonus:'Number of bonus stamps'})[v.offerKind]||'Discount (%)')+'</span><input name="offerValue" type="text" inputmode="decimal" maxlength="9" value="'+safe(v.offerValue)+'"></label><label id="hp-offer-item-row" '+(v.offerKind==='bonus'?'hidden':'')+'><span id="hp-offer-item-label">'+(v.offerKind==='free'?'What is free?':'Applies to (optional)')+'</span><input name="offerItem" maxlength="55" placeholder="e.g. any pastry" value="'+safe(v.offerItem)+'"></label><div class="hp-offer-expiry"><label for="hp-offer-date">Last day of offer</label><div class="hp-offer-date-field"><input id="hp-offer-date" name="offerUntil" type="date" value="'+safe(v.offerUntil)+'"><button type="button" class="hp-date-trigger" aria-label="Choose offer expiry" aria-haspopup="dialog" aria-expanded="false">'+toolIcon('<rect x="4" y="6" width="16" height="14" rx="3"/><path d="M8 4v4m8-4v4M4 11h16"/>')+'</button></div></div></div><p id="hp-offer-summary" '+(offerData?'':'hidden')+'>'+safe(offerData)+'</p></div>'+
   '<div id="hp-campaign-timing" '+(v.delivery==='later'?'':'hidden')+'><div class="hp-compose-panel-head"><h2>When it goes out</h2><span>This device’s time zone</span></div>'+field('when','<span class="hp-compose-sr">Scheduled time</span>','datetime-local')+'</div></div>'+
   '<div class="hp-cleanup-panel"><label for="hp-keep-days">Hide after</label><select id="hp-keep-days" name="keepDays">'+expiryOptions(v.keepDays,shopDays)+'</select><input name="defaultKeepDays" type="hidden" value="'+shopDays+'"><details class="hp-cleanup-info"><summary><span aria-hidden="true">i</span><span class="hp-compose-sr">About message expiry</span></summary><div class="hp-cleanup-help"><p id="hp-cleanup-summary" aria-live="polite">'+safe(cleanupSummary(v))+'</p><p>It stays in Message history. You can hide it sooner or cancel a scheduled test there.</p></div></details></div>'+
   '<div class="hp-campaign-buttons hp-campaign-actions""><button type="submit" class="desk-btn" value="test">'+(v.delivery==='later'?'Queue scheduled test':'Queue test only')+'</button><button type="button" class="hp-compose-inline" data-hp-toggle="offer" aria-controls="hp-campaign-offer" aria-expanded="'+showOffer+'" '+(showOffer?'hidden':'')+'>Add an offer</button><button type="button" class="hp-compose-inline" data-hp-toggle="timing" aria-label="Schedule" aria-controls="hp-campaign-timing" aria-expanded="'+(v.delivery==='later')+'">'+(v.delivery==='later'?'Test now instead':'Schedule')+'</button><button type="submit" class="desk-btn desk-btn-alt" value="draft">Save draft</button></div><p id="hp-compose-preflight" '+(readyCopy?'':'hidden')+'>'+safe(readyCopy)+'</p><p id="hp-campaign-feedback" role="status"></p></div></form>'+
   '<aside id="hp-campaign-phone" class="desk-panel hp-campaign-phone" aria-label="Sample lock screen" tabindex="-1"><button type="button" class="hp-compose-jump" data-hp-compose-jump="message">Back to message</button><div class="desk-lock"><div class="hp-device-status" aria-hidden="true">'+toolIcon('<path d="M3 19v-3m5 3v-6m5 6V9m5 10V5"/>')+toolIcon('<path d="M3 9c5-5 13-5 18 0M6 13c4-3 8-3 12 0m-9 4c2-2 4-2 6 0m-3 4h.01"/>')+toolIcon('<rect x="2" y="6" width="18" height="12" rx="3"/><path d="M22 10v4"/><path fill="currentColor" stroke="none" d="M5 9h12v6H5z"/>')+'</div><div class="hp-device-padlock" aria-hidden="true">'+toolIcon('<rect x="6" y="10" width="12" height="10" rx="2" fill="currentColor" stroke="none"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>')+'</div><div class="hp-campaign-clock" data-hp-preview-clock><span data-clock-date>'+safe(clock.date)+'</span><time><strong data-clock-face>'+safe(clock.face)+'</strong><small data-clock-period '+(clock.period?'':'hidden')+'>'+safe(clock.period)+'</small></time></div><section class="hp-device-notification" aria-label="Sample Wallet notification" style="--pass-mini:'+passTint+';--pass-icon:'+iconTint+';--pass-icon-ink:'+(typeof cardTextInk==='function'?cardTextInk(iconTint):'#171912')+'"><span class="hp-device-pass-icon" aria-hidden="true">'+passMark+'</span><div class="hp-device-notification-copy"><b class="hp-device-pass-name">'+safe(p.name)+'</b><p id="hp-campaign-title">'+safe(v.title||'')+'</p><p id="hp-campaign-text">'+safe(v.text||'Your message appears here.')+'</p><p id="hp-compose-offer-preview" '+(offerData?'':'hidden')+'>'+safe(offerData)+'</p></div>'+miniPass+'</section><div class="hp-device-shortcuts" aria-hidden="true"><span>'+toolIcon('<path d="M9 3h6m-7 3h8l-1 5-1 2v7a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-7l-1-2zm4 7v2"/>')+'</span><span>'+toolIcon('<path d="M4 7h4l2-2h4l2 2h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3"/>')+'</span></div></div><span class="hp-phone-caption" id="hp-compose-preview-time">'+eventTime+'</span></aside></div><section class="hp-message-autos"><h2>Automatic messages</h2><p>Save practice drafts. Nothing sends or awards stamps.</p><div>'+autoTile('lapsed','When someone slips away','It’s been a while. We’d love to see you again.','A small nudge for a regular who’s late coming back.')+autoTile('birthday','On their birthday','Happy birthday from your favourite shop!','A note for their birthday, with an optional extra.')+'<section class="hp-message-auto hp-message-limits"><h3>Never too much</h3><p>Respect quiet hours and keep messages occasional.</p><div class="hp-campaign-pair">'+field('quietFrom','Quiet from','time','form="hp-campaign-form"')+field('quietTo','Quiet until','time','form="hp-campaign-form"')+'</div><label>Messages per week<select name="weekly" form="hp-campaign-form">'+[1,2,3].map(n=>'<option'+(String(n)===v.weekly?' selected':'')+'>'+n+'</option>').join('')+'</select></label><button type="button" class="desk-btn desk-btn-alt" data-hp-save-limits>Save limits</button><p role="status"></p><div class="hp-cleanup-setting"><label>Default message lifetime<select data-hp-cleanup-default>'+expiryOptions(shopDays,null)+'</select></label><button type="button" class="desk-btn desk-btn-alt" data-hp-save-cleanup>Save expiry default</button><p role="status"></p></div></section></div></section>'+history+'</section>';

 };
 // Non-modal calendar; the original date input remains the form value.
 let dismissOfferCalendar=null;
 const offerDate=(year,month,day)=>{
  const d=new Date(2000,0,1,12);d.setFullYear(year,month,day);return d;
 };
 const isoDate=d=>[String(d.getFullYear()).padStart(4,'0'),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 function openOfferCalendar(trigger){
  if(trigger.getAttribute('aria-expanded')==='true'){dismissOfferCalendar?.(true);return;}
  dismissOfferCalendar?.(false);
  const field=trigger.parentElement,input=field.querySelector('input'),selected=input.value,today=new Date();
  const locale=document.documentElement.lang||undefined;
  const full=new Intl.DateTimeFormat(locale,{dateStyle:'full'}),monthName=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric'}),wd=new Intl.DateTimeFormat(locale,{weekday:'short'});
  let active=selected?offerDate(...selected.split('-').map((n,i)=>Number(n)-(i===1?1:0))):today;
  if(active.getFullYear()<1||active.getFullYear()>9999)active=today;
  const panel=document.createElement('div');panel.className='hp-date-dialog';panel.id='hp-date-popover';panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','hp-date-title');
  if(typeof panel.showPopover==='function')panel.setAttribute('popover','manual');
  panel.innerHTML='<div class="hp-date-head"><h2 id="hp-date-title">Offer expiry</h2><button type="button" data-cal="close" aria-label="Close calendar">×</button></div><div class="hp-date-month"><button type="button" data-cal="prev" aria-label="Previous month">‹</button><strong aria-live="polite"></strong><button type="button" data-cal="next" aria-label="Next month">›</button></div><div role="grid" aria-label="Dates" class="hp-date-grid"></div><div class="hp-date-foot"><button type="button" data-cal="clear">Clear date</button><button type="button" data-cal="today">Today</button></div>';
  document.body.append(panel);
  const grid=panel.querySelector('[role=grid]'),caption=panel.querySelector('.hp-date-month strong');
  const moveMonth=(n)=>{
   const first=offerDate(active.getFullYear(),active.getMonth()+n,1);
   return offerDate(first.getFullYear(),first.getMonth(),Math.min(active.getDate(),offerDate(first.getFullYear(),first.getMonth()+1,0).getDate()));
  };
  const paint=(focus=false)=>{
   const y=active.getFullYear(),m=active.getMonth(),start=offerDate(y,m,1),offset=(start.getDay()+6)%7,num=offerDate(y,m+1,0).getDate(),cursor=isoDate(active);
   if(caption.textContent!==monthName.format(active))caption.textContent=monthName.format(active);
   panel.querySelector('[data-cal=prev]').disabled=y===1&&m===0;
   panel.querySelector('[data-cal=next]').disabled=y===9999&&m===11;
   let html='<div role="row" class="hp-date-week">'+Array.from({length:7},(_,i)=>'<span role="columnheader">'+wd.format(offerDate(2024,0,i+1))+'</span>').join('')+'</div>';
   for(let row=0;row<Math.ceil((offset+num)/7);row++){
    html+='<div role="row" class="hp-date-week">';
    for(let i=0;i<7;i++){
     const n=row*7+i-offset+1;
     if(n<1||n>num){html+='<span role="gridcell"></span>';continue;}
     const day=offerDate(y,m,n),value=isoDate(day);
     html+='<span role="gridcell" aria-selected="'+(value===selected)+'"><button type="button" data-day="'+value+'" aria-label="'+safe(full.format(day))+'" tabindex="'+(value===cursor?0:-1)+'"'+(value===isoDate(today)?' aria-current="date"':'')+'>'+n+'</button></span>';
    }
    html+='</div>';
   }
   grid.innerHTML=html;if(focus)grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
  };
  const step=(next,focus)=>{if(next.getFullYear()>0&&next.getFullYear()<=9999){active=next;paint(focus);}};
  const set=value=>{
   input.value=value;
   for(const kind of ['input','change'])input.dispatchEvent(new Event(kind,{bubbles:true}));
   dismiss(true);
  };
  panel.addEventListener('click',e=>{
   const b=e.target.closest('button');
   if(b?.dataset.day){set(b.dataset.day);return;}
   if(b?.dataset.cal==='close'){dismiss(true);return;}
   if(b?.dataset.cal==='today'||b?.dataset.cal==='clear'){set(b.dataset.cal==='today'?isoDate(today):'');return;}
   if(b?.dataset.cal==='prev'||b?.dataset.cal==='next'){step(moveMonth(b.dataset.cal==='prev'?-1:1),false);if(b.disabled)grid.querySelector('[tabindex="0"]')?.focus();}
  });
  grid.addEventListener('keydown',e=>{
   if(!e.target.matches('[data-day]'))return;
   const shift={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-((active.getDay()+6)%7),End:6-((active.getDay()+6)%7)}[e.key];
   let next=Number.isInteger(shift)?offerDate(active.getFullYear(),active.getMonth(),active.getDate()+shift):null;
   if(e.key==='PageUp'||e.key==='PageDown')next=moveMonth((e.key==='PageUp'?-1:1)*(e.shiftKey?12:1));
   if(next){e.preventDefault();step(next,true);}
  });
  const listeners=new AbortController(), options={signal:listeners.signal};
  function dismiss(restore){
   listeners.abort();panel.remove();trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-controls');
   dismissOfferCalendar=null;if(restore&&trigger.isConnected)trigger.focus({preventScroll:true});
  }
  function place(){
   if(!trigger.isConnected||!field.getClientRects().length){dismiss(false);return;}
   const gap=8,anchor=field.getBoundingClientRect(),vp=window.visualViewport;
   const vx=vp?.offsetLeft||0,vy=vp?.offsetTop||0,w=vp?.width||document.documentElement.clientWidth,h=vp?.height||window.innerHeight;
   if(anchor.bottom<vy||anchor.top>vy+h){dismiss(false);return;}
   panel.style.width=Math.max(0,Math.min(304,w-gap*2))+'px';
   const width=panel.offsetWidth,natural=panel.scrollHeight+2;
   const below=vy+h-anchor.bottom-gap*2,above=anchor.top-vy-gap*2;
   const useBelow=below>=natural||below>=above,room=Math.max(0,useBelow?below:above);
   panel.style.maxHeight=Math.min(natural,room)+'px';
   panel.style.left=Math.max(vx+gap,Math.min(anchor.left,vx+w-width-gap))+'px';
   panel.style.top=(useBelow?anchor.bottom+gap:anchor.top-gap-Math.min(natural,room))+'px';
  }
  dismissOfferCalendar=dismiss;
  trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',panel.id);
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!trigger.contains(e.target))dismiss(false);},{...options,capture:true});
  document.addEventListener('focusin',e=>{if(!panel.contains(e.target)&&!trigger.contains(e.target))dismiss(false);},options);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();dismiss(true);}},options);
  window.addEventListener('scroll',place,{...options,capture:true,passive:true});
  window.addEventListener('resize',place,options);
  window.visualViewport?.addEventListener('resize',place,options);
  window.visualViewport?.addEventListener('scroll',place,options);
  window.addEventListener('hashchange',()=>dismiss(false),options);
  paint();if(panel.hasAttribute('popover'))panel.showPopover();place();
  grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
 }
 const referralAccepted=r=>Number.isSafeInteger(r.accepted)&&r.accepted>=0?r.accepted:(Number(r.claimed)||0)+(r.joined&&!r.awarded?1:0);
 globalThis.huhReferralStats=()=>{
  const r=read(referralKey,referralEmpty());
  return {accepted:referralAccepted(r),qualified:Number(r.claimed)||0,code:r.code||''};
 };
 const refIcon='<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="12" width="28" height="19" rx="4"/><path d="M4 19h28M18 12v19M18 12C8 12 9 3 14 6c2 1 4 6 4 6s2-5 4-6c5-3 6 6-4 6Z" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const referralButton=(action,label,tone='primary')=>'<button type="button" class="hp-ref-btn hp-ref-'+tone+'" data-hp-ref-action="'+action+'">'+label+'</button>';
 const refAttrs=(enabled,bonus,limit)=>' data-hp-referral data-active="'+Number(enabled)+'" data-bonus="'+Number(bonus)+'" data-limit="'+Number(limit)+'"';
 const refProgress=r=>!r.code?0:!r.joined?1:!r.awarded?2:3;
 globalThis.huhReferralRender=(enabled,bonus,limit)=>{
  const r=read(referralKey,referralEmpty()),claimed=Number(r.claimed)||0, step=refProgress(r);
  const base=r.code?location.origin+'/#dashboard/shop/referrals/'+r.code:'';
  const codeImage=r.code&&typeof hpPracticeInviteImage==='function'?hpPracticeInviteImage(r.code):'';
  const block=!enabled||bonus!==1?'Enable practice referrals and save a one-stamp bonus to begin.':claimed>=limit?'The practice referrer has reached the reward cap.':null;
  const sequence=[['Create invite','Preview a private link and QR.'],['Friend joins','Joining alone earns nothing.'],['First paid visit','One practice stamp each.']];
  const next=step===0?(block?'':referralButton('new','Create practice invite')):step===1?referralButton('join','Join as sample friend'):step===2?(block?'':referralButton('paid','Confirm sample paid purchase')):referralButton('paid','Test duplicate purchase','secondary');
  const explanation=step===1?'Confirm a paid purchase once the sample friend has joined.':step===3?'Practice reward unlocked: one sample stamp each. No live cards changed.':block||'';
  return '<section class="hp-shop-field-card hp-referral hp-ref-studio" aria-labelledby="hp-ref-title"'+refAttrs(enabled,bonus,limit)+'><div class="hp-ref-workflow"><span class="hp-ref-kicker">Private rehearsal</span><h2 id="hp-ref-title">Try the customer invite</h2><p class="hp-ref-lead">Rehearse the invite, the join and the first paid visit. Nothing is sent to customers.</p><ol class="hp-ref-steps">'+sequence.map(([title,note],i)=>'<li data-step="'+(i<step?'done':i===step?'current':'pending')+'"'+(i===step?' aria-current="step"':'')+'><span class="hp-ref-step-num">'+(i+1)+'</span><div><strong>'+title+'</strong><small>'+note+'</small></div><span class="hp-ref-step-status">'+(i<step?'Done':i===step?'Next':'Waiting')+'</span></li>').join('')+'</ol><div class="hp-ref-controls">'+next+(r.code?referralButton('reset','Clear practice invite','secondary'):'')+'</div>'+(explanation?'<p class="hp-ref-explanation">'+explanation+'</p>':'')+'<p id="hp-ref-feedback" class="hp-ref-feedback" role="status"></p></div><aside class="hp-ref-pass" aria-label="Customer invite preview"><div class="hp-ref-pass-head"><span>Customer preview</span>'+refIcon+'</div><h3>Bring a friend</h3><p>One stamp each after their first paid visit.</p><div class="hp-ref-qr-stage">'+(codeImage||'<div class="hp-ref-qr-empty">'+refIcon+'<span>Your QR appears here</span></div>')+'</div>'+(base?'<div class="hp-ref-link-tools"><a href="'+safe(base)+'" class="hp-ref-btn hp-ref-pass-btn" data-hp-ref-link>Open practice invite</a>'+referralButton('copy','Copy practice link','pass-btn')+'</div><p class="hp-ref-scope">Rehearsal data stays in this browser.</p>':'')+'<p class="hp-ref-count"><strong>'+claimed+' of '+limit+'</strong> practice referrals rewarded for Ram</p></aside></section>';
 };
 globalThis.huhReferralGuest=(code,name,enabled,bonus,limit)=>{
  const r=read(referralKey,referralEmpty()),known=r.code===code;
  return '<section class="hp-ref-guest"'+refAttrs(enabled,bonus,limit)+' data-hp-ref-guest><div class="hp-ref-pass">'+refIcon+'<span class="hp-ref-kicker">Private practice invite</span><h1>'+safe(name)+' invites a friend</h1><p>'+(!known?'This invitation is not available in this browser. Open it where it was created.':r.joined?'Sample friend joined. A stamp is only earned after the first paid visit.':'Rehearse joining as a friend. Joining does not add a stamp.')+'</p>'+(known&&!r.joined?referralButton('join','Join as sample friend'):'')+'<a class="hp-ref-btn hp-ref-pass-btn" href="#dashboard/shop/referrals">Back to referral rehearsal</a><p id="hp-ref-feedback" class="hp-ref-feedback" role="status"></p></div></section>';
 };
 function preview(form){
  document.querySelector('#hp-campaign-title').textContent=form.elements.title.value;
  document.querySelector('#hp-campaign-text').textContent=form.elements.text.value||'Your message appears here.';
  const group=form.elements.audience.value,all=match(group,false).length,paused=read(prefsKey,{}),opted=match(group).filter(x=>!paused[x.name]).length;
  form.querySelectorAll('[data-hp-audience]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hpAudience===group)));
  const moreLabel=moreAudienceLabel(group),selection=form.querySelector('[data-hp-more-selection]');
  if(selection){selection.textContent=moreLabel?' · '+moreLabel:'';selection.hidden=!moreLabel;}
  document.querySelector('#hp-campaign-aud').textContent=opted+' opted-in fictional members'+(all>opted?' · '+(all-opted)+' opted-out excluded':'');
  document.querySelector('#hp-compose-recipients').textContent=opted+' '+(opted===1?'recipient':'recipients');
  document.querySelector('#hp-compose-length').textContent=form.elements.text.value.length+' / 180';
  document.querySelector('#hp-compose-preview-time').textContent=form.elements.delivery.value==='later'?'Sample lock screen · Scheduled':'Sample lock screen';
  const kind=form.elements.offerKind.value;
  const desc=offerSummary({offerKind:kind,offerValue:form.elements.offerValue.value,offerItem:form.elements.offerItem.value,offerUntil:form.elements.offerUntil.value});
  for(const id of ['#hp-offer-summary','#hp-compose-offer-preview']){
   const node=document.querySelector(id);node.textContent=desc;node.hidden=!desc;
  }
  form.querySelector('#hp-offer-value-row').hidden=kind==='free';
  form.querySelector('#hp-offer-item-row').hidden=kind==='bonus';
  form.querySelector('#hp-offer-value-label').textContent=({percent:'Discount (%)',amount:'Amount in euros',bonus:'Number of bonus stamps'})[kind]||'Discount (%)';
  form.elements.offerValue.inputMode=kind==='amount'?'decimal':'numeric';
  form.querySelector('#hp-offer-item-label').textContent=kind==='free'?'What is free?':'Applies to (optional)';
  form.querySelector('[data-hp-toggle=offer]').hidden=!form.querySelector('#hp-campaign-offer').hidden;
  form.querySelector('[data-hp-toggle=title]').textContent=form.querySelector('#hp-compose-title-field').hidden?(cap(form.elements.title.value)?'Edit title':'Add title'):'Hide title field';
  const later=form.elements.delivery.value==='later';
  form.querySelector('[data-hp-toggle=timing]').textContent=later?'Test now instead':'Schedule';
  form.querySelector('button[value=test]').textContent=later?'Queue scheduled test':'Queue test only';
  const hint=form.querySelector('#hp-compose-preflight'),draft=Object.fromEntries(new FormData(form));
  const summary=form.querySelector('#hp-cleanup-summary'),expiryCopy=cleanupSummary(draft);
  if(summary.textContent!==expiryCopy)summary.textContent=expiryCopy;
  const verdict=deliveryHint(draft,read(key,{}),paused);
  if(hint.textContent!==verdict)hint.textContent=verdict;
  hint.hidden=!verdict;


 }
 if(typeof document==='undefined'){
  globalThis.huhMerchantPracticeRules={match,campaign,messageTimes,previewClockParts,profileMessagePage,profileMessageState,qualify,referralAccepted,walletHistory,walletPromotion,walletHistoryState,underWalletLimit};return;
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPreviewClock();});
 window.addEventListener('pageshow',refreshPreviewClock);
 document.addEventListener('click',e=>{
  const trigger=e.target.closest?.('.hp-date-trigger');if(trigger)openOfferCalendar(trigger);
 });
 document.addEventListener('input',e=>{if(e.target.form?.id==='hp-campaign-form'&&e.target.name!=='offerKind')preview(e.target.form);});
 document.addEventListener('change',e=>{
  if(e.target.form?.id==='hp-campaign-form'){
   if(e.target.name==='offerKind'){e.target.form.elements.offerValue.value=offerKinds[e.target.value]?.[1]||'';e.target.form.elements.offerItem.value='';}
   preview(e.target.form);
  }
  if(e.target.matches('[data-hp-wallet-promos]')){
   const prefs=read(prefsKey,{}),paused=!e.target.checked;
   if(!write(prefsKey,{...prefs,Ram:paused})){e.target.checked=paused;root.querySelector('[data-hp-wallet-pref-result]').textContent='This browser could not save the preference.';return;}
   globalThis.huhWalletCustomer();
   root.querySelector('[data-hp-wallet-promos]').focus({preventScroll:true});
   root.querySelector('[data-hp-wallet-pref-result]').textContent=paused?'Shop promotions turned off.':'Shop promotions turned on.';
  }
 });
 document.addEventListener('submit',e=>{
  const form=e.target,id=form.dataset?.hpAuto;
  if(['lapsed','birthday'].includes(id)){
   e.preventDefault();const fd=new FormData(form),wording=cap(fd.get('wording')),out=form.querySelector('[role=status]'),bonus=id==='birthday'?Number(fd.get('bonus')):0;
   if(!wording||wording.length>180||!Number.isInteger(bonus)||bonus<0||bonus>3){out.textContent='Check the wording and sample bonus.';return;}
   const enabled=fd.has('enabled');
   out.textContent=write(autoKey,{...read(autoKey,{}),[id]:{wording,bonus,enabled}})?'Practice draft saved. No message is scheduled.':'This browser could not save the draft.';
   return;
  }
  if(form.id!=='hp-campaign-form')return;e.preventDefault();
  const out=form.querySelector('#hp-campaign-feedback'), draft=Object.fromEntries(new FormData(form)), box=read(key,{}), queue=walletHistory(box);
  draft.defaultKeepDays=shopKeepDays();
  if(e.submitter?.value==='test'){
   const {error,event}=campaign(draft,Date.now(),queue,read(prefsKey,{}));if(error){out.textContent=error;if(error.includes('last day'))form.elements.offerUntil.focus();return;}
   if(!write(key,{draft,queue:[{...event,id:crypto.randomUUID()},...queue]})){out.textContent='This browser could not save the test.';return;}
   drawDesk();document.querySelector('#hp-campaign-feedback').textContent='Queued a simulation for '+event.count+' opted-in fictional '+(event.count===1?'member':'members')+'. Nothing was sent.';return;
  }
  out.textContent=write(key,{draft,queue})?'Draft saved in this browser.':'This browser could not save the draft.';
 });
 document.addEventListener('click',async e=>{
  if(e.target.closest?.('[data-hp-open-history]')){
   e.preventDefault();location.hash='#dashboard/messages';
   const go=()=>{const h=document.getElementById('message-history');if(h){h.focus({preventScroll:true});h.scrollIntoView({block:'start'});}};
   requestAnimationFrame(()=>requestAnimationFrame(go));
   return;
  }
  const jump=e.target.closest?.('[data-hp-compose-jump]');
  if(jump){
   const target=document.querySelector(jump.dataset.hpComposeJump==='preview'?'#hp-campaign-phone':'#hp-campaign-form textarea[name=text]');
   if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}
   return;
  }
  if(e.target.closest?.('[data-hp-compose]')){e.preventDefault();document.querySelector('#hp-campaign-form textarea[name=text]')?.focus();return;}
  const b=e.target.closest?.('button');if(!b)return;
  if(b.hasAttribute('data-hp-member-page')){
   if(b.disabled)return;
   const panel=b.closest('[data-hp-member-history]'),person=panel?.dataset.hpMemberHistory;
   if(!person)return;
   const {page}=profileMessagePage(walletHistory(read(key,{})),person,Number(b.dataset.hpMemberPage));
   memberPages.set(person,page);
   const replacement=document.createElement('template');replacement.innerHTML=globalThis.huhProfileMessageHistory(person,page);
   const next=replacement.content.firstElementChild;
   if(!next)return;
   panel.replaceWith(next);
   const focus=next.querySelector('[data-hp-page-dir="'+b.dataset.hpPageDir+'"]:not([disabled])')||next.querySelector('[data-hp-member-page-range]');
   focus?.focus({preventScroll:true});
   const box=next.querySelector('.hp-member-message-rows')?.getBoundingClientRect();
   if(box&&(box.top<150||box.top>innerHeight-100))next.scrollIntoView({block:'start'});
   return;
  }
  if(b.dataset.hpWithdraw){
   const box=read(key,{}),rows=walletHistory(box),id=b.dataset.hpWithdraw;
   if(!rows.some(x=>x.id===id&&!Number.isFinite(x.withdrawnAt)))return;
   const scheduled=rows.find(x=>x.id===id).eligibleAt>Date.now();
   const saved=write(key,{...box,queue:rows.map(x=>x.id===id?{...x,withdrawnAt:Date.now()}:x)});
   if(saved)drawDesk();
   const out=document.querySelector('[data-hp-history-status]');
   if(out){out.textContent=saved?(scheduled?'Scheduled test canceled. The history entry stays.':'Hidden from the customer view. The history entry stays.'):'This browser could not withdraw the message.';out.setAttribute('tabindex','-1');out.focus({preventScroll:true});}
   return;
  }
  if(b.hasAttribute('data-hp-remove-offer')){const add=b.form.querySelector('[data-hp-toggle=offer]');add.click();add.focus();return;}
  if(b.hasAttribute('data-hp-more')){const list=document.querySelector('#hp-more-audiences');list.hidden=!list.hidden;b.setAttribute('aria-expanded',String(!list.hidden));return;}
  if(b.dataset.hpAudience){b.form.elements.audience.value=b.dataset.hpAudience;preview(b.form);return;}
  if(b.dataset.hpToggle){
   const el=document.getElementById(b.getAttribute('aria-controls')),show=el.hidden;el.hidden=!show;
   b.setAttribute('aria-expanded',String(show));
   if(b.dataset.hpToggle==='timing')b.form.elements.delivery.value=show?'later':'now';
   if(b.dataset.hpToggle==='offer'){
    if(show&&!b.form.elements.offerKind.value){b.form.elements.offerKind.value='percent';b.form.elements.offerValue.value='20';}
    if(!show){for(const x of b.form.querySelectorAll('[name=offerKind]'))x.checked=false;for(const k of ['offerUntil','offerItem','offerValue'])b.form.elements[k].value='';}
   }
   preview(b.form);
   if(show)el.querySelector('input:checked, input:not([type=radio])')?.focus();return;
  }
  if(b.hasAttribute('data-hp-save-cleanup')){
   const holder=b.closest('.hp-cleanup-setting'),selected=holder.querySelector('select').value,out=holder.querySelector('[role=status]');
   if(!keepDays.includes(selected)||!write(cleanupKey,selected)){out.textContent='Could not save the expiry default.';return;}
   const form=document.querySelector('#hp-campaign-form'),perMessage=form.elements.keepDays;
   form.elements.defaultKeepDays.value=selected;
   const opt=perMessage.querySelector('option[value=""]');opt.textContent='Use default ('+selected+' day'+(selected==='1'?'':'s')+')';
   preview(form);out.textContent='Default saved in this browser. Queued messages keep their expiry.';return;
  }
  if(b.hasAttribute('data-hp-save-limits')){
   const form=document.querySelector('#hp-campaign-form'), box=read(key,{}), previous={...defaults,...box.draft};
   const draft={...previous,...Object.fromEntries(['quietFrom','quietTo','weekly'].map(k=>[k,form.elements[k].value]))};
   const out=b.parentElement.querySelector('[role=status]');
   if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.quietFrom)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.quietTo)||!['1','2','3'].includes(draft.weekly)){out.textContent='Choose valid quiet hours and a weekly limit.';return;}
   out.textContent=write(key,{...box,draft})?'Limits saved for practice.':'This browser could not save the limits.';return;
  }
  if(b.hasAttribute('data-hp-birthday-wallet-run')){
   const box=b.closest('[data-hp-birthday-wallet]'),draft=read(autoKey,{}).birthday,message=cap(draft?.wording);
   const get=box.querySelector('[role=status]');
   let birthday='';try{birthday=getDesk().members.ram?.birthday||'';}catch{}
   const today=new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'long',timeZone:'Europe/Dublin'}).format(new Date());
   if(!draft?.enabled||draft?.bonus!==1||!message||birthday!==today){get.textContent='Save an enabled birthday draft with 1 stamp and set Ram’s birthday to today first.';return;}
   b.disabled=true;get.textContent='Checking the demo pass…';
   try{
    const r=await fetch('/api/wallet-birthday-demo',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
     body:JSON.stringify({action:'birthday_demo',bonus:1,wording:message})});
    const v=await r.json();
    if(r.ok)birthdayDemoStatus(box,v.status);
    else {b.hidden=true;get.textContent='The demo test did not complete. Check the Wallet record before retrying.';}
   }catch{b.hidden=true;get.textContent='The result could not be verified. Check the Wallet record before retrying.';}
   return;
  }
  if(b.hasAttribute('data-hp-auto-preview')){
   const form=document.querySelector('#hp-campaign-form'),src=b.closest('[data-hp-auto]');if(!form||!src)return;
   form.elements.title.value=src.dataset.hpAuto==='birthday'?'Happy birthday!':'See you soon?';
   form.elements.text.value=src.elements.wording.value;form.elements.text.focus();preview(form);return;
  }
  if(b.dataset.hpCampaignTemplate){const t=templates[b.dataset.hpCampaignTemplate]; if(t){b.form.elements.title.value=t[0];b.form.elements.text.value=t[1];preview(b.form);}return;}
  const action=b.dataset.hpRefAction;if(!action)return;
  const el=b.closest('[data-hp-referral]');if(!el)return;const r=read(referralKey,referralEmpty()),enabled=el.dataset.active==='1',bonus=Number(el.dataset.bonus);let next,error,notice;
  if(action==='copy'){try{await navigator.clipboard.writeText(el.querySelector('[data-hp-ref-link]').href);notice='Private practice link copied. It only replays this browser’s rehearsal.';}catch{notice='Could not copy. Use the practice invite link instead.';}document.querySelector('#hp-ref-feedback').textContent=notice;return;}
  if(action==='new'&&enabled&&bonus===1&&!r.code&&(Number(r.claimed)||0)<Number(el.dataset.limit)){next={...referralEmpty(),claimed:Number(r.claimed)||0,accepted:referralAccepted(r),code:'practice-'+crypto.randomUUID().slice(0,8)};notice='Practice invite created. Nothing was sent.';}
  if(action==='join'&&r.code&&!r.joined){next={...r,joined:true,accepted:referralAccepted(r)+1};notice='Friend joined. No bonus until their first paid purchase.';}
  if(action==='paid'){const result=qualify(r,{id:r.code+'-first',paid:true,priorPaid:0,payer:'sample-friend'},enabled,bonus,Number(el.dataset.limit),Number(r.claimed)||0);error=result.error;if(!error){next={...result.state,claimed:(Number(r.claimed)||0)+1,accepted:referralAccepted(r)};notice='Qualified · one practice stamp each. No live cards changed.';}}
  if(action==='reset'){next={...referralEmpty(),claimed:Number(r.claimed)||0,accepted:referralAccepted(r)};notice='Invite cleared. The practice referral count and shop settings were kept.';}
  if(next){if(!write(referralKey,next)){document.querySelector('#hp-ref-feedback').textContent='This browser could not save the rehearsal.';return;}drawDesk();document.querySelector('.hp-ref-controls button, .hp-ref-guest a')?.focus({preventScroll:true});}
  document.querySelector('#hp-ref-feedback').textContent=error||notice||'No change.';
 });
})();
