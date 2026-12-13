/* Separate private programme drafts and an in-memory sample transaction log.
   Never calls payment endpoints, Wallet APIs or the stamp checkout ledger. */
const programmeFit={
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
  if(v&&ProgramRules.validate(k,v).config)return v;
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
  return '<label'+dep+'>'+esc(f.label)+'<input'+common+' inputmode="'+(f.type==='money'?'decimal':'numeric')+'" maxlength="12" value="'+esc(v)+'" required></label>';
 }
 return '<label>'+esc(f.label)+'<input'+common+' maxlength="'+f.max+'" value="'+esc(v)+'" required></label>';
}
function programmeTiles(k,c){
 if(k==='prepaid')return [ProgramRules.money(c.topup)+' minimum',c.bonus+'% extra · up to '+ProgramRules.money(c.bonusCap)];
 if(k==='membership')return [ProgramRules.money(c.price)+' / '+c.period,c.visits+' visits per cycle'];
 if(k==='pack')return [c.visits+' visits · '+ProgramRules.money(c.price),c.days+' days'];
 if(k==='coupon')return [(c.discountType==='fixed'?ProgramRules.money(c.fixed):String(c.percent)+'%')+' off',c.days+' days · '+ProgramRules.money(c.minimum)+' min'];
 if(k==='points')return [c.rate+' points / €1',c.threshold+' points → '+c.reward];
 if(k==='levels')return [c.secondName+' · '+c.second+' visits',c.thirdName+' · '+c.third+' visits'];
 return [c.target+' stamps',c.first+' / '+c.second+' / '+c.third];
}
const wizardStepNames={
 prepaid:['Set the top-up','Choose extra credit'],membership:['Choose a price','Set the included visits'],
 pack:['Set the pack size','Choose its expiry'],coupon:['Choose a discount','Set redemption rules'],
 points:['Choose how points are earned','Choose the reward'],levels:['Set the second level','Set the third level'],
 wheel:['How many stamps unlock a spin?','What can customers win?']
};
function programmeSetupPage(kind,p){
 const def=ProgramRules.catalog[kind],config=programmeStored(kind);
 const panels=def.tiles.map(([label,help,fields],i)=>'<fieldset data-setup-panel="'+i+'" '+(i?'hidden':'')+'><legend tabindex="-1">'+esc(wizardStepNames[kind][i]||label)+'</legend><p>'+esc(help)+'</p><div>'+fields.map(f=>kind==='wheel'&&f.key==='target'?'<label>Stamps to unlock<select name="target" aria-label="Stamps to unlock">'+Array.from({length:9},(_,j)=>j+4).map(n=>'<option '+(String(n)===String(config.target)?'selected':'')+'>'+n+'</option>').join('')+'</select></label>':programmeField(f,config[f.key]).replace('data-programme-discount="'+f.key+'"','data-programme-discount="'+f.key+'"'+(kind==='coupon'&&(f.key==='percent'||f.key==='fixed')&&f.key!==config.discountType?' hidden':''))).join('')+'</div></fieldset>').join('');
 const checked=ProgramRules.validate(kind,config).config;
 const v=ProgramRules.view(kind,ProgramRules.empty(),checked);
 const view=kind==='wheel'?['0 / '+checked.target,v[1]]:v;
 return '<div class="programme-workspace" data-programme="'+kind+'" style="--programme-tone:'+def.color+'"><aside class="programme-preview studio-workspace"><div class="programme-preview-toolbar">'+deskLink('All card types','card/kinds',true)+'<div role="group" aria-label="Wallet preview" class="programme-platform">'+[['apple','Apple'],['google','Google']].map(([key,title])=>'<button type="button" data-setup-platform="'+key+'" aria-pressed="'+(programmePlatform===key)+'">'+title+'</button>').join('')+'</div></div><div class="programme-wallet" data-setup-preview>'+programmeWallet(kind,programmeArt(kind,p),view,checked,kind==='wheel'?{state:ProgramRules.empty()}:null)+'</div><p class="programme-preview-foot">Private practice · no pass is issued</p></aside><div class="programme-main"><form id="programme-setup" class="desk-panel" data-step="0" novalidate><span class="programme-kicker" data-setup-step>Step 1 of 3</span><h1>'+esc(def.name)+'</h1>'+panels+'<fieldset data-setup-panel="2" hidden><legend tabindex="-1">Review your card</legend><p data-setup-review></p><p>Saving opens your practice dashboard. No live card, payment, campaign or member changes.</p></fieldset><p role="status" class="programme-feedback" id="programme-setup-feedback"></p><div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-setup-back hidden>Back</button><button type="submit" class="desk-btn" data-setup-next>Next</button></div></form></div></div>';
}
function programmeSetupPaint(f){
 const kind=f.closest('[data-programme]').dataset.programme, step=Number(f.dataset.step), checked=ProgramRules.validate(kind,Object.fromEntries(new FormData(f)));
 const c=checked.config||ProgramRules.validate(kind,programmeStored(kind)).config;
 if(kind==='coupon')for(const el of f.querySelectorAll('[data-programme-discount]'))el.hidden=el.dataset.programmeDiscount!==f.elements.discountType.value;
 const preview=f.closest('[data-programme]').querySelector('[data-setup-preview]');
 const v=ProgramRules.view(kind,ProgramRules.empty(),c);
 const wheel=step===1&&kind==='wheel';
 // Only fictional prize labels enter this preview; escape each editable value.
 preview.innerHTML=wheel?'<div class="programme-wheel-wrap"><div class="programme-wheel-dial" aria-hidden="true"><div class="programme-wheel">✦</div></div><div><h2>Prize wheel</h2><ul>'+['first','second','third'].map(k=>'<li>'+esc(f.elements[k].value||c[k])+'</li>').join('')+'</ul><p>Visual preview only · no prize or live odds.</p></div></div>':programmeWallet(kind,programmeArt(kind),kind==='wheel'?['0 / '+c.target,v[1]]:v,c,kind==='wheel'?{state:ProgramRules.empty()}:null);
 f.querySelector('[data-setup-review]').textContent=programmeTiles(kind,c).join(' · ');
 for(const p of f.querySelectorAll('[data-setup-panel]'))p.hidden=Number(p.dataset.setupPanel)!==step;
 f.querySelector('[data-setup-step]').textContent='Step '+(step+1)+' of 3';
 f.querySelector('[data-setup-back]').hidden=step===0;
 f.querySelector('[data-setup-next]').textContent=step===2?'Keep this practice card':'Next';
 return checked;
}
document.addEventListener('input',e=>{if(e.target.form?.id==='programme-setup')programmeSetupPaint(e.target.form);});
document.addEventListener('change',e=>{if(e.target.form?.id==='programme-setup')programmeSetupPaint(e.target.form);});
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-setup-back],[data-setup-platform]');
 if(!b)return;
 const f=b.closest('[data-programme]')?.querySelector('#programme-setup');if(!f)return;
 if(b.dataset.setupPlatform){programmePlatform=b.dataset.setupPlatform;for(const x of b.parentElement.querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));}
 else {f.dataset.step=String(Math.max(0,Number(f.dataset.step)-1));f.querySelector('#programme-setup-feedback').textContent='';}
 programmeSetupPaint(f);
});
document.addEventListener('submit',e=>{
 const f=e.target;if(f.id!=='programme-setup')return;e.preventDefault();
 const checked=programmeSetupPaint(f), step=Number(f.dataset.step), feedback=f.querySelector('#programme-setup-feedback');
 if(checked.error){
  const field=f.elements[checked.field],panel=field?.closest('[data-setup-panel]');
  if(!panel||Number(panel.dataset.setupPanel)<=step){feedback.textContent=checked.error; if(panel){f.dataset.step=panel.dataset.setupPanel;programmeSetupPaint(f);field.focus();}return;}
 }
 feedback.textContent='';
 if(step<2){f.dataset.step=String(step+1);programmeSetupPaint(f);f.querySelector('[data-setup-panel="'+(step+1)+'"] legend').focus({preventScroll:true});return;}
 const kind=f.closest('[data-programme]').dataset.programme;
 try{localStorage.setItem(programmeDraftKey(kind),JSON.stringify(checked.raw));programmeSessions.delete(kind);location.hash='#dashboard/program/'+kind;}
 catch{feedback.textContent='This browser could not save the draft.';}
});
function programmePage(_d,p){
 const kind=programmeKey();
 if(!kind)return deskHeading('Card studio','Choose a card','Pick a card format to open its own settings.',deskLink('Back to card types','card/kinds',true));
 if(location.hash.split('/')[3]==='setup')return programmeSetupPage(kind,p);
 const def=ProgramRules.catalog[kind],value=programmeStored(kind),money=def.actions.some(x=>x[2]==='money'),days=def.actions.some(x=>x[2]==='days');
 const settings=def.tiles.map(([name,help,fields],i)=>'<fieldset data-programme-panel="'+i+'" hidden><legend tabindex="-1">'+esc(name)+'</legend><p>'+esc(help)+'</p><div>'+fields.map(f=>programmeField(f,value[f.key])).join('')+'</div><button type="button" class="desk-btn desk-btn-alt" data-programme-open="home">Done</button></fieldset>').join('');
 const tiles=def.tiles.map(([name,help],i)=>'<button type="button" data-programme-open="'+i+'"><span>'+esc(name)+'</span><strong data-programme-summary="'+i+'"></strong><small>'+esc(help)+'</small></button>').join('');
 const acts=def.actions.map(([key,label])=>'<button type="button" class="desk-btn desk-btn-alt" data-programme-action="'+key+'">'+esc(label)+'</button>').join('');
 const fit=programmeFit[kind], art=programmeArt(kind,p);
 const appearance=[
  ['Colours','Card and stamp colours','<label>Card colour<input type="color" name="artBase" value="'+esc(art.base)+'"></label><label>Stamp accent<input type="color" name="artAccent" value="'+esc(art.accent)+'"></label>'],
  ['Background','Card texture','<label>Pattern<select aria-label="Pattern" name="artPattern">'+[['rings','Arcade rings'],['grid','Grid'],['plain','Solid']].map(([v,n])=>'<option value="'+v+'" '+(art.pattern===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'],
  ['Stamp','Customer stamp symbol','<label>Symbol<select aria-label="Symbol" name="artMark">'+[['cafe','Coffee cup'],['barber','Scissors'],['gift','Gift'],['custom','Star']].map(([v,n])=>'<option value="'+v+'" '+(art.mark===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'],
  ['Name and badge','Shop name on the pass','<label>Shop name<input name="artName" maxlength="40" value="'+esc(art.name)+'"></label>']
 ];
 const appearanceTiles=appearance.map(([name],i)=>'<button type="button" class="studio-bento-tile programme-art-tile" data-programme-open="'+(i+2)+'"><span>'+name+'</span><strong data-programme-appearance="'+i+'"></strong><span class="studio-tile-arrow" aria-hidden="true">›</span></button>').join('');
 const appearancePanels=appearance.map(([name,label,body],i)=>'<fieldset data-programme-panel="'+(i+2)+'" hidden><legend tabindex="-1">'+name+'</legend><p>'+label+'</p><div>'+body+'</div><button type="button" class="desk-btn desk-btn-alt" data-programme-open="home">Done</button></fieldset>').join('');
 return '<div class="programme-workspace" data-programme="'+kind+'" style="--programme-tone:'+def.color+'">'+
 '<aside class="programme-preview studio-workspace"><div class="programme-preview-toolbar">'+deskLink('All card types','card/kinds',true)+'<div class="programme-platform" role="group" aria-label="Wallet preview">'+[['apple','Apple'],['google','Google']].map(([key,label])=>'<button type="button" data-programme-platform="'+key+'" aria-pressed="'+(programmePlatform===key)+'">'+label+'</button>').join('')+'</div></div><div class="programme-wallet" data-programme-wallet></div><p class="programme-preview-foot">Sample Wallet preview · no pass is issued</p></aside>'+
 '<div class="programme-main"><form id="programme-form" novalidate><div class="programme-main-head"><h1>Your card</h1><p>Practice draft</p></div><h2 tabindex="-1" class="sr-only">Programme settings</h2><div id="programme-tiles" class="programme-bento"><a class="studio-bento-tile programme-kind-tile" href="#dashboard/card/kinds"><span>Kind of card</span><strong>'+esc(def.name)+'</strong><span class="studio-tile-arrow" aria-hidden="true">›</span></a>'+tiles+appearanceTiles+'<a class="studio-bento-tile programme-try-tile" href="#programme-checkout" data-programme-try><span>Sample checkout</span><strong>'+(kind==='wheel'?'Try the wheel':'Try it at the counter')+'</strong><span class="studio-tile-arrow" aria-hidden="true">›</span></a></div><button type="button" class="desk-btn desk-btn-alt" id="programme-back" data-programme-open="home" hidden>‹ Back to your card</button>'+settings+appearancePanels+
 '<div class="desk-actions"><button type="submit" class="desk-btn">Save demo settings</button><button type="button" class="desk-btn desk-btn-alt" data-programme-discard>Discard edits</button></div><p id="programme-settings-feedback" class="programme-feedback" role="status"></p></form>'+
 '<details class="programme-details" id="programme-checkout"><summary>Try sample checkout</summary><section class="programme-run" aria-label="Sample checkout"><div class="programme-run-head"><div><span class="programme-kicker">PRACTICE ONLY</span><h2>Sample checkout</h2></div><button type="button" class="desk-btn desk-btn-alt" data-programme-reset>Reset sample</button></div>'+
 (kind==='wheel'?'<div class="programme-wheel-wrap"><div class="programme-wheel-dial" aria-hidden="true"><div class="programme-wheel">✦</div></div><div><b>Prize wheel</b><p>Rehearse the reveal with a sample customer. No real prize or live odds.</p></div></div>':'')+
 '<div class="programme-action-inputs">'+(money?'<label>Sample amount (€)<input id="programme-amount" inputmode="decimal" maxlength="12" value="'+(kind==='prepaid'?esc(value.topup):kind==='coupon'?'20':'12.50')+'"></label>':'')+(days?'<label>Days to advance<input id="programme-days" inputmode="numeric" maxlength="3" value="30"></label>':'')+'</div>'+(kind==='prepaid'?'<div class="programme-presets"><button type="button" class="desk-btn desk-btn-alt" data-programme-preset="topup">Use minimum top-up</button><button type="button" class="desk-btn desk-btn-alt" data-programme-preset="sale">Use sample purchase</button></div>':'')+'<div class="programme-actions">'+acts+'</div><p id="programme-result" class="programme-feedback" role="status">No transactions yet.</p><ul id="programme-history" aria-label="Sample activity"></ul></section></details><details class="programme-details programme-fit"><summary>When to use it <span class="sr-only">WHEN TO USE IT</span></summary><div><strong>'+esc(fit[0])+'</strong><p>'+esc(fit[1])+'</p><p>'+esc(fit[2])+'</p></div></details></div></div>';
}
let programmePlatform='apple';
function programmeArt(kind,p=studioAppearance(deskProgram()),fields){
 const base={name:p.name,base:'#191918',accent:'#d5ff39',pattern:'rings',mark:'cafe'};
 try{Object.assign(base,JSON.parse(localStorage.getItem(programmeDraftKey(kind)+':art')||'null')||{});}catch{}
 if(fields)Object.assign(base,{name:fields.artName.value,base:fields.artBase.value,accent:fields.artAccent.value,pattern:fields.artPattern.value,mark:fields.artMark.value});
 for(const [k,v] of [['base','#191918'],['accent','#d5ff39']])if(!/^#[a-f0-9]{6}$/i.test(base[k]))base[k]=v;
 if(!['rings','grid','plain'].includes(base.pattern))base.pattern='rings';
 if(!['cafe','barber','gift','custom'].includes(base.mark))base.mark='cafe';
 base.name=String(base.name||p.name).trim().slice(0,40)||p.name;
 return base;
}
function programmeWallet(kind,art,view,config,run){
 const d=ProgramRules.catalog[kind],apple=programmePlatform==='apple',wheel=kind==='wheel',sample=run?.state;
 const svg=(mark)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">'+(stampSymbols[mark]||stampSymbols.custom)+'</svg>';
 const score='<div class="studio-balance"><span>'+esc(wheel?'Stamps':d.stat)+'</span><b id="programme-balance" role="status">'+esc(view[0])+'</b></div>';
 const previewCount=wheel?Math.min(config.target-1,3):0;
 const filled=wheel?(sample?Number(String(view[0]).split('/')[0].replace(/[^0-9]/g,''))||0:previewCount):0;
 const pips=wheel?'<div class="programme-pips" aria-label="'+filled+' filled stamps out of '+config.target+'">'+Array.from({length:config.target},(_,i)=>'<span class="'+(i<filled?'is-filled':'')+'">'+(i<filled?svg(art.mark):i===config.target-1?'✦':i+1)+'</span>').join('')+'</div>':'<div class="programme-pass-motif" aria-hidden="true">'+svg(art.mark)+'</div>';
 const strip='<div class="programme-strip" data-pattern="'+art.pattern+'">'+pips+'</div>';
 const qr='<div class="studio-scan" aria-label="Sample checkout QR, not scannable"><div class="studio-scan-paper">'+studioSampleQR+'</div><small>SAMPLE · NOT SCANNABLE</small></div>';
 const field=(title,value)=>'<div><dt>'+esc(title)+'</dt><dd>'+esc(value)+'</dd></div>';
 const fields='<dl class="'+(apple?'programme-apple-fields':'wallet-google-fields')+'" id="programme-card-note">'+field(wheel?'Prizes':'Programme',wheel?[config.first,config.second,config.third].join(' · '):d.name)+field(wheel?'To go':'Details',wheel?(filled===config.target?'Ready to spin':(config.target-filled)+' to go'):view[1])+field('Member','Sample member')+'</dl>';
 const header='<div class="studio-pass-head"><span class="programme-pass-icon">'+svg(art.mark)+'</span><strong>'+esc(art.name)+'</strong>'+(apple?score:'')+'</div>';
 return '<div class="studio-phone studio-wallet-preview '+(apple?'wallet-apple':'wallet-google')+'" data-device="'+(apple?'apple':'android')+'" style="--wallet-base:'+art.base+';--wallet-text:'+cardTextInk(art.base)+';--merchant-ink:'+art.accent+'"><article class="studio-pass" aria-label="'+esc(d.name)+' sample Wallet pass">'+header+(apple?strip+fields+qr:qr+score+strip+fields)+'</article></div>';
}
function programmeValidate(f){
 const kind=f.closest('[data-programme]').dataset.programme;
 return ProgramRules.validate(kind,Object.fromEntries(new FormData(f)));
}
function programmeShow(f,key,focus=true){
 const ok=/^[0-5]$/.test(key);
 f.querySelector('#programme-tiles').hidden=ok;
 f.querySelector('#programme-back').hidden=!ok;
 for(const x of f.querySelectorAll('[data-programme-panel]'))x.hidden=x.dataset.programmePanel!==key;
 if(focus)(ok?f.querySelector('[data-programme-panel="'+key+'"] legend'):f.querySelector('h2'))?.focus({preventScroll:true});
}
function programmePaint(f){
 const wrap=f.closest('[data-programme]'),kind=wrap.dataset.programme,checked=programmeValidate(f);
 const config=checked.config||ProgramRules.validate(kind,programmeStored(kind)).config;
 const q=s=>wrap.querySelector(s),run=programmeSessions.get(kind);
 if(kind==='coupon')for(const el of f.querySelectorAll('[data-programme-discount]'))el.hidden=el.dataset.programmeDiscount!==f.elements.discountType.value;
 const view=ProgramRules.view(kind,run?.state||ProgramRules.empty(),run?.config||config);
 const art=programmeArt(kind,undefined,f.elements);
 const walletView=kind==='wheel'&&!run?[Math.min(config.target-1,3)+' / '+config.target,view[1]]:view;
 q('[data-programme-wallet]').innerHTML=programmeWallet(kind,art,walletView,config,run);
 const a=[art.base.toUpperCase()+' · '+art.accent.toUpperCase(),{rings:'Arcade rings',grid:'Grid',plain:'Solid'}[art.pattern],{cafe:'Coffee cup',barber:'Scissors',gift:'Gift',custom:'Star'}[art.mark],art.name];
 a.forEach((v,i)=>q('[data-programme-appearance="'+i+'"]').textContent=v);
 for(const b of wrap.querySelectorAll('[data-programme-platform]'))b.setAttribute('aria-pressed',String(b.dataset.programmePlatform===programmePlatform));
 const tile=q('[data-programme-open="2"] strong');tile.style.setProperty('--swatch-one',art.base);tile.style.setProperty('--swatch-two',art.accent);
 programmeTiles(kind,config).forEach((value,i)=>q('[data-programme-summary="'+i+'"]').textContent=value);
 const history=q('#programme-history');history.replaceChildren();
 for(const row of run?.history||[]){const li=document.createElement('li');li.textContent=row;history.append(li);}
 const note=run&&checked.config&&run.fingerprint!==JSON.stringify(checked.config)?'Settings changed. Reset the sample to try the new rules.':null;
 const result=q('#programme-result');result.textContent=note||run?.last||'No transactions yet.';
 result.dataset.error=String(!!note||!!run?.error);
 const amount=q('#programme-amount');
 if(amount&&kind==='prepaid'&&checked.config){
  for(const a of wrap.querySelectorAll('[data-programme-action=topup],[data-programme-action=spend]')){
   const isTop=a.dataset.programmeAction==='topup';
   a.title=isTop?'Minimum '+ProgramRules.money(checked.config.topup):'Example purchase '+ProgramRules.money(checked.config.sale);
  }
 }
}
document.addEventListener('input',e=>{
 const f=e.target.closest?.('#programme-form');if(!f)return;
 f.querySelector('#programme-settings-feedback').textContent='Edits are not saved yet.';
 programmePaint(f);
});
document.addEventListener('change',e=>{const f=e.target.closest?.('#programme-form');if(f)programmePaint(f);});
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
 const b=e.target.closest?.('[data-programme-try],[data-programme-open],[data-programme-action],[data-programme-reset],[data-programme-discard],[data-programme-preset],[data-programme-platform]');
 if(!b)return;
 const wrap=b.closest('[data-programme]'),f=wrap?.querySelector('#programme-form');
 if(!f)return;
 const kind=wrap.dataset.programme;
 if(b.hasAttribute('data-programme-try')){e.preventDefault();const detail=wrap.querySelector('#programme-checkout');detail.open=true;detail.querySelector('summary').focus();return;}
 if(b.dataset.programmePlatform){programmePlatform=b.dataset.programmePlatform;programmePaint(f);return;}
 if(b.dataset.programmeOpen!==undefined){programmeShow(f,b.dataset.programmeOpen);return;}
 if(b.dataset.programmePreset&&kind==='prepaid'){
  const checked=programmeValidate(f);
  if(checked.error){const q=wrap.querySelector('#programme-result');q.textContent=checked.error;q.dataset.error='true';return;}
  wrap.querySelector('#programme-amount').value=checked.raw[b.dataset.programmePreset];return;
 }
 if(b.hasAttribute('data-programme-discard')){
  const saved=programmeStored(kind);for(const [k,v] of Object.entries(saved)){if(f.elements[k])f.elements[k].value=v;}
  const art=programmeArt(kind);for(const [field,k] of Object.entries({artName:'name',artBase:'base',artAccent:'accent',artPattern:'pattern',artMark:'mark'}))f.elements[field].value=art[k];
  const m=f.querySelector('#programme-settings-feedback');m.textContent='Unsaved edits discarded.';m.dataset.error='false';programmePaint(f);return;
 }
 if(b.hasAttribute('data-programme-reset')){programmeSessions.delete(kind);const wheel=wrap.querySelector('.programme-wheel');if(wheel)wheel.style.removeProperty('transform');programmePaint(f);return;}
 const checked=programmeValidate(f),result=wrap.querySelector('#programme-result');
 if(checked.error){result.textContent=checked.error+' Correct the settings before running the sample.';result.dataset.error='true';return;}
 const config=checked.config,fingerprint=JSON.stringify(config);
 let run=programmeSessions.get(kind);
 if(run&&run.fingerprint!==fingerprint){programmePaint(f);return;}
 if(!run){run={config,fingerprint,state:ProgramRules.empty(),history:[],last:'',error:false};programmeSessions.set(kind,run);}
 const x=ProgramRules.apply(kind,run.state,b.dataset.programmeAction,config,{amount:wrap.querySelector('#programme-amount')?.value,days:wrap.querySelector('#programme-days')?.value});
 run.state=x.state;run.last=x.message;run.error=!x.ok;
 if(x.ok&&kind==='wheel'&&b.dataset.programmeAction==='reveal'){
  const wheel=wrap.querySelector('.programme-wheel');
  if(wheel&&!matchMedia('(prefers-reduced-motion: reduce)').matches)wheel.style.transform='rotate('+(run.state.reveals*1080+([300,180,60][(run.state.reveals-1)%3]))+'deg)';
 }
 if(x.ok)run.history=[x.message,...run.history].slice(0,8);
 programmePaint(f);
});
