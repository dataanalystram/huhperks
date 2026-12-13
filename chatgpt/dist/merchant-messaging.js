/* Private practice only: no network, notification APIs, or member writes. */
(() => {
 const key='hp:merchant-messages:v1',autoKey='hp:message-automation-practice:v1', referralKey='hp:referral-rehearsal:v1';
 const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}};
 const write=(k,value)=>{try{localStorage.setItem(k,JSON.stringify(value));return true;}catch{return false;}};
 const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const audiences=[['all','Everyone'],['regulars','Regulars'],['close','Close to a reward'],['lapsed','Not seen in a month']];
 const people=[
  {name:'Ram',regulars:true,close:true,opted:true},{name:'Theo',lapsed:true,opted:true},
  {name:'Sam',regulars:true,lapsed:true,opted:false},{name:'Noor',close:true,opted:true}
 ];
 const match=(group,optInOnly=true)=>people.filter(x=>(group==='all'||x[group])&&(!optInOnly||x.opted));
 const defaults={audience:'all',title:'',text:'',delivery:'now',when:'',offerUntil:'',quietFrom:'21:00',quietTo:'08:00',weekly:'1'};
 const templates={welcome:['Glad you joined','Your loyalty card is ready for your next visit.'],reward:['You’re nearly there','Your next visit could unlock your reward.'],return:['See you soon?','We’d love to see you again when you’re nearby.']};
 const cap=s=>String(s||'').trim(); const referralEmpty=()=>({code:'',joined:false,awarded:false,purchase:''});
 function qualify(state,event,enabled,bonus,limit,claimed=0){
  if(!enabled||bonus!==1)return {state,error:'Turn on Bring a friend and save a one-stamp bonus first.'};
  if(!state.joined)return {state,error:'The friend needs to join before a purchase can qualify.'};
  if(state.awarded)return {state,error:'This friend’s first purchase already earned the bonus.'};
  if(claimed>=limit)return {state,error:'This member has reached their referral cap.'};
  if(!event?.id||event.paid!==true||event.priorPaid!==0||event.payer!=='sample-friend')return {state,error:'Only the friend’s first paid purchase qualifies.'};
  return {state:{...state,awarded:true,purchase:event.id},bonuses:{inviter:1,friend:1}};
 }
 function campaign(values,stamp=Date.now(),history=[]){
  if(!audiences.some(([v])=>v===values.audience)||!['now','later'].includes(values.delivery))return {error:'Choose a valid audience and delivery time.'};
  if(!cap(values.title)||cap(values.title).length>55||!cap(values.text)||cap(values.text).length>180)return {error:'Enter a title and message within the limits.'};
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.quietFrom)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.quietTo)||!['1','2','3'].includes(String(values.weekly)))return {error:'Choose valid quiet hours and a weekly limit.'};
  if(values.offerUntil&&(!/^\d{4}-\d{2}-\d{2}$/.test(values.offerUntil)||!Number.isFinite(Date.parse(values.offerUntil+'T23:59:59'))))return {error:'Choose a valid offer expiry.'};
  const requested=values.delivery==='later'?Date.parse(values.when):stamp;
  if(!Number.isFinite(requested)||(values.delivery==='later'&&requested<=stamp))return {error:'Choose a future practice send time.'};
  const t=new Date(requested),padded=n=>String(n).padStart(2,'0'), clock=padded(t.getHours())+':'+padded(t.getMinutes()), a=values.quietFrom,b=values.quietTo;
  const quiet=a===b?false:a<b?clock>=a&&clock<b:clock>=a||clock<b;
  if(quiet){if(a>b&&clock>=a)t.setDate(t.getDate()+1);const [hr,min]=b.split(':').map(Number);t.setHours(hr,min,0,0);}
  if(values.offerUntil&&Date.parse(values.offerUntil+'T23:59:59')<t.getTime())return {error:'The offer ends before the simulated delivery time.'};
  const names=match(values.audience).filter(x=>history.filter(event=>event.people?.includes(x.name)&&event.eligibleAt<=t.getTime()&&event.eligibleAt>t.getTime()-7*864e5).length<Number(values.weekly)).map(x=>x.name);
  if(!names.length)return {error:'No opted-in practice members are eligible under this weekly limit.'};
  return {event:{title:cap(values.title),text:cap(values.text),audience:values.audience,people:names,count:names.length,stamp,eligibleAt:t.getTime(),quiet,status:'Simulated'}};
 }
 const dt=n=>new Date(n).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
 globalThis.huhMerchantMessages=(_d,p)=>{
  const box=read(key,{}),v={...defaults,...box.draft};
  const option=([k,n])=>'<option value="'+k+'"'+(v.audience===k?' selected':'')+'>'+n+'</option>';
  const field=(name,title,type,attr='')=>'<label>'+title+'<input name="'+name+'" type="'+type+'" '+attr+' value="'+safe(v[name])+'"></label>';
  const queue=(box.queue||[]).map(x=>'<li><strong>'+safe(x.title)+'</strong><span>'+x.count+' fictional recipient'+(x.count===1?'':'s')+' · '+safe(dt(x.eligibleAt))+(x.quiet?' · Held for quiet hours':'')+'</span><small>Simulation only</small></li>').join('');
  const auto=read(autoKey,{});
  const autoTile=(id,title,copy)=>{const a=auto[id]||{};return '<form class="hp-message-auto" data-hp-auto="'+id+'"><h3>'+title+'</h3><label><input type="checkbox" name="enabled" '+(a.enabled?'checked':'')+'> Enable practice draft</label><label>Test wording<textarea name="wording" maxlength="180">'+safe(a.wording??copy)+'</textarea></label>'+(id==='birthday'?'<label>Sample bonus stamps<input name="bonus" type="number" min="0" max="3" value="'+safe(a.bonus??1)+'"></label>':'')+'<button type="submit" class="desk-btn desk-btn-alt">Save automation draft</button><button type="button" class="desk-btn desk-btn-alt" data-hp-auto-preview>Load in composer</button><p role="status"></p></form>';};
  return '<section class="hp-campaign"><div class="hp-campaign-grid">'+
   '<form id="hp-campaign-form" class="desk-panel"><div class="hp-campaign-title"><span class="desk-eyebrow">Messages · Private practice</span><h1>A note on their lock screen</h1><p>Rehearse who receives it and when. Nothing is sent.</p></div><div class="hp-campaign-buttons"><button type="button" data-hp-campaign-template="welcome">Welcome</button><button type="button" data-hp-campaign-template="reward">Almost there</button><button type="button" data-hp-campaign-template="return">Come back</button></div><label>Audience<select name="audience">'+audiences.map(option).join('')+'</select></label><p id="hp-campaign-aud" class="desk-quiet">'+match(v.audience).length+' opted-in fictional members</p>'+field('title','Title','text','maxlength="55"')+'<label>Message<textarea name="text" maxlength="180">'+safe(v.text)+'</textarea></label><details><summary>Offer, timing and frequency</summary>'+field('offerUntil','Offer expiry (optional)','date')+'<label>Simulate delivery<select name="delivery"><option value="now">Now</option><option value="later"'+(v.delivery==='later'?' selected':'')+'>Schedule</option></select></label>'+field('when','Scheduled time (this device’s time zone)','datetime-local')+'<div class="hp-campaign-pair">'+field('quietFrom','Quiet from','time')+field('quietTo','Quiet until','time')+'</div><label>Maximum messages per week<select name="weekly">'+[1,2,3].map(n=>'<option'+(String(n)===v.weekly?' selected':'')+'>'+n+'</option>').join('')+'</select></label></details><div class="hp-campaign-buttons"><button type="submit" class="desk-btn desk-btn-alt" value="draft">Save draft</button><button type="submit" class="desk-btn" value="test">Queue test only</button></div><p id="hp-campaign-feedback" role="status"></p></form>'+
   '<aside class="desk-panel hp-campaign-phone"><div class="desk-lock"><span>FICTIONAL LOCK SCREEN</span><strong>9:41</strong><section><b>'+safe(p.name)+'</b><p id="hp-campaign-title">'+safe(v.title||'Your title')+'</p><p id="hp-campaign-text">'+safe(v.text||'Your message appears here.')+'</p></section></div></aside></div><section class="hp-message-autos"><h2>Automatic messages</h2><p>Save drafts and preview the copy. These settings never trigger delivery or award stamps.</p><div>'+autoTile('lapsed','When someone slips away','It’s been a while. We’d love to see you again.')+autoTile('birthday','On their birthday','Happy birthday from your favourite shop!')+'<article class="hp-message-auto"><h3>Quiet hours and limits</h3><p>Set delivery hours and the maximum per person in the composer. The test queue shows when a message would be eligible.</p></article></div></section><article class="desk-panel hp-campaign-history"><h2>Test queue</h2><p>No push, email or message will be sent.</p><ul>'+(queue||'<li>No practice messages queued yet.</li>')+'</ul></article></section>';
 };
 globalThis.huhReferralRender=(enabled,bonus,limit)=>{
  const r=read(referralKey,referralEmpty()),claimed=Number(r.claimed)||0,base=location.origin+'/#dashboard/shop/referrals/'+(r.code||'');
  const codeImage=r.code&&typeof hpPracticeInviteImage==='function'?hpPracticeInviteImage(r.code):'';
  return '<section class="hp-shop-field-card hp-referral" data-hp-referral data-active="'+Number(enabled)+'" data-bonus="'+Number(bonus)+'" data-limit="'+Number(limit)+'"><span class="desk-eyebrow">PRIVATE REHEARSAL</span><h2>Try the customer invite</h2><p>A friend joins through a private practice link, then their first paid visit earns one sample stamp each. Joining alone earns nothing.</p><ol><li>Invite '+(r.code?'created':'not created')+'</li><li>Friend '+(r.joined?'joined':'has not joined')+'</li><li>First purchase '+(r.awarded?'verified · Ram +1, friend +1':'not verified')+'</li></ol><p class="desk-quiet">'+claimed+' of '+limit+' practice referrals rewarded for Ram.</p>'+(r.code?codeImage+'<p><a href="'+safe(base)+'">Open practice invite</a> · <button type="button" data-hp-ref-action="copy">Copy practice link</button></p>':'')+'<div class="hp-campaign-buttons">'+(!r.code?'<button type="button" class="desk-btn" data-hp-ref-action="new"'+(!enabled||bonus!==1||claimed>=limit?' disabled':'')+'>Create practice invite</button>':'<button type="button" class="desk-btn desk-btn-alt" data-hp-ref-action="join"'+(r.joined?' disabled':'')+'>Join as sample friend</button><button type="button" class="desk-btn" data-hp-ref-action="paid"'+(!r.joined?' disabled':'')+'>'+(r.awarded?'Test duplicate purchase':'Confirm sample paid purchase')+'</button><button type="button" data-hp-ref-action="reset">Clear practice invite</button>')+'</div><p id="hp-ref-feedback" role="status"></p></section>';
 };
 function preview(form){
  document.querySelector('#hp-campaign-title').textContent=form.elements.title.value||'Your title';
  document.querySelector('#hp-campaign-text').textContent=form.elements.text.value||'Your message appears here.';
  const group=form.elements.audience.value,all=match(group,false).length,opted=match(group).length;
  document.querySelector('#hp-campaign-aud').textContent=opted+' opted-in fictional members'+(all>opted?' · '+(all-opted)+' opted-out excluded':'');
 }
 if(typeof document==='undefined'){
  globalThis.huhMerchantPracticeRules={match,campaign,qualify};return;
 }
 document.addEventListener('input',e=>{if(e.target.form?.id==='hp-campaign-form')preview(e.target.form);});
 document.addEventListener('change',e=>{if(e.target.form?.id==='hp-campaign-form')preview(e.target.form);});
 document.addEventListener('submit',e=>{
  const form=e.target,id=form.dataset?.hpAuto;
  if(['lapsed','birthday'].includes(id)){
   e.preventDefault();const fd=new FormData(form),wording=cap(fd.get('wording')),out=form.querySelector('[role=status]'),bonus=id==='birthday'?Number(fd.get('bonus')):0;
   if(!wording||wording.length>180||!Number.isInteger(bonus)||bonus<0||bonus>3){out.textContent='Check the wording and sample bonus.';return;}
   out.textContent=write(autoKey,{...read(autoKey,{}),[id]:{wording,bonus,enabled:fd.has('enabled')}})?'Practice draft saved. No message is scheduled.':'This browser could not save the draft.';return;
  }
  if(form.id!=='hp-campaign-form')return;e.preventDefault();
  const out=form.querySelector('#hp-campaign-feedback'), draft=Object.fromEntries(new FormData(form)), box=read(key,{}), queue=box.queue||[];
  if(e.submitter?.value==='test'){
   const {error,event}=campaign(draft,Date.now(),queue);if(error){out.textContent=error;return;}
   if(!write(key,{draft,queue:[event,...queue].slice(0,40)})){out.textContent='This browser could not save the test.';return;}
   drawDesk();document.querySelector('#hp-campaign-feedback').textContent='Queued a simulation for '+event.count+' opted-in fictional members. Nothing was sent.';return;
  }
  out.textContent=write(key,{draft,queue})?'Draft saved in this browser.':'This browser could not save the draft.';
 });
 document.addEventListener('click',async e=>{
  const b=e.target.closest?.('button');if(!b)return;
  if(b.hasAttribute('data-hp-auto-preview')){
   const form=document.querySelector('#hp-campaign-form'),src=b.closest('[data-hp-auto]');if(!form||!src)return;
   form.elements.title.value=src.dataset.hpAuto==='birthday'?'Happy birthday!':'See you soon?';
   form.elements.text.value=src.elements.wording.value;form.elements.text.focus();preview(form);return;
  }
  if(b.dataset.hpCampaignTemplate){const t=templates[b.dataset.hpCampaignTemplate]; if(t){b.form.elements.title.value=t[0];b.form.elements.text.value=t[1];preview(b.form);}return;}
  const action=b.dataset.hpRefAction;if(!action)return;
  const el=b.closest('[data-hp-referral]'),r=read(referralKey,referralEmpty()),enabled=el.dataset.active==='1',bonus=Number(el.dataset.bonus);let next,error,notice;
  if(action==='copy'){try{await navigator.clipboard.writeText(el.querySelector('a').href);notice='Private practice link copied. It only replays this browser’s rehearsal.';}catch{notice='Could not copy. Use the practice invite link instead.';}document.querySelector('#hp-ref-feedback').textContent=notice;return;}
  if(action==='new'&&enabled&&bonus===1&&!r.code&&(Number(r.claimed)||0)<Number(el.dataset.limit)){next={...referralEmpty(),claimed:Number(r.claimed)||0,code:'practice-'+crypto.randomUUID().slice(0,8)};notice='Practice invite created. Nothing was sent.';}
  if(action==='join'&&r.code&&!r.joined){next={...r,joined:true};notice='Friend joined. No bonus until their first paid purchase.';}
  if(action==='paid'){const result=qualify(r,{id:r.code+'-first',paid:true,priorPaid:0,payer:'sample-friend'},enabled,bonus,Number(el.dataset.limit),Number(r.claimed)||0);error=result.error;if(!error){next={...result.state,claimed:(Number(r.claimed)||0)+1};notice='Qualified · one practice stamp each. No live cards changed.';}}
  if(action==='reset'){next={...referralEmpty(),claimed:Number(r.claimed)||0};notice='Invite cleared. The practice referral count and shop settings were kept.';}
  if(next){if(!write(referralKey,next)){document.querySelector('#hp-ref-feedback').textContent='This browser could not save the rehearsal.';return;}drawDesk();}
  document.querySelector('#hp-ref-feedback').textContent=error||notice||'No change.';
 });
})();
