/* Separate private programme drafts and an in-memory sample transaction log.
   Never calls payment endpoints, Wallet APIs or the stamp checkout ledger. */
const programmeFit={
 challenge:['Build an everyday habit','Gyms, study cafés and short in-store events','Use a fixed finish date, allow closures and a small rest-day budget, then measure completions.'],
 prepaid:['Fast repeat purchases','Cafés and lunch spots with regulars','Use a modest bonus above a top-up threshold. Watch paid versus bonus credit and repeat spend.'],
 membership:['Recurring routines','Pilates, yoga and barbers with regular appointments','Use a clear cycle and visit allowance. Watch renewal and unused visits.'],
 pack:['A finite bundle','Class studios, tutors and car washes','Sell a fixed bundle with one clear expiry rule. Watch use before expiry and repeat pack purchases.'],
 coupon:['A targeted visit','New openings and businesses with quiet periods','Use one clear offer for a visit that otherwise might not happen. Watch incremental visits and margin after discount.'],
 points:['Basket sizes vary','Specialty retailers and businesses with mixed-price purchases','Tie earnings to eligible spend, then test how quickly a normal basket earns a meaningful reward. Watch repeat spend and reward cost.'],
 levels:['Recognition over discounts','Clubs and businesses with a frequent regular base','Give useful privileges such as priority booking. Watch movement between tiers and repeat visits, not just enrolments.'],
 wheel:['A one-off campaign','Events or retail promotions with a fixed prize budget','Use a short campaign rather than replacing predictable loyalty. Watch repeat visits against a fixed-reward comparison. The simulator does not run a real prize draw.']
};
const programmeSessions=new Map();
const programmeDraftKey=k=>'huhperks-programme-draft-v1:'+k;
function programmeKey(){
 const k=location.hash.split('/')[2];return Object.hasOwn(ProgramRules.catalog,k)?k:'';
}
function programmeStored(k){
 try{
  const v=JSON.parse(localStorage.getItem(programmeDraftKey(k))||'null');
  if(v){const checked=ProgramRules.validate(k,v);if(checked.config)return checked.raw;}
 }catch{}
 return ProgramRules.defaults(k);
}
function programmeField(f,v){
 const common=' name="'+esc(f.key)+'" data-programme-field';
 const dep=f.key==='percent'||f.key==='fixed'?' data-programme-discount="'+f.key+'"':'';
 if(f.type==='choice'){
  return '<label>'+esc(f.label)+'<select'+common+' aria-label="'+esc(f.label)+'">'+f.options.map(([key,title])=>'<option value="'+esc(key)+'" '+(key===v?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>';
 }
 if(f.type==='whole'||f.type==='money'){
  return '<label'+dep+'>'+esc(f.label)+'<input'+common+' inputmode="'+(f.type==='money'?'decimal':'numeric')+'" maxlength="12" value="'+esc(v)+'"'+(f.type==='optional'?'':' required')+'></label>';
 }
 return '<label>'+esc(f.label)+'<input'+common+' maxlength="'+f.max+'" value="'+esc(v)+'"'+(f.type==='optional'?'':' required')+'></label>';
}
const challengeLayoutName=k=>ProgramRules.challengeLayouts.find(([id])=>id===k)?.[1]||'Weeks';
function programmeTiles(k,c){
 if(k==='challenge')return [c.length+' days',c.challengeReward,c.delay==='0'?'At the scan':c.delay+' min after scan',c.weeklyRest+' / week · '+c.totalRest+' in all',c.closed.some(Boolean)?ProgramRules.daysOfWeek.filter((_,i)=>c.closed[i]).join(', '):'Open every day',c.reminder==='off'?'No reminder':(Number(c.reminder)-12)+' pm',challengeLayoutName(c.layout)];
 if(k==='prepaid')return [c.presets.map(ProgramRules.money).join(' · '),c.bonus+'% extra · up to '+ProgramRules.money(c.bonusCap)];
 if(k==='membership')return [ProgramRules.money(c.price)+' / '+c.period,c.visits+' visits per cycle'];
 if(k==='pack')return [c.visits+' visits · '+ProgramRules.money(c.price),c.days+' days'];
 if(k==='coupon')return [(c.discountType==='fixed'?ProgramRules.money(c.fixed):String(c.percent)+'%')+' off',c.days+' days · '+ProgramRules.money(c.minimum)+' min'];
 if(k==='points')return [c.earnMode==='visit'?c.visitRate+' points / visit':c.rate+' points / €1',c.tiers.map(t=>t.cost+' → '+t.name).join(' · ')];
 if(k==='levels')return [c.secondName+' · '+c.second+' visits',c.thirdName+' · '+c.third+' visits'];
 return [c.target+' stamps',c.prizes.map(x=>x.name).join(' / ')];
}
const wizardStepNames={
 prepaid:['Set the top-up','Choose extra credit'],membership:['Choose a price','Set the included visits'],
 pack:['Set the pack size','Choose its expiry'],coupon:['Choose a discount','Set redemption rules'],
 points:['Choose how points are earned','Choose the reward'],levels:['Set the second level','Set the third level'],
 wheel:['How many stamps unlock a spin?','What can customers win?']
};
const setupQuestions={
 challenge:['How many days in a row?','What do they get on the last day?','When does a day count?','How many rest days?','Which days are you closed?','An evening reminder?','How are the days drawn?'],
 prepaid:['How much can they top up?','What extra credit do they get?'],
 membership:['What does membership cost?','How many visits are included?'],
 pack:['How many visits are in a pack?','How long is the pack valid?'],
 coupon:['What is the offer?','How can they use it?'],
 points:['How do they earn points?','What can they get with points?'],
 levels:['When do they reach the next level?','What do your most loyal members get?'],
 wheel:['How many stamps to a spin?','What can they win?']
};
const setupQuestion=(kind,step)=>setupQuestions[kind][step]||'Review your card';
function programmePrizeEditor(rows){
 const freqs=[['very','Very often'],['often','Often'],['sometimes','Sometimes'],['rarely','Rarely']];
 const odds=ProgramRules.weights(rows);
 return '<input type="hidden" name="countPrizes" value="'+rows.length+'"><div class="programme-prize-rows">'+rows.map((r,i)=>'<div class="programme-prize-row"><label>Prize '+(i+1)+'<input aria-label="Prize '+(i+1)+'" name="prize'+i+'" maxlength="36" value="'+esc(r.name)+'" required></label><label>Comes up<select name="frequency'+i+'" aria-label="Prize '+(i+1)+' frequency">'+freqs.map(([v,n])=>'<option value="'+v+'"'+(r.frequency===v?' selected':'')+'>'+n+'</option>').join('')+'</select></label><output data-prize-percent="'+i+'">'+odds[i].percent+'%</output><button type="button" class="desk-btn desk-btn-alt" data-setup-prize-remove="'+i+'" aria-label="Remove prize '+(i+1)+'"'+(rows.length===2?' disabled':'')+'>×</button></div>').join('')+'</div><button type="button" class="desk-btn desk-btn-alt" data-setup-prize-add'+(rows.length===6?' disabled':'')+'>+ Add a prize</button>';
}
function programmeSetupWheel(rows,small=false,checkout=false){
 const slices=ProgramRules.weights(rows);
 const svg=hpPremiumWheelRotor(slices,{className:'programme-weight-wheel'});
 if(checkout)return svg;
 return '<section class="programme-odds-stage'+(small?' programme-odds-mini':'')+'"><h2>Prize wheel</h2><div class="hp-premium-wheel-frame">'+hpPremiumWheelPointer()+svg+'</div><ul class="sr-only">'+slices.map(p=>'<li>'+esc(p.name)+' · '+p.percent+'%</li>').join('')+'</ul><p>'+(small?'A full sample card unlocks one spin.':'Prize chances update as you edit. Practice preview only.')+'</p></section>';
}
function programmeWheelStart(c){
 return '<fieldset class="programme-wheel-start" data-setup-panel="0"><legend class="sr-only" tabindex="-1">How many stamps to a spin?</legend><p class="programme-wheel-intro">Any number from 4 to 12. A full card unlocks one spin.</p><div class="programme-wheel-range"><label for="wheel-setup-target">Stamps to unlock</label><p class="programme-wheel-number"><output for="wheel-setup-target" data-wheel-count>'+esc(c.target)+'</output> <span>stamps</span></p><input id="wheel-setup-target" name="target" type="range" min="4" max="12" step="1" value="'+esc(c.target)+'"><div class="programme-wheel-ticks" aria-hidden="true">'+Array.from({length:9},(_,i)=>'<span>'+(i+4)+'</span>').join('')+'</div></div><div class="programme-wheel-option"><label for="wheel-setup-join">First stamp free<span>They get one for joining.</span></label><input id="wheel-setup-join" type="checkbox" role="switch" value="on" name="joiningStamp"'+(c.joiningStamp==='on'?' checked':'')+'></div><label class="programme-wheel-line">The line under the stamps<input name="tagline" maxlength="70" value="'+esc(c.tagline||'')+'" placeholder="Spin the wheel for a prize"></label></fieldset>';
}
function programmePointsStart(config){
 const visit=config.earnMode==='visit',fields=ProgramRules.catalog.points.tiles[0][2],input=key=>programmeField(fields.find(f=>f.key===key),config[key]);
 const award=(key,label)=>'<label class="points-rate-field"><span class="sr-only">'+label+'</span><input name="'+key+'" data-programme-field inputmode="numeric" maxlength="4" value="'+esc(config[key])+'" required></label>';
 return '<fieldset class="programme-points-start" data-setup-panel="0"><legend class="sr-only" tabindex="-1">Points earnings</legend><input type="hidden" name="earnMode" value="'+(visit?'visit':'spend')+'"><div class="programme-points-segment" role="group" aria-label="How customers earn points"><button type="button" data-points-mode="spend" aria-pressed="'+(!visit)+'">By what they spend</button><button type="button" data-points-mode="visit" aria-pressed="'+visit+'">The same every visit</button></div><div class="programme-points-award"><div class="points-rate-row"><div class="programme-points-inputs">'+award('rate','Points per €1')+award('visitRate','Points per paid visit')+'<span data-points-unit></span></div><div class="points-rate-buttons"><button type="button" data-points-nudge="-1" aria-label="Fewer points">−</button><button type="button" data-points-nudge="1" aria-label="More points">+</button></div></div><input data-points-range type="range" min="1" max="10" step="1" aria-label="Adjust the points earned" value="'+esc(Number(visit?config.visitRate:config.rate)||1)+'"><div class="points-rate-ticks" data-points-ticks aria-hidden="true"></div><p class="programme-points-range-copy" data-points-copy></p></div><details class="programme-points-advanced"><summary>Minimum spend</summary>'+input('minimum')+'</details></fieldset>';
}
function programmePointsRewards(config){
 const name=i=>i===1?'reward':'tier'+i+'Name',cost=i=>i===1?'threshold':'tier'+i+'Cost';
 return '<fieldset class="programme-points-rewards" data-setup-panel="1" hidden><legend class="sr-only" tabindex="-1">Rewards</legend><p>Choose one to five rewards and how many points each one costs.</p><input type="hidden" name="tierCount" value="'+esc(config.tierCount)+'"><ol class="points-reward-list">'+Array.from({length:5},(_,k)=>{
  const i=k+1;
  return '<li data-points-reward="'+i+'"'+(i>Number(config.tierCount)?' hidden':'')+'><label><span class="sr-only">Reward '+i+'</span><input name="'+name(i)+'" data-programme-field maxlength="64" required value="'+esc(config[name(i)])+'" placeholder="A free coffee"></label><button type="button" data-points-remove="'+i+'" aria-label="Remove reward '+i+'">×</button><label class="points-price"><span class="sr-only">Points for reward '+i+'</span><input name="'+cost(i)+'" data-programme-field inputmode="numeric" maxlength="8" required value="'+esc(config[cost(i)])+'"></label><span data-points-example="'+i+'"></span></li>';
 }).join('')+'</ol><button type="button" class="desk-btn desk-btn-alt points-add-reward" data-points-add>Add a reward</button></fieldset>';
}
const challengeRewards=['A free coffee','A free pastry','A free cake slice'];
function challengeSampleTime(delay){
 const minutes=365+Math.max(0,Number(delay)||0),hour=Math.floor(minutes/60),minute=String(minutes%60).padStart(2,'0');
 return (hour%12||12)+':'+minute+' '+(hour<12?'am':'pm');
}
const challengeStepIds=['days','reward','timing','rest','closed','reminder','layout','review'];
function challengePanel(i,fields,c){
 const key=fields[0].key, opts=fields[0].options;
 const pills=(k,rows)=>'<div class="challenge-pill-group" role="group" aria-label="'+esc(fields.find(f=>f.key===k).label)+'">'+rows.map(([v,title])=>'<button type="button" class="desk-btn desk-btn-alt" data-challenge-pick="'+k+'" data-challenge-choice="'+v+'" aria-pressed="'+(String(c[k])===v)+'">'+title+'</button>').join('')+'</div>';
 const field=f=>programmeField(f,c[f.key]);
 if(i===0){
  const max=Math.max(42,Number(c[key])),marks=[7,14,21,30,42,...(max>42?[max]:[])];
  return '<div class="challenge-range challenge-duration"><div class="challenge-duration-value" aria-hidden="true"><output data-challenge-value="'+key+'">'+esc(c[key])+'</output> <span>days</span></div><input id="challenge-duration" class="challenge-duration-range" type="range" min="7" max="'+max+'" step="1" name="'+key+'" value="'+esc(c[key])+'" aria-label="Days in the challenge" aria-valuetext="'+esc(c[key])+' days"><div class="challenge-duration-ticks" aria-hidden="true">'+marks.map(n=>'<span style="--tick:'+((n-7)/(max-7)*100)+'%" data-duration-tick="'+n+'">'+n+'</span>').join('')+'</div></div><p class="challenge-duration-help" data-challenge-duration-help>Closed days and rest days count toward the finish date.</p>';
 }
 if(i===1)return '<div class="challenge-reward-rows" role="group" aria-label="Suggested rewards">'+challengeRewards.map(v=>'<button type="button" class="desk-btn desk-btn-alt" data-challenge-pick="'+key+'" data-challenge-choice="'+v+'" aria-pressed="'+(v===c[key])+'">'+v+'</button>').join('')+'</div><input type="hidden" name="'+key+'" value="'+esc(c[key])+'"><label class="challenge-custom-reward">Or write your own<input type="text" data-challenge-custom-reward autocomplete="off" maxlength="80" placeholder="Your own reward" value="'+esc(challengeRewards.includes(c[key])?'':c[key])+'"></label>';
 if(i===2)return '<div hidden>'+field(fields[0])+'</div><div class="challenge-timing-grid" role="group" aria-label="Check-in timing">'+opts.map(([v,title])=>'<button type="button" class="desk-btn desk-btn-alt" data-challenge-pick="delay" data-challenge-choice="'+v+'" aria-pressed="'+(String(c.delay)===v)+'"><span>'+title+'</span><i aria-hidden="true"></i></button>').join('')+'</div><p class="challenge-timing-note" data-challenge-timing aria-live="polite"></p>';
 if(i===5)return '<div hidden>'+field(fields[0])+'</div>'+pills(key,opts);
 if(i===3)return '<div class="challenge-rest-controls"><div><strong>Each week</strong><input type="hidden" name="weeklyRest" value="'+esc(c.weeklyRest)+'">'+pills('weeklyRest',[['0','No rest days'],['1','One a week'],['2','Two a week']])+'</div><label class="challenge-rest-amount">In the whole challenge <output data-challenge-value="totalRest">'+esc(c.totalRest)+' rest days</output><input name="totalRest" type="range" min="0" max="'+(Number(c.length)-1)+'" step="1" value="'+esc(c.totalRest)+'" aria-label="Rest days in the whole challenge"></label></div>';
 if(i===4)return '<div class="challenge-closed-group" role="group" aria-label="Closed weekdays">'+fields.map(f=>'<input type="hidden" name="'+f.key+'" value="'+esc(c[f.key])+'"><button type="button" class="desk-btn desk-btn-alt" data-challenge-toggle="'+f.key+'" aria-pressed="'+(c[f.key]==='closed')+'">'+f.label+'</button>').join('')+'</div><p class="challenge-closed-summary" data-challenge-closed-summary role="status">Open every day.</p>';
 return '<div hidden>'+field(fields[0])+'</div><div class="challenge-layout-grid" role="group" aria-label="Challenge layouts">'+opts.map(([k,label])=>'<button type="button" data-challenge-pick="layout" data-challenge-choice="'+k+'" aria-pressed="'+(c.layout===k)+'"><span class="challenge-layout-thumb" aria-hidden="true"></span><strong>'+label+'</strong></button>').join('')+'</div>';
}
function challengePanelPaint(f,c,art){
 for(const b of f.querySelectorAll('[data-challenge-pick]')){
  const k=b.dataset.challengePick,v=b.dataset.challengeChoice;b.setAttribute('aria-pressed',String(f.elements[k].value===v));
  if(k==='layout'&&!b.closest('fieldset').hidden)b.firstElementChild.innerHTML=challengeProgress(v,c.length,Math.min(12,c.length-1),art,c.closed);
 }
 const closedDays=[];
 for(const b of f.querySelectorAll('[data-challenge-toggle]')){
  const closed=f.elements[b.dataset.challengeToggle].value==='closed';
  b.setAttribute('aria-pressed',String(closed));if(closed)closedDays.push(b.textContent);
 }
 const summary=f.querySelector('[data-challenge-closed-summary]');
 if(summary){const label=closedDays.length?'Closed on '+new Intl.ListFormat('en-IE',{style:'long',type:'conjunction'}).format(closedDays)+'.':'Open every day.';if(summary.textContent!==label)summary.textContent=label;}
 const custom=f.querySelector('[data-challenge-custom-reward]'),reward=f.elements.challengeReward?.value;
 if(custom&&document.activeElement!==custom)custom.value=challengeRewards.includes(reward)?'':reward||'';
 const rewardIntro=f.querySelector('.challenge-setup-panel[data-setup-panel="1"] > p');
 if(rewardIntro)rewardIntro.textContent='The reward for '+c.length+' days in a row.';

 const days=f.querySelector('[data-challenge-value="length"]'), slider=f.elements.namedItem('length');
 if(days&&slider){
  const n=Number(slider.value), pct=(n-Number(slider.min))/(Number(slider.max)-Number(slider.min))*100;
  days.textContent=String(n);slider.style.setProperty('--duration-fill',pct+'%');slider.setAttribute('aria-valuetext',n+' days');
  for(const tick of f.querySelectorAll('[data-duration-tick]'))tick.toggleAttribute('data-selected',Number(tick.dataset.durationTick)===n);
  f.querySelector('[data-challenge-duration-help]').textContent='Closed days and rest days count as days, so a '+n+'-day challenge ends '+n+' days after the first scan.';
 }
 const delay=f.elements.namedItem('delay'),note=f.querySelector('[data-challenge-timing]');
 if(delay&&note){
  const msg=delay.value==='0'?'Example: a 6:05 am scan counts immediately.':'Example: a 6:05 am scan counts at '+challengeSampleTime(delay.value)+'.';
  if(note.textContent!==msg)note.textContent=msg;
 }
 const rest=f.elements.totalRest, restLabel=f.querySelector('[data-challenge-value="totalRest"]');
 if(rest&&restLabel){rest.max=Math.max(0,Number(f.elements.namedItem('length').value)-1);restLabel.textContent=rest.value+' rest days';}
}
document.addEventListener('input',e=>{
 const custom=e.target;if(!custom.hasAttribute?.('data-challenge-custom-reward'))return;
 const reward=custom.form?.elements.challengeReward;if(reward)reward.value=custom.value;
});
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-challenge-pick],[data-challenge-toggle]');
 if(!b)return;
 const f=b.form;if(!f||f.closest('[data-programme]')?.dataset.programme!=='challenge')return;
 const k=b.dataset.challengePick||b.dataset.challengeToggle;
 if(!k||!f.elements[k])return;
 f.elements[k].value=b.dataset.challengeChoice||(f.elements[k].value==='closed'?'open':'closed');
 f.elements[k].dispatchEvent(new Event('input',{bubbles:true}));
});
function setupSampleState(kind,c){
 const s=ProgramRules.start(kind,c);
 if(kind==='points')s.points=Math.min(35,Math.max(0,c.tiers[0].cost-1));
 if(kind==='levels')s.visits=c.second;
 if(kind==='prepaid')s.paid=c.preset1||c.topup;
 if(kind==='membership'){s.issued=true;s.current=Math.min(c.visits,4);}
 if(kind==='pack'){s.issued=true;s.visits=Math.min(c.visits,5);}
 if(kind==='coupon')s.issued=true;
 if(kind==='challenge'){s.issued=true;s.progress=Math.min(12,c.length-1);s.day=s.progress;}
 return s;
}
function programmeSetupFields(kind,index,fields,config){
 const field=f=>programmeField(f,config[f.key]).replace('data-programme-discount="'+f.key+'"','data-programme-discount="'+f.key+'"'+(kind==='coupon'&&(f.key==='percent'||f.key==='fixed')&&f.key!==config.discountType?' hidden':''));
 const group=(list,mode='')=>'<div class="programme-question-fields '+mode+'">'+list.map(field).join('')+'</div>';
 const choices=f=>'<div class="programme-question-choice" role="radiogroup" aria-label="'+esc(f.label)+'"><span>'+esc(f.label)+'</span><div>'+f.options.map(([value,label])=>'<label><input class="sr-only" type="radio" name="'+esc(f.key)+'" value="'+esc(value)+'"'+(value===config[f.key]?' checked':'')+'><span>'+esc(label)+'</span></label>').join('')+'</div></div>';
 if(kind==='prepaid'&&index===0){
  const byKey=key=>fields.find(f=>f.key===key);
  return group([byKey('topup')],'programme-question-lead')+'<section class="programme-question-presets" aria-label="Suggested top-ups"><h2>Suggested top-ups</h2><p>Set the amounts customers can choose from.</p>'+group(fields.filter(f=>f.key.startsWith('preset')),'programme-question-four')+'</section><details class="programme-question-example"><summary>Practice purchase amount</summary>'+group([byKey('sale')],'programme-question-lead')+'</details>';
 }
 const options=fields.filter(f=>f.type==='choice');
 return options.map(choices).join('')+group(fields.filter(f=>f.type!=='choice'),options.length?'programme-question-lead':'');
}
function programmeSetupPage(kind,p){
 const def=ProgramRules.catalog[kind],config=programmeStored(kind),stepCount=def.tiles.length+1;
 const step=kind==='challenge'?Math.max(0,challengeStepIds.indexOf(location.hash.split('/')[4])):0;
 const panels=def.tiles.map(([label,help,fields],i)=>{
  if(kind==='wheel'&&i===0)return programmeWheelStart(config);
  if(kind==='points')return i===0?programmePointsStart(config):programmePointsRewards(config);
  const legend=kind==='challenge'?setupQuestion(kind,i):wizardStepNames[kind][i]||label;
  const body=kind==='challenge'?challengePanel(i,fields,config):kind==='wheel'?'<div data-prize-editor>'+programmePrizeEditor(ProgramRules.prizeRows(config))+'</div>':programmeSetupFields(kind,i,fields,config);
  return '<fieldset'+(kind==='challenge'?' class="challenge-setup-panel"':'')+' data-setup-panel="'+i+'"'+(i?' hidden':'')+'><legend class="sr-only" tabindex="-1">'+esc(legend)+'</legend><p>'+esc(help)+'</p>'+body+'</fieldset>';
 }).join('');
 const checked=ProgramRules.validate(kind,config).config;
 const initial=setupSampleState(kind,checked);
 const view=ProgramRules.view(kind,initial,checked);
 return '<div class="programme-workspace programme-onboarding" data-programme="'+kind+'" style="--programme-tone:'+def.color+'"><aside class="programme-preview studio-workspace studio-shared-preview">'+studioPreviewHeader('data-setup-platform','Wallet preview',true)+'<div class="programme-wallet studio-frame" data-setup-preview>'+programmeWallet(kind,programmeArt(kind,p),view,checked,kind==='wheel'?{state:initial}:null,true)+'</div><p class="studio-note">Live design preview · practice only</p></aside><div class="programme-main"><form id="programme-setup" class="desk-panel" data-step="'+step+'" novalidate><span class="programme-setup-label">'+esc(def.name)+'</span><span class="programme-kicker" data-setup-step>Step 1 of '+stepCount+'</span><div class="programme-progress" data-setup-progress aria-hidden="true">'+Array.from({length:stepCount},(_,i)=>'<i'+(!i?' data-current':'')+'></i>').join('')+'</div><h1 data-setup-title tabindex="-1">'+esc(setupQuestion(kind,0))+'</h1>'+panels+'<fieldset data-setup-panel="'+(stepCount-1)+'" hidden><legend tabindex="-1">Review your card</legend><p>Check what customers will see before saving.</p><dl class="programme-review-summary" data-setup-review></dl><p>Saving opens your practice dashboard. It does not publish to Wallet.</p></fieldset><p role="status" class="programme-feedback" id="programme-setup-feedback"></p><div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-setup-back hidden>Back</button>'+'<button type="submit" class="desk-btn desk-btn-alt" data-setup-done>Done</button>'+'<button type="submit" class="desk-btn" data-setup-next>Next</button></div></form></div></div>';
}
function programmePointControls(f){
 const mode=f.elements.earnMode?.value||'spend',count=Number(f.elements.tierCount?.value||1);
 for(const key of ['rate','minimum','visitRate']){const el=f.elements[key];if(el)el.closest('label').hidden=key==='visitRate'?mode!=='visit':mode==='visit';}
 const slider=f.querySelector('[data-points-range]');
 if(slider){
  const rateField=f.elements[mode==='visit'?'visitRate':'rate'],val=rateField.value,n=Math.min(1000,Math.max(1,Number(val)||1));
  rateField.style.setProperty('--points-digits',String(Math.max(1,val.length)));
  const top=Math.max(10,Math.ceil(n/10)*10);
  slider.max=String(top);slider.value=String(n);
  slider.style.setProperty('--points-fill',((n-1)/(top-1)*100)+'%');
  slider.setAttribute('aria-valuetext',n+(mode==='visit'?' points per paid visit':' points for each euro spent'));
  f.querySelector('[data-points-unit]').textContent=(n===1?'point':'points')+(mode==='visit'?' per paid visit':' for every €1');
  f.querySelector('[data-points-copy]').textContent=mode==='visit'?'Every qualifying paid visit earns the same number of points.':'At checkout, staff enter the eligible amount from the bill.';
  const ticks=top===10?Array.from({length:10},(_,i)=>i+1):[1,Math.round(top/4),Math.round(top/2),Math.round(top*3/4),top];
  const tickBox=f.querySelector('[data-points-ticks]');tickBox.innerHTML=ticks.map(t=>'<span'+(t===n?' data-active':'')+'>'+t+'</span>').join('');
  f.querySelector('[data-points-nudge="-1"]').disabled=n<=1;
  f.querySelector('[data-points-nudge="1"]').disabled=n>=1000;
  f.querySelector('.programme-points-advanced').hidden=mode==='visit';
  for(const b of f.querySelectorAll('[data-points-mode]'))b.setAttribute('aria-pressed',String(b.dataset.pointsMode===mode));
  const min=ProgramRules.cents(f.elements.minimum.value)||0;
  for(const row of f.querySelectorAll('[data-points-reward]')){
   const i=Number(row.dataset.pointsReward),cost=Number(f.elements[i===1?'threshold':'tier'+i+'Cost'].value);
   row.hidden=i>count;row.querySelector('button').disabled=count<=1;
   const required=Math.max(min,Math.ceil(cost*100/n));
   row.querySelector('[data-points-example]').textContent=Number.isSafeInteger(cost)&&cost>0&&cost<=10000000?(mode==='visit'?'points · '+Math.ceil(cost/n)+' paid visits':required>1000000?'points · earned over multiple eligible purchases':'points · from '+ProgramRules.money(required)+' in one eligible purchase'):'points to claim';
  }
  f.querySelector('[data-points-add]').disabled=count>=5;
 }
 for(let i=2;i<=5;i++)for(const type of ['Cost','Name']){const el=f.elements['tier'+i+type];if(el)el.closest('label').hidden=i>count;}
}
function programmeSetupPaint(f){
 const kind=f.closest('[data-programme]').dataset.programme, step=Number(f.dataset.step), checked=ProgramRules.validate(kind,Object.fromEntries(new FormData(f)));
 const c=checked.config||ProgramRules.validate(kind,programmeStored(kind)).config;
 if(kind==='coupon')for(const el of f.querySelectorAll('[data-programme-discount]'))el.hidden=el.dataset.programmeDiscount!==f.elements.discountType.value;
 if(kind==='points')programmePointControls(f);
 const preview=f.closest('[data-programme]').querySelector('[data-setup-preview]');
 const initial=setupSampleState(kind,c),v=ProgramRules.view(kind,initial,c),end=ProgramRules.catalog[kind].tiles.length;
 const art=programmeArt(kind);
 if(kind==='challenge'){
  const time=challengeSampleTime(c.delay);
  v[1]=c.delay==='0'?'Counts at the scan':'Counts at '+time;
  art.previewTiming={time,atScan:c.delay==='0'};
 }

 const wheel=step===1&&kind==='wheel';
 // Only fictional prize labels enter this preview; escape each editable value.
 const rows=kind==='wheel'?ProgramRules.prizeRows(Object.fromEntries(new FormData(f))):[];
 if(kind==='wheel')ProgramRules.weights(rows).forEach((r,i)=>{f.querySelector('[data-prize-percent="'+i+'"]').textContent=r.percent+'%';});
 preview.classList.toggle('programme-wheel-stage',wheel);
 f.closest('[data-programme]').querySelector('.studio-preview-toolbar .desk-filter').hidden=wheel;
 preview.innerHTML=wheel?programmeSetupWheel(rows):programmeWallet(kind,art,v,c,kind==='wheel'?{state:initial}:null,true);
 const summaries=programmeTiles(kind,c);
 if(step===end)f.querySelector('[data-setup-review]').innerHTML=summaries.map((value,i)=>'<div><dt>'+esc(ProgramRules.catalog[kind].tiles[i][0])+'</dt><dd>'+esc(value)+'</dd></div>').join('');
 f.querySelectorAll('[data-setup-progress] i').forEach((el,i)=>{el.toggleAttribute('data-current',i===step);el.toggleAttribute('data-complete',i<step);});
 for(const p of f.querySelectorAll('[data-setup-panel]'))p.hidden=Number(p.dataset.setupPanel)!==step;
 if(kind==='challenge'){challengePanelPaint(f,c,art);if(step===0)f.querySelector('[data-setup-panel="0"] > p').textContent='The last day earns the reward. A challenge that has started keeps the number it started with.';if(step===2)f.querySelector('[data-setup-panel="2"] > p').textContent='The timer starts when staff scan the card. Only one check-in can count per day.';}
 f.querySelector('[data-setup-step]').textContent='Step '+(step+1)+' of '+(end+1);
 f.querySelector('[data-setup-back]').hidden=step===0;
 f.querySelector('[data-setup-title]').textContent=setupQuestion(kind,step);
 if(kind==='wheel'){
  f.querySelector('[data-wheel-count]').textContent=f.elements.target.value;

 }
 f.querySelector('[data-setup-done]').hidden=step===end;
 const next=f.querySelector('[data-setup-next]');
 {
  const previous=f.closest('[data-programme]').querySelector('[data-setup-previous]');
  previous.setAttribute('aria-label',step===0?'All card types':'Previous question');
  next.setAttribute('title',step<end-1?'Next: '+ProgramRules.catalog[kind].tiles[step+1][0]:'');
 }
 next.textContent=step===end?'Keep this practice card':kind==='challenge'&&step<end-1?'Next: '+ProgramRules.catalog[kind].tiles[step+1][0]:kind==='wheel'&&step===0?'Next: Prizes':'Next';
 if(kind==='points'&&step<end){
  next.removeAttribute('title');next.setAttribute('aria-label',step===0?'Next: Rewards':'Next: Review');next.innerHTML='Next <span aria-hidden="true">→</span>';
 }else if(kind==='challenge'&&step<end&&step<end-1){
  next.setAttribute('aria-label',next.textContent);
  next.innerHTML='Next <span aria-hidden="true">→</span>';
 }else next.removeAttribute('aria-label');
 return checked;
}
document.addEventListener('input',e=>{const f=e.target.form;if(f?.id!=='programme-setup')return;if(e.target.hasAttribute('data-points-range'))f.elements[f.elements.earnMode.value==='visit'?'visitRate':'rate'].value=e.target.value;programmeSetupPaint(f);});
document.addEventListener('change',e=>{if(e.target.form?.id==='programme-setup')programmeSetupPaint(e.target.form);});
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-setup-back],[data-setup-platform],[data-setup-prize-add],[data-setup-prize-remove],[data-dash-prize-add],[data-dash-prize-remove],[data-points-mode],[data-points-nudge],[data-points-add],[data-points-remove],[data-setup-previous]');
 if(!b)return;
 const f=b.closest('form')||b.closest('[data-programme]')?.querySelector('#programme-setup');if(!f)return;
 if(b.hasAttribute('data-setup-previous')&&Number(f.dataset.step)===0){location.hash='#dashboard/card/kinds';return;}
 if(b.dataset.pointsMode){f.elements.earnMode.value=b.dataset.pointsMode;programmeSetupPaint(f);return;}
 if(b.hasAttribute('data-points-nudge')){
  const field=f.elements[f.elements.earnMode.value==='visit'?'visitRate':'rate'];
  field.value=String(Math.max(1,Math.min(1000,(Number(field.value)||1)+Number(b.dataset.pointsNudge))));
  programmeSetupPaint(f);if(b.disabled)field.focus({preventScroll:true});return;
 }
 if(b.hasAttribute('data-points-add')||b.hasAttribute('data-points-remove')){
  const name=i=>f.elements[i===1?'reward':'tier'+i+'Name'],cost=i=>f.elements[i===1?'threshold':'tier'+i+'Cost'];
  const count=Number(f.elements.tierCount.value),i=Number(b.dataset.pointsRemove);
  if(b.hasAttribute('data-points-add')&&count<5){f.elements.tierCount.value=String(count+1);name(count+1).value='';cost(count+1).value=String(Math.min(10000000,(Number(cost(count).value)||0)+50));programmeSetupPaint(f);name(count+1).focus();return;}
  if(i>=1&&i<=count&&count>1){for(let j=i;j<count;j++){name(j).value=name(j+1).value;cost(j).value=cost(j+1).value;}f.elements.tierCount.value=String(count-1);programmeSetupPaint(f);name(Math.min(i,count-1)).focus();}return;
 }
 const ed=b.closest('[data-prize-editor]');
 if(ed){
  const rows=ProgramRules.prizeRows(Object.fromEntries(new FormData(f)));
  const add=b.hasAttribute('data-setup-prize-add'), rm=Number(b.dataset.setupPrizeRemove);
  if(add&&rows.length<6)rows.push({name:'',frequency:'sometimes'});
  else if(!add&&rows.length>2&&Number.isInteger(rm))rows.splice(rm,1);
  ed.innerHTML=programmePrizeEditor(rows);
  if(f.id==='programme-setup')programmeSetupPaint(f);else programmePaint(f);
  ed.querySelector(add?'[name="prize'+(rows.length-1)+'"]':'[name="prize'+Math.min(rm,rows.length-1)+'"]')?.focus({preventScroll:true});
  return;
 }
 if(b.dataset.setupPlatform){deskCardView=b.dataset.setupPlatform==='google'?'android':'apple';for(const x of b.parentElement.querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));}
 else {f.dataset.step=String(Math.max(0,Number(f.dataset.step)-1));f.querySelector('#programme-setup-feedback').textContent='';}
 programmeSetupPaint(f);
});
document.addEventListener('submit',e=>{
 const f=e.target;if(f.id!=='programme-setup')return;e.preventDefault();
 const checked=programmeSetupPaint(f), step=Number(f.dataset.step), feedback=f.querySelector('#programme-setup-feedback'),done=e.submitter?.hasAttribute('data-setup-done');
 if(checked.error){
  const field=f.elements[checked.field],panel=field?.closest('[data-setup-panel]');
  if(done||!panel||Number(panel.dataset.setupPanel)<=step){feedback.textContent=checked.error; if(panel){f.dataset.step=panel.dataset.setupPanel;programmeSetupPaint(f);const details=field.closest?.('details');if(details)details.open=true;field.focus?.();}return;}
 }
 feedback.textContent='';
 const end=ProgramRules.catalog[f.closest('[data-programme]').dataset.programme].tiles.length;
 if(!done&&step<end){f.dataset.step=String(step+1);programmeSetupPaint(f);f.querySelector('[data-setup-title]').focus({preventScroll:true});return;}
 const kind=f.closest('[data-programme]').dataset.programme;
 try{localStorage.setItem(programmeDraftKey(kind),JSON.stringify(checked.raw));programmeSessions.delete(kind);location.hash='#dashboard/program/'+kind;}
 catch{feedback.textContent='This browser could not save the draft.';}
});
const programmeCheckoutCopy={
 points:['Points at checkout','See what one paid visit or purchase earns, then try spending the points.'],
 wheel:['Spin at checkout','Fill the card, then reveal one practice prize.'],
 challenge:['Challenge check-in','Check in, move the sample clock, and test the reward.'],
 prepaid:['Prepaid at checkout','Load practice credit and see what a purchase deducts.'],
 membership:['Membership at checkout','Start a sample cycle, use visits, and test a renewal.'],
 pack:['Visit pack at checkout','Issue the pack and see how a visit or expiry affects it.'],
 coupon:['Coupon at checkout','Issue an offer and test the order total and redemption rules.'],
 levels:['Levels at checkout','Record visits and see when the next perk unlocks.']
};
function programmeCheckoutBench(kind,state,c,view,tier){
 const {money}=ProgramRules;
 if(kind==='points'){
  const reward=c.tiers[tier]||c.tiers[0],left=Math.max(0,reward.cost-state.points);
  return ['Points balance',view[0],reward.name,left?left.toLocaleString('en-IE')+' points to go':'Ready to redeem',state.points/reward.cost,left?'earn':'redeem'];
 }
 if(kind==='levels'){
  const next=state.visits<c.second?[c.second,c.secondName]:state.visits<c.third?[c.third,c.thirdName]:null;
  return ['Current level',view[0],next?'Next: '+next[1]:'Top level reached',next?(next[0]-state.visits)+' visits to go':view[1],next?state.visits/next[0]:1,'visit'];
 }
 if(kind==='prepaid')return ['Available balance',view[0],'Paid credit '+money(state.paid),'Bonus credit '+money(state.bonus),null,state.paid+state.bonus>0?'spend':'topup'];
 if(kind==='membership')return ['Visits available',view[0],c.period==='week'?'Weekly membership':'Monthly membership',state.issued?state.carry+' carried from last cycle':money(c.price)+' per '+c.period,null,state.issued?(state.current+state.carry?'visit':'renew'):'activate'];
 if(kind==='pack'){
  const remaining=state.issued?c.days-(state.day-state.issueDay):c.days;
  return ['Visits remaining',view[0],state.issued?'Sample day '+state.day:c.visits+' visits for '+money(c.price),remaining>0?'Expires in '+remaining+' days':'Validity ended',null,!state.issued||remaining<=0||!state.visits?'buy':'visit'];
 }
 if(kind==='coupon'){
  const offer=c.discountType==='fixed'?money(c.fixed):String(c.percent)+'%';
  return ['Coupon status',view[0],offer+' off','Minimum order '+money(c.minimum),null,!state.issued?'issue':state.redeemed||view[0]==='Expired'?'time':'redeem'];
 }
 if(kind==='challenge')return ['Challenge progress',view[0],view[1],state.redeemed?'Practice reward used':state.broken?'Next check-in starts a new streak':'Day '+(state.day+1)+' · '+ProgramRules.daysOfWeek[state.day%7],(state.progress||0)/c.length,state.ready&&!state.redeemed?'claim':state.pendingDay===state.day?'settle':!state.ready&&!c.closed[state.day%7]&&state.countedDay!==state.day?'scan':state.ready?'':'time'];
 return ['Stamps to spin',view[0],state.visits>=c.target?'Ready to reveal':'Wheel progress',state.last?'Last prize: '+state.last:'One reveal per full card',state.visits/c.target,state.visits>=c.target?'reveal':'stamp'];
}
function programmeCheckoutResult(wrap,line,label,error=false){
 const result=wrap.querySelector('#programme-result'),stamp=wrap.querySelector('[data-checkout-receipt-label]');
 if(result.textContent!==line)result.textContent=line;
 result.dataset.error=String(error);
 if(stamp.textContent!==label)stamp.textContent=label;
}
function programmeCheckoutPaint(wrap,kind,config,state,view,run,notice){
 const q=s=>wrap.querySelector(s), tier=Number(q('#programme-tier')?.value||0);
 const [label,value,title,description,progress,next]=programmeCheckoutBench(kind,state,config,view,tier);
 for(const [key,text] of Object.entries({label,value,title,description})){
  const el=q('[data-checkout-'+key+']');if(el.textContent!==text)el.textContent=text;
 }
 const bar=q('progress[data-checkout-progress]');bar.hidden=progress===null;
 if(progress!==null)bar.value=Math.min(1,Math.max(0,progress));
 for(const b of wrap.querySelectorAll('[data-programme-action]'))b.classList.toggle('is-checkout-next',b.dataset.programmeAction===next);
 const line=notice||run?.last||'Try one action to see what changes.';
 const badge=notice?'Settings changed':run?.error?'Not applied':run?.last?'Latest result':'Ready to try';
 programmeCheckoutResult(wrap,line,badge,!!notice||!!run?.error);
 const entries=run?.history||[],groups=[];
 for(const text of entries){
  if(groups.at(-1)?.text===text)groups.at(-1).count++;else groups.push({text,count:1});
 }
 const history=q('#programme-history'),details=q('[data-checkout-history]');
 if(!entries.length)details.open=false;
 details.hidden=!entries.length;
 q('[data-checkout-history-count]').textContent=entries.length+(run?.actionCount>entries.length?' recent':'')+(entries.length===1?' action':' actions');
 const size=5,max=Math.max(0,Math.ceil(groups.length/size)-1),page=Math.min(max,run?.historyPage||0);
 if(run)run.historyPage=page;
 const slice=groups.slice(page*size,(page+1)*size);
 const sig=JSON.stringify(slice);
 if(history.dataset.rows!==sig){
  history.dataset.rows=sig;
  history.replaceChildren(...slice.map(({text,count})=>{
   const li=document.createElement('li'),label=document.createElement('span');label.textContent=text;li.append(label);
   if(count>1){const badge=document.createElement('b');badge.textContent='×'+count;badge.setAttribute('aria-label',count+' times');li.append(badge);}
   return li;
  }));
 }
 q('[data-checkout-history-nav]').hidden=max===0;
 q('[data-checkout-history-page]').textContent='Page '+(page+1)+' of '+(max+1);
 q('[data-programme-history-step="-1"]').disabled=page===0;
 q('[data-programme-history-step="1"]').disabled=page===max;
}
function programmePage(_d,p){
 const kind=programmeKey();
 if(!kind)return deskHeading('Card studio','Choose a card','Pick a card format to open its own settings.',deskLink('Back to card types','card/kinds',true));
 if(location.hash.split('/')[3]==='setup')return programmeSetupPage(kind,p);
 const jump=location.hash.split('/')[3]==='try';
 const def=ProgramRules.catalog[kind],value=programmeStored(kind),money=def.actions.some(x=>x[2]==='money'),days=def.actions.some(x=>x[2]==='days');
 const settings=def.tiles.map(([name,help,fields],i)=>'<fieldset data-programme-panel="'+i+'" hidden><legend tabindex="-1">'+esc(name)+'</legend><p>'+esc(help)+'</p><div>'+(kind==='wheel'&&i===1?'<div data-prize-editor>'+programmePrizeEditor(ProgramRules.prizeRows(value))+'</div>':kind==='challenge'?challengePanel(i,fields,value):fields.map(f=>programmeField(f,value[f.key])).join(''))+'</div><button type="button" class="desk-btn desk-btn-alt" data-programme-open="home">Done</button></fieldset>').join('');
 const arrow='<span class="studio-tile-arrow" aria-hidden="true">›</span>';
 const tiles=def.tiles.map(([name,help],i)=>'<button type="button" class="studio-bento-tile" data-studio-tile="'+(i===0?'primary':i===1?'reward':'detail')+'" data-programme-open="'+i+'"><span class="studio-tile-label">'+esc(name)+'</span><strong data-programme-summary="'+i+'"></strong><small>'+esc(help)+'</small>'+arrow+'</button>').join('');
 const acts=def.actions.map(([key,label])=>'<button type="button" class="desk-btn desk-btn-alt" data-programme-action="'+key+'">'+esc(label)+'</button>').join('');
 const fit=programmeFit[kind], art=programmeArt(kind,p), [checkoutTitle,checkoutHelp]=programmeCheckoutCopy[kind];
 const appearance=[
  ['Colours','Which colours?',studioColourFields({design:art.design,color:art.swatch})],
  ['Background','What’s behind your card?',null],
  ['Stamp','What is your stamp?',studioStampFields({...art,color:art.swatch,t:p.t})],
  ['Name and logo','Your name and logo',studioIdentityFields(art)]
 ];
 const artTileKeys=['colours','background','stamp','identity'],summaries=studioBentoSummaries({...art,color:art.swatch,t:p.t,count:p.count,reward:p.reward});
 const appearanceTiles=appearance.map(([name],i)=>'<button type="button" class="studio-bento-tile programme-art-tile" data-studio-tile="'+artTileKeys[i]+'" data-programme-open="'+(i+def.tiles.length)+'" aria-label="'+name+'"><span class="studio-tile-label">'+name+'</span><span class="programme-tile-art" data-programme-appearance="'+i+'">'+summaries[artTileKeys[i]]+'</span>'+arrow+'</button>').join('');
 const focusActions='<div class="desk-actions programme-art-actions"><button type="button" class="desk-btn desk-btn-alt" data-programme-open="home">Done</button><button type="button" class="desk-btn" data-programme-appearance-next>Next</button></div>';
 const appearancePanels=appearance.map(([name,label,body],i)=>{
  const panel='data-programme-panel="'+(i+def.tiles.length)+'"';
  if(i===1)return studioDesignFields({design:art.design},'background').replace('data-studio-panel="background"',panel+' data-programme-art-panel="background"').replace('<legend>','<legend tabindex="-1">').replace('Live stamp strip','Live card artwork').replace('</fieldset>',focusActions+'</fieldset>');
  if(i===0)return '<fieldset class="studio-design-panel" '+panel+' data-programme-art-panel="colours" hidden><legend tabindex="-1">'+label+'</legend>'+body+focusActions+'</fieldset>';
  return '<fieldset class="studio-design-panel" '+panel+' data-programme-art-panel="'+(i===2?'stamp':'identity')+'" hidden><legend tabindex="-1">'+label+'</legend>'+body+(i===2?focusActions:'<div class="desk-actions programme-art-actions"><button type="button" class="desk-btn desk-btn-alt" data-programme-open="home">Done</button></div>')+'</fieldset>';
 }).join('');

 return '<div class="programme-workspace studio-bento-layout studio-workspace studio-shared-layout" data-programme-editor data-programme="'+kind+'" style="--programme-tone:'+def.color+'">'+
 '<aside class="programme-preview desk-panel desk-mobile-studio studio-shared-preview">'+studioPreviewHeader('data-programme-platform','Wallet preview')+'<div class="programme-wallet studio-frame" data-programme-wallet></div><p class="studio-note">Sample Wallet preview · no pass is issued</p><section class="hp-wallet-publish" aria-label="Publish your card"><button type="button" class="desk-btn" data-programme-publish>Publish changes <span aria-hidden="true">↗</span></button><span data-programme-published-marker>Review and publish to practice only</span></section></aside>'+
 '<div class="programme-main"><form id="programme-form" novalidate><div class="programme-main-head"><h1>Change your card</h1><p>Practice draft</p></div><h2 tabindex="-1" class="sr-only">Programme settings</h2><div id="programme-tiles" class="programme-bento studio-bento-grid"><a class="studio-bento-tile programme-kind-tile" data-studio-tile="kind" href="#dashboard/card/kinds"><span class="studio-tile-label">Kind of card</span><strong>'+esc(def.name)+'</strong><span class="studio-dash-seal" aria-hidden="true"></span>'+arrow+'</a>'+tiles+appearanceTiles+'<a class="studio-bento-tile programme-try-tile" data-studio-tile="try" href="#programme-checkout" data-programme-try><span class="studio-tile-label">Sample checkout</span><strong>'+(kind==='wheel'?'Try the wheel':'Try it at the counter')+'</strong>'+arrow+'</a></div><div class="programme-panel-nav studio-focus-nav" hidden><button type="button" id="programme-back" data-programme-open="home">‹ Back to your card</button><span data-programme-panel-counter></span></div>'+settings+appearancePanels+
 '<div class="desk-actions programme-bottom-actions"><button type="submit" class="desk-btn">Save demo settings</button><button type="button" class="desk-btn desk-btn-alt" data-programme-discard>Discard edits</button></div><button type="button" class="desk-btn desk-btn-alt programme-restore" data-programme-restore-publication hidden>Load published practice version</button><p id="programme-settings-feedback" class="programme-feedback" role="status"></p></form>'+
 '<details class="programme-details" id="programme-checkout"'+(jump?' open':'')+'><summary>Try sample checkout</summary><section class="programme-run" aria-label="Sample checkout"><div class="programme-run-head"><div><span class="programme-kicker">PRACTICE CHECKOUT</span><h2>'+checkoutTitle+'</h2><p>'+checkoutHelp+'</p></div><button type="button" class="desk-btn desk-btn-alt" data-programme-reset>Reset sample</button></div>'+
 '<div class="programme-checkout-balance"><div><span data-checkout-label></span><strong data-checkout-value></strong></div><div><span data-checkout-title></span><strong data-checkout-description></strong><progress data-checkout-progress max="1" value="0" aria-label="Progress toward the next milestone" hidden></progress></div></div>'+
 (kind==='wheel'?'<div class="programme-wheel-wrap"><div class="programme-wheel-dial hp-premium-wheel-frame" aria-hidden="true">'+hpPremiumWheelPointer()+'<div class="programme-wheel programme-wheel-weighted" data-checkout-wheel></div></div><div><b>Prize wheel</b><p>Rehearse the reveal with a sample customer. No real prize or live odds.</p><a href="#spin-rehearsal">Open customer rehearsal</a></div></div>':'')+
 '<div class="programme-action-inputs">'+(money?'<label id="programme-amount-field">'+(kind==='coupon'?'Sample order total (€)':kind==='points'?'Sample spend (€)':'Sample amount (€)')+'<input id="programme-amount" inputmode="decimal" maxlength="12" value="'+(kind==='prepaid'?esc(value.topup):kind==='coupon'?'20':'12.50')+'"></label>':'')+(days?'<label>Days to advance<input id="programme-days" inputmode="numeric" maxlength="3" value="'+(kind==='challenge'?1:30)+'"></label>':'')+(kind==='points'?'<label>Reward tier<select id="programme-tier" aria-label="Reward tier"></select></label>':'')+'</div>'+(kind==='prepaid'?'<div class="programme-presets"><button type="button" class="desk-btn desk-btn-alt" data-programme-preset="topup">Use minimum top-up</button><button type="button" class="desk-btn desk-btn-alt" data-programme-preset="sale">Use sample purchase</button></div>':'')+ (kind==='prepaid'?'<div class="programme-presets" aria-label="Preset top-ups">'+[1,2,3,4].map(i=>'<button type="button" class="desk-btn desk-btn-alt" data-programme-preset="preset'+i+'"></button>').join('')+'</div>':'')+'<div class="programme-actions" role="group" aria-label="Practice actions">'+acts+'</div><div class="programme-checkout-receipt"><span data-checkout-receipt-label>Ready to try</span><p id="programme-result" role="status">Try one action to see what changes.</p></div><details class="programme-checkout-history" data-checkout-history hidden><summary><span>Sample activity</span><span data-checkout-history-count></span></summary><ul id="programme-history" aria-label="Sample activity"></ul><div data-checkout-history-nav hidden><button type="button" class="desk-btn desk-btn-alt" data-programme-history-step="-1">Newer</button><span data-checkout-history-page tabindex="-1"></span><button type="button" class="desk-btn desk-btn-alt" data-programme-history-step="1">Older</button></div></details><p class="programme-checkout-boundary">Practice only. No charges or Wallet updates.</p></section></details><details class="programme-details programme-fit"><summary>When to use it <span class="sr-only">WHEN TO USE IT</span></summary><div><strong>'+esc(fit[0])+'</strong><p>'+esc(fit[1])+'</p><p>'+esc(fit[2])+'</p></div></details></div></div>';
}
const programmePhotoStates=new WeakMap(),programmeLogoStates=new WeakMap();
function programmeArt(kind,p=studioAppearance(deskProgram()),fields){
 const spin=kind==='wheel';
 const defaults={name:p.name,base:spin?'#2d2040':kind==='challenge'?'#192a42':'#191918',
  accent:spin?'#d47aff':'#d5ff39',pattern:kind==='challenge'?'plain':'rings',mark:'cafe'};
 const initialSpinDesign={mode:'rings',base:defaults.base,fill:defaults.accent,line:'#ebbd83',same:false,opacity:27};
 let stored;
 try{stored=JSON.parse(localStorage.getItem(programmeDraftKey(kind)+':art')||'null');}catch{}
 const base={...defaults,look:'arcade',branding:p.branding||'',...stored};
 const oldAccent=cardInk(base.accent,defaults.accent);
 base.swatch=palette.some(([,v])=>v===base.swatch)?base.swatch:oldAccent;
 base.design=cardDesignClean(base.design||(!stored&&spin?initialSpinDesign:{mode:base.pattern,base:base.base,fill:oldAccent,opacity:12}));
 if(fields){
  const form=fields.name.form;
  base.name=fields.name.value;base.mark=fields.mark.value;base.look=fields.look.value;
  base.branding=programmeLogoStates.get(form)?.value??base.branding;
  base.swatch=cardInk(fields.color.value,defaults.accent);
  base.design=studioReadDesignFields(form,new FormData(form),programmePhotoStates.get(form)?.upload??base.design.upload);
 }
 base.base=base.design.base;base.accent=base.design.fill||base.swatch;base.pattern=base.design.mode;
 if(!stampSafe(base.mark))base.mark='cafe';
 if(!studioLooks.some(([k])=>k===base.look))base.look='arcade';
 if(!studioLogoSafe(base.branding))base.branding='';
 base.businessMark=stampSymbols[p.t.id]?p.t.id:'custom';
 base.name=String(base.name||p.name).trim().slice(0,45)||p.name;
 if(base.pattern==='legacy'&&base.look!=='arcade'){base.base={clean:'#f4f6fd',mono:'#111726'}[base.look];}
 return base;
}
function programmeFillArt(f,art){
 const d=cardDesignClean(art.design),v=(k,val)=>{f.elements.namedItem(k).value=val;};
 for(const [k,value] of Object.entries({name:art.name,mark:art.mark,look:art.look,designBadge:d.badge,color:art.swatch,designMode:d.mode,designBase:d.base,designLine:d.line,designFill:d.fill||art.swatch,designStrength:d.opacity,designSource:d.own?'upload':'gallery',designPhoto:d.photo,designShade:d.shade,designCrop:d.crop}))v(k,value);
 for(const [k,value] of Object.entries({designLink:d.same,designFillOn:!!d.fill,designWatermark:d.watermark}))f.elements.namedItem(k).checked=value;
 programmePhotoStates.set(f,{upload:d.upload,pattern:d.mode==='photo'?'legacy':d.mode});
 programmeLogoStates.set(f,{value:art.branding||''});f.querySelector('#studio-logo-upload').value='';
 f.querySelector('#studio-logo-info').textContent=art.branding?'Logo saved in this browser.':'Optional. PNG, JPG or WebP under 1 MB. Saved logos stay in this browser.';
 f.querySelector('#studio-photo-upload').value='';
 f.querySelector('#studio-photo-info').textContent=d.upload?'A photo is stored in this browser.':'PNG, JPG or WebP up to 5 MB. The photo stays in this browser.';
}
function programmePaintArtControls(f,art,wallet){
 const d=art.design,mode=d.mode;
 for(const b of f.querySelectorAll('[data-design-mode]'))b.setAttribute('aria-pressed',String(b.dataset.designMode===mode));
 for(const b of f.querySelectorAll('[data-studio-art-mode]'))b.setAttribute('aria-pressed',String(b.dataset.studioArtMode===(mode==='photo'?'photo':'pattern')));
 for(const b of f.querySelectorAll('[data-studio-color]'))b.setAttribute('aria-pressed',String(b.dataset.studioColor===art.swatch));
 for(const x of f.querySelectorAll('[data-design-part]')){
  const k=x.dataset.designPart;x.hidden=k==='photo'?mode!=='photo':k==='patterns'?mode==='photo':k==='legacy-colour'?mode!=='legacy':k==='line'?['legacy','plain','photo'].includes(mode):mode==='legacy';
 }
 f.elements.designLine.disabled=d.same;f.elements.designFill.disabled=!f.elements.designFillOn.checked;
 const detail=f.querySelector('#studio-detail-strip');
 if(!detail.closest('fieldset').hidden){
  const strip=wallet.querySelector('.challenge-art,.programme-strip');
  if(strip)detail.replaceChildren(strip.cloneNode(true));
 }
 studioUpdateStampStage(f,{...art,color:art.swatch,t:{id:art.businessMark}});
 for(const b of f.querySelectorAll('[data-studio-symbol]'))b.setAttribute('aria-pressed',String(b.dataset.studioSymbol===art.mark));
 for(const b of f.querySelectorAll('[data-studio-badge]'))b.setAttribute('aria-pressed',String(b.dataset.studioBadge===d.badge));
 f.querySelector('#studio-remove-logo').hidden=!art.branding;
}
document.addEventListener('change',e=>{
 const input=e.target,f=input.form;
 if(f?.id!=='programme-form'||!input.files?.length)return;
 if(input.id==='studio-logo-upload'){
  const current={...programmeLogoStates.get(f)};programmeLogoStates.set(f,current);
  readStudioLogo(input,()=>input.isConnected&&programmeLogoStates.get(f)===current,value=>{current.value=value;programmePaint(f);},f.querySelector('#studio-logo-info'));return;
 }
 if(input.id!=='studio-photo-upload')return;
 const file=input.files[0],msg=f.querySelector('#studio-photo-info');
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5242880){input.value='';msg.textContent='Choose a PNG, JPG or WebP under 5 MB.';return;}
 const pending={...programmePhotoStates.get(f)};programmePhotoStates.set(f,pending);
 const reader=new FileReader(),image=new Image();
 const stillCurrent=()=>input.isConnected&&programmePhotoStates.get(f)===pending;
 const fail=()=>{if(stillCurrent())msg.textContent='This photo couldn’t be opened.';};
 image.onload=()=>{
  if(!stillCurrent())return;
  try{
   const w=image.naturalWidth,h=image.naturalHeight,scale=Math.min(1,1032/Math.max(w,h)),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   const ctx=canvas.getContext('2d');if(!ctx){fail();return;}ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const payload=canvas.toDataURL('image/webp',.78);
   if(!cardImageSafe(payload)){msg.textContent='This image is too detailed. Try a smaller picture.';return;}
   pending.upload=payload;f.elements.designMode.value='photo';f.elements.designSource.value='upload';
   programmePaint(f);msg.textContent='Photo ready. Save to keep it in this browser.';
  }catch{fail();}
 };
 reader.onload=()=>{if(stillCurrent())image.src=String(reader.result);};reader.onerror=image.onerror=fail;reader.readAsDataURL(file);
});
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-design-mode],[data-design-palette],[data-studio-color],[data-studio-art-mode],[data-studio-remove-photo],[data-open-studio-panel="background"],[data-open-studio-panel="identity"],[data-programme-appearance-next],[data-studio-symbol],[data-studio-badge],[data-studio-stamp-step],#studio-remove-logo');
 const f=b?.closest('#programme-form');if(!f)return;
 const state=programmePhotoStates.get(f)||{},els=f.elements,n=ProgramRules.catalog[f.closest('[data-programme]').dataset.programme].tiles.length;
 if(b.dataset.openStudioPanel==='background'){programmeShow(f,String(n+1));return;}
 if(b.dataset.openStudioPanel==='identity'){programmeShow(f,String(n+3));return;}
 if(b.dataset.studioSymbol){studioSelectStamp(f,b.dataset.studioSymbol);return;}
 if(b.dataset.studioStampStep){studioStepStamp(f,Number(b.dataset.studioStampStep));return;}
 if(b.dataset.studioBadge)els.designBadge.value=b.dataset.studioBadge;
 if(b.id==='studio-remove-logo'){
  programmeLogoStates.set(f,{value:''});f.querySelector('#studio-logo-upload').value='';
  f.querySelector('#studio-logo-info').textContent='Logo removed from this draft. Save to keep the change.';f.querySelector('#studio-logo-upload').focus();
 }
 if(b.hasAttribute('data-programme-appearance-next')){programmeShow(f,String(Number(b.closest('fieldset').dataset.programmePanel)+1));return;}
 if(b.dataset.designMode)els.designMode.value=b.dataset.designMode;
 if(b.dataset.studioArtMode){
  if(els.designMode.value!=='photo')state.pattern=els.designMode.value;
  els.designMode.value=b.dataset.studioArtMode==='photo'?'photo':state.pattern||'legacy';
  programmePhotoStates.set(f,state);
 }
 if(b.dataset.studioColor)els.color.value=b.dataset.studioColor;
 if(b.dataset.designPalette){
  const match=cardPalettes.find(r=>r[0]===b.dataset.designPalette);
  if(match){els.designBase.value=match[2];els.designLine.value=match[3];els.designFill.value=match[4];els.designLink.checked=false;els.designFillOn.checked=true;}
 }
 if(b.hasAttribute('data-studio-remove-photo')){
  programmePhotoStates.set(f,{...state,upload:''});els.designSource.value='gallery';
  f.querySelector('#studio-photo-upload').value='';f.querySelector('#studio-photo-info').textContent='Photo removed from this draft. Save to keep the change.';
 }
 programmePaint(f);
});
function programmeWallet(kind,art,view,config,run,editor=false){
 const d=ProgramRules.catalog[kind],apple=deskCardView==='apple',wheel=kind==='wheel',sample=run?.state;
 const svg=(mark)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">'+(stampSymbols[mark]||stampSymbols.custom)+'</svg>';
 const symbol=art.mark==='custom'?art.businessMark:art.mark;
 const logo=art.branding?'<img class="programme-shop-logo" src="'+esc(art.branding)+'" alt="">':'';
 const face=art.design.badge==='symbol'?svg(symbol):art.design.badge==='logo'&&logo?logo:'<strong class="programme-seal-initials">'+esc(cardInitials(art.name))+'</strong>';
 const score='<div class="studio-balance"><span>'+esc(wheel?'Stamps':kind==='challenge'?'DAY':d.stat)+'</span><b id="programme-balance" role="status">'+esc(view[0])+'</b></div>';
 const previewCount=wheel?Math.min(config.target-1,3):0;
 const filled=wheel?(sample||config.joiningStamp==='on'?Number(String(view[0]).split('/')[0].replace(/[^0-9]/g,''))||0:previewCount):0;
 const pips=wheel?'<div class="programme-pips" aria-label="'+filled+' filled stamps out of '+config.target+'">'+Array.from({length:config.target},(_,i)=>'<span class="'+(i<filled?'is-filled':'')+'">'+(i<filled?face:i===config.target-1?'✦':i+1)+'</span>').join('')+'</div>':'<div class="programme-pass-motif" aria-hidden="true">'+face+'</div>';
 const pointsValue=kind==='points'?Number(view[0])||0:0, goal=kind==='points'?(config.tiers.find(t=>t.cost>pointsValue)||config.tiers.at(-1)).cost:1;
 const pointsStrip='<div class="programme-points-meter"><small>POINTS</small><strong>'+esc(view[0])+'</strong><span style="--points-progress:'+Math.min(100,Math.round(pointsValue/goal*100))+'%"></span></div>';
 const challenge=kind==='challenge';
 const progress=challenge?(Number(String(view[0]).split('/')[0])||0):0;
 const closed=challenge?config.closed.map((_,i)=>config.closed[(i+(sample?.issueDay||0))%7]):[];
 const strip=challenge?challengeProgress(config.layout,config.length,progress,art,closed):'<div class="programme-strip programme-art-strip" data-pattern="'+art.pattern+'"><svg class="programme-art-underlay" viewBox="0 0 480 185" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+cardBackdropMarkup({...art.design,base:art.base},art.accent,art.name)+'</svg>'+(kind==='points'?pointsStrip:pips)+'</div>';
 const qr='<div class="studio-scan'+(editor&&!apple?' wallet-google-code':'')+'" aria-label="Sample checkout QR, not scannable"><div class="studio-scan-paper">'+studioSampleQR+'</div><small>SAMPLE · NOT SCANNABLE</small></div>';
 const field=(title,value)=>'<div><dt>'+esc(title)+'</dt><dd>'+esc(value)+'</dd></div>';
 const amount=Number(view[0])||0, next=kind==='points'?(config.tiers.find(t=>t.cost>amount)||config.tiers.at(-1)):null;
 const details={
  challenge:challenge?[['Today',view[1]],['To go',Math.max(0,config.length-progress)+(config.length-progress===1?' day':' days')],['Reward',config.challengeReward]]:[],
  points:next?[['Next reward',next.name],['To go',amount>=next.cost?'Ready':(next.cost-amount)+' points']]:[],
  levels:[['Your perk',view[1]],['Level',view[0]]],
  prepaid:[['Top up',config.bonus+'% extra'],['Pay',view[1]]],
  membership:[['Plan',config.period==='week'?'Weekly membership':'Monthly membership'],['Cycle',view[1]]],
  pack:[['Pack',config.visits+' visits'],['Valid for',config.days+' days']],
  coupon:[['Offer',config.discountType==='fixed'?ProgramRules.money(config.fixed)+' off':config.percent+'% off'],['Valid for',config.days+' days']]
 };
 const list=challenge&&apple?details.challenge.slice(0,2):wheel?[['Prizes',config.tagline||config.prizes.map(x=>x.name).join(' · ')],['To go',filled===config.target?'Ready to spin':(config.target-filled)+' to go']]:details[kind];
 const fields='<dl class="'+(apple?'programme-apple-fields wallet-apple-fields':'wallet-google-fields')+'" id="programme-card-note">'+list.map(([label,value])=>field(label,value)).join('')+field('Member','Ram (sample)')+'</dl>';
 const challengeRewardLine=challenge&&apple?'<p class="challenge-preview-reward"><span aria-hidden="true">◇</span> Day '+config.length+': '+esc(config.challengeReward)+'</p>':'';
 const header='<div class="studio-pass-head"><span class="'+(editor&&!apple?'studio-logo':'programme-pass-icon')+'">'+(logo||svg(symbol))+'</span><strong>'+esc(art.name)+'</strong>'+(apple?score:editor?'<p>'+esc(art.name+' '+d.name.toLowerCase()+' card')+'</p>':'')+'</div>';
 const css=' style="--wallet-base:'+art.base+';--wallet-text:'+cardTextInk(art.base)+';--merchant-ink:'+art.accent+'"';
 const content='<article class="studio-pass" aria-label="'+esc(d.name)+' sample Wallet pass">'+header+(apple?strip+challengeRewardLine+fields+qr:qr+score+strip+fields)+'</article>';
 if(!apple&&editor)return studioGoogleShell(studioGoogleChrome()+content,css,true);
 return '<div class="studio-phone studio-wallet-preview '+(apple?'wallet-apple':'wallet-google')+'" data-device="'+(apple?'apple':'android')+'"'+css+'>'+content+'</div>';

}
function programmeValidate(f){
 const kind=f.closest('[data-programme]').dataset.programme;
 return ProgramRules.validate(kind,Object.fromEntries(new FormData(f)));
}
function programmeShow(f,key,focus=true){
 const ok=/^\d{1,2}$/.test(key)&&!!f.querySelector('[data-programme-panel="'+key+'"]');
 f.querySelector('#programme-tiles').hidden=ok;
 const panel=ok?f.querySelector('[data-programme-panel="'+key+'"]'):null,nav=f.querySelector('.programme-panel-nav');
 nav.hidden=!ok;f.toggleAttribute('data-appearance-open',!!panel?.dataset.programmeArtPanel);f.toggleAttribute('data-panel-open',ok);
 const appearanceNext=panel?.querySelector('[data-programme-appearance-next]');
 if(appearanceNext){const nextPanel=f.querySelector('[data-programme-panel="'+(Number(key)+1)+'"]');appearanceNext.textContent='Next: '+({background:'Background',stamp:'Stamp',identity:'Name and logo'}[nextPanel?.dataset.programmeArtPanel]||'')+' →';}
 nav.querySelector('[data-programme-panel-counter]').textContent=panel?.dataset.programmeArtPanel?(String(Number(key)+2).padStart(2,'0')+' / '+String(f.querySelectorAll('[data-programme-panel]').length+1).padStart(2,'0')+' · '+({colours:'Colours',background:'Background',stamp:'Stamp',identity:'Name and logo'}[panel.dataset.programmeArtPanel])):'';
 for(const x of f.querySelectorAll('[data-programme-panel]'))x.hidden=x!==panel;
 programmePaint(f);
 if(focus)(ok?f.querySelector('[data-programme-panel="'+key+'"] legend'):f.querySelector('h2'))?.focus({preventScroll:true});
}
function programmePaint(f){
 const wrap=f.closest('[data-programme]'),kind=wrap.dataset.programme,checked=programmeValidate(f);
 const config=checked.config||ProgramRules.validate(kind,programmeStored(kind)).config;
 const q=s=>wrap.querySelector(s),run=programmeSessions.get(kind);programmePublishMarker(wrap);
 if(kind==='coupon')for(const el of f.querySelectorAll('[data-programme-discount]'))el.hidden=el.dataset.programmeDiscount!==f.elements.discountType.value;
 if(kind==='wheel')ProgramRules.weights(ProgramRules.prizeRows(Object.fromEntries(new FormData(f)))).forEach((r,i)=>{f.querySelectorAll('[data-prize-percent]')[i].textContent=r.percent+'%';});
 if(kind==='points'){
  programmePointControls(f);
  const c=run?.config||config, amount=q('#programme-amount-field'), select=q('#programme-tier');
  amount.hidden=c.earnMode==='visit';
  const earn=q('[data-programme-action="earn"]');earn.textContent=c.earnMode==='visit'?'Record sample paid visit':'Record sample spend';
  const values=JSON.stringify(c.tiers), previous=select.value;
  if(select.dataset.items!==values){select.dataset.items=values;select.replaceChildren(...c.tiers.map((t,i)=>new Option(t.name+' · '+t.cost+' points',String(i))));if(/^\d+$/.test(previous)&&Number(previous)<c.tiers.length)select.value=previous;}
 }
 if(kind==='prepaid')for(let i=1;i<=4;i++){
  const b=q('[data-programme-preset="preset'+i+'"]'),amount=config['preset'+i];
  b.textContent=ProgramRules.money(amount);b.disabled=amount<config.topup;
  b.title=b.disabled?'Below the configured minimum':'Use this practice top-up';
 }
 const view=ProgramRules.view(kind,run?.state||ProgramRules.start(kind,config),run?.config||config);
 if(kind==='wheel'){
  const wheel=q('[data-checkout-wheel]'),sig=JSON.stringify((run?.config||config).prizes);
  if(wheel.dataset.prizes!==sig){wheel.dataset.prizes=sig;wheel.innerHTML=programmeSetupWheel((run?.config||config).prizes,false,true);}
 }
 const art=programmeArt(kind,undefined,f.elements);
 const inCheckout=q('#programme-checkout').open;
 const walletView=kind==='challenge'&&!run&&!inCheckout?ProgramRules.view(kind,setupSampleState(kind,config),config):kind==='wheel'&&!run&&!inCheckout?[Math.min(config.target-1,3)+' / '+config.target,view[1]]:view;
 const wallet=q('[data-programme-wallet]'),previous=wallet.querySelector('.wallet-google-viewport'),scrollTop=previous?.scrollTop||0,hadFocus=!!previous&&document.activeElement===previous;
 wallet.innerHTML=programmeWallet(kind,art,walletView,run&&kind==='challenge'?{...run.config,layout:config.layout}:run?.config||config,run,true);
 const nextViewport=wallet.querySelector('.wallet-google-viewport');
 if(nextViewport){nextViewport.scrollTop=scrollTop;if(hadFocus)nextViewport.focus({preventScroll:true});}
 if(kind==='challenge')challengePanelPaint(f,config,art);
 programmePaintArtControls(f,art,q('[data-programme-wallet]'));
 const summaries=studioBentoSummaries({...art,color:art.swatch,t:{id:art.businessMark},count:1,reward:''});
 ['colours','background','stamp','identity'].forEach((key,i)=>{
  const tile=q('[data-programme-appearance="'+i+'"]');
  if(tile.dataset.art!==summaries[key]){tile.dataset.art=summaries[key];tile.innerHTML=summaries[key];}
 });
 for(const b of wrap.querySelectorAll('[data-programme-platform]'))b.setAttribute('aria-pressed',String(b.dataset.programmePlatform===deskCardView));
 programmeTiles(kind,config).forEach((value,i)=>q('[data-programme-summary="'+i+'"]').textContent=value);
 const note=run&&checked.config&&run.fingerprint!==JSON.stringify(checked.config)?'Settings changed. Reset the sample to try the new rules.':null;
 const checkoutConfig=run?.config||config;
 programmeCheckoutPaint(wrap,kind,checkoutConfig,run?.state||ProgramRules.start(kind,checkoutConfig),view,run,note);
 const amount=q('#programme-amount');
 if(amount&&kind==='prepaid'&&checked.config){
  for(const a of wrap.querySelectorAll('[data-programme-action=topup],[data-programme-action=spend]')){
   const isTop=a.dataset.programmeAction==='topup';
   a.title=isTop?'Minimum '+ProgramRules.money(checked.config.topup):'Example purchase '+ProgramRules.money(checked.config.sale);
  }
 }
}
const programmePublishKey=k=>programmeDraftKey(k)+':published-v1';
function programmePublished(kind){
 try{const p=JSON.parse(localStorage.getItem(programmePublishKey(kind))||'null');return p?.kind===kind&&Number.isFinite(p.at)&&ProgramRules.validate(kind,p.settings).config?p:null;}catch{return null;}
}
function programmePublishMarker(wrap){
 const marker=wrap.querySelector('[data-programme-published-marker]');if(!marker)return;
 const published=programmePublished(wrap.dataset.programme);
 marker.textContent=published?'Practice version published in this browser':'Review and publish to practice only';
 const restore=wrap.querySelector('[data-programme-restore-publication]');if(restore)restore.hidden=!published;
}
document.addEventListener('click',e=>{
 const button=e.target.closest?.('[data-programme-publish],[data-programme-restore-publication]');
 if(!button)return;
 const wrap=button.closest('[data-programme]'),f=wrap?.querySelector('#programme-form');
 if(!f)return;
 const kind=wrap.dataset.programme;
 if(button.hasAttribute('data-programme-restore-publication')){
  const p=programmePublished(kind);if(!p)return;
  if(kind==='wheel')f.querySelector('[data-prize-editor]').innerHTML=programmePrizeEditor(ProgramRules.prizeRows(p.settings));
  for(const [k,v] of Object.entries(p.settings))if(f.elements.namedItem(k)&&typeof v==='string')f.elements.namedItem(k).value=v;
  const current=programmeArt(kind), saved=p.art;
  let art=current;
  if(saved&&typeof saved==='object'){
   const design=cardDesignClean(saved.design||{base:saved.base,mode:saved.pattern,fill:saved.accent,opacity:12});
   art={...current,design,swatch:cardInk(saved.swatch,current.swatch),name:typeof saved.name==='string'?saved.name.slice(0,45):current.name,mark:stampSafe(saved.mark)?saved.mark:current.mark,look:studioLooks.some(([k])=>k===saved.look)?saved.look:current.look,branding:studioLogoSafe(saved.branding)?saved.branding:''};
  }
  programmeFillArt(f,art);
  programmeSessions.delete(kind);programmePaint(f);f.querySelector('#programme-settings-feedback').textContent='Published practice version loaded. Wallet has not changed.';
  return;
 }
 if(document.getElementById('programme-publish-dialog'))return;
 const checked=programmeValidate(f);
 if(checked.error){
  const field=f.elements.namedItem(checked.field),panel=field?.closest('[data-programme-panel]');
  if(panel)programmeShow(f,panel.dataset.programmePanel);
  f.querySelector('#programme-settings-feedback').textContent=checked.error;return;
 }
 const dialog=document.createElement('dialog');dialog.id='programme-publish-dialog';dialog.className='hp-wallet-dialog';
 dialog.setAttribute('aria-labelledby','programme-publish-title');
 const title=ProgramRules.catalog[kind].name;
 dialog.innerHTML='<div class="hp-wallet-top"><span class="hp-wallet-kicker">Card Studio</span><button type="button" data-programme-close aria-label="Close publish review" autofocus>×</button></div><h2 id="programme-publish-title">Review your changes</h2><p class="hp-wallet-subtitle">'+esc(title)+'</p><div class="hp-wallet-options"><article><div><h3>Private practice preview</h3><span class="hp-wallet-state">Available</span></div><p>Publish a reusable copy in this browser. You can load it again without replacing your live card.</p><button type="button" class="desk-btn" data-programme-confirm>Publish to practice preview</button></article><article><div><h3>Google and Apple Wallet</h3><span class="hp-wallet-state" data-locked>Not available</span></div><p>This programme is not connected to live Wallet publishing. The Stamps test connection cannot switch your existing pass to '+esc(title)+'.</p></article></div><p role="status" data-programme-publish-status>Your phone pass has not changed.</p>';
 document.body.append(dialog);
 dialog.addEventListener('close',()=>{dialog.remove();button.focus();},{once:true});
 dialog.addEventListener('click',ev=>{
  if(ev.target.closest('[data-programme-close]')){dialog.close();return;}
  const publish=ev.target.closest('[data-programme-confirm]');if(!publish)return;
  const status=dialog.querySelector('[data-programme-publish-status]');
  try{
   const snapshot={kind,settings:checked.raw,art:programmeArt(kind,undefined,f.elements),at:Date.now()};
   localStorage.setItem(programmePublishKey(kind),JSON.stringify(snapshot));
   programmePublishMarker(wrap);status.textContent='Practice version published in this browser. Your phone pass has not changed.';
   publish.textContent='Practice version published';publish.setAttribute('aria-disabled','true');publish.disabled=true;
  }catch{status.textContent='Could not publish in this browser. Your phone pass has not changed.';}
 });
 dialog.showModal();
});
document.addEventListener('input',e=>{
 const f=e.target.closest?.('#programme-form');if(!f)return;
 f.querySelector('#programme-settings-feedback').textContent='Edits are not saved yet.';
 programmePaint(f);
});
document.addEventListener('toggle',e=>{
 if(e.target.id!=='programme-checkout')return;
 const f=e.target.closest('[data-programme]')?.querySelector('#programme-form');if(f)programmePaint(f);
},true);
document.addEventListener('change',e=>{const f=e.target.closest?.('#programme-form')||(e.target.id==='programme-tier'?e.target.closest('[data-programme]')?.querySelector('#programme-form'):null);if(f)programmePaint(f);});
document.addEventListener('submit',e=>{
 const f=e.target;if(f.id!=='programme-form')return;e.preventDefault();
 const kind=f.closest('[data-programme]').dataset.programme, checked=programmeValidate(f),msg=f.querySelector('#programme-settings-feedback');
 if(checked.error){
  msg.textContent=checked.error;msg.dataset.error='true';
  const field=f.elements[checked.field];if(field){programmeShow(f,field.closest('[data-programme-panel]').dataset.programmePanel,false);field.focus();}
  return;
 }
 try{localStorage.setItem(programmeDraftKey(kind),JSON.stringify(checked.raw));localStorage.setItem(programmeDraftKey(kind)+':art',JSON.stringify(programmeArt(kind,undefined,f.elements)));msg.textContent='Saved in this browser only.';msg.dataset.error='false';}
 catch{msg.textContent='This browser could not save the draft.';msg.dataset.error='true';}
});
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-programme-try],[data-programme-open],[data-programme-action],[data-programme-reset],[data-programme-discard],[data-programme-preset],[data-programme-platform],[data-programme-history-step]');
 if(!b)return;
 const wrap=b.closest('[data-programme]'),f=wrap?.querySelector('#programme-form');
 if(!f)return;
 const kind=wrap.dataset.programme;
 if(b.hasAttribute('data-programme-try')){e.preventDefault();const detail=wrap.querySelector('#programme-checkout');detail.open=true;detail.scrollIntoView({block:'start',behavior:'instant'});detail.querySelector('summary').focus({preventScroll:true});return;}
 if(b.dataset.programmeHistoryStep){
  const run=programmeSessions.get(kind);if(!run)return;
  run.historyPage=Math.max(0,(run.historyPage||0)+Number(b.dataset.programmeHistoryStep));programmePaint(f);
  if(b.disabled)wrap.querySelector('[data-checkout-history-page]').focus({preventScroll:true});return;
 }
 if(b.dataset.programmePlatform){deskCardView=b.dataset.programmePlatform;programmePaint(f);return;}
 if(b.dataset.programmeOpen!==undefined){programmeShow(f,b.dataset.programmeOpen);return;}
 if(b.dataset.programmePreset&&kind==='prepaid'){
  const checked=programmeValidate(f);
  if(checked.error){programmeCheckoutResult(wrap,checked.error,'Check your settings',true);return;}
  wrap.querySelector('#programme-amount').value=checked.raw[b.dataset.programmePreset];return;
 }
 if(b.hasAttribute('data-programme-discard')){
  const saved=programmeStored(kind);if(kind==='wheel')f.querySelector('[data-prize-editor]').innerHTML=programmePrizeEditor(ProgramRules.prizeRows(saved));for(const [k,v] of Object.entries(saved)){if(f.elements[k])f.elements[k].value=v;}
  programmeFillArt(f,programmeArt(kind));
  const m=f.querySelector('#programme-settings-feedback');m.textContent='Unsaved edits discarded.';m.dataset.error='false';programmePaint(f);return;
 }
 if(b.hasAttribute('data-programme-reset')){programmeSessions.delete(kind);const wheel=wrap.querySelector('.programme-wheel');if(wheel)wheel.style.removeProperty('transform');programmePaint(f);return;}
 const checked=programmeValidate(f);
 if(checked.error){programmeCheckoutResult(wrap,checked.error+' Correct the settings before running the sample.','Check your settings',true);return;}
 const config=checked.config,fingerprint=JSON.stringify(config);
 let run=programmeSessions.get(kind);
 if(run&&run.fingerprint!==fingerprint){programmePaint(f);return;}
 if(!run){run={config,fingerprint,state:ProgramRules.start(kind,config),history:[],historyPage:0,actionCount:0,last:'',error:false};programmeSessions.set(kind,run);}
 const x=ProgramRules.apply(kind,run.state,b.dataset.programmeAction,config,{amount:wrap.querySelector('#programme-amount')?.value,days:wrap.querySelector('#programme-days')?.value,tier:wrap.querySelector('#programme-tier')?.value});
 run.state=x.state;run.last=x.message;run.error=!x.ok;
 if(x.ok&&kind==='wheel'&&b.dataset.programmeAction==='reveal'){
  const wheel=wrap.querySelector('.programme-wheel');
  if(wheel){const p=config.prizes[run.state.lastIndex],motion=matchMedia('(prefers-reduced-motion: reduce)').matches;wheel.style.transform='rotate('+((motion?0:run.state.reveals*1080)+(360-180*(p.start+p.end)))+'deg)';}
 }
 if(x.ok){run.history=[x.message,...run.history].slice(0,20);run.historyPage=0;run.actionCount++;}
 programmePaint(f);
});
