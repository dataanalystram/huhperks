/* Private merchant settings and simulated tools. Nothing here contacts external services. */
const hpShopNav=[
 ['reviews','Reviews','What customers say','✦','lime'],
 ['posters','Posters and stories','Put your join code by the till','▦','ink'],
 ['tablet','Counter tablet','Set up a second screen','▣','sage'],
 ['referrals','Bring a friend','Reward a verified first purchase','✺','paper'],
 ['team','Team','Practice staff roles','◎','ink'],
 ['locations','Locations','Manage pickup and counter locations','⌖','paper'],
 ['account','Your account','Workspace preferences','●','paper'],
 ['billing','Plan & billing','Private demo · no charges','◇','paper'],
 ['guides','How-to guides','Learn the counter workflow','↗','paper'],
 ['videos','How-to videos','Play our interactive walkthroughs','▷','paper']
];
const hpShopPath=(key='')=>deskHref('shop'+(key?'/'+key:''));
const hpShopLinks=(url,text)=>'<a class="desk-btn desk-btn-alt" href="'+url+'">'+text+'</a>';
const hpShopInput=(name,label,value='',attrs='')=>'<label>'+label+'<input name="'+name+'" value="'+esc(value)+'" '+attrs+'></label>';
const hpShopOption=(name,label,opts,value)=>'<label>'+label+'<select name="'+name+'">'+opts.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(value)?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
const hpShopToggle=(name,label,isOn)=>'<label class="hp-shop-toggle"><input type="checkbox" name="'+name+'" '+(isOn?'checked':'')+'>'+label+'</label>';
const hpShopRow=(item,kind)=>'<li><span><strong>'+esc(item.name)+'</strong><small>'+esc(kind==='locations'?item.address:item.role==='manager'?'Manager':'Staff')+'</small></span><button type="button" class="desk-btn desk-btn-alt" data-hp-shop-remove="'+kind+'" data-id="'+esc(item.id)+'" aria-label="Remove '+esc(item.name)+'">Remove</button></li>';
const hpShopForm=(key,body,saveLabel='Save practice settings')=>'<form id="hp-shop-'+key+'" data-hp-shop-form="'+key+'">'+body+'<button type="submit" class="desk-btn">'+saveLabel+'</button><p class="desk-quiet hp-shop-feedback" role="status" aria-live="polite"></p></form>';
const hpShopData=d=>d.config?.shopSettings||{};
const hpShopGet=(d,k)=>Array.isArray(hpShopData(d)[k])?hpShopData(d)[k]:[];
const hpShopReviewUrl=s=>{
 if(!s)return '';
 try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&['g.page','maps.app.goo.gl','maps.google.com','search.google.com','business.google.com','www.google.com','google.com','www.google.ie','google.ie'].includes(u.hostname)?u.href:null}catch{return null}
};
const hpShopGuideSteps=[
 ['01','Make a card','Pick a card, adjust the reward, then test the full-card celebration.',deskHref('card')],
 ['02','Put out your join code','Print your private sample sign or open the join preview.',deskHref('poster')],
 ['03','Rehearse a paid visit','Practise giving a stamp after a purchase; a join alone never earns a stamp.',deskHref('rehearsal')],
 ['04','Check redemption','Try the celebration, swipe and practice receipt before using it with customers.',deskHref('card/full')]
];
const hpShopEndpoint='/api/shop-workspace';
const hpShopHosted=()=>typeof location!=='undefined'&&location.origin==='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
let hpShopServerView=null,hpShopLoad=null,hpShopBusy=false,hpShopSyncError='',hpShopConflict=null;
const hpShopActive=()=>typeof location!=='undefined'&&/^#dashboard\/shop(?:\/|$)/.test(location.hash);
function hpShopApply(d,v){
 if(!v||!Number.isInteger(v.revision)||!v.settings)return;
 hpShopServerView=v;
 if(v.revision===0)return;
 const x=v.settings;
 d.config={...d.config,region:x.region,reviewAfter:x.reviewAfter,bonus:x.bonus,shopSettings:{...x}};
 if(x.name){state.shop=x.name;state.location=x.location||'';}
 putDesk();save();
}
function hpShopPull(force=false){
 if(!hpShopHosted()||hpShopLoad||(!force&&(hpShopServerView||hpShopSyncError)))return hpShopLoad;
 hpShopLoad=(async()=>{
  try{
   const r=await fetch(hpShopEndpoint,{credentials:'same-origin',cache:'no-store'});
   const b=await r.json();if(!r.ok||b.type!=='ok')throw Error('offline');
   hpShopSyncError='';hpShopConflict=null;hpShopApply(getDesk(),b.view);
  }catch{hpShopSyncError='Shop settings could not be loaded from the server.';}
  finally{hpShopLoad=null;if(hpShopActive())drawDesk();}
 })();
 return hpShopLoad;
}
function hpShopSyncBanner(){
 if(!hpShopHosted())return '<p class="hp-shop-sync">Local practice · This browser only</p>';
 if(hpShopConflict)return '<p class="hp-shop-sync" role="status">A newer version is saved elsewhere. Copy any unsaved edits you want to keep, then load the latest settings. <button type="button" class="desk-btn desk-btn-alt" data-shop-reload>Load latest settings</button></p>';
 if(hpShopSyncError)return '<p class="hp-shop-sync" role="status">'+esc(hpShopSyncError)+' <button type="button" class="desk-btn desk-btn-alt" data-shop-reload>Retry connection</button></p>';
 if(!hpShopServerView)return '<p class="hp-shop-sync" role="status">Connecting to private Shop storage…</p>';
 return '<p class="hp-shop-sync"><span aria-hidden="true">●</span> '+(hpShopServerView.revision?'Saved to private workspace · Revision '+hpShopServerView.revision:'Connected to private workspace · No saved settings yet')+' <button type="button" class="desk-btn desk-btn-alt" data-shop-reload>Refresh saved settings</button></p>';
}
async function hpShopRemoteSave(patch,form,key,action){
 if(hpShopBusy){hpShopNotify(form,'Another Shop update is still saving.');return;}
 if(!hpShopServerView||hpShopSyncError||hpShopConflict){hpShopNotify(form,'Load the latest settings before saving.');return;}
 hpShopBusy=true;const trigger=form?.querySelector('button[type=submit]')||action;
 if(trigger)trigger.disabled=true;
 hpShopNotify(form,'Saving to the private workspace…');
 try{
  if(hpShopServerView.revision===0){
   const d=getDesk(),program=deskProgram(),geo=deskRegion();
   patch={name:program.name,location:program.location||'',region:d.config?.region||'ie',currency:geo[1],timeZone:geo[2],...patch};
  }
  const r=await fetch(hpShopEndpoint,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:hpShopServerView.revision,patch})});
  const b=await r.json();
  if(r.status===409&&b.type==='state_changed'){
   hpShopConflict=b.view;const banner=document.querySelector('.hp-shop-sync');
   if(banner)banner.outerHTML=hpShopSyncBanner();
   hpShopNotify(form,'Not saved. This workspace has a newer version; reload before applying your edits.');return;
  }
  if(!r.ok||b.type!=='saved'){hpShopNotify(form,b.field?'Not saved. Check '+String(b.field).replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()+'.':'Not saved. Retry when the Shop server is available.');return;}
  hpShopApply(getDesk(),b.view);
  if(hpShopActive())hpShopRedraw('Saved to the private workspace.',key);
 }catch{hpShopNotify(form,'Not saved. Check your connection and try again.');}
 finally{hpShopBusy=false;if(trigger)trigger.disabled=false;}
}
function hpShopNotify(form,msg){
 if(form){hpShopStatus(form,msg);return;}
 const out=document.querySelector('.hp-shop-panel .hp-shop-feedback');if(out)out.textContent=msg;
}
const hpShopDefaultPoster=(p)=>['Get your stamp card','Scan with your phone camera. '+p.count+' stamps get you '+p.reward+'.'];
const hpShopCurrencies=['EUR','GBP','USD','CAD','AUD','NZD','INR','JPY','CHF','SEK','NOK','DKK','PLN','SGD','AED'];
const hpShopZones=typeof Intl.supportedValuesOf==='function'?['UTC',...Intl.supportedValuesOf('timeZone')]:['Europe/Dublin','Europe/London','America/New_York','Asia/Kolkata','UTC'];
function hpShopCustomPoster(p,shop){
 const [head,sub]=hpShopDefaultPoster(p);
 const draftHeadline=shop.posterHeadline||head,draftSubline=shop.posterSubline||sub;
 return hpShopForm('posters',hpShopOption('format','Format',[['a4','A4'],['a5','A5'],['tent','Table tent']],shop.posterFormat||'a4')+
 hpShopOption('theme','Poster style',[['brand','Your card'],['paper','Paper'],['bold','Bold']],shop.posterTheme||'brand')+
 hpShopInput('headline','Headline',draftHeadline,'maxlength="80" required')+hpShopInput('subline','Line under it',draftSubline,'maxlength="140" required'),'Save poster settings')+
 '<div class="hp-shop-poster-preview" data-shop-poster-format="'+esc(shop.posterFormat||'a4')+'" data-shop-poster-tone="'+esc(shop.posterTheme||'brand')+'"><span>HUHPERKS · PRIVATE PRACTICE</span><strong id="hp-shop-poster-title">'+esc(draftHeadline)+'</strong>'+(typeof hpPracticeQrImage==='function'?hpPracticeQrImage('join','Private practice join code','class="hp-shop-export-qr"'):'<img width="130" height="130" src="assets/join-preview-qr.svg" alt="Private practice join code">')+'<p id="hp-shop-poster-line">'+esc(draftSubline)+'</p></div>'+
 '<div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-hp-shop-print>Print or save as PDF</button><button type="button" class="desk-btn desk-btn-alt" data-hp-shop-copy>Copy practice story link</button></div><p id="hp-shop-poster-status" role="status"></p><p class="desk-quiet">The code opens a private practice page. Do not put it up for customers.</p>';
}
function hpShopMark(p){
 const glyph=p?.t?(typeof hpMerchantBranding==='function'?hpMerchantBranding(p):deskShopGlyph(p)):'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z M17 9h1a2.5 2.5 0 0 1 0 5h-1 M7 5V2m4 3V2m4 3V2"/></svg>';
 return '<span class="hp-shop-brand-mark" aria-hidden="true"><span>'+glyph+'</span></span>';
}
function hpShopTileIcon(kind){
 const d=kind==='tablet'?'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm4 15h2':'M16 19a6 6 0 0 0-12 0m10-11a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm6 1v6m-3-3h6';
 return '<span class="hp-shop-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg></span>';
}
let hpShopLastScreen=null;
function hpShopEntry(page){
 const screen=page&&page!=='overview'?page:'overview';
 if(hpShopLastScreen===screen)return '';
 hpShopLastScreen=screen;
 return ' data-shop-enter';
}
const hpShopInitials=name=>String(name||'').trim().split(/\s+/).slice(0,2).map(x=>[...x][0]||'').join('').toUpperCase();
function hpShopFriendBody(shop,conf){
 const enabled=shop.referralsOn??!!conf.bonus,bonus=conf.bonus||0,limit=shop.referralLimit??5;
 const summary=typeof huhReferralStats==='function'?huhReferralStats():{accepted:0,qualified:0,code:''};
 const tile=(title,value,note,tone)=>'<article class="hp-people-metric" data-tone="'+tone+'"><h2>'+title+'</h2><strong>'+value+'</strong><p>'+note+'</p></article>';
 const example=summary.code&&typeof hpPracticeInviteUrl==='function'?hpPracticeInviteUrl(summary.code):'';
 return '<div class="hp-people-metrics">'+
 tile('Took the invite',summary.accepted,'Practice joins','paper')+
 tile('Came in',summary.qualified,'Qualified first purchases','lime')+
 tile('Spent with you','—','Spend isn’t recorded in this rehearsal','navy')+
 tile('Cost per referral',enabled&&bonus===1?'2 stamps':'Off',enabled&&bonus===1?'1 bonus stamp per person':'No bonus awarded','sage')+'</div>'+
 '<div class="hp-people-grid"><div class="hp-people-stack"><section class="hp-people-card"><h2>What they get</h2><p>The friend’s first confirmed paid visit unlocks both bonuses. Joining alone earns nothing.</p>'+
 hpShopForm('referrals','<label class="hp-people-switch"><input type="checkbox" name="enabled" '+(enabled?'checked':'')+'><span aria-hidden="true"></span>Enable practice referrals</label>'+
 '<div class="hp-people-form-pair">'+hpShopOption('bonus','Extra stamps each',[[0,'None'],[1,'One stamp each']],bonus)+
 hpShopInput('limit','Most rewards per referrer',limit,'type="number" min="1" max="30" required')+'</div>'+
 (example?'<div class="hp-people-invite"><strong>Practice invite link</strong><code>'+esc(example)+'</code></div>':'<div class="hp-people-invite"><strong>What the invite looks like</strong><p>Create a practice invite below to see the link and QR.</p></div>'),'Save referral settings')+'</section></div>'+
 '<div class="hp-people-stack"><section class="hp-people-card"><h2>Who brings the most</h2><p>Ranked by confirmed first paid visits, not links clicked.</p>'+
 (summary.qualified?'<ol class="hp-people-list"><li><span class="hp-people-avatar">R</span><strong>Ram <small>Practice referrer</small></strong><span class="hp-people-tag">'+summary.qualified+' qualified</span></li></ol>':'<div class="hp-people-empty"><strong>No qualified referrals yet</strong><p>A referrer appears here once a friend completes a practice purchase.</p></div>')+'</section></div></div>'+
 (typeof huhReferralRender==='function'?huhReferralRender(enabled,bonus,limit):'');
}
function hpShopTeamBody(d,shop,team){
 const owner=shop.ownerName||'Workspace owner';
 const now=typeof deskDay==='function'?deskDay():'',count=now&&typeof hpOpsReport==='function'?hpOpsReport(d,Number(now.slice(8)),now).stamps:null;
 const permissionRows=[
 ['Find customers and add stamps','Included','Included','Included'],
 ['Redeem rewards and add bonuses','Included','Included','By permission'],
 ['Card, messages and team','Included','Included','Not included'],
 ['Shop settings','Included','Not included','Not included']
 ];
 return '<div class="hp-people-grid hp-people-team"><div class="hp-people-stack"><section class="hp-people-card"><h2>Members</h2><ul class="hp-people-list" aria-label="Practice team"><li><span class="hp-people-avatar" aria-hidden="true">'+esc(hpShopInitials(owner))+'</span><strong>'+esc(owner)+' <small>You · workspace owner</small></strong><span class="hp-people-tag hp-people-owner">Owner</span></li>'+
 team.map(x=>'<li><span class="hp-people-avatar" aria-hidden="true">'+esc(hpShopInitials(x.name))+'</span><strong>'+esc(x.name)+'<small>'+(x.role==='manager'?'Manager':'Staff')+' · Practice profile</small></strong><button type="button" class="desk-btn desk-btn-alt" data-hp-shop-remove="team" data-id="'+esc(x.id)+'" aria-label="Remove '+esc(x.name)+'">Remove</button></li>').join('')+'</ul></section>'+
 '<section class="hp-people-card"><h2>Add a practice member</h2><p>Rehearse your team setup without creating sign-ins or sending invitations.</p>'+
 hpShopForm('team',hpShopInput('name','Name',undefined,'required maxlength="45" placeholder="e.g. Taylor"')+
 '<fieldset class="hp-people-roles"><legend>Role</legend><label><input type="radio" name="role" value="staff" checked><span>Staff</span></label><label><input type="radio" name="role" value="manager"><span>Manager</span></label></fieldset>','Add practice member')+'</section></div>'+
 '<div class="hp-people-stack"><section class="hp-people-card"><h2>Who can do what</h2><p>Proposed role permissions. The practice workspace doesn’t enforce them.</p><table class="hp-people-perms"><thead><tr><th scope="col">Permission</th><th scope="col">Owner</th><th scope="col">Manager</th><th scope="col">Staff</th></tr></thead><tbody>'+
 permissionRows.map(([name,...values])=>'<tr><th scope="row">'+name+'</th>'+values.map(value=>'<td>'+(value==='Included'?'<span aria-hidden="true">✓</span><span class="sr-only">Included</span>':value==='Not included'?'<span aria-hidden="true">–</span><span class="sr-only">Not included</span>':value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>'+
 '<section class="hp-people-card"><h2>Stamps this month</h2><div class="hp-people-count"><strong>'+(Number.isInteger(count)?count:'—')+'</strong><span>Practice stamps across the shop</span></div><p>Voided checkouts don’t count. This ledger doesn’t yet record which staff member gave each stamp.</p></section></div></div>';
}
function huhShopRender(d,p,tabPart=''){
 const conf=d.config||{},shop=hpShopData(d),team=hpShopGet(d,'team'),locs=hpShopGet(d,'locations');
 const invite=typeof location!=='undefined'&&location.hash.match(/^#dashboard\/shop\/referrals\/(practice-[0-9a-f]{8})$/);
 if(invite&&typeof huhReferralGuest==='function')return huhReferralGuest(invite[1],p.name,shop.referralsOn??!!conf.bonus,conf.bonus||0,shop.referralLimit??5);
 if(hpShopHosted()&&!hpShopServerView&&!hpShopLoad&&!hpShopSyncError)queueMicrotask(()=>hpShopPull());
 const page=typeof tabPart==='string'?tabPart.split('/')[0]:'';
 if(!page||page==='overview'){
  const initials=name=>String(name||'').trim().split(/\s+/).slice(0,2).map(x=>[...x][0]||'').join('').toUpperCase();
  const badge=person=>'<i>'+esc(initials(person))+'</i>';
  const people=[shop.ownerName||'Owner',...team.map(x=>x.name)];
  const mark=hpShopMark(p);
  const primary=[
   ['details','Shop details','ink', '<div class="hp-identity"><strong>'+esc(p.name)+'</strong><span>'+[shop.address||p.location,shop.hours].filter(Boolean).map(esc).join(' · ')+'</span></div>'+mark],
   ['reviews','Reviews','lime',hpReviewOverview()],
   ['posters','Posters and stories','ink',(typeof hpPracticeQrImage==='function'?hpPracticeQrImage('join','Private practice join code','class="hp-shop-poster-qr"'):'<img class="hp-shop-poster-qr" width="216" height="216" src="assets/join-preview-qr.svg" alt="Private practice join code">')],
   ['tablet','Counter tablet','sage',hpShopTileIcon('tablet')+'<span class="hp-shop-feature"><b aria-hidden="true">Counter tablet</b><small>'+esc(shop.tabletName||'Set up a second screen')+'</small></span>'],
   ['referrals','Bring a friend','paper',hpShopTileIcon('referrals')+'<span class="hp-shop-feature"><b aria-hidden="true">Bring a friend</b><small>'+((shop.referralsOn??!!conf.bonus)&&conf.bonus?'On. Both earn a stamp after a first purchase.':'Off. No referral bonus.')+'</small></span>'],
   ['team','Team','ink','<span class="hp-shop-avatars" aria-label="'+people.length+' roster members">'+people.slice(0,4).map(badge).join('')+(people.length>4?'<i>+'+(people.length-4)+'</i>':'')+'</span>'],
   ['locations','Locations','paper','<span class="hp-shop-big">'+locs.length+'<small>'+esc(locs[0]?.name||'No locations added')+'</small></span>']
  ];
  const utility=[['account','Your account',shop.ownerName||'Workspace profile'],['billing','Plan & billing','Private practice · No charges'],['guides','How-to guides','Step-by-step walkthroughs'],['videos','How-to videos','Interactive demos']];
  const link=([key,title,tone,content])=>'<a data-shop-tile="'+key+'" data-tone="'+tone+'" href="'+(key==='posters'?deskHref('poster'):hpShopPath(key))+'"><span class="hp-shop-title">'+title+'</span>'+content+'</a>';
  const installHidden=d.config?.shopInstallHidden;
  return '<section class="hp-shop-hub hp-shop-overview"'+hpShopEntry(page)+'><h1 class="hp-shop-sr" tabindex="-1">Your shop</h1><nav class="hp-shop-tiles" aria-label="Shop settings">'+primary.map(link).join('')+
   utility.map(([key,title,desc])=>'<a class="hp-shop-utility" data-shop-tile="'+key+'" data-tone="paper" href="'+hpShopPath(key)+'"><strong>'+title+'</strong><small>'+esc(desc)+'</small></a>').join('')+'</nav>'+
   (installHidden?'<button type="button" class="hp-shop-text-button" data-shop-install>Show phone setup</button>':'<div class="hp-shop-install"><span class="hp-shop-app-icon" aria-hidden="true">✦</span><div><h2>Put HuhPerks on your phone</h2><p>Open the private workspace on your phone, then add it to your home screen.</p><a href="'+hpShopPath('details/phone')+'">Show setup steps</a> <button type="button" class="hp-shop-text-button" data-shop-install>Hide this</button></div><img src="assets/shop-workspace-qr.svg" width="108" height="108" alt="QR code to open the private HuhPerks Shop"></div>')+
   '<footer class="hp-shop-footer"><span>Private workspace · No live invites, billing or messages.</span>'+hpShopLinks(hpShopPath('account'),'Your account')+'</footer>'+hpShopSyncBanner()+'</section>';

 }
 const current=hpShopNav.find(x=>x[0]===page);
 if(page!=='details'&&!current)return huhShopRender(d,p);
 const people=['referrals','team','reviews','locations','tablet','account','billing','guides','videos'].includes(page);
 const data={
  details:['Shop details','Manage the details for your shop and card.',hpShopForm('details',
   '<section class="hp-shop-field-card"><h2>Your shop</h2><div class="hp-shop-form-grid">'+
   '<div class="hp-shop-field-wide"><strong>Join link</strong><a class="hp-shop-join-link" href="#join-preview">Open private join preview ↗</a><small>This preview does not change any printed public QR links.</small></div>'+
   hpShopInput('name','Shop name',p.name,'required maxlength="45"')+
   hpShopInput('location','Town or neighbourhood',p.location,'maxlength="45"')+
   hpShopInput('address','Address',shop.address,'maxlength="120"')+
   hpShopInput('hours','Opening hours',shop.hours,'maxlength="100" placeholder="Mon–Fri, 09:00–17:00"')+
   hpShopInput('instagram','Instagram',shop.instagram,'maxlength="31" placeholder="@yourshop" pattern="@?[A-Za-z0-9._]{1,30}"')+
   hpShopInput('website','Website',shop.website,'type="url" maxlength="400" placeholder="https://…"')+'</div></section>'+
   '<section class="hp-shop-field-card"><h2>Money and time</h2><div class="hp-shop-form-grid">'+
   hpShopInput('average','Average spend per visit',Number.isInteger(shop.averageSpendMinor)?(shop.averageSpendMinor/100).toFixed(2):'','type="number" step=".01" min="0" max="1000000"')+
   hpShopOption('currency','Currency',hpShopCurrencies.map(x=>[x,x]),shop.currency||deskRegion()[1])+
   hpShopInput('timezone','Time zone',shop.timeZone||deskRegion()[2],'list="hp-timezones" maxlength="60"')+
   '<datalist id="hp-timezones">'+hpShopZones.map(x=>'<option value="'+esc(x)+'">').join('')+'</datalist>'+
   hpShopOption('region','Country or region',Object.entries(deskRegions).map(([v,info])=>[v,info[0]+' · '+info[1]+' · '+info[2]]),conf.region||'ie')+
   hpShopOption('cooldown','Repeat-stamp cooldown (practice preference)',[[0,'Off'],[15,'15 minutes'],[30,'30 minutes'],[60,'1 hour'],[120,'2 hours'],[240,'4 hours']],shop.cooldown??240)+
   '</div><p class="desk-quiet">The cooldown is a saved preference. It does not issue or block stamps in this preview.</p></section>','Save settings')+
   '<section class="hp-shop-field-card"><h2>Your data</h2><p>Download practice customers or visit activity from this browser.</p><div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-shop-csv="members">Customers CSV</button><button type="button" class="desk-btn desk-btn-alt" data-shop-csv="visits">Visit report CSV</button></div></section><section class="hp-shop-field-card" id="phone-setup"><h2>Use it as an app</h2><ul><li>iPhone: in Safari, tap Share, then Add to Home Screen.</li><li>Android: open your browser menu and tap Add to Home screen if available.</li></ul></section>'],
  reviews:['Reviews','See what customers thought of their visit, and follow up privately.',page==='reviews'?hpReviewBody(d):''],
  posters:['Posters and stories','Print a sign for your counter or share a story.',
   '<div class="hp-review-card"><h2>Open Poster Studio</h2><p>Choose paper or arcade artwork, preview the exact print layout, and export your story from one editor.</p>'+hpShopLinks(deskHref('poster'),'Open Poster Studio')+'</div>'],
  tablet:['Counter tablet','Configure the second screen without issuing real stamps.',
   hpShopForm('tablet',hpShopInput('name','Tablet name',shop.tabletName||'Main till','required maxlength="45"')+
   hpShopToggle('rotate','Rotate practice code every 20 seconds',shop.tabletRotate!==false),'Save tablet settings')+
   (typeof hpShopTabletDisplay==='function'?hpShopTabletDisplay(shop):'' )],
  referrals:['Bring a friend','Customers invite friends. Both get something extra after the friend’s first paid visit.',page==='referrals'?hpShopFriendBody(shop,conf):''],
  team:['Team','Set up your practice team and see how owner, manager and staff roles differ.',page==='team'?hpShopTeamBody(d,shop,team):''],
  locations:['Locations','Keep a practice list of shop addresses and nearby reminder wording.',
   '<ul class="hp-shop-list" aria-label="Practice locations">'+(locs.map(x=>hpShopRow(x,'locations')).join('')||'<li>No practice locations yet.</li>')+'</ul>'+
   hpShopForm('locations',hpShopInput('name','Location name',undefined,'required maxlength="45"')+
   hpShopInput('address','Address',undefined,'required maxlength="120"')+
   '<div class="desk-columns">'+hpShopInput('latitude','Latitude',undefined,'type="number" step="any" min="-90" max="90"')+hpShopInput('longitude','Longitude',undefined,'type="number" step="any" min="-180" max="180"')+'</div>'+
   '<button type="button" class="desk-btn desk-btn-alt" data-shop-here>Use this device’s location</button>'+
   hpShopInput('locationMessage','Optional lock-screen message for this location',undefined,'maxlength="90"')+
   '<p class="desk-quiet">Coordinates are optional. No Wallet notification is sent.</p>','Add practice location')+
   hpShopForm('nearby',hpShopInput('message','Optional nearby reminder text',shop.nearbyMessage,'maxlength="90"')+
   '<p class="desk-quiet">Practice copy only. No GPS access, geofence or Wallet notification is enabled.</p>','Save reminder draft')],
  account:['Your account','Profile settings for this private workspace.',hpShopForm('account',
   hpShopInput('name','Owner display name',shop.ownerName,'maxlength="45"')+
   '<p class="desk-quiet">This preview does not manage accounts or passwords. It does not sign you in or out.</p>','Save display name')],
  billing:['Plan &amp; billing','See how Starter works and preview the proposed pilot price.',page==='billing'?hpStarterBilling(d):''],
  guides:['How-to guides','Follow each step with the existing practice tools.',
   '<ol class="hp-shop-walk">'+hpShopGuideSteps.map(([num,title,copy,href])=>'<li><span>'+num+'</span><div><strong>'+title+'</strong><p>'+copy+'</p>'+hpShopLinks(href,'Open this step')+'</div></li>').join('')+'</ol>'],
  videos:['How-to videos','Practice the moments a video would demonstrate.',
   '<div class="hp-shop-callout"><strong>Play the reward moment</strong><p>Watch the final stamp land, then swipe and see the receipt.</p>'+hpShopLinks(deskHref('card/full'),'Play celebration')+'</div><div class="hp-shop-callout"><strong>Walk through checkout</strong><p>Run a timed-by-you practice visit from join to reward.</p>'+hpShopLinks(deskHref('rehearsal'),'Open interactive walkthrough')+'</div><p class="desk-quiet">Recorded HuhPerks videos are not available in this preview.</p>']
 }[page];
 if(!data)return huhShopRender(d,p);
 return '<section class="hp-shop-hub hp-shop-detail" data-shop-page="'+page+'"'+hpShopEntry(page)+'><header class="hp-shop-hero"><a href="'+hpShopPath()+'" aria-label="Back to Your shop">‹ Shop</a><h1 tabindex="-1">'+data[0]+'</h1><p>'+data[1]+'</p>'+hpShopMark(p)+'</header><article class="hp-shop-panel'+(people?' hp-people-panel':'')+'">'+(['locations','tablet','account','guides','videos'].includes(page)?'<div class="hp-review-card hp-shop-utility-panel">'+data[2]+'</div>':data[2])+'</article>'+(page==='billing'?'':hpShopSyncBanner())+'</section>';
}
function hpShopPersist(d,shop){d.config??={};d.config.shopSettings=shop;putDesk();}
function hpShopStatus(form,text){const out=form.querySelector('.hp-shop-feedback');if(out)out.textContent=text;}
function hpShopRedraw(message,key){drawDesk();const form=document.querySelector('#hp-shop-'+key);if(form){hpShopStatus(form,message);form.querySelector('input:not([type=checkbox])')?.focus({preventScroll:true});}}
document.addEventListener('submit',e=>{
 const form=e.target,k=form.dataset?.hpShopForm;if(!k)return;
 e.preventDefault();if(!form.reportValidity())return;
 const fd=new FormData(form),read=(key,max=120)=>String(fd.get(key)||'').trim().slice(0,max),n=key=>Number(read(key));
 const d=getDesk();d.config??={};const c=d.config,shop=hpShopData(d),patch={};
 const name=read('name',45);
 if(['team','locations','tablet','details'].includes(k)&&!name){hpShopStatus(form,'Enter a name.');return;}
 if(k==='details'){
  if(!Object.hasOwn(deskRegions,read('region'))||![0,15,30,60,120,240].includes(n('cooldown'))){hpShopStatus(form,'Choose a listed region and cooldown.');return;}
  const spend=read('average'),website=read('website',400),geo=deskRegions[read('region')];
  if(website){try{const u=new URL(website);if(u.protocol!=='https:'||u.username||u.password)throw Error();}catch{hpShopStatus(form,'Enter an HTTPS website.');return;}}
  const instagram=read('instagram',31);if(instagram&&!/^@?[A-Za-z0-9._]{1,30}$/.test(instagram)){hpShopStatus(form,'Enter an Instagram handle.');return;}
  Object.assign(patch,{name,instagram,location:read('location',45),region:read('region'),address:read('address'),hours:read('hours',100),cooldown:n('cooldown'),website,averageSpendMinor:spend?Math.round(Number(spend)*100):null,currency:read('currency')||geo[1],timeZone:read('timezone',60)||geo[2]});
 }else if(k==='reviews'){
  const url=hpShopReviewUrl(read('url',400));if(url===null||(fd.has('on')&&!url)){hpShopStatus(form,'Enter an HTTPS Google review link to enable the prompt.');return;}
  if(!Number.isInteger(n('after'))||n('after')<1||n('after')>30){hpShopStatus(form,'Enter a visit count from 1 to 30.');return;}
  Object.assign(patch,{reviewAfter:n('after'),reviewsOn:fd.has('on'),reviewUrl:url});
 }else if(k==='referrals'){
  if(![0,1].includes(n('bonus'))||!Number.isInteger(n('limit'))||n('limit')<1||n('limit')>30){hpShopStatus(form,'Choose a referral limit from 1 to 30.');return;}
  Object.assign(patch,{bonus:n('bonus'),referralsOn:fd.has('enabled'),referralLimit:n('limit')});
 }else if(k==='posters'){
  Object.assign(patch,{posterFormat:read('format'),posterTheme:read('theme'),posterHeadline:read('headline',80),posterSubline:read('subline',140)});
 }else if(k==='tablet'){
  Object.assign(patch,{tabletName:name,tabletRotate:fd.has('rotate')});
 }else if(k==='team'||k==='locations'){
  const list=hpShopGet(d,k);if(list.length>=30||list.some(x=>x.name.toLowerCase()===name.toLowerCase())){hpShopStatus(form,list.length>=30?'This practice list is full.':'This name is already on the list.');return;}
  const extra=k==='team'?{role:read('role')==='manager'?'manager':'staff'}:{address:read('address')};
  if(k==='locations'){
   if(!extra.address){hpShopStatus(form,'Enter an address.');return;}
   const lat=read('latitude'),lng=read('longitude'),message=read('locationMessage',90);
   if(Boolean(lat)!==Boolean(lng)){hpShopStatus(form,'Enter both coordinates or leave both blank.');return;}
   if(lat)Object.assign(extra,{latitude:Number(lat),longitude:Number(lng)});
   if(message)extra.message=message;
  }
  patch[k]=[...list,{id:crypto.randomUUID?.()||String(Date.now()),name,...extra}];
 }else if(k==='nearby')patch.nearbyMessage=read('message',90);
 else if(k==='account')patch.ownerName=name;
 else return;
 if(hpShopHosted()){void hpShopRemoteSave(patch,form,k);return;}
 const {name:shopName,location:place,region,reviewAfter,bonus,...opts}=patch;
 if(region)c.region=region;if(reviewAfter)c.reviewAfter=reviewAfter;if(bonus!==undefined)c.bonus=bonus;
 if(shopName){state.shop=shopName;state.location=place;save();}
 hpShopPersist(d,{...shop,...opts});
 if(['details','team','locations','posters','referrals','reviews'].includes(k))hpShopRedraw('Saved in this browser.',k);
 else hpShopStatus(form,'Saved in this browser.');
});
async function hpShopStory(button){
 const status=document.querySelector('#hp-shop-story-status');
 if(button.disabled||!status)return;
 button.disabled=true;status.textContent='Preparing story…';
 try{
  const c=document.createElement('canvas');c.width=1080;c.height=1920;
  const x=c.getContext('2d');if(!x)throw Error('Canvas unavailable');
  const img=new Image();img.src=typeof hpPracticeQrSource==='function'?hpPracticeQrSource('join'):'assets/join-preview-qr.svg';await img.decode();
  x.fillStyle='#252136';x.fillRect(0,0,1080,1920);
  x.strokeStyle='#c9baf560';x.lineWidth=2;
  for(let i=0;i<13;i++){x.beginPath();x.ellipse(850,510-i*18,380+i*35,170+i*15,-.63,0,Math.PI*2);x.stroke();}
  x.fillStyle='#defa6c';x.fillRect(72,134,520,50);
  x.fillStyle='#262231';x.font='800 28px system-ui';x.fillText('HUHPERKS · PRIVATE PRACTICE',92,168);
  x.fillStyle='#fff5d6';x.font='900 110px system-ui';x.fillText('Join the',72,411,936);x.fillText('regulars.',72,534,936);
  x.fillStyle='#defa6c';x.font='730 55px system-ui';x.fillText(button.dataset.shopName||'Your shop',72,657,936);
  x.fillStyle='#fff';x.fillRect(222,777,636,636);x.imageSmoothingEnabled=false;x.drawImage(img,222,777,636,636);
  x.fillStyle='#fff5d6';x.textAlign='center';x.font='760 45px system-ui';x.fillText('Scan to try our sample card',540,1516,936);
  x.fillStyle='#ddd0eb';x.font='510 32px system-ui';x.fillText('Private preview · not a customer signup',540,1586,936);
  x.fillStyle='#defa6c';x.fillRect(72,1705,936,12);
  for(let i=0;i<16;i++){x.fillStyle=i%2?'#67588a':'#dafa69';x.fillRect(72+i*58,1756,57,38);}
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('Image export unavailable');
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='huhperks-practice-story.png';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  status.textContent='Private-practice story downloaded.';
 }catch{status.textContent='Couldn’t create the story. You can still print a sample poster.';}
 finally{button.disabled=false;}
}
document.addEventListener('click',e=>{
 const install=e.target.closest?.('[data-shop-install]');
 if(install){const d=getDesk();d.config??={};d.config.shopInstallHidden=!d.config.shopInstallHidden;putDesk();drawDesk();document.querySelector('[data-shop-install]')?.focus();return;}
 const story=e.target.closest?.('[data-hp-shop-story]');if(story){void hpShopStory(story);return;}
 const remove=e.target.closest?.('[data-hp-shop-remove]');
 if(remove&&['team','locations'].includes(remove.dataset.hpShopRemove)){
  const d=getDesk(),k=remove.dataset.hpShopRemove;
  const patch={[k]:hpShopGet(d,k).filter(x=>x.id!==remove.dataset.id)};
  if(hpShopHosted()){void hpShopRemoteSave(patch,null,k,remove);return;}
  hpShopPersist(d,{...hpShopData(d),...patch});
  hpShopRedraw('Removed from this practice workspace.',k);
 }

});
window.addEventListener('hashchange',()=>{if(!/^#dashboard\/shop(?:\/|$)/.test(window.location?.hash||''))hpShopLastScreen=null;});

function hpShopCsvValue(value){
 const str=String(value??''),guard=/^\s*[=+@-]|^[\t\r\n]/.test(str)?"'"+str:str;
 return '"'+guard.replace(/"/g,'""')+'"';
}
function hpShopCsv(kind){
 const d=getDesk();
 const rows=kind==='members'?[['member','paid visits','balance','redeemed'],...Object.values(d.members||{}).map(m=>[m.id,m.visits,m.balance,m.redeemed?'yes':'no'])]:
  [['time','event','member'],...(d.events||[]).map(e=>[e.time,e.type,e.id])];
 const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(hpShopCsvValue).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='huhperks-practice-'+kind+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function hpShopUpdatePoster(form){
 const card=document.querySelector('.hp-shop-poster-preview');if(!card||!form)return;
 card.dataset.shopPosterFormat=form.elements.format.value;
 card.dataset.shopPosterTone=form.elements.theme.value;
 card.querySelector('#hp-shop-poster-title').textContent=form.elements.headline.value;
 card.querySelector('#hp-shop-poster-line').textContent=form.elements.subline.value;
}
document.addEventListener('input',e=>{if(e.target.form?.dataset.hpShopForm==='posters')hpShopUpdatePoster(e.target.form);});
document.addEventListener('click',e=>{
 const target=e.target.closest?.('button');if(!target)return;
 if(target.hasAttribute('data-shop-reload')){void hpShopPull(true);return;}
 if(target.dataset.shopCsv){hpShopCsv(target.dataset.shopCsv);return;}
 if(target.hasAttribute('data-hp-shop-print')){window.print();return;}
 if(target.hasAttribute('data-hp-shop-copy')){
  const status=document.querySelector('#hp-shop-poster-status');if(!status)return;
  void navigator.clipboard.writeText(location.origin+'/#join-preview').then(()=>{status.textContent='Private practice link copied.';},()=>{status.textContent='Couldn’t copy the private link.';});return;
 }
 if(target.hasAttribute('data-shop-here')){
  const f=target.form; if(!f||!globalThis.navigator?.geolocation){if(f)hpShopStatus(f,'Location access is not available in this browser.');return;}
  hpShopStatus(f,'Waiting for location permission…');
  navigator.geolocation.getCurrentPosition(({coords})=>{if(!f.isConnected)return;f.elements.latitude.value=coords.latitude.toFixed(5);f.elements.longitude.value=coords.longitude.toFixed(5);hpShopStatus(f,'Coordinates filled in. Save the location to keep them.');},
  ()=>{if(f.isConnected)hpShopStatus(f,'Location access was not available. You can enter coordinates instead.');},{timeout:8000,maximumAge:0});
 }
});

/* Private sample Review inbox. Public review eligibility never receives a rating. */
const hpReviewKey='huhperks-local-reviews-v1';
const hpReviewNames=['Jamie','Clara','Alex','Morgan','Sam','Taylor','Lee','Cameron'];
let hpReviewFilter='all',hpReviewPage=0,hpReviewCustomer=hpReviewNames[0];
function hpReviewRead(){
 try{const x=JSON.parse(localStorage.getItem(hpReviewKey));if(Array.isArray(x?.items)&&Array.isArray(x?.asks))return x;}catch{}
 return {items:[],asks:[]};
}
function hpReviewWrite(value){
 try{localStorage.setItem(hpReviewKey,JSON.stringify(value));return true;}catch{return false;}
}
const hpReviewWaiting=r=>!r.reply&&(r.reopened||r.stars<=3||r.note);
const hpReviewAverage=items=>items.length?(items.reduce((sum,r)=>sum+r.stars,0)/items.length).toFixed(1):'—';
function hpReviewOverview(){
 const items=hpReviewRead().items;
 return '<span class="hp-shop-big">'+hpReviewAverage(items)+'<small>'+(items.length?'Practice ratings':'No practice ratings yet')+'</small></span>';
}
function hpReviewCustomerPreview(items,name){
 const last=items.slice().reverse().find(r=>r.name===name&&r.reply);
 return '<strong>'+esc(name)+'’s reply preview</strong><p>'+esc(last?.reply||'No practice reply on this card yet.')+'</p>';
}
function hpReviewMetricIcon(kind){
 const paths={
  rating:'<path d="m12 3 2.85 5.78 6.38.93-4.62 4.5 1.09 6.37L12 17.57l-5.7 3.01 1.09-6.37-4.62-4.5 6.38-.93z"/>',
  inbox:'<path d="M4.6 6h14.8l2.1 8v4a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-4zM3 14h5l1.5 2h5l1.5-2h5M8 9.5h8"/>',
  prompt:'<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2 1-4V9a5 5 0 0 1 5-5h5m2 0h5v5m0-5-7 7M8 14h6"/>',
  time:'<circle cx="12" cy="12.5" r="8"/><path d="M12 8.5v4l2.8 1.8M9 2h6m2.8 3.9 1.7-1.6"/>'
 };
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[kind]+'</svg>';
}
function hpReviewBody(d){
 const {items,asks}=hpReviewRead(), shop=hpShopData(d), due=items.filter(hpReviewWaiting).length;
 const now=new Date(), monthly=asks.filter(r=>{const x=new Date(r.at);return x.getFullYear()===now.getFullYear()&&x.getMonth()===now.getMonth();}).length;
 const answered=items.filter(r=>r.firstReplyAt);
 const elapsed=answered.length?answered.reduce((sum,r)=>sum+Math.max(0,r.firstReplyAt-r.at),0)/answered.length/60000:null;
 const delay=elapsed===null?'—':elapsed<1?'<1 min':elapsed<60?Math.round(elapsed)+' min':Math.round(elapsed/60)+' h';
 const metrics=[['Out of five',hpReviewAverage(items),items.length+' private sample '+(items.length===1?'rating':'ratings'),'lime','rating'],['To answer',due,due?'Waiting for a reply':'Inbox clear','navy','inbox'],['Asked for Google',monthly,'Practice prompts this month','paper','prompt'],['You answer in',delay,answered.length?'Average first reply':'No replies yet','sage','time']];
 const rows=(hpReviewFilter==='due'?items.filter(hpReviewWaiting):items).slice().reverse();
 const pages=Math.max(1,Math.ceil(rows.length/5)); hpReviewPage=Math.min(hpReviewPage,pages-1);
 const rating=r=>'<span class="hp-review-stars" role="img" aria-label="'+r.stars+' out of five stars">'+('★'.repeat(r.stars)+'☆'.repeat(5-r.stars))+'</span>';
 const date=at=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(at);
 const row=r=>'<article class="hp-review-entry"><div class="hp-review-entry-head"><strong>'+esc(r.name)+'</strong>'+rating(r)+'<span class="hp-review-badge">'+(r.reply?'Answered':hpReviewWaiting(r)?'To answer':'Rating only')+'</span></div><small>'+esc(date(r.at))+' · Sample customer</small><p>'+esc(r.note||'No comment left.')+'</p>'+
 (r.reply?'<div class="hp-review-answer"><strong>Your practice reply</strong><p>'+esc(r.reply)+'</p></div>':'')+
 '<div class="hp-review-entry-actions"><details><summary>'+ (r.reply?'Edit reply':'Answer')+'</summary><form data-review-reply-form="'+esc(r.id)+'"><label for="hp-review-reply-'+esc(r.id)+'">Reply to '+esc(r.name)+'</label><textarea id="hp-review-reply-'+esc(r.id)+'" name="reply" rows="3" maxlength="400" required>'+esc(r.reply||'')+'</textarea><button class="desk-btn" type="submit">Save practice reply</button></form></details>'+
 (r.reply?'<button class="desk-btn desk-btn-alt" type="button" data-review-reopen="'+esc(r.id)+'">Put back</button>':'')+'</div></article>';
 return '<div class="hp-people-metrics hp-review-metrics" aria-label="Review metrics">'+metrics.map(([label,value,description,tone,icon])=>'<article class="hp-people-metric" data-tone="'+tone+'" data-review-metric="'+icon+'"><div class="hp-review-metric-icon">'+hpReviewMetricIcon(icon)+'</div><h2>'+label+'</h2><strong>'+esc(value)+'</strong><p>'+description+'</p></article>').join('')+'</div>'+
 '<div class="hp-review-grid"><section class="hp-review-card hp-review-inbox" aria-labelledby="hp-review-inbox-title"><div class="hp-review-inbox-head"><div><h2 id="hp-review-inbox-title">Private feedback</h2><p>Ratings and replies stay in this browser.</p></div><span class="hp-review-badge">Practice inbox</span></div>'+
 '<div class="hp-review-filters" aria-label="Show private reviews">'+[['due','To answer',due],['all','All',items.length]].map(([key,label,count])=>'<button type="button" data-review-filter="'+key+'" class="desk-btn desk-btn-alt" aria-pressed="'+(hpReviewFilter===key)+'">'+label+' <b>'+count+'</b></button>').join('')+'</div>'+
 (rows.length?rows.slice(hpReviewPage*5,hpReviewPage*5+5).map(row).join(''):'<div class="hp-review-empty"><span>'+hpReviewMetricIcon('inbox')+'</span><strong>'+(hpReviewFilter==='due'?'Nothing to answer':'No practice feedback yet')+'</strong><p>'+(hpReviewFilter==='due'?'Ratings of three stars or less, and any comment, land here.':'Try a customer rating to see how the inbox works.')+'</p>'+(hpReviewFilter==='due'?'':'<button type="button" class="desk-btn desk-btn-alt hp-review-demo-btn" data-review-jump>Try a sample rating</button>')+'</div>')+
 (pages>1?'<nav class="hp-review-filters" aria-label="Review pages"><button class="desk-btn desk-btn-alt" type="button" data-review-page="-1" '+(hpReviewPage===0?'disabled':'')+'>Previous</button><span>Page '+(hpReviewPage+1)+' of '+pages+'</span><button class="desk-btn desk-btn-alt" type="button" data-review-page="1" '+(hpReviewPage===pages-1?'disabled':'')+'>Next</button></nav>':'')+
 '<p class="hp-review-notice" id="hp-review-notice" role="status"></p></section>'+
 '<aside class="hp-review-stack"><section class="hp-review-card"><h2>Google reviews</h2><p>Give every eligible visitor the same invitation to leave an honest review.</p>'+
 hpShopForm('reviews',hpShopToggle('on','Ask once for a Google review',shop.reviewsOn)+
 hpShopInput('after','After how many paid visits',d.config?.reviewAfter??3,'type="number" min="1" max="30" required')+
 hpShopInput('url','Your Google review link',shop.reviewUrl,'type="url" maxlength="400" placeholder="https://g.page/…"')+
 '<p class="desk-quiet">Saving does not send anything. Private feedback does not affect eligibility.</p>','Save review settings')+'</section></aside></div>'+
 '<section class="hp-review-card hp-review-rehearse" aria-labelledby="hp-review-try-title"><h2 id="hp-review-try-title" tabindex="-1">Try it as a customer</h2><p>Simulate the visit count and private feedback. Nothing is sent to Google or Wallet.</p><div class="hp-review-rehearse-layout"><div class="hp-review-rehearse-fields"><form data-review-rehearse>'+
 hpShopOption('customer','Sample customer',hpReviewNames.map(n=>[n,n]),hpReviewCustomer)+
 hpShopInput('visits','Paid visits',0,'type="number" min="0" max="999" required')+
 hpShopOption('stars','Private rating',[[0,'Skip feedback'],[1,'1 star'],[2,'2 stars'],[3,'3 stars'],[4,'4 stars'],[5,'5 stars']],0)+
 '<label>Private comment <small>Optional</small><textarea name="note" rows="2" maxlength="400"></textarea></label>'+
 '<button class="desk-btn" type="submit">Run practice visit</button></form><p id="hp-review-result" role="status"></p></div><aside class="hp-review-reply-stage" aria-label="Customer view"><div class="hp-review-reply-label">'+hpReviewMetricIcon('inbox')+'<span>Customer view</span></div><div class="hp-review-answer" data-review-customer-preview aria-live="polite">'+hpReviewCustomerPreview(items,hpReviewCustomer)+'</div><p>Private replies appear here in practice. No message is sent.</p></aside></div></section>';
}
document.addEventListener('submit',e=>{
 const form=e.target,replyId=form.dataset?.reviewReplyForm,rehearse=Object.hasOwn(form.dataset||{},'reviewRehearse');
 if(!replyId&&!rehearse)return;
 e.preventDefault();
 const data=hpReviewRead(),fd=new FormData(form), status=msg=>{const out=document.querySelector(rehearse?'#hp-review-result':'#hp-review-notice');if(out)out.textContent=msg;};
 if(replyId){
  const review=data.items.find(r=>r.id===replyId),reply=String(fd.get('reply')||'').trim().slice(0,400);
  if(!review||!reply){status('Write a reply first.');return;}
  review.reply=reply;review.reopened=false;review.firstReplyAt??=Date.now();
  if(!hpReviewWrite(data)){status('Could not save practice feedback in this browser.');return;}
  drawDesk();status('Practice reply saved. Nothing was sent.');return;
 }
 const name=String(fd.get('customer')||''),visits=Number(fd.get('visits')),stars=Number(fd.get('stars')),note=String(fd.get('note')||'').trim().slice(0,400);
 const d=getDesk(), shop=hpShopData(d);
 if(!hpReviewNames.includes(name)||!Number.isInteger(visits)||visits<0||visits>999||!Number.isInteger(stars)||stars<0||stars>5){status('Check the customer, paid visits and rating.');return;}
 if(note&&!stars){status('Choose a private rating to save a comment.');return;}
 hpReviewCustomer=name;
 const already=data.asks.some(r=>r.name===name);
 const eligible=shop.reviewsOn&&hpShopReviewUrl(shop.reviewUrl)&&visits>=(d.config?.reviewAfter??3);
 if(eligible&&!already)data.asks.push({name,at:Date.now()});
 if(stars)data.items.push({id:crypto.randomUUID?.()||Date.now()+'-'+data.items.length,name,at:Date.now(),stars,note});
 if(!hpReviewWrite(data)){status('Could not save practice feedback in this browser.');return;}
 if(stars){hpReviewFilter='all';hpReviewPage=0;}
 drawDesk();status((stars?'Private rating saved. ':'')+(eligible&&!already?'One Google prompt simulated, regardless of rating.':!shop.reviewsOn?'Google prompt is off.':already?'A prompt was already simulated for this customer.':'Not yet eligible for a Google prompt.'));
});
document.addEventListener('click',e=>{
 const button=e.target.closest?.('[data-review-filter],[data-review-page],[data-review-reopen],[data-review-jump]');
 if(!button)return;
 if(button.hasAttribute('data-review-jump')){
  const heading=document.getElementById('hp-review-try-title');
  heading?.scrollIntoView({block:'start',behavior:'instant'});heading?.focus({preventScroll:true});return;
 }
 const {reviewFilter,reviewPage,reviewReopen}=button.dataset;
 if(reviewFilter){hpReviewFilter=reviewFilter;hpReviewPage=0;drawDesk();document.querySelector('[data-review-filter="'+reviewFilter+'"]')?.focus();return;}
 if(reviewPage){hpReviewPage+=Number(reviewPage);drawDesk();document.querySelector('[data-review-page="'+reviewPage+'"]:not(:disabled),[data-review-page]:not(:disabled)')?.focus();return;}
 const data=hpReviewRead(),item=data.items.find(r=>r.id===reviewReopen);
 if(!item||!item.reply)return;
 item.reopened=true;item.reply='';
 const ok=hpReviewWrite(data);
 if(ok)drawDesk();
 const out=document.querySelector('#hp-review-notice');if(out)out.textContent=ok?'Review returned to To answer.':'Could not save this change.';
});

document.addEventListener('change',e=>{
 const field=e.target;
 if(field.name!=='customer'||!field.closest?.('[data-review-rehearse]')||!hpReviewNames.includes(field.value))return;
 hpReviewCustomer=field.value;
 const out=document.querySelector('[data-review-customer-preview]');
 if(out)out.innerHTML=hpReviewCustomerPreview(hpReviewRead().items,hpReviewCustomer);
});
