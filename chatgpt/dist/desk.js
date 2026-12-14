/* Private browser-local merchant prototype. No remote accounts, messages or payments. */
const deskKey='huhperks-merchant-v1';
const deskHas=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
const demoPeople=[hpPracticeMember,{id:'maya',name:'Maya C.',mark:'MC',tone:'violet'},{id:'ari',name:'Ari K.',mark:'AK',tone:'coral'},{id:'leo',name:'Leo M.',mark:'LM',tone:'green'}];
const deskTabs=[['today','Today','◈'],['counter','Counter','▦'],['customers','Customers','◉'],['messages','Messages','✉'],['card','Your card','▱'],['numbers','Numbers','▥'],['shop','Shop','⌂']];
let deskFilter='all',deskSearch='',deskNotice='',deskMemory;
let deskCustomerPage=1,deskCustomerSort='recent',deskCustomerSamples=false;
const deskPageSize=25;
let deskCardView='android';
const deskReset=()=>({id:'maya',sequence:1,open:null,members:{},events:[],drafts:[],config:{},poster:false});
function getDesk(){
 if(deskMemory)return deskMemory;
 try{const parsed=JSON.parse(localStorage.getItem(deskKey));if(parsed&&Array.isArray(parsed.events)&&parsed.members)deskMemory=parsed;}catch{}
 return deskMemory|| (deskMemory=deskReset());
}
function putDesk(){try{localStorage.setItem(deskKey,JSON.stringify(getDesk()));}catch{}}
function deskProgram(){const t=state.tpl?tpl():templates[1], configured=!!(state.tpl&&state.done);
 return {t,name:(typeof state.shop==='string'?state.shop.trim():'')||t.shop,reward:state.reward||t.reward,rule:state.qualify||t.join,count:state.tpl?countFor():6,color:palette.some(([,c])=>c===state.color)?state.color:t.color,location:(typeof state.location==='string'?state.location.trim():''),design:cardDesignClean(state.cardDesign),look:['arcade','clean','mono'].includes(state.look)?state.look:'arcade',branding:logo,logoMark:hpBrandChoice(state.logoMark??(logo?'upload':'business')),mark:stampSafe(state.mark)?state.mark:'custom',configured};}
const deskHref=(p)=>'#dashboard/'+p;
const deskNum=(n)=>new Intl.NumberFormat('en-IE').format(n);
function deskMember(d,id){return d.members[id]||null;}
function hpEnsureRam(d,select=false,{welcomeStamp=false}={}){
 const id=hpPracticeMember.id;let changed=false;
 if(!deskMember(d,id)){
  const bonus=welcomeStamp===true?1:0;
  d.members[id]={balance:bonus,visits:0,cycle:1,redeemed:false,practice:true};
  deskEvent(d,'join',id,bonus?{welcomeStamp:1}:{});changed=true;
 }
 if(select&&d.id!==id){d.id=id;changed=true;}
 if(changed)putDesk();
 return d.members[id];
}
function deskEvent(d,type,id,extra={}){d.events.unshift({type,id,time:new Date().toISOString(),...extra});}
function deskMetric(d){const m=Object.values(d.members);const visits=d.events.filter(e=>e.type==='stamp'&&!e.void);return {members:m.length,visits:visits.length,repeats:m.filter(x=>x.visits>=2).length,rewards:d.events.filter(e=>e.type==='redeem').length};}
const deskArt=(p,n)=>labArt({...p.t,mark:p.mark==='custom'?undefined:p.mark},p.name,p.reward,p.color,Math.min(n,p.count),p.count,p.look,logo,p.design);
function deskQr(real=false){if(real)return '<img class="desk-qr desk-qr-real" src="assets/join-preview-qr.svg" width="216" height="216" alt="QR code to open the private HuhPerks join preview">';return '<svg class="desk-qr" viewBox="0 0 42 42" aria-hidden="true"><rect width="42" height="42" rx="3" fill="#fff"/><path fill="#25203d" d="M4 4h12v12H4zm22 0h12v12H26zM4 26h12v12H4zM20 5h3v7h-3zm-1 12h6v5h-6zM5 19h8v4H5zm10 3h7v4h-7zm9 3h6v6h-6zm8-6h5v9h-5zm-13 9h3v9h-3zm10 5h8v4h-8z"/><path fill="#fff" d="M7 7h6v6H7zm22 0h6v6h-6zM7 29h6v6H7z"/><path fill="#25203d" d="M9 9h2v2H9zm22 0h2v2h-2zM9 31h2v2H9z"/></svg>';}
function deskButton(title,action,opts={}){return '<button type="button" class="desk-btn '+(opts.alt?'desk-btn-alt':'')+'" data-desk-action="'+action+'" '+(opts.off?'disabled':'')+'>'+title+'</button>';}
const deskLink=(title,path,alt=false)=>'<a class="desk-btn '+(alt?'desk-btn-alt':'')+'" href="'+deskHref(path)+'">'+title+'</a>';
function deskAvatar(p){return '<span class="desk-avatar" data-tone="'+p.tone+'" aria-hidden="true">'+p.mark+'</span>';}
function deskMetrics(d){const m=deskMetric(d);
 return '<div class="desk-metrics">'+[['Cards saved',m.members,'Demo members'],['Paid visits',m.visits,'After voids'],['Repeat guests',m.repeats,'2+ paid visits'],['Rewards used',m.rewards,'Verified in demo']].map(([label,n,sub])=>'<div class="desk-metric"><span>'+label+'</span><strong>'+deskNum(n)+'</strong><small>'+sub+'</small></div>').join('')+'</div>';
}
function deskActivity(d,limit=6){
 const labels={join:'Saved a demo card',stamp:'Paid visit stamped',redeem:'Reward redeemed',void:'Stamp voided',cycle:'Started a new card cycle'};
 const rows=d.events.slice(0,limit).map(e=>{const p=demoPeople.find(x=>x.id===e.id);return '<li>'+deskAvatar(p)+'<div><strong>'+p.name+'</strong><span>'+(e.type==='join'&&e.welcomeStamp===1?'Card saved · 1 welcome stamp':labels[e.type])+(e.void?' · voided':'')+'</span></div><time datetime="'+esc(e.time)+'">'+esc(new Intl.DateTimeFormat('en-IE',{hour:'2-digit',minute:'2-digit',timeZone:deskRegion()[2]}).format(new Date(e.time)))+'</time></li>';}).join('');
 return rows?'<ul class="desk-activity">'+rows+'</ul>':'<p class="desk-empty">Nothing at the till yet. Try a practice checkout and it will appear here.</p>';
}
function nextDeskMove(d,m){
 if(!m.members)return ['Save your first card','Open the join preview','join-preview'];
 if(!m.visits)return ['Record a paid visit','Test a stamp','counter'];
 if(Object.values(d.members).some(m=>m.balance>=deskProgram().count&&!m.redeemed))return ['A reward is ready','Open customers','customers'];
 if(!m.repeats)return ['Try a return visit','Open the counter','counter'];
 return ['Check what changed','See the numbers','numbers'];
}
function deskTodaySnapshot(d,m){
 const [title,action,path]=nextDeskMove(d,m);
 const graph='<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 49h40M17 43V33m10 10V28m10 15V31m10 12V20"/><path d="m16 26 11-8 10 4 11-10m-7 0h7v7"/></svg>';
 const values=[['Cards saved',m.members],['Repeat guests',m.repeats],['Rewards used',m.rewards]];
 return '<article class="desk-panel desk-today-snapshot" aria-labelledby="desk-today-snapshot"><header><div><span class="desk-eyebrow">Practice numbers</span><h2 id="desk-today-snapshot">'+title+'</h2></div><div class="desk-snapshot-icon">'+graph+'</div></header><dl>'+values.map(([label,n])=>'<div><dt>'+label+'</dt><dd>'+deskNum(n)+'</dd></div>').join('')+'</dl><footer>'+(path==='join-preview'?'<a class="desk-btn" href="#join-preview">'+action+'</a>':deskLink(action,path,path==='numbers'))+(path==='numbers'?'':'<a class="desk-snapshot-details" href="'+deskHref('numbers')+'">See the numbers</a>')+'</footer></article>';
}
function deskHeading(kicker,title,sub,extra=''){return '<div class="desk-heading"><div><span class="desk-eyebrow">'+kicker+'</span><h1 tabindex="-1">'+title+'</h1><p>'+sub+'</p></div>'+extra+'</div>';}
function deskShopGlyph(p){
 const mark=p.t.id==='custom'?state.mark:p.t.id;
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(stampSymbols[mark]||stampSymbols.custom)+'</svg>';
}
function shopArcadeArt(p){
 const art=hpCounterBrand(p),kind=art.kind,brew=kind==='cafe',cuts=kind==='barber';
 const shell=brew
  ? '<path class="arc-cream" d="M75 64h99l-15 80c-3 15-14 20-30 20h-13c-14 0-22-9-24-20z"/><path class="arc-coral" d="M81 86h88l-9 49H90z"/><path class="arc-lime" d="M71 56q0-12 12-12h81q12 0 15 13l1 10H70z"/><path d="M99 35c-11-8 9-12 3-20m25 20c-11-8 10-12 4-20m25 20c-11-8 8-12 4-20"/><path d="M108 104h1m33 0h1m-28 11q12 11 22 0"/>'
  : cuts
  ? '<path class="arc-coral" d="M114 91 71 29q-9-15 7-14l60 59zm18-12 49-64q15-1 6 14l-42 61z"/><path class="arc-lime" d="M133 79c-9-1-18 6-24 13-21-9-46 6-46 31 0 20 18 37 39 34 21-4 30-20 27-37 12 0 21-8 22-18 2-11-8-22-18-23z"/><path class="arc-cream" d="M112 125a15 15 0 1 1-30 0 15 15 0 1 1 30 0"/><path class="arc-lime" d="M144 99c17-8 41 5 41 26 0 23-26 39-46 25-16-11-16-32-3-45z"/><path class="arc-cream" d="M169 125a13 13 0 1 1-26 0 13 13 0 1 1 26 0"/><circle class="arc-cream" cx="133" cy="96" r="6"/>'
  : hpCounterBrandShell(art);
 return '<svg class="counter-arcade-drawing" viewBox="0 0 248 224" data-brand-art="'+kind+'" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"><path class="arc-track" d="M33 193h179M43 198h145"/><path d="M19 93h27M30 80h24M197 85h29M201 100h35M17 141h20"/><g class="arc-character" transform="rotate(-10 124 102)">'+shell+'<path d="M82 112 57 113 48 94m125 15 24-5 9-19"/><path class="arc-cream" d="M37 87q2-9 11-7l7 10-5 11-11-2zm163-9 9-8 9 2 3 10-7 9-13-3z"/><path d="M112 153l-9 19-16 7m62-25 16 17 10 6"/><path class="arc-lime" d="M89 166l13 6 1 12H76l1-8zm77 1 12 6 7 11h-27l-5-7z"/><path class="arc-coral" d="M53 182q6 8 20 8h100q15 0 23-8l-5 11q-5 7-20 7H73q-15 0-20-10z"/><circle class="arc-cream" cx="86" cy="206" r="7"/><circle class="arc-cream" cx="164" cy="206" r="7"/></g><path class="arc-lime" d="m218 31 4 11 11 3-11 5-4 10-4-10-10-5 10-3zM27 29l3 7 8 3-8 3-3 7-3-7-8-3 8-3z"/></g></svg>';
}
function todayArcadeArt(p){
 const art=hpCounterBrand(p), drawing=shopArcadeArt(p);
 if(art.kind==='upload')return drawing;
 return '<div class="hp-brand-motion-tools"><button type="button" class="hp-brand-replay" data-brand-replay hidden aria-label="Replay '+esc(art.name)+' skate">▶ <span>Replay skate</span></button><button type="button" data-brand-download aria-label="Download '+esc(art.name)+' HD GIF">↓ <span>Download HD GIF</span></button><span class="hp-brand-download-status" role="status"></span></div><div class="hp-brand-art-frame" data-skate-icon="'+art.kind+'">'+drawing+'</div>';
}
async function downloadTodayBrandGif(button){
 if(button.getAttribute('aria-busy')==='true')return;
 const frame=root.querySelector('[data-skate-icon]'),svg=frame?.querySelector('svg');
 if(!svg)return;
 const status=button.parentElement.querySelector('.hp-brand-download-status');
 if(button.hpGifUrl){URL.revokeObjectURL(button.hpGifUrl);button.hpGifUrl=null;}
 status.replaceChildren();
 button.setAttribute('aria-busy','true');
 const caption=button.querySelector('span');caption.textContent='Making HD GIF…';
 status.textContent='Rendering 1,280 px artwork…';
 try{
  const gif=await hpSkateMakeGif(svg,()=>button.isConnected);
  if(!button.isConnected)return;
  const url=URL.createObjectURL(gif),a=document.createElement('a');button.hpGifUrl=url;
  a.href=url;a.download=frame.dataset.skateIcon+'-skate-hd.gif';a.textContent='Save GIF';
  status.replaceChildren(a);a.click();
  setTimeout(()=>URL.revokeObjectURL(url),120000);
 }catch{if(button.isConnected)status.textContent='Couldn’t render the GIF. Try again.';}
 finally{caption.textContent='Download HD GIF';button.removeAttribute('aria-busy');}
}
const hpBrandMotionPreference=matchMedia('(prefers-reduced-motion: reduce)'),hpBrandPrint=matchMedia('print');
let hpBrandRaf=0,hpBrandReset=null;
function resetTodayBrandMotion(){
 cancelAnimationFrame(hpBrandRaf);hpBrandReset?.();hpBrandReset=null;
}
hpBrandMotionPreference.addEventListener('change',()=>{resetTodayBrandMotion();const replay=root.querySelector('[data-brand-replay]');if(replay)replay.hidden=hpBrandMotionPreference.matches;});
addEventListener('beforeprint',resetTodayBrandMotion);hpBrandPrint.addEventListener('change',e=>{if(e.matches)resetTodayBrandMotion();});
function runTodayBrandMotion(){
 const frame=root.querySelector('[data-skate-icon]');
 if(!frame||hpBrandMotionPreference.matches||hpBrandPrint.matches)return;
 resetTodayBrandMotion();
 const svg=frame.querySelector('svg'),character=svg.querySelector('.arc-character'),streak=svg.querySelector('.hp-skate-streak');
 hpBrandReset=()=>{hpSkateDraw(character,streak,0);frame.removeAttribute('data-skating');};
 frame.dataset.skating='true';
 const started=performance.now();
 function tick(now){
  if(!frame.isConnected||hpBrandMotionPreference.matches||hpBrandPrint.matches){resetTodayBrandMotion();return;}
  const t=Math.max(0,(now-started)/hpSkateTime);
  if(t>=1){resetTodayBrandMotion();return;}
  hpSkateDraw(character,streak,t);hpBrandRaf=requestAnimationFrame(tick);
 }
 hpBrandRaf=requestAnimationFrame(tick);
}
function setupTodayBrandMotion(){
 const frame=root.querySelector('[data-skate-icon]'),replay=root.querySelector('[data-brand-replay]');
 if(!frame||!replay)return;
 hpSkatePrepare(frame.querySelector('svg'));
 if(hpBrandMotionPreference.matches)return;
 replay.hidden=false;
 if(typeof IntersectionObserver==='undefined'){runTodayBrandMotion();return;}
 const observe=new IntersectionObserver(entries=>{
  if(!frame.isConnected||entries.some(entry=>entry.isIntersecting)){
   observe.disconnect();if(frame.isConnected&&!frame.hasAttribute('data-skating'))runTodayBrandMotion();
  }
 },{threshold:.28});
 observe.observe(frame);
}
function qrSprayStage(){
 const dots=[];const random=i=>{const x=Math.sin(81.72+i*78.23)*43758.5453;return x-Math.floor(x);};
 for(let i=0;i<88;i++){
  const side=i%4, along=13+random(i*3)*214, across=4+random(i*3+1)*16;
  const x=side===0?along:side===1?238-across:side===2?along:across;
  const y=side===0?across:side===1?along:side===2?238-across:along;
  dots.push('<circle class="spray-dot '+(i%4?'':'spray-dot-alt')+'" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(.38+random(i*3+2)*2.1).toFixed(1)+'" style="--dot-delay:'+(Math.round(i/88*440))+'ms"/>');
 }
 return '<div class="qr-spray-stage" data-qr-spray>'+deskQr(true)+'<svg class="qr-paint" viewBox="0 0 240 240" aria-hidden="true"><defs><mask id="qr-paint-gutter"><rect width="240" height="240" fill="white"/><rect x="23" y="23" width="194" height="194" fill="black"/></mask></defs><g mask="url(#qr-paint-gutter)"><path class="spray-rails" pathLength="1" d="M17 56V27q0-12 11-12h43m107 0h35q12 0 12 12v37m0 113v38q0 11-13 11h-39m-111 0H27q-11 0-11-11v-48"/><g>'+dots.join('')+'</g><g class="spray-jet"><path d="M4 13 30 3m-21 17 26-9M4 23l24-4" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/><circle cx="29" cy="3" r="2"/><circle cx="38" cy="9" r="1.6"/></g></g></svg><svg class="spray-hand" viewBox="0 0 59 59" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" transform="rotate(-24 27 33)"><path class="spray-can-body" d="M12 19h23l4 24q1 7-5 7H13q-6 0-5-7z"/><path class="spray-can-top" d="M13 18v-5q0-4 4-4h14q4 0 4 4v5zm6-9V5h8v4"/><path class="spray-grip" d="M44 48 36 42h-8q-5 0-5-4v-3q0-3 4-3h7l-4-4q-3-3-1-6 2-2 5 1l10 8q6 4 6 11l5 8-7 5z"/><path d="M14 30h7m-8 6h7M24 7h3"/></g></svg></div>';
}
let sprayStartTimer;
function runQrSpray(){
 const el=root.querySelector('[data-qr-spray]'),img=el?.querySelector('img');
 if(!el||!img||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const play=()=>{if(!el.isConnected||!img.naturalWidth)return;clearTimeout(sprayStartTimer);el.classList.remove('is-spraying');sprayStartTimer=setTimeout(()=>{if(el.isConnected)el.classList.add('is-spraying');},32);};
 if(img.complete)play();else img.addEventListener('load',play,{once:true});
}
const deskRegions={ie:['Ireland','EUR','Europe/Dublin'],gb:['United Kingdom','GBP','Europe/London'],us:['United States','USD','America/New_York']};
const deskRegion=()=>{const key=getDesk().config?.region;return deskHas(deskRegions,key)?deskRegions[key]:deskRegions.ie;};
const deskDay=(time=new Date())=>{
 const parts=new Intl.DateTimeFormat('en-IE',{timeZone:deskRegion()[2],year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(time));
 const pick=type=>parts.find(x=>x.type===type)?.value;
 return pick('year')+'-'+pick('month')+'-'+pick('day');
};
function shopGreeting(){
 const hour=Number(new Intl.DateTimeFormat('en-IE',{timeZone:deskRegion()[2],hour:'numeric',hourCycle:'h23'}).format(new Date()));
 return hour<12?'Good morning.':hour<18?'Good afternoon.':'Good evening.';
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-hp-starter-dismiss]');
 if(!button)return;
 const meter=button.closest('.hp-starter-today');
 if(!meter)return;
 hpStarterDismiss(deskDay());
 const heading=meter.closest('.desk-content')?.querySelector('h1');
 meter.remove();
 if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
});
function deskTodayCard(d,p){
 const id=deskMember(d,d.id)?d.id:Object.keys(d.members)[0];
 const member=deskMember(d,id),person=demoPeople.find(person=>person.id===id);
 const balance=Math.max(0,Math.min(p.count,member?.balance||0));
 const face=studioFrame(p,{platform:'apple',editor:true,interactive:false,rewardEmbedded:true,
  illustrativeQr:true,memberCode:'HP-SAMPLE',memberName:person?.name||'Sample member',
  balance,redeemed:!!member?.redeemed});
 return '<a class="arcade-card-shelf" href="#dashboard/card" aria-label="Open Your card">'+face+'</a>';
}
function deskToday(d,p){
 const m=deskMetric(d);
 const day=deskDay();
 const countToday=d.events.filter(e=>e.type==='stamp'&&!e.void&&deskDay(e.time)===day).length;
 return hpStarterMeter(d,{link:true})+deskHeading('Today at '+esc(p.name),shopGreeting(),'Here’s what’s happening at your counter.',deskLink('Stamp a card','counter'))+
 (m.members===0?'<section class="desk-panel rehearsal-invite"><div><span class="desk-eyebrow">FIRST SHIFT</span><h2>Try it before your first customer.</h2><p>Save a card, confirm a paid visit and see the reward unlock with practice data.</p></div>'+deskLink('Start a rehearsal','rehearsal')+'</section>':'')+
 '<div class="arcade-workbench"><section class="arcade-ticket" aria-labelledby="counter-ticket-title"><div class="arcade-cover"><span>HuhPerks counter print</span>'+todayArcadeArt(p)+'<div class="arcade-checks" aria-hidden="true"></div></div><div class="arcade-ticket-scan"><span class="arcade-shop-name">'+esc(p.name)+'</span>'+qrSprayStage()+'<h2 id="counter-ticket-title">Join the rewards club.</h2><p>'+esc(p.reward)+' after '+p.count+' stamps.</p><div class="desk-actions"><a class="desk-btn" href="#join-preview">Try the join page</a>'+deskLink('Printable sign','poster',true)+'</div><div class="spray-caption"><small>Private practice QR</small><button type="button" class="spray-replay" data-spray-replay>Replay paint</button></div></div></section>'+
 '<div class="arcade-workbench-side"><a class="arcade-sales-note" href="#dashboard/numbers"><span>Paid visits today</span><strong>'+deskNum(countToday)+'</strong><span>See the numbers</span></a>'+deskTodayCard(d,p)+'</div></div>'+
 '<div class="desk-below-today">'+deskTodaySnapshot(d,m)+'<article class="desk-panel desk-board-log"><h2>Recent activity</h2>'+deskActivity(d,4)+'</article></div>';
}
const hpJoinWidgetOptions=[
 ['card','Your card','Get your stamp card'],
 ['button','Button','Get my stamp card'],
 ['outline','Outline','Get my stamp card'],
 ['banner','Banner','Get your stamp card'],
 ['corner','Corner','Get my stamp card']
];
const hpJoinWidgetHints={card:'Show a sample card and its reward before visitors join.',button:'A bright button for an existing section of your site.',outline:'A quieter button for a page with another main action.',banner:'A full-width strip with your shop name and reward.',corner:'A small floating button in the bottom-right corner.'};
const hpJoinWidgetFont='font:700 15px/1.35 system-ui,sans-serif;box-sizing:border-box;text-decoration:none;';
const hpJoinWidgetStyles={
 card:'display:block;width:min(100%,400px);background:#17263d;color:#fff;border:1px solid #293d59;border-radius:20px;overflow:hidden;text-align:left;box-shadow:0 12px 30px #17263d29;',
 button:'display:inline-flex;align-items:center;gap:12px;padding:13px 22px;min-height:46px;background:#b7ef20;color:#192840;border-radius:10px;',
 outline:'display:inline-flex;align-items:center;gap:12px;padding:12px 21px;min-height:46px;border:1.5px solid #192840;color:#192840;background:#fff;border-radius:10px;',
 banner:'display:flex;width:100%;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:11px;padding:14px 18px;background:#17263d;color:#fff;border-radius:10px;',
 corner:'position:fixed;right:16px;bottom:16px;z-index:10;display:inline-flex;align-items:center;gap:10px;max-width:calc(100% - 32px);min-height:46px;padding:11px 17px;background:#17263d;color:#fff;border:1px solid #31435b;border-radius:999px;box-shadow:0 6px 20px #17263d33;'
};
const hpJoinArrow='<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4"/></svg>';
function hpJoinWidgetCard(p){
 const total=Math.max(2,Math.min(12,Number(p.count)||6)),earned=Math.min(3,total-1);
 const displaySlots=Array.from({length:total},(_,i)=>{
  const filled=i<earned,last=i===total-1;
  return '<span class="join-widget-slot" style="position:relative;display:grid;place-items:center;width:min(100%,52px);aspect-ratio:1;border-radius:50%;border:1px '+(filled?'solid #b7ef20;background:#b7ef20;color:#17263d':'dashed #8092aa;color:#e6edf6')+';font:700 11px system-ui">'+(filled?'<span style="display:grid;width:49%;aspect-ratio:1">'+hpMerchantBranding(p,'stamp').replace('<svg ','<svg style="width:100%;height:100%" ')+'</span>':last?'&#10022;':i+1)+'</span>';
 }).join('');
 const cols=Math.ceil(total/2),stamp='stamps';
 const shop=esc(p.name);
 return '<span style="display:flex;justify-content:space-between;gap:12px;align-items:center;padding:16px 19px"><strong style="font-size:17px;overflow-wrap:anywhere">'+shop+'</strong><span style="font-size:12px;white-space:nowrap;color:#c5f747">'+earned+'/'+total+' '+stamp+'</span></span>'+
 '<span aria-hidden="true" style="display:grid;grid-template-columns:repeat('+cols+',minmax(0,1fr));justify-items:center;gap:11px;padding:14px 19px;background-color:#1d304b;background-image:linear-gradient(90deg,#ffffff10 1px,transparent 1px),linear-gradient(#ffffff10 1px,transparent 1px);background-size:15px 15px">'+displaySlots+'</span>'+
 '<span style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:14px 19px;color:#c5f747"><span style="color:#e4ebf6;font-size:13px">'+esc(p.reward)+'</span><span style="display:inline-flex;align-items:center;gap:7px">Get your card '+hpJoinArrow+'</span></span>';
}
function hpJoinWidgetCode(key,url,p){
 const opt=hpJoinWidgetOptions.find(row=>row[0]===key)||hpJoinWidgetOptions[0];
 p=studioAppearance(p);
 const text=opt[2];
 const content=key==='card'?hpJoinWidgetCard(p):key==='banner'?'<span style="min-width:0;overflow-wrap:anywhere"><strong>'+esc(p.name)+'</strong><small style="display:block;color:#d4deed;font-size:12px;font-weight:500">'+esc(p.reward)+' after '+esc(p.count)+' paid visits</small></span><span style="display:inline-flex;align-items:center;gap:8px;background:#b7ef20;color:#17263d;border-radius:7px;padding:8px 11px">'+text+hpJoinArrow+'</span>':text+hpJoinArrow;
 return '<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" style="'+hpJoinWidgetFont+hpJoinWidgetStyles[opt[0]]+'">'+content+'</a>';
}
function hpJoinWidgetPreview(key,p){
 return '<div class="join-widget-demo" data-join-widget-view="'+key+'">'+
 '<div class="join-widget-toolbar" aria-hidden="true"><b>'+esc(p.name)+'</b><span><i></i><i></i><i></i></span></div>'+
 '<div class="join-widget-canvas">'+(key==='card'?'':'<div class="join-widget-placeholder" aria-hidden="true"><b>Good to see you.</b><i></i><i></i><i></i></div>')+
 '<div class="join-widget-insert">'+hpJoinWidgetCode(key,hpPosterUrl('website'),p)+'</div></div></div>';
}
const hpJoinText=(value,limit)=>typeof value==='string'?value.trim().slice(0,limit):'';
function hpJoinInstagram(value){
 const v=hpJoinText(value,120);
 if(!v)return '';
 const m=/^(?:@|https:\/\/(?:www\.)?instagram\.com\/)?([a-z0-9._]{1,30})\/?$/i.exec(v);
 return m?m[1]:'';
}
function hpJoinPageSettings(d=getDesk()){
 const saved=d.config?.joinPage||{},shop=d.config?.shopSettings||{};
 return {
  headline:hpJoinText(saved.headline,60),welcome:hpJoinText(saved.welcome,200),
  welcomeStamp:saved.welcomeStamp===true,birthday:saved.birthday!==false,email:saved.email===true,
  hours:hpJoinText(typeof saved.hours==='string'?saved.hours:shop.hours,160),
  instagram:hpJoinInstagram(typeof saved.instagram==='string'?saved.instagram:shop.instagram),
  address:hpJoinText(typeof saved.address==='string'?saved.address:shop.address||deskProgram().location,160)
 };
}
function hpJoinSwitch(name,title,help,on){
 return '<label class="join-setting-switch"><span><strong>'+title+'</strong><small>'+help+'</small></span><input type="checkbox" name="'+name+'" aria-label="'+title+'" '+(on?'checked':'')+'></label>';
}
function deskJoinPage(d,p){
 const settings=hpJoinPageSettings(d);
 const url=hpPracticeUrl('join');
 return '<section class="join-manager join-manager-refined" aria-labelledby="join-manager-title"><header class="join-manager-hero"><div>'+
 '<a href="#dashboard/card" class="join-manager-back">‹ Your card</a><h1 id="join-manager-title" tabindex="-1">The page they join on</h1>'+
 '<p>What people see after scanning your poster or opening your join link.</p></div>'+
 '<div class="join-manager-seal" aria-hidden="true">'+hpMerchantBranding(p,'stamp')+'</div></header>'+
 '<div class="join-manager-grid"><div class="join-manager-tools">'+
 '<section class="join-manager-panel join-manager-link-panel" aria-labelledby="join-link-title"><h2 id="join-link-title">Your join link</h2><p>Open the same page as the QR on your practice poster.</p>'+
 '<div class="join-manager-link-row"><input class="join-manager-url" aria-label="Private join preview URL" value="'+esc(url)+'" readonly spellcheck="false">'+
 '<button type="button" class="join-manager-primary" data-join-copy="link">Copy link</button><a class="join-manager-secondary" href="#join-preview" target="_blank" rel="noopener">Open</a></div>'+
 '<small>Private practice link. Only people with access to this demo can open it.</small><p class="join-manager-feedback" role="status" data-join-feedback="link"></p></section>'+
 '<section class="join-manager-panel join-manager-widget-panel" aria-labelledby="join-widgets-title"><h2 id="join-widgets-title">Buttons for your website</h2><p>Pick a style and see exactly how the button looks on a sample site.</p>'+
 '<div class="join-widget-options" role="group" aria-label="Website button style">'+hpJoinWidgetOptions.map(([key,label],i)=>'<button type="button" data-join-widget="'+key+'" aria-pressed="'+(i===0)+'">'+label+'</button>').join('')+'</div>'+
 '<div data-join-widget-preview>'+hpJoinWidgetPreview('card',p)+'</div><p class="join-widget-hint" data-join-variant-hint>'+hpJoinWidgetHints.card+'</p>'+
 '<div class="join-widget-export"><div><strong>Use this design</strong><small>The HTML opens your private preview. It won’t enrol customers.</small></div><button type="button" class="join-manager-primary" data-join-copy="snippet">Copy HTML</button></div>'+
 '<details class="join-widget-source"><summary>View HTML</summary><label class="join-widget-code"><span class="join-sr-only">Website button HTML</span><textarea data-join-snippet readonly rows="4" spellcheck="false">'+esc(hpJoinWidgetCode('card',hpPosterUrl('website'),p))+'</textarea></label></details>'+
 '<p class="join-manager-feedback" role="status" data-join-feedback="snippet"></p></section>'+
 '<form class="join-manager-panel join-manager-settings" id="join-manager-settings" aria-labelledby="join-settings-title"><h2 id="join-settings-title">Join page settings</h2><p>Try changes on the phone first. The standalone practice page uses the last saved settings in this browser.</p>'+
 '<fieldset class="join-settings-group"><legend>Welcome</legend><label for="join-settings-headline">Headline</label><input id="join-settings-headline" name="headline" value="'+esc(settings.headline)+'" placeholder="Get your stamp card" maxlength="60">'+
 '<label for="join-settings-welcome">Welcome text</label><textarea id="join-settings-welcome" name="welcome" rows="3" placeholder="Collect a stamp every paid visit." maxlength="200" aria-describedby="join-welcome-count">'+esc(settings.welcome)+'</textarea><output id="join-welcome-count" for="join-settings-welcome">'+settings.welcome.length+'/200</output></fieldset>'+
 '<fieldset class="join-settings-group"><legend>When they join</legend>'+
 hpJoinSwitch('welcomeStamp','Welcome stamp','Give the first stamp once, when a new practice card is saved. It does not count as a paid visit.',settings.welcomeStamp)+
 hpJoinSwitch('birthday','Ask for their birthday','Optional month and day. The practice form does not save birthdays.',settings.birthday)+
 hpJoinSwitch('email','Ask for their email','Optional email for trying the form. Recovery emails are not sent in practice.',settings.email)+'</fieldset>'+
 '<fieldset class="join-settings-group join-settings-contact"><legend>Find your shop</legend><div class="join-settings-pair"><div>'+
 '<label for="join-settings-hours">Opening hours</label><input id="join-settings-hours" name="hours" value="'+esc(settings.hours)+'" placeholder="Mon–Fri, 9am–5pm" maxlength="160"></div><div>'+
 '<label for="join-settings-instagram">Instagram</label><input id="join-settings-instagram" name="instagram" value="'+esc(settings.instagram)+'" placeholder="@yourshop or Instagram link" maxlength="120" spellcheck="false" autocomplete="off"></div></div>'+
 '<label for="join-settings-address">Address</label><input id="join-settings-address" name="address" value="'+esc(settings.address)+'" placeholder="Street, town or city" maxlength="160"></fieldset>'+
 '<div class="join-manager-actions"><button type="submit" class="join-manager-primary">Save join page</button><button type="button" class="join-manager-secondary" data-join-reset>Discard edits</button><span class="join-manager-feedback" role="status" data-join-settings-status></span></div></form></div>'+
 '<section class="join-manager-phone-column" aria-labelledby="join-phone-title"><h2 id="join-phone-title" class="join-sr-only">Customer preview</h2>'+
 '<div class="join-manager-phone"><div class="join-manager-notch" aria-hidden="true"></div>'+
 '<div class="join-phone-screen" data-join-phone role="region" aria-label="Interactive customer preview" tabindex="0">'+hpCustomerJoinMarkup(p,{surface:'phone'})+'</div></div>'+
 '<div class="join-phone-footer"><span>Interactive practice preview</span><a class="join-phone-open" href="#join-preview" target="_blank" rel="noopener">Open full page</a></div></section></div></section>';
}
document.addEventListener('click',async e=>{
 const widget=e.target.closest('[data-join-widget]');
 if(widget){
  const area=widget.closest('.join-manager'),key=widget.dataset.joinWidget;
  area.querySelectorAll('[data-join-widget]').forEach(b=>b.setAttribute('aria-pressed',String(b===widget)));
  area.querySelector('[data-join-widget-preview]').innerHTML=hpJoinWidgetPreview(key,deskProgram());
  area.querySelector('[data-join-snippet]').value=hpJoinWidgetCode(key,hpPosterUrl('website'),deskProgram());
  area.querySelector('[data-join-variant-hint]').textContent=hpJoinWidgetHints[key];
  area.querySelector('[data-join-feedback="snippet"]').textContent='';
 }
 const copy=e.target.closest('[data-join-copy]');if(!copy)return;
 const kind=copy.dataset.joinCopy,area=copy.closest('.join-manager'),field=area.querySelector(kind==='link'?'.join-manager-url':'[data-join-snippet]');
 const status=area.querySelector('[data-join-feedback="'+kind+'"]');
 try{
  await navigator.clipboard.writeText(field.value);status.textContent=kind==='link'?'Private join link copied.':'Practice HTML copied.';
 }catch{
  if(kind==='snippet')field.closest('details').open=true;
  field.focus();field.select();status.textContent='Selected for copying. Use your device’s Copy command.';
 }
});
let joinPreviewSaved=false,joinPreviewFirstName='',joinPreviewBalance=0,joinPreviewBonus=false,hpJoinPhoneIdentity=null;
const hpJoinMonths=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat('en',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,1))));
function hpJoinOptions(count,labels){
 return Array.from({length:count},(_,i)=>'<option value="'+(i+1)+'">'+(labels?.[i]||i+1)+'</option>').join('');
}
function hpJoinWalletCard(p,{firstName,balance,platform='apple'}){
 const n=Math.max(0,Math.min(p.count,Number(balance)||0));
 return studioFrame(studioAppearance(p),{balance:n,platform,editor:true,interactive:false,memberName:firstName,memberCode:'HP-SAMPLE',illustrativeQr:true,rewardEmbedded:true});
}
function hpJoinSuccessMarkup(p,{surface,firstName,balance,bonus}){
 const phone=surface==='phone',heading=phone?'h3':'h1',id=phone?'phone-join-heading':'join-heading';
 const n=Math.max(0,Math.min(p.count,Number(balance)||0)),remaining=Math.max(0,p.count-n);
 const rewardInfo=remaining===0?'Reward ready in this preview':remaining+' '+(remaining===1?'stamp':'stamps')+' to go';
 const choice=(key,name)=>'<button type="button" class="hp-join-wallet-button" data-join-wallet="'+key+'" aria-label="Preview in '+name+' Wallet" aria-pressed="'+(key==='apple')+'"><i class="hp-join-wallet-symbol" aria-hidden="true"></i><strong>'+name+' Wallet</strong></button>';
 return '<section class="hp-join-success'+(phone?' hp-join-success-phone':'')+'" aria-labelledby="'+id+'"><div class="hp-join-success-inner join-preview-shell join-saved">'+
 '<header class="hp-join-success-head"><div class="hp-join-success-eyebrow"><span class="hp-join-success-tag">Practice card</span><span class="hp-join-success-merchant">'+esc(p.name)+'</span></div>'+
 '<'+heading+' id="'+id+'">You’re in, '+esc(firstName)+'!</'+heading+'><p>Here’s your stamp card preview.</p></header>'+
 '<div class="hp-join-card-stage" role="region" aria-label="Wallet card preview"><div class="studio-workspace hp-join-card-face" data-join-wallet-card>'+hpJoinWalletCard(p,{firstName,balance})+'</div></div>'+
 '<div class="hp-join-platform-tile"><div class="hp-join-tile-kicker">Wallet preview</div><div class="hp-join-wallet-actions" role="group" aria-label="Choose a Wallet preview">'+choice('apple','Apple')+choice('android','Google')+'</div>'+
 '<p class="hp-join-wallet-feedback sr-only" aria-live="polite">Showing Apple Wallet preview</p></div>'+
 '<div class="hp-join-reward-tile"><div class="hp-join-tile-kicker">Your reward</div><strong>'+esc(p.reward)+'</strong><span>'+esc(rewardInfo)+'</span></div>'+
 '<div class="hp-join-success-bottom"><p class="hp-join-success-status" role="status" tabindex="-1"><span class="sr-only">Sample card ready for '+esc(firstName)+'. </span>No real account, Wallet pass or stamp was created.'+(bonus?'<span class="sr-only"> One welcome stamp is shown on your sample. No paid visit was recorded.</span>':'')+'</p>'+
 '<div class="hp-join-success-links"><button type="button" data-join-restart="'+surface+'">Try again</button>'+(phone?'':'<a href="#dashboard/card">Back to Your card</a>')+'</div></div></div></section>';
}
function hpCustomerJoinMarkup(p,{surface='page',saved=false,firstName='',settings=hpJoinPageSettings(),balance=0,bonus=false}={}){
 if(saved)return hpJoinSuccessMarkup(p,{surface,firstName,balance,bonus});
 const phone=surface==='phone',prefix=phone?'phone-':'',{address,hours,instagram}=settings;
 const visit=hours||address||instagram?'<aside class="join-visit" aria-labelledby="'+prefix+'join-visit-title"><h3 id="'+prefix+'join-visit-title">Visit us</h3><dl>'+
  (hours?'<div><dt>Opening hours</dt><dd>'+esc(hours)+'</dd></div>':'')+
  (address?'<div><dt>Address</dt><dd><a href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(address)+'" target="_blank" rel="noopener noreferrer">'+esc(address)+'</a></dd></div>':'')+
  (instagram?'<div><dt>Instagram</dt><dd><a href="https://www.instagram.com/'+encodeURIComponent(instagram)+'/" target="_blank" rel="noopener noreferrer">@'+esc(instagram)+'</a></dd></div>':'')+
  '</dl></aside>':'';
 const form='<form id="'+prefix+'join-preview-form" data-join-form="'+surface+'">'+
  '<div class="join-field"><label for="'+prefix+'join-first-name">First name</label><input id="'+prefix+'join-first-name" name="firstName" required maxlength="40" autocomplete="off" placeholder="Sample first name"></div>'+
  (settings.birthday?'<fieldset class="join-field join-birthday"><legend>Birthday <small>Optional</small></legend><div>'+
  '<select name="month" aria-label="Birthday month"><option value="">Month</option>'+hpJoinOptions(12,hpJoinMonths)+'</select>'+
  '<select name="day" aria-label="Birthday day"><option value="">Day</option>'+hpJoinOptions(31)+'</select></div></fieldset>':'')+
  (settings.email?'<div class="join-field"><label for="'+prefix+'join-email">Email <small>Optional</small></label><input id="'+prefix+'join-email" name="customerEmail" type="email" placeholder="you@example.test" autocomplete="off" maxlength="254"></div>':'')+
  '<label class="join-consent"><input type="checkbox" name="consent" required><span>This is a practice card, not a real sign-up.</span></label>'+
  '<button class="join-primary" type="submit" id="'+prefix+'join-preview-save">Get my card</button>'+
  '<p class="join-wallet-note">No extra app needed. Wallet saving is simulated here.</p>'+
  '<details class="join-privacy"><summary>Preview privacy</summary><p>Use a sample name. We don’t send or save the details you enter.</p></details></form>';
 const h=phone?'h3':'h1';
 return '<section class="join-preview-page hp-customer-join'+(phone?' hp-join-embedded':'')+'" aria-labelledby="'+prefix+'join-heading"><div class="join-preview-stack">'+
 '<header class="join-hero"><div class="join-merchant-mark">'+hpMerchantBranding(p)+'</div><p class="join-merchant">'+esc(p.name)+'</p>'+
 '<'+h+' id="'+prefix+'join-heading" class="join-screen-title">'+esc(settings.headline||'Get your stamp card')+'</'+h+'>'+
 '<p>'+esc(settings.welcome||('Collect a stamp every paid visit. '+p.reward+' after '+p.count+(p.count===1?' stamp.':' stamps.')))+'</p>'+
 (settings.welcomeStamp?'<span class="join-welcome-badge">✦ 1 welcome stamp on your first card</span>':'')+'</header>'+
 '<article class="join-preview-shell">'+form+
 visit+'<footer><span><b>HuhPerks</b> stamp card</span><span>Private practice preview</span></footer></article>'+
 (phone?'':'<a class="join-back" href="#dashboard/card">Back to Your card</a>')+'</div></section>';
}
function renderJoinPreview(){
 hpPosterRecordJoin(false);
 root.innerHTML=hpCustomerJoinMarkup(deskProgram(),{saved:joinPreviewSaved,firstName:joinPreviewFirstName,balance:joinPreviewBalance,bonus:joinPreviewBonus});
}
function hpRenderPhoneJoin(screen,firstName=''){
 const managerForm=screen.closest('.join-manager')?.querySelector('#join-manager-settings');
 const settings=managerForm?hpReadJoinManagerForm(managerForm):hpJoinPageSettings(),bonus=!!firstName&&settings.welcomeStamp;
 hpJoinPhoneIdentity=firstName?{firstName,balance:bonus?1:0}:null;
 screen.innerHTML=hpCustomerJoinMarkup(deskProgram(),{surface:'phone',saved:!!firstName,firstName,settings,balance:bonus?1:0,bonus});
 screen.scrollTop=0;
 screen.querySelector(firstName?'[role=status]':'input[name=firstName]')?.focus({preventScroll:true});
}
function hpReadJoinManagerForm(form){
 const values=new FormData(form);
 return {headline:hpJoinText(values.get('headline'),60),welcome:hpJoinText(values.get('welcome'),200),welcomeStamp:values.has('welcomeStamp'),birthday:values.has('birthday'),email:values.has('email'),hours:hpJoinText(values.get('hours'),160),instagram:hpJoinInstagram(values.get('instagram')),address:hpJoinText(values.get('address'),160)};
}
document.addEventListener('input',e=>{
 const form=e.target.form;if(form?.id!=='join-manager-settings')return;
 const phone=form.closest('.join-manager').querySelector('[data-join-phone]');
 if(e.target.name==='instagram')e.target.setCustomValidity('');
 const settings=hpReadJoinManagerForm(form);
 hpJoinPhoneIdentity=null;
 phone.innerHTML=hpCustomerJoinMarkup(deskProgram(),{surface:'phone',settings});
 form.querySelector('#join-welcome-count').textContent=form.elements.namedItem('welcome').value.length+'/200';
 form.querySelector('[data-join-settings-status]').textContent='Not saved yet.';
});
document.addEventListener('change',e=>{
 const field=e.target,form=field.form;
 if(!form?.matches('[data-join-form]')||!['month','day'].includes(field.name))return;
 const month=form.elements.namedItem('month'),day=form.elements.namedItem('day'),previous=day.value;
 const count=month.value?new Date(Date.UTC(2024,Number(month.value),0)).getUTCDate():31;
 if(field===month){day.innerHTML='<option value="">Day</option>'+hpJoinOptions(count);day.value=Number(previous)<=count?previous:'';}
 month.setCustomValidity('');day.setCustomValidity('');
});
document.addEventListener('input',e=>{if(e.target.name==='firstName'&&e.target.form?.matches('[data-join-form]'))e.target.setCustomValidity('');});
document.addEventListener('submit',e=>{
 const form=e.target;
 if(form.id==='join-manager-settings'){
  e.preventDefault();const d=getDesk(),next=hpReadJoinManagerForm(form),instagram=form.elements.namedItem('instagram');
  if(instagram.value.trim()&&!next.instagram){instagram.setCustomValidity('Enter an Instagram handle or a profile link on instagram.com.');instagram.reportValidity();return;}
  d.config=d.config||{};d.config.joinPage=next;putDesk();
  instagram.value=next.instagram;
  form.querySelector('[data-join-settings-status]').textContent='Saved to this browser.';
  return;
 }
 if(!form.matches('[data-join-form]'))return;e.preventDefault();
 const name=form.elements.namedItem('firstName'),month=form.elements.namedItem('month'),day=form.elements.namedItem('day');
 if(!name.value.trim()){name.setCustomValidity('Enter a sample first name.');name.reportValidity();return;}
 if(month&&day&&Boolean(month.value)!==Boolean(day.value)){
  const field=month.value?day:month;field.setCustomValidity('Choose both a month and a day, or leave both blank.');field.reportValidity();return;
 }
 if(form.dataset.joinForm==='phone'){hpRenderPhoneJoin(form.closest('[data-join-phone]'),name.value.trim());return;}
 const d=getDesk(),settings=hpJoinPageSettings(d);
 hpPosterRecordJoin(true);
 // A welcome bonus belongs to the new-card event, never to the paid-visit ledger.
 joinPreviewBonus=!deskMember(d,hpPracticeMember.id)&&settings.welcomeStamp;
 joinPreviewBalance=hpEnsureRam(d,true,{welcomeStamp:settings.welcomeStamp}).balance;
 joinPreviewFirstName=name.value.trim();joinPreviewSaved=true;renderJoinPreview();
 root.querySelector('.join-saved [role=status]')?.focus();window.scrollTo(0,0);
});
document.addEventListener('click',e=>{
 const wallet=e.target.closest('[data-join-wallet]');
 if(wallet){
  const success=wallet.closest('.hp-join-success'),phone=success?.closest('[data-join-phone]'),platform=wallet.dataset.joinWallet;
  if(!success||!['apple','android'].includes(platform))return;
  const preview=phone?hpJoinPhoneIdentity:{firstName:joinPreviewFirstName,balance:joinPreviewBalance};
  if(!preview?.firstName)return;
  success.querySelector('[data-join-wallet-card]').innerHTML=hpJoinWalletCard(deskProgram(),{...preview,platform});
  success.querySelectorAll('[data-join-wallet]').forEach(button=>button.setAttribute('aria-pressed',String(button===wallet)));
  success.querySelector('.hp-join-wallet-feedback').textContent='Showing '+(platform==='apple'?'Apple':'Google')+' Wallet preview';
  return;
 }
 const reset=e.target.closest('[data-join-reset]');
 if(reset){
  const form=reset.form,settings=hpJoinPageSettings();
  Object.entries(settings).forEach(([key,value])=>{const el=form.elements.namedItem(key);if(!el)return;if(typeof value==='boolean')el.checked=value;else el.value=value;el.setCustomValidity('');});
  form.querySelector('#join-welcome-count').textContent=settings.welcome.length+'/200';
  hpJoinPhoneIdentity=null;
  form.closest('.join-manager').querySelector('[data-join-phone]').innerHTML=hpCustomerJoinMarkup(deskProgram(),{surface:'phone',settings});
  form.querySelector('[data-join-settings-status]').textContent='Restored your saved settings.';
  return;
 }
 const restart=e.target.closest('[data-join-restart]');if(!restart)return;
 if(restart.dataset.joinRestart==='phone'){hpRenderPhoneJoin(restart.closest('[data-join-phone]'));return;}
 joinPreviewFirstName='';joinPreviewSaved=false;joinPreviewBalance=0;joinPreviewBonus=false;renderJoinPreview();root.querySelector('#join-first-name')?.focus();
});
function deskCounter(d,p){
 const pick=demoPeople.find(x=>x.id===d.id)||demoPeople[0],member=deskMember(d,pick.id),open=d.open;
 const tx=open?.id===pick.id?open:null,blocked=open?.status==='ready'&&open.id!==pick.id,full=member&&member.balance>=p.count;
 const latest=member&&d.events.find(e=>e.id===pick.id&&e.type==='stamp'&&!e.void&&e.cycle===member.cycle);
 return deskHeading('Staff station','Counter','Find the customer. Confirm only after they pay.',deskLink('Try a rehearsal','rehearsal',true))+
 '<div class="desk-columns desk-counter-cols"><article class="desk-panel counter-controls"><h2>Find their card</h2><div class="desk-picks">'+demoPeople.map(x=>'<button type="button" class="desk-person-pick" data-desk-person="'+x.id+'" aria-pressed="'+(x.id===d.id)+'">'+deskAvatar(x)+'<span>'+x.name+'</span></button>').join('')+'</div>'+
 '<div class="desk-counter-flow">'+(!member?'<h3>Try the customer join</h3><p>Simulate saving a card for '+pick.name+'. This creates a demo member, not a stamp.</p>'+deskButton('Save sample customer card','join'):'<h3>'+member.balance+' / '+p.count+' stamps</h3><p>'+esc(p.rule)+'</p>'+
 (member.redeemed?'<p class="desk-pill">Reward redeemed</p>'+deskButton('Start next reward cycle','cycle', {alt:true}):full?'<p class="desk-pill">Reward ready</p>'+deskButton('Redeem reward','redeem'):tx?.status==='ready'?'<p>Checkout #'+tx.serial+' is open. Confirm only after the qualifying visit is paid.</p>'+deskButton('Confirm paid visit','stamp'):tx?.status==='stamped'?'<p>Checkout #'+tx.serial+' is recorded.</p>'+deskButton('Recorded', 'stamp',{off:true})+deskButton('Open next checkout','checkout',{alt:true}):'<p>No checkout open for this member.</p>'+(blocked?'<div class="desk-actions"><button type="button" class="desk-btn desk-btn-alt" data-desk-open-person="'+open.id+'">Return to open checkout</button>'+deskButton('Cancel open checkout','cancel',{alt:true})+'</div>':deskButton('Open checkout','checkout')))+
 (latest&&!member.redeemed?'<div class="desk-quiet-action">'+deskButton('Undo last stamp','undo',{alt:true})+'</div>':''))+'</div></article>'+
 '<article class="desk-panel desk-preview-panel counter-customer"><h2>Customer card</h2>'+deskArt(p,member?.balance||0)+(full&&!member.redeemed?celebrationMoment(p,celebrationSaved(),celebrationJustUnlocked,pick.name.split(' ')[0],member.visits):'')+'<p>This is the same card after each stamp. No real Wallet pass or camera is used.</p></article></div><article class="desk-panel"><span class="desk-eyebrow">RECENT</span><h2>Till activity</h2>'+deskActivity(d)+'</article>';
}
const deskSampleNames=['Aisling','Alex','Amara','Aoife','Ari','Casey','Ciara','Dara','Eabha','Finley','Ishaan','Jamie','Leo','Luca','Maya','Niamh','Orla','Rory','Sam','Zara'];
function deskDirectory(d,p){
 if(deskCustomerSamples)return Array.from({length:1000},(_,i)=>{
  const first=deskSampleNames[i%deskSampleNames.length],last=String.fromCharCode(65+Math.floor(i/deskSampleNames.length)%26),id='HP-'+String(i+1).padStart(4,'0'),visits=(i*17+2)%14;
  return {id,name:first+' '+last+'.',mark:first[0]+last,tone:['violet','coral','green'][i%3],visits,balance:visits?p.count-(i%p.count):0,redeemed:false,today:i%13===0,last:Date.now()-(i%90)*86400000-i,fixture:true};
 });
 return demoPeople.filter(x=>d.members[x.id]).map(x=>{
  const m=d.members[x.id],last=d.events.find(e=>e.id===x.id&&e.type==='stamp'&&!e.void);
  return {...x,...m,code:profileCards[x.id],today:!!last&&deskDay(last.time)===deskDay(),last:last?Date.parse(last.time):0};
 });
}
const rdy=(x,p)=>x.balance>=p.count&&!x.redeemed;
function deskRows(d,p){
 const q=deskSearch.toLowerCase().trim();
 const list=deskDirectory(d,p).filter(x=>!q||(x.name+' '+(x.code||x.id)).toLowerCase().includes(q)).filter(x=>deskFilter==='all'||(deskFilter==='today'&&x.today)||(deskFilter==='repeat'&&x.visits>=2)||(deskFilter==='ready'&&rdy(x,p)));
 list.sort((a,b)=>deskCustomerSort==='name'?a.name.localeCompare(b.name):deskCustomerSort==='stamps'?b.balance-a.balance||b.last-a.last:b.last-a.last);
 const pages=Math.max(1,Math.ceil(list.length/deskPageSize));deskCustomerPage=Math.min(pages,Math.max(1,deskCustomerPage));
 const start=(deskCustomerPage-1)*deskPageSize, rows=list.slice(start,start+deskPageSize);
 if(!rows.length)return '<p class="desk-empty" role="status">No customers match. Try a different filter or search.</p>';
 return '<ul class="customer-rows">'+rows.map(x=>'<li class="desk-member-row">'+deskAvatar(x)+'<div>'+(x.fixture?'<strong>'+esc(x.name)+'</strong>':'<a class="profile-row-link" href="'+profileHref(x.id)+'"><strong>'+esc(x.name)+'</strong></a>')+'<small>'+esc(x.code||x.id)+' · '+x.visits+' paid '+(x.visits===1?'visit':'visits')+'</small></div><span class="customer-stamps"><b>'+x.balance+'/'+p.count+'</b> stamps</span>'+(x.fixture?'<small class="customer-fixture">Sample only</small>':'<button type="button" class="desk-btn desk-btn-alt" data-desk-open-person="'+x.id+'">Open at counter</button>')+'</li>').join('')+'</ul><div class="customer-pagination"><p role="status">'+(start+1)+'–'+(start+rows.length)+' of '+deskNum(list.length)+'</p><div><button type="button" class="desk-btn desk-btn-alt" data-customer-page="-1" '+(deskCustomerPage===1?'disabled':'')+'>Previous</button><button type="button" class="desk-btn desk-btn-alt" data-customer-page="1" '+(deskCustomerPage===pages?'disabled':'')+'>Next</button></div></div>';
}
function deskCustomers(d,p){
 const data=deskDirectory(d,p);
 return deskHeading('Customer list','Customers','Search names or card codes. Use the filters to find whoever needs attention.', '<button type="button" class="desk-btn desk-btn-alt" data-customer-fixtures aria-pressed="'+deskCustomerSamples+'">'+(deskCustomerSamples?'Back to practice customers':'Try 1,000 sample customers')+'</button>')+
 '<div class="customer-index"><article><strong>'+deskNum(data.length)+'</strong><span>'+(deskCustomerSamples?'Fictional customers':'Saved cards')+'</span></article><article><strong>'+deskNum(data.filter(x=>x.today).length)+'</strong><span>Here today</span></article><article><strong>'+deskNum(data.filter(x=>rdy(x,p)).length)+'</strong><span>Reward ready</span></article></div>'+
 (!deskCustomerSamples&&!d.members.maya?'<div class="desk-panel profile-example"><p>Try the customer view with a fictional card.</p><button class="desk-btn desk-btn-alt" type="button" data-profile-example>Open Maya’s example</button></div>':'')+
 '<article class="desk-panel customer-list">'+(deskCustomerSamples?'<p class="desk-quiet">Generated test data. These cards cannot be changed at the till and don’t affect reports.</p>':'')+'<div class="desk-toolbar customer-toolbar"><div class="desk-filter" aria-label="Filter customers">'+[['all','Everyone'],['today','Here today'],['repeat','Repeat guests'],['ready','Reward ready']].map(([k,n])=>'<button type="button" data-desk-filter="'+k+'" aria-pressed="'+(deskFilter===k)+'">'+n+'</button>').join('')+'</div><label>Name or card code<input type="search" id="desk-search" maxlength="60" value="'+esc(deskSearch)+'" placeholder="e.g. Maya or HP-0001"></label><label>Sort by<select id="desk-customer-sort">'+[['recent','Recent visit'],['name','Name'],['stamps','Most stamps']].map(([v,n])=>'<option value="'+v+'" '+(v===deskCustomerSort?'selected':'')+'>'+n+'</option>').join('')+'</select></label></div><div id="desk-members">'+deskRows(d,p)+'</div></article>';
}
function deskMessages(d,p){
 if(typeof huhMerchantMessages==='function')return huhMerchantMessages(d,p);
 const draft=d.drafts[0]||{},text=draft.text||'',audience=draft.audience||'all';
 return deskHeading('Drafts only','Messages','Write a note and preview it on a lock screen. Nothing is sent.')+
 '<div class="desk-columns"><form id="desk-message-form" class="desk-panel"><h2>Write a message</h2><div class="desk-filter">'+[['winback','Invite them back'],['reward','Reward ready'],['news','Shop news']].map(([k,n])=>'<button type="button" data-desk-message="'+k+'">'+n+'</button>').join('')+'</div><label>Preview audience<select name="audience">'+[['all','All demo members'],['repeat','Repeat guests'],['ready','Members with a reward ready']].map(([k,n])=>'<option value="'+k+'" '+(audience===k?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label>Message<textarea name="text" maxlength="180" required placeholder="Write an optional update…">'+esc(text)+'</textarea></label><button class="desk-btn" type="submit">Save draft</button><p class="desk-quiet">Saving is local. No push, email, scheduling or outreach.</p></form><article class="desk-panel desk-lock-pad"><div class="desk-lock"><span>DEMO LOCK SCREEN</span><strong>10:24</strong><section><b>'+esc(p.name)+'</b><p id="desk-lock-text">'+esc(text||'Your draft will appear here.')+'</p></section></div></article></div>';
}
let studioSampleBalance=null,studioLastPattern='legacy';
const studioLooks=[['arcade','Arcade'],['clean','Paper'],['mono','After Hours']];
const studioMarks=[['custom','Match business type'],['cafe','Coffee cup'],['barber','Scissors'],['pet','Paw'],['heart','Heart'],['beauty','Sparkle'],['fitness','Dumbbell'],['bakery','Croissant'],['florist','Flower'],['bolt','Lightning'],['retail','Shopping bag'],['gift','Gift'],['restaurant','Cloche'],['auto','Car'],['tea','Tea & boba'],['pizza','Pizza'],['icecream','Ice cream'],['book','Open book'],['camera','Camera'],['bike','Bicycle'],['music','Music note'],['massage','Lotus']];
const studioGlyph=(path)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
let studioLogoDraft=null, studioLogoRead=0, studioPhotoDraft=null, studioPhotoRead=0;
// 21st.dev's tilt/spotlight interaction is a motion reference only.
function studioStampShowcase(p){
 const kind=p.design.badge, index=Math.max(0,studioMarks.findIndex(([k])=>k===p.mark));
 const [code,iconName]=studioMarks[index], actual=code==='custom'?p.t.id:code;
 const glyph=studioGlyph(stampSymbols[actual]||stampSymbols.custom);
 const title=kind==='seal'?'Name initials':kind==='logo'?'Shop logo':iconName;
 const img=kind==='logo'&&p.branding?'<img src="'+esc(p.branding)+'" alt="">':'';
 const face=kind==='seal'?'<span>'+esc(cardInitials(p.name))+'</span>':kind==='logo'?(img||'<span>'+esc(cardInitials(p.name))+'</span>'):glyph;
 const legacy=p.design.mode==='legacy';
 const ink=p.design.fill||(legacy&&p.look==='mono'?'#f2f6ff':p.color);
 return {html:face,face:kind==='logo'?(img?'logo':'initials'):kind==='seal'?'initials':'symbol',symbol:actual,title:code==='custom'&&kind==='symbol'?((studioMarks.find(([k])=>k===actual)||[])[1]||'Business symbol'):title,ink,index,
  mode:kind==='seal'?'Pressed name seal':kind==='logo'?(img?'Your uploaded mark':'Initials until you add a logo'):'Embossed symbol',
  more:kind!=='symbol'?'':String(index+1).padStart(2,'0')+' / '+String(studioMarks.length).padStart(2,'0')};
}
function studioUpdateStampStage(f,p){
 const stage=f.querySelector('#studio-stamp-stage');
 if(!stage)return;
 const x=studioStampShowcase(p);
 const key=JSON.stringify([x.html,x.title,x.ink,x.mode,x.more]);
 stage.dataset.stampFace=x.face;stage.dataset.stampSymbol=x.symbol;
 if(stage.dataset.previewKey!==key){
  stage.dataset.previewKey=key;stage.style.setProperty('--press-colour',x.ink);
  const relief=stage.querySelector('.studio-press-relief');relief.innerHTML=x.html;
  stage.querySelector('#studio-press-label').textContent=x.title;
  stage.querySelector('#studio-press-mode').textContent=x.mode;
  stage.querySelector('#studio-press-index').textContent=x.more;
  if((f.dataset.studioView==='stamp'||(f.id==='programme-form'&&!stage.closest('fieldset').hidden))&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&relief.animate){
   for(const a of relief.getAnimations())a.cancel();
   relief.animate([{opacity:.55,transform:'rotateY(-27deg) scale(.93)'},{opacity:1,transform:'rotateY(0deg) scale(1)'}],{duration:280,easing:'cubic-bezier(.15,.75,.22,1)'});
  }
 }
 f.querySelector('.studio-symbol-controls').hidden=p.design.badge!=='symbol';
 f.querySelector('#studio-press-logo-cta').hidden=p.design.badge!=='logo'||!!p.branding;
 for(const b of f.querySelectorAll('[data-studio-symbol]'))b.tabIndex=b.dataset.studioSymbol===p.mark?0:-1;
}
function studioSelectStamp(f,key,focus=false,shiftRail=true){
 if(!studioMarks.some(([k])=>k===key))return;
 f.elements.mark.value=key;if(f.id==='programme-form')programmePaint(f);else updateStudioPreview();
 const rail=f.querySelector('#studio-symbol-grid'),button=rail?.querySelector('[data-studio-symbol="'+key+'"]');
 if(!rail||!button||rail.hidden)return;
 if(focus)button.focus({preventScroll:true});
 if(shiftRail){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r=rail.getBoundingClientRect(),b=button.getBoundingClientRect(),shift=b.left-r.left-(r.width-b.width)/2;
  rail.scrollTo({left:rail.scrollLeft+shift,behavior:reduced?'instant':'smooth'});
 }
}
function studioStepStamp(f,step,focus=false){
 const index=Math.max(0,studioMarks.findIndex(([k])=>k===f.elements.mark.value));
 const next=(index+step+studioMarks.length)%studioMarks.length;
 studioSelectStamp(f,studioMarks[next][0],focus);
}
function studioMotionAllowed(){return matchMedia('(hover: hover) and (pointer: fine)').matches&&!matchMedia('(prefers-reduced-motion: reduce)').matches;}
document.addEventListener('pointermove',e=>{
 const stage=e.target.closest?.('#studio-stamp-stage');
 if(!stage||e.pointerType!=='mouse'||!studioMotionAllowed())return;
 const r=stage.getBoundingClientRect(),x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
 stage.style.setProperty('--seal-ry',((x-.5)*16).toFixed(2)+'deg');
 stage.style.setProperty('--seal-rx',((.5-y)*12).toFixed(2)+'deg');
 stage.style.setProperty('--seal-x',(x*100).toFixed(1)+'%');
 stage.style.setProperty('--seal-y',(y*100).toFixed(1)+'%');
});
document.addEventListener('pointerout',e=>{
 const stage=e.target.closest?.('#studio-stamp-stage');
 if(!stage||(e.relatedTarget instanceof Node&&stage.contains(e.relatedTarget)))return;
 for(const k of ['--seal-ry','--seal-rx','--seal-x','--seal-y'])stage.style.removeProperty(k);
});
document.addEventListener('keydown',e=>{
 const b=e.target.closest?.('#studio-symbol-grid [data-studio-symbol]');
 if(!b||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 const f=b.closest('#desk-card-form,#programme-form');if(!f)return;
 e.preventDefault();
 if(e.key==='Home'||e.key==='End')studioSelectStamp(f,studioMarks[e.key==='Home'?0:studioMarks.length-1][0],true);
 else studioStepStamp(f,e.key==='ArrowRight'?1:-1,true);
});
function studioReadDesignFields(f,fd,upload=''){
 const get=k=>fd.get(k);
 return cardDesignClean({mode:get('designMode'),base:get('designBase'),line:f.elements.designLine.value,fill:get('designFillOn')?get('designFill'):'',
  same:!!get('designLink'),opacity:get('designStrength'),shade:get('designShade'),crop:get('designCrop'),
  photo:get('designPhoto'),badge:get('designBadge'),watermark:!!get('designWatermark'),upload,own:get('designSource')==='upload'});
}
function studioDesignDraft(f,fd){return studioReadDesignFields(f,fd,studioPhotoDraft??cardDesignClean(state.cardDesign).upload);}
function studioDesignFields(p,part){
 const d=p.design;
 const input=(key,label,value)=>'<label>'+label+'<input type="color" name="'+key+'" value="'+value+'"></label>';
 const check=(key,label,on)=>'<label class="studio-check"><input type="checkbox" name="'+key+'" '+(on?'checked':'')+'>'+label+'</label>';
 const slider=(key,label,value,min,max)=>'<label>'+label+'<input type="range" name="'+key+'" min="'+min+'" max="'+max+'" '+(key==='designCrop'?'step="50"':'')+' value="'+value+'"></label>';
 const cards=cardPatterns.map(([key,title])=>{
  const thumb=key==='photo'?'<img src="assets/jade-crt.webp" alt="" loading="lazy">':'<svg aria-hidden="true" viewBox="0 0 480 185"><rect width="480" height="185" fill="#121224"/><g stroke="#a49cff" color="#a49cff" fill="none" stroke-width="2">'+cardPatternPaths(key==='legacy'?'contour':key)+'</g></svg>';
  return '<button type="button" class="studio-pattern" data-design-mode="'+key+'" aria-pressed="'+(d.mode===key)+'">'+thumb+'<span>'+title+'</span></button>';
 }).join('');
 const combos='<div class="studio-combos" role="group" aria-label="Colour palettes">'+cardPalettes.map(([id,n,b,l,f])=>'<button type="button" class="desk-btn desk-btn-alt" data-design-palette="'+id+'"><span aria-hidden="true"><i style="background:'+b+'"></i><i style="background:'+l+'"></i><i style="background:'+f+'"></i></span>'+n.replace('&','&amp;')+'</button>').join('')+'</div>';
 const photos=cardPhotos.map((n,i)=>{const v=String(i+1).padStart(2,'0');return '<option value="'+v+'" '+(d.photo===v?'selected':'')+'>'+v+' · '+esc(n)+'</option>';}).join('');
 if(part==='colours')return '<p>Choose the colours for your card.</p><div data-design-part="legacy-colour" class="studio-option-info"><span>The original artwork keeps its own card and line colours. Choose a pattern or photo to customise them.</span><button type="button" class="desk-btn desk-btn-alt" data-open-studio-panel="background">Choose a background</button></div>'+
 '<div data-design-part="base">'+combos+'<div class="studio-fields">'+input('designBase','Card colour',d.base)+'</div></div>'+
 '<div data-design-part="line">'+check('designLink','Match line colour to stamp colour',d.same)+'<div class="studio-fields">'+input('designLine','Line colour',d.line)+slider('designStrength','Line intensity',d.opacity,5,85)+'</div></div>';
 return '<fieldset class="studio-design-panel" data-studio-panel="background" hidden><legend>What’s behind your card?</legend><p>Choose a line pattern, your original artwork or a photo.</p>'+
 '<div class="studio-mode-switch" role="group" aria-label="Background source"><button type="button" data-studio-art-mode="pattern">Pattern</button><button type="button" data-studio-art-mode="photo">Photo or gallery</button></div><select name="designMode" hidden aria-label="Selected background">'+[...cardPatterns,['photo','Photo']].map(([key,title])=>'<option value="'+key+'" '+(key===d.mode?'selected':'')+'>'+title+'</option>').join('')+'</select><div class="studio-patterns" data-design-part="patterns" role="group" aria-label="Background style">'+cards+'</div><div class="studio-detail-strip"><span class="desk-eyebrow">Live stamp strip</span><div id="studio-detail-strip"></div></div>'+
 '<div data-design-part="photo"><div class="studio-fields"><label>Image source<select name="designSource"><option value="gallery">Gallery</option><option value="upload" '+(d.own?'selected':'')+'>My photo</option></select></label><label>Gallery image<select name="designPhoto">'+photos+'</select></label></div>'+
 '<label class="studio-upload">Upload a background<input id="studio-photo-upload" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="studio-photo-info"></label><p class="studio-note" id="studio-photo-info" role="status">'+(d.upload?'A photo is stored in this browser.':'PNG, JPG or WebP up to 5 MB. The photo stays in this browser.')+'</p><button class="desk-btn desk-btn-alt" type="button" data-studio-remove-photo>Remove my photo</button>'+
 '<div class="studio-fields">'+slider('designShade','Tint strength',d.shade,0,85)+slider('designCrop','Crop focus',d.crop,0,100)+'</div></div>'+
 '<div data-design-part="watermark">'+check('designWatermark','Add a subtle initials watermark',d.watermark)+'</div></fieldset>';
}
function studioColourFields(p){
 const opts=palette.map(([label,value])=>'<option value="'+esc(value)+'" '+(value===p.color?'selected':'')+'>'+esc(label)+'</option>').join('');
 const swatches='<div class="studio-swatches" role="group" aria-label="Colour swatches">'+palette.map(([l,v])=>'<button type="button" aria-label="'+esc(l)+'" title="'+esc(l)+'" data-studio-color="'+esc(v)+'" aria-pressed="'+(v===p.color)+'" style="--swatch:'+esc(v)+'"><span></span></button>').join('')+'</div>';
 return studioDesignFields(p,'colours')+'<label>Accent colour<select name="color">'+opts+'</select></label>'+swatches+'<div class="studio-fields"><label>Custom stamp colour<input name="designFill" type="color" value="'+(p.design.fill||p.color)+'" '+(p.design.fill?'':'disabled')+'></label></div><label class="studio-check"><input type="checkbox" name="designFillOn" '+(p.design.fill?'checked':'')+'>Use custom stamp colour</label>';
}
function studioStampFields(p,{linkBrand=false}={}){
 const opts=(rows,picked)=>rows.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===picked?'selected':'')+'>'+esc(l)+'</option>').join('');
 const badgeOptions=[['symbol','Symbol'],['seal','Name initials'],['logo','Shop logo']];
 const showcase='<div id="studio-stamp-stage" class="studio-stamp-stage"><span class="studio-press-kicker">STAMP PREVIEW</span><div class="studio-press-light" aria-hidden="true"></div><div class="studio-press-angle" aria-hidden="true"><div class="studio-press-seal"><div class="studio-press-relief"></div></div></div><div class="studio-press-caption"><div><strong id="studio-press-label" aria-live="polite"></strong><small id="studio-press-mode"></small></div><span id="studio-press-index"></span></div></div>';
 const thumbnails=studioMarks.map(([k,t])=>'<button type="button" data-studio-symbol="'+k+'"><i aria-hidden="true">'+studioGlyph(stampSymbols[k==='custom'?p.t.id:k]||stampSymbols.custom)+'</i><span>'+t+'</span></button>').join('');
 const selectors='<div class="studio-symbol-controls"><div class="studio-template-heading"><span>Stamp templates</span><div><button type="button" data-studio-stamp-step="-1" aria-label="Previous stamp template">‹</button><button type="button" data-studio-stamp-step="1" aria-label="Next stamp template">›</button></div></div><div id="studio-symbol-grid" class="studio-symbol-grid studio-symbol-rail" role="group" aria-label="Stamp symbols">'+thumbnails+'</div><small>Swipe the templates or use the arrow keys to browse.</small></div>';
 return '<p>Try a design and see it on the Wallet preview.</p>'+(linkBrand?'<div class="studio-option-info"><span id="studio-art-link-status">Shop artwork can follow this stamp or use its own design.</span><button type="button" class="desk-btn desk-btn-alt" data-studio-art-follow hidden>Use this stamp as shop artwork</button></div>':'')+'<div class="studio-mode-switch" role="group" aria-label="Stamp style">'+badgeOptions.map(([k,t])=>'<button type="button" data-studio-badge="'+k+'">'+t+'</button>').join('')+'</div><select hidden data-native-select aria-label="Selected stamp style" name="designBadge">'+opts(badgeOptions,p.design.badge)+'</select><select hidden data-native-select aria-label="Selected stamp icon" name="mark">'+opts(studioMarks,p.mark)+'</select>'+showcase+selectors+'<div id="studio-press-logo-cta" class="studio-option-info" hidden><span>Add a logo to preview it on your stamp.</span><button type="button" class="desk-btn desk-btn-alt" data-open-studio-panel="identity">Add a logo</button></div><details class="studio-advanced"><summary>Original artwork style</summary><label>Artwork<select name="look" aria-label="Artwork">'+opts(studioLooks,p.look)+'</select></label></details>';
}
function studioIdentityFields(p){
 const choice=hpBrandChoice(p.logoMark),opts=[['business','Match card stamp'],['upload','My uploaded logo'],...Object.entries(hpBrandArtThemes).map(([v,x])=>[v,x[0]])];
 const picker='<label>Brand artwork<select name="logoMark" aria-label="Brand artwork">'+opts.map(([v,n])=>'<option value="'+v+'"'+(choice===v?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label><p class="studio-note">Match card stamp uses the selected stamp icon, or the business template if no icon was picked. Choose any other artwork to keep it separate.</p><div id="studio-brand-artwork" class="studio-brand-artwork" aria-label="Live counter artwork">'+shopArcadeArt(p)+'</div>';
 return '<label>Name on the card<input name="name" required maxlength="45" value="'+esc(p.name)+'"></label><label class="studio-upload">Add your logo <input id="studio-logo-upload" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="studio-logo-info"></label><p class="studio-note" id="studio-logo-info" role="status">'+(p.branding?'Logo saved in this browser.':'Optional. PNG, JPG or WebP under 1 MB. Saved logos stay in this browser.')+'</p><button class="desk-btn desk-btn-alt" type="button" id="studio-remove-logo" hidden>Remove logo</button>'+picker;
}
function readStudioLogo(input,stays,accept,msg){
 const file=input.files?.[0];if(!file)return;
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1000000){input.value='';msg.textContent='Choose a PNG, JPG or WebP under 1 MB.';return;}
 const reader=new FileReader(),image=new Image(),fail=()=>{if(stays())msg.textContent='This logo couldn’t be opened.';};
 reader.onload=()=>{if(stays())image.src=String(reader.result);};reader.onerror=image.onerror=fail;
 image.onload=()=>{
  if(!stays())return;
  try{
   const canvas=document.createElement('canvas'),scale=Math.min(1,384/Math.max(image.naturalWidth,image.naturalHeight));
   canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   const ctx=canvas.getContext('2d');if(!ctx){fail();return;}ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const payload=canvas.toDataURL('image/webp',.94);
   if(!studioLogoSafe(payload)){input.value='';msg.textContent='This logo is too detailed. Try a smaller image.';return;}
   accept(payload);msg.textContent='Logo ready. Save to keep it in this browser.';
  }catch{fail();}
 };
 reader.readAsDataURL(file);
}
function studioDraft(p,f){
 const fd=new FormData(f),value=k=>String(fd.get(k)||'').trim();
 const next=Number(value('count'));
 return {...p,design:studioDesignDraft(f,fd),branding:studioLogoDraft??logo,name:value('name')||p.name,reward:value('reward')||p.reward,
  count:Number.isInteger(next)&&next>=2&&next<=12?next:p.count,
  color:palette.some(([,c])=>c===value('color'))?value('color'):p.color,
  look:studioLooks.some(([v])=>v===value('look'))?value('look'):p.look,
  logoMark:hpBrandChoice(value('logoMark')),mark:stampSafe(value('mark'))?value('mark'):p.mark};
}
// Decorative QR pattern. It deliberately omits QR format and payload data.
const studioSampleQR=(()=>{
 const size=29, cells=[];
 const finders=[[0,0],[22,0],[0,22]];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const box=finders.find(([a,b])=>x>=a-1&&x<a+8&&y>=b-1&&y<b+8);
  let dark;
  if(box){const u=x-box[0],v=y-box[1];dark=u>=0&&u<=6&&v>=0&&v<=6&&(u===0||u===6||v===0||v===6||(u>=2&&u<=4&&v>=2&&v<=4));}
  else dark=((x*89+y*41+x*y*23+(x^y)*11)%101)<49;
  if(dark)cells.push('M'+x+' '+y+'h1v1h-1z');
 }
 return '<svg aria-hidden="true" viewBox="-2 -2 33 33" shape-rendering="crispEdges"><path fill="#111" d="'+cells.join('')+'"/></svg>';
})();
function studioGoogleChrome(compact=false){
 return compact?'':'<div class="studio-status" aria-hidden="true"><span>9:41</span><i></i><span>◢ ▰ ▮</span></div><div class="wallet-google-nav" aria-hidden="true"><span>←</span><span>☆</span></div>';
}
function studioGoogleShell(face,css,inStudio){
 return '<div class="studio-phone studio-wallet-preview wallet-google'+(inStudio?' wallet-google-editor':'')+'" data-device="android"'+css+'>'+(inStudio?'<div class="wallet-google-viewport" role="region" aria-label="Google Wallet preview, scroll for card details" tabindex="0">'+face+'</div>':face)+'</div>';
}
function studioPreviewHeader(attr,group='Wallet preview',setup=false){
 const back='<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 return '<div class="studio-preview-header studio-preview-toolbar">'+(setup?'<button type="button" class="studio-preview-back" data-setup-previous aria-label="All card types">'+back+'</button>':'<a class="studio-preview-back" href="#dashboard/card/kinds" aria-label="All card types">'+back+'</a>')+'<div class="desk-filter" role="group" aria-label="'+esc(group)+'">'+[['apple','Apple'],['android','Google']].map(([key,title])=>'<button type="button" '+attr+'="'+(setup&&key==='android'?'google':key)+'" aria-label="'+title+' Wallet" aria-pressed="'+(key===deskCardView)+'"><span aria-hidden="true">'+title+'</span></button>').join('')+'</div></div>';
}
function studioFrame(p,options={}){
 const platform=options.platform||deskCardView,apple=platform==='apple',n=options.balance??Math.min(3,p.count-1);
 const remain=p.count-n, ready=remain===0&&!options.redeemed;
 const stage=options.redeemed?'Reward redeemed':ready?'Reward ready':n===0?'Your first stamp awaits':remain+' '+(remain===1?'stamp':'stamps')+' to go';
 const t={...p.t,mark:p.mark==='custom'?undefined:p.mark};
 const branding=p.branding??logo;
 const design=renderStampArt(t,p.color,p.look,n,p.count,!!options.redeemed,undefined,p.design,p.name,branding,!!options.editor&&options.interactive!==false);
 const logoHTML=branding?'<img alt="" src="'+esc(branding)+'">':'<span aria-hidden="true">'+(stampSymbols[t.mark||t.id]?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">'+stampSymbols[t.mark||t.id]+'</svg>':'✦')+'</span>';
 if(options.editor){
  const nLabel=n+' of '+p.count+' stamps';
  const code=esc(options.memberCode||hpPracticeMember.code);
  const sampleOnly=options.illustrativeQr===true;
  const qrArt=sampleOnly?studioSampleQR:hpPracticeQrImage('counter','Scan to find Ram at the practice counter','class="hp-practice-qr"');
  const qrLabel=sampleOnly?'Illustrative QR, not scannable':'Private practice counter QR';
  const qrNote=sampleOnly?'PREVIEW · NOT SCANNABLE':'DEMO CARD';
  const qr='<div class="studio-scan" aria-label="'+qrLabel+'"><div class="studio-scan-paper">'+qrArt+(apple?'<span>'+code+'</span>':'')+'</div>'+(!apple?'<span>'+code+'</span>':'')+'<small>'+qrNote+'</small></div>';
  const badge='<div class="studio-logo">'+logoHTML+'</div>';
  const score='<div class="studio-balance"><span>Stamps</span><b class="studio-score" aria-label="'+nLabel+'">'+n+'<span> / '+p.count+'</span></b></div>';
  const member=esc(options.memberName||hpPracticeMember.name),remaining=options.redeemed?'Redeemed':ready?'Reward ready':remain+' to go';
  const reward='<div class="studio-reward" data-ready="'+ready+'"><span>Reward</span><strong>'+esc(p.reward)+'</strong></div>';
  const data=(title,value)=>'<div><dt>'+title+'</dt><dd>'+value+'</dd></div>';
  const details='<dl class="wallet-google-fields">'+data('Member name',member)+data('Member ID',code)+'<div><dt>Reward</dt><dd>'+reward.replace('<span>Reward</span>','')+'</dd></div>'+data('To go',remaining)+'</dl>';
  const custom=p.design.mode!=='legacy';
  const css=' style="--merchant-ink:'+(p.design.fill||p.color)+(custom?';--wallet-base:'+p.design.base+';--wallet-text:'+cardTextInk(p.design.base):'')+'"';
  const notices=!options.rewardEmbedded&&typeof huhWalletUpdates==='function'?huhWalletUpdates(p,{person:options.memberName||hpPracticeMember.name,ready,showPromotion:!options.designOnly}):'';
  const title='<strong>'+esc(p.name)+'</strong>';
  const label=esc(p.name)+' loyalty card';
  if(apple)return '<div class="studio-phone studio-wallet-preview wallet-apple" data-device="apple"'+css+'><article class="studio-pass" aria-label="'+label+'"><div class="studio-pass-head">'+badge+title+score+'</div>'+design+'<div class="wallet-apple-fields">'+reward+'<div><span>To go</span><b>'+remaining+'</b></div><div><span>Member</span><b>'+member+'</b></div></div>'+qr+notices+'</article></div>';
  const inStudio=!!options.googleViewport;
  const displayQr=inStudio?'<div class="studio-scan wallet-google-code" aria-label="'+qrLabel+'"><div class="studio-scan-paper">'+qrArt+'</div><span>'+code+'</span>'+(sampleOnly?'<small>'+qrNote+'</small>':'')+'</div>':qr;
  const info=inStudio?'<details class="wallet-google-how"><summary>How it works</summary><p>'+esc(p.rule)+'. Collect '+p.count+' stamps for '+esc(p.reward)+'.</p></details>'+(sampleOnly?'':'<div class="wallet-google-links"><a href="/reward" target="_blank" rel="noopener">Your card online <span aria-hidden="true">↗</span></a><small>Private practice preview</small></div>'):'';
  const compact=!!options.rewardEmbedded;
  const face=studioGoogleChrome(compact)+'<article class="studio-pass" aria-label="'+label+'"><div class="studio-pass-head">'+badge+title+'<p>'+(compact?'Stamp card':esc(p.name)+' stamp card')+'</p></div>'+displayQr+score+design+details+notices+info+'</article>';
  return studioGoogleShell(face,css,inStudio);
 }
 return '<div class="studio-phone" data-device="'+platform+'" style="--merchant-ink:'+p.color+'"><div class="studio-status" aria-hidden="true"><span>9:41</span><i></i><span>● ▰</span></div><div class="studio-wallet-name">'+(apple?'Apple Wallet concept':'Google Wallet concept')+'</div><article class="studio-pass" aria-label="'+esc(p.name)+' loyalty card"><div class="studio-pass-head"><div class="studio-logo">'+logoHTML+'</div><strong>'+esc(p.name)+'</strong><b class="studio-score" aria-label="'+n+' of '+p.count+' stamps">'+n+'<span> / '+p.count+'</span></b></div>'+design+'<div class="studio-reward" data-ready="'+ready+'"><span>'+stage+'</span><strong>'+esc(p.reward)+'</strong></div>'+(n>0?'<div class="studio-member"><span>Ram</span><b>HP-TEST-RAM</b></div>':'')+'</article></div>';
}
function studioTapSlot(el){
 const n=Number(el.dataset.studioSlot);
 if(!Number.isInteger(n)||n<1||n>12)return;
 const keyboard=document.activeElement===el;
 studioSampleBalance=studioSampleBalance===n?0:n;updateStudioPreview();
 if(keyboard)root.querySelector('#studio-frame [data-studio-slot="'+n+'"]')?.focus({preventScroll:true});
}
document.addEventListener('keydown',e=>{
 const slot=e.target.closest?.('#studio-frame [data-studio-slot]');
 if(slot&&(e.key==='Enter'||e.key===' ')){e.preventDefault();studioTapSlot(slot);}
});
// Match the art direction of the approved demo on first use only.
function studioAppearance(p){
 if(state.tpl||state.cardDesign||state.shop)return p;
 return {...p,color:'#d5ff39',design:cardDesignClean({mode:'rings',base:'#191918',line:'#efe6cf',fill:'#d5ff39',same:false,opacity:13})};
}
function updateStudioPreview(){
 const f=root.querySelector('#desk-card-form'),frame=root.querySelector('#studio-frame');
 if(!f||!frame)return;
 const draft=studioDraft(studioAppearance(deskProgram()),f), mode=draft.design.mode;
 studioKindPaint(f,draft);
 const bento=f.querySelector('#studio-overview');if(bento)bento.innerHTML=studioBentoCards(draft);
 const balance=studioSampleBalance===null?(f.dataset.studioView==='reward'?draft.count-1:Math.min(3,draft.count-1)):Math.min(studioSampleBalance,draft.count);
 const previousViewport=frame.querySelector('.wallet-google-viewport'),scrollTop=previousViewport?.scrollTop||0;
 frame.innerHTML=studioFrame(draft,{editor:true,balance,googleViewport:true,designOnly:true});
 const nextViewport=frame.querySelector('.wallet-google-viewport');if(nextViewport&&scrollTop)nextViewport.scrollTop=scrollTop;
 const milestone=f.querySelector('#studio-reward-milestone');if(milestone)milestone.textContent=draft.count+' stamps unlock this reward.';
 const customer=f.querySelector('#studio-reward-customer');if(customer)customer.textContent=draft.reward;
 const range=f.querySelector('#studio-count-range');if(range){range.value=draft.count;f.querySelector('#studio-count-value').textContent=draft.count;}
 for(const b of f.querySelectorAll('[data-studio-reward]'))b.setAttribute('aria-pressed',String(f.elements.reward.value.trim()===b.dataset.studioReward));
 for(const b of f.querySelectorAll('[data-studio-art-mode]'))b.setAttribute('aria-pressed',String(b.dataset.studioArtMode===(mode==='photo'?'photo':'pattern')));
 for(const b of f.querySelectorAll('[data-studio-symbol]'))b.setAttribute('aria-pressed',String(b.dataset.studioSymbol===draft.mark));
 for(const b of f.querySelectorAll('[data-studio-badge]'))b.setAttribute('aria-pressed',String(b.dataset.studioBadge===draft.design.badge));
 f.querySelector('#studio-symbol-grid').hidden=draft.design.badge!=='symbol';
 studioUpdateStampStage(f,draft);
 f.querySelector('#studio-remove-logo').hidden=!draft.branding;
 const brandPreview=f.querySelector('#studio-brand-artwork');if(brandPreview)brandPreview.innerHTML=shopArcadeArt(draft);
 const follow=f.querySelector('[data-studio-art-follow]'),status=f.querySelector('#studio-art-link-status');
 if(follow&&status){
  const linked=draft.logoMark==='business';
  follow.hidden=linked;
  status.textContent=linked?'Shop artwork follows this icon on Today and the printable arcade sign. Save to apply the change.':'Shop artwork is set separately to '+hpCounterBrand(draft).name+'.';
 }

 const detail=f.querySelector('#studio-detail-strip'), rendered=frame.querySelector('.stamp-panel');
 if(detail&&rendered){const strip=rendered.cloneNode(true);strip.setAttribute('role','img');for(const x of strip.querySelectorAll('[data-studio-slot]'))for(const k of ['data-studio-slot','tabindex','role','aria-label'])x.removeAttribute(k);detail.replaceChildren(strip);}
 for(const b of f.querySelectorAll('[data-design-mode]'))b.setAttribute('aria-pressed',String(b.dataset.designMode===mode));
 for(const section of f.querySelectorAll('[data-design-part]')){
  const part=section.dataset.designPart;
  section.hidden=part==='photo'?mode!=='photo':part==='patterns'?mode==='photo':part==='legacy-colour'?mode!=='legacy':part==='line'?['legacy','plain','photo'].includes(mode):mode==='legacy';
 }
 f.elements.designLine.disabled=draft.design.same;
 f.elements.designFill.disabled=!f.elements.designFillOn.checked;

 for(const swatch of f.querySelectorAll('[data-studio-color]')) swatch.setAttribute('aria-pressed',String(swatch.dataset.studioColor===f.elements.color.value));
 for(const b of root.querySelectorAll('[data-card-preview]'))b.setAttribute('aria-pressed',String(b.dataset.cardPreview===deskCardView));
}
function deskStudio(p){
 return '<article class="desk-panel desk-mobile-studio studio-shared-preview">'+studioPreviewHeader('data-card-preview')+'<div id="studio-frame" class="studio-frame" tabindex="-1" aria-live="polite">'+studioFrame(p,{editor:true,googleViewport:true,designOnly:true})+'</div><p class="studio-note">Tap a stamp to preview progress. No real stamps are added.</p>'+hpWalletControls()+'</article>';
}
const studioSections=[
 ['kind','Kind of card'],['count','Stamps'],['reward','Reward'],['gift','Gift on the way'],
 ['colours','Colours'],['background','Background'],['stamp','Stamp'],['identity','Name and logo']
];
function studioBentoSummaries(p){
 const d=p.design, origin=d.mode==='legacy';
 const stamp=d.fill||(origin&&p.look==='mono'?'#f2f6ff':p.color), ink=d.same?stamp:d.line;
 const base=origin?({clean:'#f4f6fd',mono:'#111726'}[p.look]||'#142143'):d.base;
 const badgeKey=p.mark==='custom'?p.t.id:p.mark, badge=stampSymbols[badgeKey]||stampSymbols.custom;
 const svg=(mark)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+mark+'</svg>';
 const chosen=studioStampShowcase(p);
 const ceramic='<span class="studio-tile-stamp studio-ceramic-medal" aria-hidden="true" data-stamp-face="'+chosen.face+'" data-stamp-symbol="'+chosen.symbol+'"><span class="studio-ceramic-face">'+(chosen.face==='symbol'?'<span class="studio-ceramic-impression">'+chosen.html+'</span>':'')+chosen.html+'</span></span>';
 const paper=d.mode==='photo'?(d.own&&d.upload?'My photo':cardPhotos[Number(d.photo)-1]):cardPatterns.find(([k])=>k===d.mode)?.[1]||'Original artwork';
 const back=d.mode==='photo'?'<img class="studio-tile-photo" alt="" src="'+esc(d.own&&d.upload?d.upload:'assets/card-backgrounds/'+d.photo+'.webp')+'">':'<svg class="studio-tile-art" viewBox="0 0 480 185" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="'+(d.mode==='legacy'?'#9b95ab':ink)+'" color="'+ink+'" opacity=".65" stroke-width="2.4">'+cardPatternPaths(d.mode==='legacy'?'rings':d.mode)+'</g></svg>';
 const summaries={
  kind:'<strong>Stamps</strong><span class="studio-dash-seal" aria-hidden="true"></span>',
  count:'<strong>'+p.count+'</strong><span class="studio-tile-pips" aria-hidden="true">'+Array.from({length:p.count},()=>'<i></i>').join('')+'</span>',
  reward:'<strong>'+esc(p.reward)+'</strong>',
  gift:'<strong>None</strong><span class="studio-tile-gift" aria-hidden="true">'+svg(stampSymbols.gift)+'</span>',
  colours:'<span class="studio-tile-swatches" aria-hidden="true"><i style="background:'+base+'"></i><i style="background:'+stamp+'"></i><i style="background:'+ink+'"></i></span>',
  background:back+'<strong>'+esc(paper)+'</strong>',
  stamp:chosen.face==='symbol'&&chosen.symbol==='cafe'?'<img class="studio-tile-ceramic" src="assets/studio-coffee-ceramic.webp" alt="" aria-hidden="true" data-stamp-face="symbol" data-stamp-symbol="cafe">':ceramic,
  identity:'<strong>'+esc(p.name)+'</strong><span class="studio-tile-logo" aria-hidden="true">'+(p.branding?'<img alt="" src="'+esc(p.branding)+'">':svg(badge))+'</span>'
 };
 return summaries;
}
function studioBentoCards(p){
 const summaries=studioBentoSummaries(p);
 return studioSections.map(([k,label])=>'<button type="button" class="studio-bento-tile" data-studio-tile="'+k+'" data-open-studio-panel="'+k+'" aria-label="'+label+'"><span class="studio-tile-label">'+label+'</span>'+summaries[k]+'<span class="studio-tile-arrow" aria-hidden="true">›</span></button>').join('');
}
function studioShowPanel(f,k,focus=true){
 const choice=studioSections.findIndex(x=>x[0]===k);
 const show=choice===-1?'overview':k;
 if(show==='kind'&&f.dataset.studioView!=='kind')studioKindIndex=0;
 f.dataset.studioView=show;studioSampleBalance=null;
 f.querySelector('#studio-overview').hidden=show!=='overview';
 for(const x of f.querySelectorAll('[data-studio-panel]'))x.hidden=x.dataset.studioPanel!==show;
 f.querySelector('.studio-focus-nav').hidden=show==='overview';
 f.querySelector('.studio-focus-actions').hidden=show==='overview';
 f.querySelector('#studio-bento-title').hidden=show!=='overview';
 f.querySelector('#studio-focus-position').textContent=choice===-1?'':String(choice+1).padStart(2,'0')+' / '+String(studioSections.length).padStart(2,'0')+' · '+studioSections[choice][1];
 const next=f.querySelector('[data-studio-next]');
 next.hidden=choice===-1||choice===studioSections.length-1;
 next.textContent=next.hidden?'':'Next: '+studioSections[choice+1][1]+' →';
 updateStudioPreview();
 if(focus){
  const current=show==='overview'?f.querySelector('#studio-bento-title'):f.querySelector('[data-studio-panel="'+show+'"] legend');
  current?.focus({preventScroll:true});
  if(innerWidth<=700)f.scrollIntoView({block:'start'});
 }
}
const celebrationOptions={
 finale:{name:'Arcade Finale',mark:'✷',desc:'A gold prize medallion, a burst of foil and a proper victory reveal.'},
 foil:{name:'Foil stamp',mark:'✦',desc:'A brass press leaves your mark in gold before the reward appears.'},
 confetti:{name:'Confetti',mark:'✦',desc:'Champagne and violet foil from both sides.'},
 rain:{name:'Stamp rain',mark:'↓',desc:'Your own stamp falls from the top.'},
 fireworks:{name:'Fireworks',mark:'✺',desc:'Icy-blue rockets burst over a dark sky.'},
 sparkle:{name:'Sparkle',mark:'✧',desc:'Soft, slow twinkling stars.'},
 burst:{name:'Burst',mark:'✹',desc:'One bright pop from the centre.'},
 arcade:{name:'Level up',mark:'↑',desc:'Pixel trails and a phosphor-green badge.'},
 quiet:{name:'Quiet gold seal',mark:'✓',desc:'A still, gold reward seal.'}
};
const celebrationKey='huhperks-full-card-v1',rewardTokens={name:'Their first name',visits:'Number of visits',reward:'Your reward'};
const fullDefaults={effect:'finale',headline:'{name}, you made it!',message:'Thanks for coming back {visits} times. Your reward: {reward}.',bonus:0};
let celebrationDraft={...fullDefaults},celebrationJustUnlocked=false,celebrationPlatform='apple',fullStage='card';
function fullConfig(raw,p=deskProgram()){
 if(typeof raw==='string')raw={effect:raw};
 raw??={};const limit=Math.min(3,Math.max(0,p.count-1));
 return {effect:deskHas(celebrationOptions,raw.effect)?raw.effect:fullDefaults.effect,headline:typeof raw.headline==='string'?raw.headline.slice(0,80):fullDefaults.headline,message:typeof raw.message==='string'?raw.message.slice(0,200):fullDefaults.message,bonus:Number.isInteger(raw.bonus)?Math.min(limit,Math.max(0,raw.bonus)):0};
}
function fullStored(p){try{const raw=localStorage.getItem(celebrationKey);if(raw){try{return fullConfig(JSON.parse(raw),p);}catch{return fullConfig(raw,p);}}}catch{}return fullConfig(null,p);}
function celebrationSaved(){return fullStored().effect;}
function fullCopy(template,p,person='Ram',visits=p.count){
 const fields={name:person,visits,reward:p.reward};
 return template.replace(/\{(name|visits|reward)\}/g,(_,key)=>String(fields[key]));
}
function fullParticles(key,p){
 if(['quiet','foil','finale'].includes(key)||matchMedia('(prefers-reduced-motion: reduce)').matches)return '';
 const size=key==='confetti'?32:key==='rain'?13:24;
 const mark=studioGlyph(stampSymbols[p.mark==='custom'?p.t.id:p.mark]||stampSymbols.custom);
 return Array.from({length:size},(_,i)=>{
  const a=i/size*Math.PI*2;
  const x=Math.round(Math.cos(a)*(72+i%4*19)),y=Math.round(Math.sin(a)*(44+i%3*17));
  return '<i style="--x:'+x+'px;--y:'+y+'px;--i:'+i+';--start:'+(key==='rain'?((i*37)%95):key==='confetti'?(i%2?7:91):50)+'%">'+(key==='rain'?mark:key==='sparkle'?'✧':'')+'</i>';
 }).join('');
}
function celebrationMoment(p,key=celebrationSaved(),animate=false,person='Ram',visits=p.count){
 const v=celebrationOptions[key],fx=animate&&key!=='quiet'&&!matchMedia('(prefers-reduced-motion: reduce)').matches,setting=fullStored(p);
 if(key==='finale')return '<div class="full-moment full-moment-finale" data-celebration="finale" data-playing="'+fx+'">'+arcadeFinale(p,fx)+'<div><span>REWARD UNLOCKED</span><strong>'+esc(fullCopy(setting.headline||fullDefaults.headline,p,person,visits))+'</strong><p>'+esc(fullCopy(setting.message||fullDefaults.message,p,person,visits))+'</p></div></div>';
 if(key==='foil')return '<div class="full-moment full-moment-foil" data-celebration="foil" data-playing="'+fx+'">'+fullTicketCard(p,fx,true)+'<div><span>REWARD UNLOCKED</span><strong>'+esc(fullCopy(setting.headline||fullDefaults.headline,p,person,visits))+'</strong><p>'+esc(fullCopy(setting.message||fullDefaults.message,p,person,visits))+'</p></div></div>';
 return '<div class="full-moment" data-celebration="'+key+'" data-playing="'+fx+'"><div class="full-moment-effects" aria-hidden="true">'+(fx?fullParticles(key,p):'')+'</div><span class="full-moment-icon" aria-hidden="true">'+v.mark+'</span><div><span>REWARD READY</span><strong>'+esc(fullCopy(setting.headline||fullDefaults.headline,p,person,visits))+'</strong><p>'+esc(fullCopy(setting.message||fullDefaults.message,p,person,visits))+'</p></div></div>';
}
function deskCardHome(d,p){
 p=studioAppearance(p);
 const count=Object.keys(d.members).length,bonus=celebrationOptions[celebrationSaved()];
 const tile=(title,desc,href,kind,art='',feature='')=>'<a class="card-hub-tile" data-hub-tile="'+kind+'" href="'+href+'"><span>'+title+'</span>'+(feature||'<strong>'+esc(desc)+'</strong>')+art+'<small aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l8-8M6 4h6v6"/></svg></small></a>';
 const earn='<div class="hub-earn-summary"><strong>'+esc(p.count)+'</strong><span>'+(p.count===1?'stamp':'stamps')+', then '+esc(p.reward)+'</span></div>';
 return '<section class="card-hub" aria-label="Your card overview"><aside class="card-hub-preview studio-workspace"><div class="card-hub-intro"><h1 tabindex="-1">Your card</h1><p>'+count+' practice '+(count===1?'card':'cards')+' saved</p></div>'+studioFrame(p,{platform:'apple',editor:true,interactive:false,designOnly:true})+'<small>Sample Wallet preview · no live passes shown</small></aside>'+
 '<div class="card-hub-actions">'+
 tile('Change your card',p.name,deskHref('card/design'),'design','<span class="hub-seal" aria-hidden="true">'+hpMerchantBranding(p,'stamp')+'</span>')+
 tile('What they earn','',deskHref('card/design/reward'),'earn','',earn)+
 tile('When it’s full',bonus.name,deskHref('card/full'),'full','<span class="hub-art" aria-hidden="true">'+bonus.mark+'</span>')+
 tile('The page they join on','Join link, buttons and preview',deskHref('card/join'),'join','<span class="hub-art" aria-hidden="true">✷</span>')+
 tile('Print the code','Counter sign and poster',deskHref('poster'),'print','<span class="hub-qr" aria-hidden="true">'+hpPracticeQrImage('join','Private practice join code','class="hp-practice-qr"')+'</span>')+
 '</div></section>';
}
const rewardCoreEffects=['confetti','rain','fireworks','sparkle','burst'];
const rewardExtraEffects=['finale','foil','arcade','quiet'];
const rewardEffectIcons={
 confetti:'<path d="m3 20 4-10 7 7-11 3Zm9-12 2-3m3 6 3-2m-3 6 3 1"/><circle cx="18" cy="5" r="1"/>',
 rain:'<circle cx="8" cy="14" r="4"/><path d="M17 3v6m-2-2 2 2 2-2m-11-3v3m5 13h6m-3-7v4"/>',
 fireworks:'<path d="M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/><circle cx="12" cy="12" r="1"/>',
 sparkle:'<path d="M11 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 12v6m-3-3h6"/>',
 burst:'<path d="m12 2 2.4 6.4L21 6l-3.1 6 4.1 5-6.7.1L12 22l-3.3-4.9L2 17l4.1-5L3 6l6.6 2.4L12 2Z"/>',
 finale:'<circle cx="12" cy="11" r="8"/><path d="m8 18-2 4 6-2 6 2-2-4m-7-7 2 2 4-4"/>',
 foil:'<path d="M8 16h8l2 3H6l2-3Zm1-3v-2l1-2V6a2 2 0 0 1 4 0v3l1 2v2m-9 9h12"/>',
 arcade:'<path d="M12 3l7 7h-5v7h-4v-7H5l7-7ZM5 21h14"/>',
 quiet:'<circle cx="12" cy="12" r="8"/><path d="m9 12 2 2 4-4"/>',
 gift:'<rect x="4" y="10" width="16" height="11" rx="2"/><rect x="3" y="7" width="18" height="5" rx="1"/><path d="M12 7v14m0-14c-2-5-7-5-6-2 .4 1.4 2.3 2 6 2Zm0 0c2-5 7-5 6-2-.4 1.4-2.3 2-6 2Z"/>'
};
function rewardLineIcon(key){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+rewardEffectIcons[key]+'</svg>';}
function fullEffectButtons(keys){
 return keys.map(key=>{const o=celebrationOptions[key];return '<button type="button" data-celebration-choice="'+key+'" aria-pressed="'+(key===celebrationDraft.effect)+'"><span class="full-choice-icon">'+rewardLineIcon(key)+'</span><span><strong>'+o.name+'</strong></span></button>';}).join('');
}
function fullWalletContent(p){
 const name=celebrationPlatform==='apple'?'Apple':'Google',foil=celebrationDraft.effect==='foil';
 return '<p class="full-wallet-status">'+(foil?'One stamp to go':'Reward ready')+'</p><div class="full-wallet-screen" role="region" aria-label="'+name+' Wallet preview, scroll for card details" tabindex="0">'+
 studioFrame(p,{platform:celebrationPlatform,balance:p.count-(foil?1:0),editor:true,interactive:false,rewardEmbedded:true})+'</div>';
}
function deskFullCard(p){
 p=studioAppearance(p);const m=celebrationDraft;
 return '<div class="full-studio full-reference full-editorial"><div class="full-studio-head"><div class="full-hero-copy"><a href="'+deskHref('card')+'">‹ Your card</a><h1 tabindex="-1">When it is full</h1><p>What customers see after the final stamp.</p></div><div class="full-hero-stamp" aria-hidden="true"><span>'+hpMerchantBranding(p,'stamp')+'</span></div></div>'+
 '<div class="full-reference-grid"><form id="full-card-form" class="full-choice-panel"><fieldset><legend>Effect</legend><div class="full-reference-effects" role="group" aria-label="Celebration effects">'+fullEffectButtons(rewardCoreEffects)+'</div><details class="full-more"><summary>More HuhPerks effects <span id="full-extra-selected">'+(rewardExtraEffects.includes(m.effect)?celebrationOptions[m.effect].name:'')+'</span></summary><div class="full-reference-effects full-extra-grid" role="group" aria-label="More HuhPerks effects">'+fullEffectButtons(rewardExtraEffects)+'</div></details></fieldset>'+
 '<div class="full-copy-fields"><label class="full-label" for="reward-headline">Headline</label><input id="reward-headline" name="headline" maxlength="80" placeholder="A short headline" value="'+esc(m.headline)+'">'+
 '<div class="full-message-label"><label class="full-label" for="reward-message">Message</label><output id="reward-length" for="reward-message">'+m.message.length+'/200</output></div><textarea id="reward-message" name="message" maxlength="200" rows="3" aria-describedby="reward-length">'+esc(m.message)+'</textarea>'+
 '<details class="full-reference-tokens"><summary>Personalise the message</summary><div aria-label="Message placeholders">'+Object.entries(rewardTokens).map(([id,label])=>'<button type="button" data-reward-token="'+id+'">'+label+' <code>{'+id+'}</code></button>').join('')+'</div></details></div>'+
 '<div class="full-reference-bonus"><div><strong>Thank-you stamps</strong><p>For their next card, after they redeem.</p></div><div role="group" aria-label="Thank-you stamps"><button type="button" data-reward-bonus="-1" aria-label="One fewer thank-you stamp">−</button><output id="reward-bonus" aria-live="polite">'+m.bonus+'</output><button type="button" data-reward-bonus="1" aria-label="One more thank-you stamp">+</button></div></div>'+
 '<div class="desk-actions"><button type="submit" class="desk-btn">Save reward moment</button><button type="button" class="desk-btn desk-btn-alt full-mobile-replay" data-celebration-replay>See phone preview</button></div><p id="celebration-feedback" role="status"></p></form>'+
 '<aside class="full-reference-device" aria-label="Phone preview"><div class="full-preview-bar"><strong>Phone preview</strong><button type="button" class="full-play-moment" data-celebration-replay><span aria-hidden="true">▷</span> Play the moment</button></div>'+
 '<figure aria-label="Preview on a customer’s phone"><div class="reward-phone" style="--reward-ink:'+p.color+'"><div class="reward-phone-notch" aria-hidden="true"></div><div class="reward-phone-card studio-workspace" id="full-wallet-frame">'+fullWalletContent(p)+'</div><div id="full-effect"></div></div><figcaption>Sample reward. The celebration opens in HuhPerks, not inside Wallet.</figcaption></figure>'+
 '<div class="full-wallet-picker" role="group" aria-label="Full card Wallet preview">'+[['apple','Apple Wallet'],['android','Google Wallet']].map(([id,title])=>'<button type="button" data-celebration-wallet="'+id+'" aria-pressed="false">'+title+'</button>').join('')+'</div></aside></div>'+
 '<div class="full-studio-next">'+deskLink('Try in rehearsal','rehearsal',true)+'<a href="/reward" target="_blank" rel="noopener">Open browser reward page <span aria-hidden="true">↗</span></a><a href="#dashboard/card/join">The page they join on <span aria-hidden="true">→</span></a></div></div>';
}
let fullSwipe=null,fullReceiptAt=null,fullReceiptDetails=null;
function arcadeFinale(p,motion){
 const symbol=stampSymbols[p.mark==='custom'?p.t.id:p.mark]||stampSymbols.custom;
 const foil=motion?Array.from({length:38},(_,i)=>{
  const angle=(i*137.508)*Math.PI/180,r=77+(i*29%113);
  const x=Math.round(Math.cos(angle)*r),y=Math.round(Math.sin(angle)*(r*.71));
  return '<i style="--dx:'+x+'px;--dy:'+y+'px;--spin:'+(i%2===0?1:-1)*(110+i*19%360)+'deg;--delay:'+(i*31%130)+'ms;--fall:'+(30+i*17%60)+'px"></i>';
 }).join(''):'';
 return '<div class="arcade-finale" data-motion="'+motion+'" aria-hidden="true"><div class="finale-beams"></div><svg class="finale-orbits" viewBox="0 0 270 146" fill="none" xmlns="http://www.w3.org/2000/svg"><ellipse cx="135" cy="72" rx="104" ry="39" transform="rotate(-13 135 72)" stroke="#f6ce83" stroke-opacity=".44"/><ellipse cx="135" cy="72" rx="112" ry="43" transform="rotate(13 135 72)" stroke="#a99aff" stroke-opacity=".32" stroke-dasharray="2 5"/><path d="M37 39v14m-7-7h14m197 42v14m-7-7h14M198 24v10m-5-5h10M65 107v10m-5-5h10" stroke="#f8dfa3" stroke-linecap="round"/><circle cx="36" cy="98" r="2" fill="#b5a6ff"/><circle cx="233" cy="42" r="2" fill="#b5a6ff"/></svg><div class="finale-ring"></div><div class="finale-medal"><div class="finale-medal-face">'+studioGlyph(symbol)+'</div></div><div class="finale-foil">'+foil+'</div></div>';
}
function fullTicketCard(p,animate,foil=false){
 const t={...p.t,mark:p.mark==='custom'?undefined:p.mark};
 const art=(n)=>renderStampArt(t,p.color,p.look,n,p.count,false,undefined,p.design,p.name,p.branding??logo,false,true);
 const emblem=p.branding?'<img alt="" src="'+esc(p.branding)+'">':studioGlyph(stampSymbols[t.mark||t.id]||stampSymbols.custom);
 // Match the exact last-slot geometry used by renderStampArt (480 × 185).
 const cols=Math.ceil(p.count/2),gap=Math.min(122,Math.floor(432/cols)),r=Math.min(28,Math.round(gap*.34));
 const x=240+((p.count-cols-1)/2)*gap,y=p.count>1?127:57;
 const mark=p.branding?emblem:hpMerchantBranding(p,'stamp');
 const seal=foil?'<div class="hp-foil-target" aria-hidden="true" style="--foil-x:'+x/4.8+'%;--foil-y:'+y/1.85+'%;--foil-size:'+r/2.4+'%"><div class="hp-foil-imprint"><span>'+mark+'</span><i></i></div>'+(animate?'<div class="hp-foil-die"><div class="hp-foil-die-face">'+mark+'</div></div>':'')+'</div>':'';
 return '<article class="reward-ticket-card" data-foil="'+foil+'" data-press="'+animate+'"><header><span class="reward-ticket-brand">'+emblem+'</span><strong>'+esc(p.name)+'</strong><b aria-label="'+p.count+' of '+p.count+' stamps"><span aria-hidden="true">'+(animate?'<i class="reward-count-before">'+(p.count-1)+'</i>':'')+'<i class="reward-count-after">'+p.count+'</i> / '+p.count+'</span></b></header><div class="reward-ticket-art"><div class="reward-art-after">'+art(p.count)+'</div>'+(animate?'<div class="reward-art-before" aria-hidden="true">'+art(p.count-1)+'</div><i class="reward-art-sheen" aria-hidden="true"></i>':'')+seal+'</div></article>';
}
function celebrationPaint(animate=false,focus=false){
 const panel=root.querySelector('#full-effect');if(!panel)return;
 const confirming=fullStage==='confirming', receipt=fullStage==='redeemed';
 const p=(confirming||receipt)&&fullReceiptDetails?fullReceiptDetails.p:studioAppearance(deskProgram());
 const m=(confirming||receipt)&&fullReceiptDetails?fullReceiptDetails.m:celebrationDraft;
 const underlying=root.querySelector('#full-wallet-frame');
 fullSwipe=null;
 if(fullStage==='card'){panel.innerHTML='';underlying.removeAttribute('aria-hidden');}
 else{
  const redeemed=fullStage==='redeemed', finale=m.effect==='finale', motion=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fx=motion&&m.effect!=='quiet';
  underlying.setAttribute('aria-hidden','true');
  panel.innerHTML='<section class="reward-phone-moment full-moment reward-ticket-screen" data-celebration="'+m.effect+'" data-playing="'+fx+'" data-ticket-stage="'+fullStage+'" aria-label="'+(redeemed?'Sample redemption receipt':confirming?'Sample confirmation':'Sample reward reveal')+'">'+
  ((m.effect==='foil'||confirming)?fullTicketCard(p,fx&&!redeemed,m.effect==='foil'):'')+
  (confirming?'<div class="reward-confirm-underlay" aria-hidden="true"><div class="reward-confirm-ambient"></div></div><div class="reward-confirm-wrap"><div class="reward-confirm-pop" role="status"><span class="reward-confirm-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4 10-10"/></svg></span><strong>Swipe confirmed</strong><small>Practice redemption</small></div></div>':redeemed?'<div class="reward-ticket-receipt" data-receipt-motion="'+!matchMedia('(prefers-reduced-motion: reduce)').matches+'"><span class="reward-ticket-kicker">✓ &nbsp; Practice receipt</span><h2 tabindex="-1">Redeemed</h2><strong class="reward-ticket-prize">'+esc(p.reward)+'</strong><div class="reward-receipt-rule"></div><dl><div><dt>Shop</dt><dd>'+esc(p.name)+'</dd></div><div><dt>Time</dt><dd>'+esc(new Intl.DateTimeFormat('en-IE',{hour:'numeric',minute:'2-digit'}).format(fullReceiptAt||new Date()))+'</dd></div></dl>'+(m.bonus?'<p class="reward-next-bonus">+'+m.bonus+' '+(m.bonus===1?'stamp':'stamps')+' on your next card</p>':'')+'</div><button type="button" class="reward-ticket-done" data-reward-dismiss>Done</button>':
  '<div class="reward-ticket-reveal" data-reveal-motion="'+(fx&&!finale)+'">'+(finale?arcadeFinale(p,fx):m.effect==='foil'?'':'<span class="full-live-gift">'+rewardLineIcon('gift')+'</span>')+'<div class="full-moment-effects" aria-hidden="true">'+(fx?fullParticles(m.effect,p):'')+'</div><div class="reward-ticket-copy"><span class="reward-ticket-kicker">✦ &nbsp; Reward unlocked</span><h2 tabindex="-1">'+esc(fullCopy(m.headline||fullDefaults.headline,p))+'</h2><strong class="reward-ticket-prize">'+esc(p.reward)+'</strong><p>'+esc(fullCopy(m.message||fullDefaults.message,p))+'</p></div></div><div class="reward-swipe" data-dragging="false"><span aria-hidden="true">Swipe to redeem</span><input id="reward-swipe-input" type="range" min="0" max="100" value="0" aria-label="Swipe to redeem, or press Enter"></div><button type="button" data-reward-dismiss>Not now</button>')+'</section>';
  if(focus&&!(m.effect==='foil'&&fx))panel.querySelector(redeemed?'h2':'#reward-swipe-input')?.focus({preventScroll:true});
 }
 for(const b of root.querySelectorAll('[data-celebration-choice]'))b.setAttribute('aria-pressed',String(b.dataset.celebrationChoice===m.effect));
 const extra=root.querySelector('#full-extra-selected');if(extra)extra.textContent=rewardExtraEffects.includes(m.effect)?celebrationOptions[m.effect].name:'';
 for(const b of root.querySelectorAll('[data-celebration-wallet]'))b.setAttribute('aria-pressed',String(fullStage==='card'&&b.dataset.celebrationWallet===celebrationPlatform));

 const bonus=root.querySelector('#reward-bonus');if(bonus)bonus.textContent=m.bonus;
 for(const b of root.querySelectorAll('[data-reward-bonus]'))b.disabled=Number(b.dataset.rewardBonus)<0?m.bonus===0:m.bonus>=Math.min(3,p.count-1);
}
function fullPreviewRedeem(){
 if(fullStage!=='reveal')return;
 fullReceiptAt=new Date();
 if(celebrationDraft.effect!=='finale'){fullReceiptDetails=null;fullStage='redeemed';celebrationPaint(false,true);return;}
 const panel=root.querySelector('#full-effect'),at=fullReceiptAt;
 fullReceiptDetails={p:studioAppearance(deskProgram()),m:{...celebrationDraft}};
 fullStage='confirming';celebrationPaint(false,false);
 setTimeout(()=>{
  if(!panel?.isConnected||fullStage!=='confirming'||fullReceiptAt!==at)return;
  fullStage='redeemed';celebrationPaint(false,true);
 },760);
}
function fullSwipePaint(el,value){
 el.value=String(value);
 el.parentElement.style.setProperty('--swipe-progress',value+'%');
}
document.addEventListener('pointerdown',e=>{
 const el=e.target;if(el.id!=='reward-swipe-input'||!e.isPrimary||e.button!==0)return;
 e.preventDefault();
 el.focus({preventScroll:true});
 const box=el.getBoundingClientRect();
 fullSwipePaint(el,0);
 if(fullSwipe||e.clientX>box.left+56)return;
 fullSwipe={id:e.pointerId,x:e.clientX,travel:Math.max(1,box.width-49)};
 el.parentElement.dataset.dragging='true';
 el.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
 const el=e.target;if(el.id!=='reward-swipe-input'||fullSwipe?.id!==e.pointerId)return;
 fullSwipePaint(el,Math.round(Math.max(0,Math.min(100,(e.clientX-fullSwipe.x)/fullSwipe.travel*100))));
});
function fullSwipeEnd(e,commit){
 const el=e.target;if(el.id!=='reward-swipe-input'||fullSwipe?.id!==e.pointerId)return;
 const done=commit&&(e.clientX-fullSwipe.x)>=fullSwipe.travel*.9;fullSwipe=null;
 el.parentElement.dataset.dragging='false';
 if(done)fullPreviewRedeem();else fullSwipePaint(el,0);
}
document.addEventListener('pointerup',e=>fullSwipeEnd(e,true));
document.addEventListener('pointercancel',e=>fullSwipeEnd(e,false));
document.addEventListener('lostpointercapture',e=>fullSwipeEnd(e,false));
document.addEventListener('keydown',e=>{
 if(e.target.id==='reward-swipe-input'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();fullPreviewRedeem();}
});
document.addEventListener('input',e=>{
 const field=e.target;
 if(field.id==='reward-swipe-input'){fullSwipePaint(field,Number(field.value));return;}
 if(!field.closest('#full-card-form'))return;
 if(['headline','message'].includes(field.name)){
  celebrationDraft[field.name]=field.value;
  root.querySelector('#reward-length').textContent=celebrationDraft.message.length+'/200';
  if(fullStage==='reveal')celebrationPaint();
 }
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='full-card-form')return;e.preventDefault();
 const status=root.querySelector('#celebration-feedback');
 try{
  const c=fullConfig(celebrationDraft);localStorage.setItem(celebrationKey,JSON.stringify(c));status.textContent='Reward moment saved for this browser’s practice workspace.';
  if(typeof hpPublishRewardStyle==='function')void hpPublishRewardStyle(c).then(ok=>{if(status.isConnected&&location.hostname==='huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site')status.textContent=ok?'Saved here and on the private Wallet reward page.':'Saved here. The private reward page could not sync.';}).catch(()=>{if(status.isConnected)status.textContent='Saved here. The private reward page could not sync.';});
 }
 catch{status.textContent='This browser couldn’t save the reward moment.';}
});

function deskCard(d,p){
 p=studioAppearance(p);
 studioLogoDraft=null;studioLogoRead++;studioPhotoDraft=null;studioPhotoRead++;
 studioSampleBalance=null;studioLastPattern=p.design.mode==='photo'?'legacy':p.design.mode;
 const opts=(rows,picked)=>rows.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===picked?'selected':'')+'>'+esc(l)+'</option>').join('');
 const panel=(name,title,content)=>'<fieldset data-studio-panel="'+name+'" hidden><legend tabindex="-1">'+title+'</legend>'+content+'</fieldset>';

 const kind=panel('kind','Which card fits your shop?',studioKindChooser(p));
 const count=panel('count','How many stamps fill the card?','<p>Pick a target from 2 to 12 stamps.</p><div class="studio-count-control"><output id="studio-count-value" aria-hidden="true">'+p.count+'</output><span>stamps</span><input id="studio-count-range" type="range" min="2" max="12" value="'+p.count+'" aria-label="Stamp target"><label>Stamps to earn it<input type="number" name="count" required min="2" max="12" value="'+p.count+'"></label></div>');
 const ideas=[...new Set([p.reward,...(suggestions[p.t.id]||suggestions.custom)])].slice(0,4);
 const reward=panel('reward','What do they get when it’s full?','<p id="studio-reward-milestone">'+p.count+' stamps unlock this reward.</p><div class="studio-reward-options" role="group" aria-label="Suggested rewards">'+ideas.map(r=>'<button type="button" data-studio-reward="'+esc(r)+'">'+esc(r)+'</button>').join('')+'</div><label>Or write your own<input name="reward" required maxlength="80" placeholder="e.g. A coffee on us" value="'+esc(p.reward)+'"></label><div class="studio-reward-callout"><span class="desk-eyebrow">WHAT CUSTOMERS SEE</span><strong id="studio-reward-customer">'+esc(p.reward)+'</strong><button class="desk-btn desk-btn-alt" type="button" data-studio-full>Preview a full card</button>'+deskLink('Choose a celebration','card/full',true)+'</div>');
 const gift=panel('gift','A small gift on the way?','<p>A gift before the main reward is a separate perk.</p><div class="studio-option-info"><strong>No gift</strong><span>No additional gift is issued in the practice checkout. Customers can still earn the main reward.</span></div>');
 const colour=panel('colours','Which colours? ',studioColourFields(p));
 const background=studioDesignFields(p).replace('<legend>','<legend tabindex="-1">');
 const stamp=panel('stamp','What is your stamp?',studioStampFields(p,{linkBrand:true}));
 const identity=panel('identity','Your name and logo',studioIdentityFields(p));
 return deskHeading('Card studio','Your card','Choose a tile to change one thing at a time.','<div class="desk-actions">'+deskLink('Back to Your card','card',true)+'<button class="desk-btn desk-btn-alt studio-jump" type="button" data-studio-jump="editor">Edit design</button></div>')+
 '<div class="card-editor-bento studio-workspace studio-bento-layout studio-shared-layout">'+deskStudio(p)+'<div class="studio-side"><form class="desk-panel studio-bento-form" id="desk-card-form" data-studio-view="overview" novalidate><h2 id="studio-bento-title" tabindex="-1">Change your card</h2><div id="studio-overview" class="studio-bento-grid" role="group" aria-label="Card settings">'+studioBentoCards(p)+'</div><div class="studio-focus-nav" hidden><button type="button" data-open-studio-panel="overview">‹ Back to your card</button><span id="studio-focus-position"></span></div>'+kind+count+reward+gift+colour+background+stamp+identity+
 '<div class="studio-focus-actions desk-actions" hidden><button type="button" class="desk-btn desk-btn-alt" data-open-studio-panel="overview">Done</button><button type="button" class="desk-btn" data-studio-next></button></div><div class="desk-actions studio-save-actions"><button class="desk-btn" type="submit">Save practice card</button><button type="reset" class="desk-btn desk-btn-alt">Discard edits</button><button type="button" class="desk-btn desk-btn-alt studio-jump" data-studio-jump="preview">See preview</button></div><p id="studio-save-status" class="studio-note" role="status">Edits stay in the preview until you save them to this browser.</p></form><article class="desk-panel card-style-utility"><span>See it in use</span>'+deskLink('Counter sign','poster',true)+deskLink('Simulate a visit','counter',true)+deskLink('Rehearse a full visit','rehearsal')+'<a href="#dashboard/card/join" class="desk-btn desk-btn-alt">Join preview</a></article></div></div>';
}
/* The rehearsal uses the same checkout rules as the counter, but never its data. */
let rehearsalRun=null;
function deskRehearsal(_d,saved){
 if(!rehearsalRun)rehearsalRun={data:deskReset(),program:{...saved},feedback:'',duplicate:'untested'};
 if(!rehearsalRun.data.members[rehearsalRun.data.id])rehearsalRun.program={...saved};
 const {data:d,program:p,feedback,duplicate}=rehearsalRun;
 const m=d.members[d.id],tx=d.open,joined=!!m,paid=m?.visits||0,bal=m?.balance||0;
 const ready=joined&&bal>=p.count&&!m.redeemed,complete=!!m?.redeemed;
 const phase=!joined?0:paid===0?1:!ready&&!complete?2:3;
 const steps=['Save a card','Confirm a paid visit','Fill the card','Redeem the reward'];
 const headings=['Save a customer card','Confirm the first visit','Build the next reward',complete?'Reward handed over':'Hand over the reward'];
 const explain=[
  'Start as the customer. Save Ram’s sample card and check that it has no stamps yet.',
  tx?.status==='ready'?'Nothing has been stamped yet. Confirm the paid visit, or cancel to see that the balance stays the same.':'Now act as staff. Open a checkout first; only confirmation adds a stamp.',
  tx?.status==='ready'?'Confirm this return visit to add one stamp to the same card.':'Keep confirming one checkout per return visit. Try repeating a confirmation: it must not add another stamp.',
  complete?'You issued one practice reward. Start a fresh run any time.':'Ram’s card is full. Mark the reward as handed over once, after serving it.'
 ];
 const ctl=(action,copy,show=true,alt=false)=>show?'<button type="button" class="desk-btn '+(alt?'desk-btn-alt':'')+'" data-rehearse="'+action+'">'+copy+'</button>':'';
 const controls='<div class="rehearsal-controls">'+
  ctl('join','Save sample card',!joined)+
  ctl('checkout',paid?'Open next checkout':'Open checkout',joined&&!complete&&!ready&&tx?.status!=='ready')+
  ctl('stamp','Confirm paid visit',tx?.status==='ready')+
  ctl('cancel','Cancel checkout',tx?.status==='ready',true)+
  ctl('replay','Check repeat confirmation',tx?.status==='stamped'&&!complete,true)+
  ctl('redeem','Redeem sample reward',ready)+
  ctl('reset','Start a fresh rehearsal',complete||joined&&(saved.count!==p.count||saved.name!==p.name||saved.reward!==p.reward||saved.rule!==p.rule||saved.color!==p.color||saved.look!==p.look||saved.mark!==p.mark),!complete)+'</div>';
 const duplicateCopy=duplicate==='blocked'?'Repeat blocked. The stamp count stayed the same.':duplicate==='failed'?'Unexpected result. Stop and report this check.':'Not checked in this run.';
 const stage=complete?'Run complete':'Step '+(phase+1)+' of '+steps.length;
 const remaining=Math.max(0,p.count-bal);
 const next=complete?'Reward redeemed':ready?'Reward ready':remaining+' to go';
 const meta='<div class="rehearsal-heading-meta">'+deskLink('Back to card','card',true)+'<span class="desk-quiet">Practice mode · No live changes</span></div>';
 return '<div class="hp-visit-rehearsal">'+deskHeading('COUNTER TRAINING','Rehearse a visit','Learn the checkout on Ram’s sample card, from the first stamp to handing over a reward.',meta)+
  '<ol class="rehearsal-steps" aria-label="Rehearsal progress">'+steps.map((label,i)=>'<li '+(i===phase&&!complete?'aria-current="step"':'')+' data-done="'+(i<phase||complete)+'"><b aria-hidden="true">'+(i<phase||complete?'✓':'0'+(i+1))+'</b><span>'+label+'</span></li>').join('')+'</ol>'+
  '<div class="rehearsal-grid"><section class="desk-panel rehearsal-main"><div class="rehearsal-step-position"><span class="rehearsal-role">'+(!joined?'CUSTOMER ACTION':'STAFF ACTION')+'</span><span>'+stage+'</span></div><h2>'+headings[phase]+'</h2><p>'+explain[phase]+'</p>'+controls+'<p class="rehearsal-feedback" id="rehearsal-feedback" role="status" tabindex="-1">'+esc(feedback||'No payment, pass or customer record is created.')+'</p></section>'+
  '<section class="desk-panel rehearsal-view"><div class="rehearsal-view-head"><div><span class="rehearsal-role">CUSTOMER VIEW</span><h2>Ram’s sample card</h2></div><span>Wallet preview</span></div><div class="studio-frame">'+studioFrame(p,{platform:'android',balance:bal,redeemed:complete})+'</div>'+(ready?celebrationMoment(p,celebrationSaved(),celebrationJustUnlocked,hpPracticeMember.name,paid):'')+'<div class="rehearsal-progress"><span><strong>'+bal+' / '+p.count+'</strong> stamps</span><span>'+next+'</span></div><progress aria-label="Practice stamp progress" value="'+bal+'" max="'+p.count+'"></progress></section>'+
  '<section class="desk-panel rehearsal-results"><div class="rehearsal-step-position"><h2>Run receipt</h2><span>'+stage+'</span></div><dl class="rehearsal-receipt" aria-label="Rehearsal results"><div><dt>Card saved</dt><dd>'+(joined?'Saved · Started at zero':'Not yet')+'</dd></div><div><dt>Paid visits recorded</dt><dd>'+paid+'</dd></div><div><dt>Checkout cancellation</dt><dd>'+(rehearsalRun.cancelled?'Checked · No stamp added':'Not checked')+'</dd></div><div><dt>Repeat confirmation</dt><dd>'+duplicateCopy+'</dd></div><div><dt>Reward</dt><dd>'+(complete?'Redeemed once':ready?'Ready to redeem':'Not earned yet')+'</dd></div></dl></section></div>'+
  '<aside class="rehearsal-boundaries"><div><strong>Before your first real checkout</strong><p>Test the shared ledger separately, and verify a native Wallet update before going live. Practice runs do not count toward Customers or Numbers.</p></div>'+deskLink('Test the shared ledger','pilot',true)+'</aside></div>';


}
function changeRehearsal(action){
 if(action==='reset'){rehearsalRun=null;drawDesk(true);return;}
 const run=rehearsalRun;if(!run)return;
 if(action==='replay'){
  if(run.data.open?.status!=='stamped')return;
  const before=run.data.members[run.data.id].balance;
  const result=deskTransition(run.data,run.program,'stamp');
  run.duplicate=!result&&run.data.members[run.data.id].balance===before?'blocked':'failed';
  run.feedback=run.duplicate==='blocked'?'Repeat confirmation blocked. No extra stamp was added.':'Unexpected result. Stop and report this check.';
 }else{
  const result=deskTransition(run.data,run.program,action);
  if(!result)return;
  if(action==='cancel')run.cancelled=true;
  run.feedback=result;
  celebrationJustUnlocked=action==='stamp'&&run.data.members[run.data.id]?.balance===run.program.count;
 }
 drawDesk();celebrationJustUnlocked=false;
 root.querySelector('#rehearsal-feedback')?.focus({preventScroll:true});
}

let pilotView=null,pilotPending=false,pilotNeedsRefresh=false,pilotMessage='',pilotEpoch=0;
const pilotNames={join:'Card saved',open:'Checkout opened',stamp:'Paid visit recorded',cancel:'Checkout cancelled',redeem:'Reward redeemed',restart:'New reward cycle'};
let pilotHistoryPage=0;
const pilotHistorySize=5;
function pilotHistory(v){
 if(!v)return '<h2>Ledger history</h2><p>No ledger loaded.</p>';
 const list=Array.isArray(v.events)?v.events:[];
 if(!list.length)return '<h2>Ledger history</h2><p>No checkouts yet. Saving the sample card starts at zero.</p>';
 const total=list.length,pages=Math.ceil(total/pilotHistorySize);
 pilotHistoryPage=Math.min(Math.max(0,pilotHistoryPage),pages-1);
 const first=pilotHistoryPage*pilotHistorySize,last=Math.min(first+pilotHistorySize,total);
 return '<header class="pilot-history-head"><h2>Ledger history</h2><p>Latest '+total+' '+(total===1?'entry':'entries')+'</p></header>'+
 '<ol id="pilot-events" class="pilot-events" start="'+(first+1)+'">'+list.slice(first,last).map(e=>'<li><strong>'+esc(pilotNames[e.action]||'Action recorded')+'</strong><span>'+esc(e.stampCount)+' / '+esc(v.goal)+' stamps</span></li>').join('')+'</ol>'+
 '<nav class="pilot-history-nav" aria-label="Ledger history pages"><span id="pilot-history-range" tabindex="-1" aria-live="polite">'+(first+1)+'–'+last+' of '+total+'</span>'+
 (pages>1?'<div><button type="button" aria-controls="pilot-events" data-pilot-history="-1" '+(first===0?'disabled':'')+'>Newer</button><button type="button" aria-controls="pilot-events" data-pilot-history="1" '+(last===total?'disabled':'')+'>Older</button></div>':'')+'</nav>';
}

function pilotRender(){
 const el=root.querySelector('#pilot-panel');if(!el)return;
 const v=pilotView;
 const ctl=(action,copy,show=true,alt=false)=>show?'<button type="button" class="desk-btn '+(alt?'desk-btn-alt':'')+'" data-pilot="'+action+'" '+(pilotPending||pilotNeedsRefresh&&action!=='refresh'?'disabled':'')+'>'+copy+'</button>':'';
 let controls=ctl('refresh',v?'Refresh balance':'Load ledger',true,true);
 let card='';
 if(v){
  const p={t:templates[1],name:'Flat Out Coffee',reward:'Free regular coffee',color:templates[1].color,count:v.goal,mark:'custom',look:'arcade',branding:''};
  controls=ctl('join','Save sample card',v.phase==='empty')+
   ctl('open','Open checkout',v.balance<v.goal&&['active','stamped'].includes(v.phase))+
   ctl('stamp','Confirm paid visit',v.phase==='checkout')+ctl('cancel','Cancel checkout',v.phase==='checkout',true)+
   ctl('redeem','Redeem sample reward',v.balance===v.goal&&v.phase==='stamped')+
   ctl('restart','Start next reward cycle',v.phase==='redeemed')+controls;
  card=studioFrame(p,{platform:'android',balance:v.balance,redeemed:v.phase==='redeemed'});

 }
 el.innerHTML='<div class="pilot-grid"><section class="desk-panel pilot-main"><span class="rehearsal-role">PRIVATE TEST · FICTIONAL CARD</span><h2>Flat Out Coffee</h2><p>Open this test on a second device signed in to the same ChatGPT account, then refresh it after the first device records a visit.</p><div class="desk-actions pilot-controls">'+controls+'</div><p id="pilot-status" role="status" tabindex="-1">'+esc(pilotMessage||(pilotPending?'Checking the shared balance…':'Ready when you are.'))+'</p><div class="pilot-wallet"><div><strong>Google Wallet</strong><span>Not connected</span></div><p>Visits are recorded in the ledger only.</p></div></section>'+
  '<section class="desk-panel pilot-card"><span class="desk-eyebrow">CUSTOMER CARD · TEST ONLY</span>'+(card?'<div class="studio-frame">'+card+'</div>':'<p>The card appears here when the ledger loads.</p>')+'</section>'+
  '<section class="desk-panel pilot-history">'+pilotHistory(v)+'</section></div>';
}
async function pilotAction(action){
 if(pilotPending)return;
 const epoch=pilotEpoch,isRefresh=action==='refresh',v=pilotView;
 if(!isRefresh&&(!v||pilotNeedsRefresh))return;
 pilotPending=true;pilotMessage=isRefresh?'Checking the shared balance…':'Saving to the shared ledger…';pilotRender();
 try{
  const result=await fetch('/api/pilot-checkout',isRefresh?{cache:'no-store'}:{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,revision:v.revision,checkoutId:v.checkoutId})
  });
  const json=result.headers.get('content-type')?.includes('application/json')?await result.json():null;
  if(epoch!==pilotEpoch)return;
  if(json?.view){pilotView=json.view;pilotNeedsRefresh=false;if(!isRefresh&&result.ok)pilotHistoryPage=0;}else pilotNeedsRefresh=true;
  pilotMessage=result.ok&&json?.view?(isRefresh?'Shared balance is up to date.':(pilotNames[action]||'Saved')+'.'):
   result.status===409?'Nothing extra was added. The shared balance is now up to date.':
   result.status===401?'Sign in to this private Site with ChatGPT, then reload.':
   isRefresh?'Couldn’t load the shared ledger. Try refreshing the balance.':'Couldn’t verify that this was saved. Refresh the balance before retrying.';
 }catch{if(epoch===pilotEpoch){pilotNeedsRefresh=true;pilotMessage=isRefresh?'Couldn’t load the shared ledger. Try refreshing the balance.':'Couldn’t verify that this was saved. Refresh the balance before retrying.';}}
 finally{if(epoch===pilotEpoch){
  pilotPending=false;pilotRender();
  if(!isRefresh)root.querySelector('#pilot-status')?.focus({preventScroll:true});
 }}
}
function pilotPage(){
 pilotEpoch++;pilotView=null;pilotHistoryPage=0;pilotMessage='';pilotPending=false;pilotNeedsRefresh=false;
 queueMicrotask(()=>{if(location.hash==='#dashboard/pilot')pilotAction('refresh');});
 return deskHeading('Shared checkout test','One paid visit. One stamp.','Test a saved balance across devices without sending anything to a customer.',deskLink('Back to rehearsal','rehearsal',true))+'<div id="pilot-panel"></div>';
}

function deskVisitChart(d){
 const week=[];
 for(let i=6;i>=0;i--){
  const t=new Date(deskDay()+'T12:00:00Z');t.setUTCDate(t.getUTCDate()-i);
  week.push({day:t.toISOString().slice(0,10),short:new Intl.DateTimeFormat('en-IE',{weekday:'short',timeZone:'UTC'}).format(t),count:0});
 }
 d.events.filter(e=>e.type==='stamp'&&!e.void).forEach(e=>{const x=week.find(r=>r.day===deskDay(e.time));if(x)x.count++;});
 const max=Math.max(1,...week.map(x=>x.count));
 return '<ol class="desk-visit-chart" aria-label="Confirmed paid visits each day">'+week.map(x=>'<li aria-label="'+esc(x.short)+': '+x.count+' paid visits"><strong>'+x.count+'</strong><div><i style="--level:'+Math.round(x.count/max*100)+'%"></i></div><small>'+esc(x.short)+'</small></li>').join('')+'</ol>';
}
function deskNumbers(d){
 const m=deskMetric(d),rate=m.members?Math.round(m.repeats/m.members*100):null;
 return deskHeading('Practice data','Numbers','Confirmed visits and repeat customers. No revenue projections.')+deskMetrics(d)+
 '<div class="desk-columns number-bento"><article class="desk-panel"><h2>Paid visits by day</h2>'+deskVisitChart(d)+'</article><article class="desk-panel repeat-spot"><h2>Who came back?</h2><strong>'+(rate===null?'—':rate+'%')+'</strong><p>'+m.repeats+' of '+m.members+' saved cards have at least two confirmed visits. This doesn’t tell us what caused the return.</p><div class="desk-bar" role="presentation"><i style="width:'+(rate||0)+'%"></i></div></article></div><article class="desk-panel"><h2>Activity log</h2>'+deskActivity(d,12)+'</article>';
}
function deskShop(d,p){return huhShopRender(d,p,location.hash.split('/')[2]||'overview');}
const sameHuhPerksWordmark=(href)=>'<a class="word desk-wordmark" href="'+href+'" aria-label="HuhPerks home">Huh<span>Perks</span><i>✦</i></a>';
function drawDemoLogin(){
 const p=deskProgram();
 root.innerHTML='<section class="arcade-signin"><header>'+sameHuhPerksWordmark('#home')+'<a href="#home" class="desk-sign-back">Back to HuhPerks</a></header><div class="arcade-signin-layout"><div class="arcade-signin-copy"><h1 tabindex="-1">Back to the till.</h1><p>Open your private demo or make a sample card first.</p><div class="desk-actions"><a class="desk-btn" href="#dashboard/today">Open demo workspace</a><a class="desk-btn desk-btn-alt" href="#maker">Make a demo card</a></div><p class="arcade-signin-note">No sign-in, email or password is collected in this preview.</p></div><div class="arcade-signin-art"><span>HuhPerks counter print</span>'+shopArcadeArt(p)+'<div class="arcade-checks" aria-hidden="true"></div></div></div></section>';
 root.querySelector('h1')?.focus({preventScroll:true});
}
function deskNavLinks(tabs,tab,compact=false){
 return tabs.map(([key,name,ic])=>'<a href="'+deskHref(key)+'" '+(tab===key?'aria-current="page"':'')+'><span class="desk-nav-icon" aria-hidden="true">'+ic+'</span><span>'+(compact&&key==='card'?'Card':name)+'</span></a>').join('');
}
const deskRailIcons={
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 today:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
 customers:'<path d="M15.5 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.9M16 3.2a4 4 0 0 1 0 7.6"/><circle cx="9.3" cy="7" r="4"/>',
 messages:'<path d="M20 5H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3v3l4-3h9a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z"/><path d="M7 11h10"/>',
 card:'<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M3 10h18M7 15h4"/>',
 numbers:'<path d="M3 21h18M6 17v-6m6 6V7m6 10V3"/>',
 shop:'<path d="M4 11v9h16v-9M9 20v-6h6v6M3 10l2-6h14l2 6a2.3 2.3 0 0 1-4.6 0 2.2 2.2 0 0 1-4.4 0 2.2 2.2 0 0 1-4.4 0A2.3 2.3 0 0 1 3 10Z"/>',
 counter:'<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10"/>',
 exit:'<path d="M11 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6m-2-8h12m-5-5 5 5-5 5"/>'
};
const deskRailTabs=deskTabs.filter(t=>t[0]!=='counter');
const deskRailKey='huhperks.sidebar.expanded';
let deskRailExpanded=false, deskRailPrevious=null, deskRailObserver;
try{deskRailExpanded=localStorage.getItem(deskRailKey)==='1';}catch{}
const deskRailIcon=k=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+deskRailIcons[k]+'</svg>';
function deskRailMarkup(active){
 const item=(key,label,href,kind='')=>'<a class="desk-rail-item '+kind+'" href="'+href+'" aria-label="'+label+'"'+(active===key?' aria-current="page"':'')+'>'+deskRailIcon(key)+'<span class="desk-rail-label">'+label+'</span></a>';
 return '<aside class="desk-rail-column"><svg class="desk-rail-shape" aria-hidden="true"><path fill="#15141b" stroke="#474451"/></svg><button class="desk-rail-toggle" type="button" aria-controls="desk-rail-nav" aria-expanded="'+deskRailExpanded+'" aria-label="'+(deskRailExpanded?'Collapse sidebar':'Expand sidebar')+'">'+deskRailIcon('menu')+'<span class="desk-rail-label">Collapse sidebar</span></button><nav id="desk-rail-nav" class="desk-rail-nav" aria-label="Merchant workspace"><span class="desk-rail-selection" aria-hidden="true">'+(active==='counter'?'':deskRailIcon(active))+'</span>'+deskRailTabs.map(([key,label])=>item(key,label,deskHref(key))).join('')+'<div class="desk-rail-actions">'+item('counter','Open counter',deskHref('counter'),'desk-rail-counter')+item('exit','Exit demo','#login','desk-rail-exit')+'</div></nav></aside>';
}
function deskRailBind(active){
 const shell=root.querySelector('.desk-shell'),rail=shell.querySelector('.desk-rail-column'),toggle=rail.querySelector('.desk-rail-toggle'),nav=rail.querySelector('#desk-rail-nav');
 const index=deskRailTabs.findIndex(([key])=>key===active),previous=deskRailPrevious;
 deskRailPrevious=index;
 const path=rail.querySelector('.desk-rail-shape path');
 let offset=46*(previous===null||previous<0||index<0?Math.max(index,0):previous);
 function paint(){
  const w=rail.clientWidth-1,h=rail.clientHeight-1;
  if(w<1||h<1)return;
  const y=nav.offsetTop+offset+23,r=21;
  const edge=index<0?[]:['V',y-37,'C',w,y-20,w-37,y-21,w-37,y,'C',w-37,y+21,w,y+20,w,y+37];
  path.setAttribute('d',['M',r,.5,'H',w-r,'Q',w,.5,w,r,...edge,'V',h-r,'Q',w,h,w-r,h,'H',r,'Q',.5,h,.5,h-r,'V',r,'Q',.5,.5,r,.5,'Z'].join(' '));
  nav.style.setProperty('--rail-offset',offset+'px');
 }
 nav.toggleAttribute('data-selected',index>=0);
 deskRailObserver?.disconnect();
 if(typeof ResizeObserver==='function'){deskRailObserver=new ResizeObserver(paint);deskRailObserver.observe(rail);}
 paint();
 if(index>=0&&previous!==null&&previous>=0&&previous!==index&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const from=offset,start=performance.now();
  function slide(now){
   if(!rail.isConnected)return;
   const t=Math.max(0,Math.min(1,(now-start)/245));offset=from+(index*46-from)*(1-(1-t)**3);
   paint();if(t<1)requestAnimationFrame(slide);
  }
  requestAnimationFrame(slide);
 }else{offset=Math.max(index,0)*46;paint();}
 toggle.addEventListener('click',()=>{
  deskRailExpanded=!deskRailExpanded;
  shell.toggleAttribute('data-rail-expanded',deskRailExpanded);
  toggle.setAttribute('aria-expanded',String(deskRailExpanded));
  toggle.setAttribute('aria-label',deskRailExpanded?'Collapse sidebar':'Expand sidebar');
  try{localStorage.setItem(deskRailKey,deskRailExpanded?'1':'0');}catch{}
 });
}

function drawDesk(focus=false){
 const route=(location.hash.split('/')[1]||'today'),d=getDesk(),p=deskProgram(),pages={program:programmePage,today:deskToday,counter:typeof huhOpsCounter==='function'?huhOpsCounter:deskCounter,customers:typeof huhOpsCustomers==='function'?huhOpsCustomers:deskCustomers,customer:deskCustomer,messages:deskMessages,card:deskCard,numbers:typeof huhOpsNumbers==='function'?huhOpsNumbers:deskNumbers,shop:deskShop,poster:hpPosterPage,rehearsal:deskRehearsal,pilot:pilotPage};
 const tab=deskHas(pages,route)?route:'today';
 if(tab!=='customers'&&typeof hpOpsCustomerRoute!=='undefined')hpOpsCustomerRoute='';
 if(!d.config?.hpRamInitialized&&['customers','counter'].includes(tab)){
  const previous=d.id;
  hpEnsureRam(d,!deskMember(d,previous));
  d.config??={};d.config.hpRamInitialized=true;putDesk();
 }
 const scan=tab==='counter'&&location.hash===hpPracticeRoutes.counter;
 if(scan&&d.id!==hpPracticeMember.id){hpEnsureRam(d,true);deskNotice='Ram found from the practice QR. A scan does not award a stamp.';}

 const cardPart=tab==='card'?location.hash.split('/')[2]||'home':'';
 if(cardPart==='home')pages.card=deskCardHome;
 if(cardPart==='join')pages.card=deskJoinPage;
 if(cardPart==='full'){celebrationDraft=fullStored(p);fullStage='reveal';pages.card=(_d,p)=>deskFullCard(p);}
 const quick=deskTabs.filter(t=>['today','counter','customers','card'].includes(t[0]));
 const more=deskTabs.filter(t=>['messages','numbers','shop'].includes(t[0]));
 const navTab=tab==='customer'?'customers':tab==='poster'?'shop':tab==='program'?'card':['rehearsal','pilot'].includes(tab)?'counter':tab;
 const shopName=esc(p.name);
 root.innerHTML='<div class="desk-shell dark-desk'+(tab==='card'||tab==='program'?' studio-editorial-page':['shop','poster'].includes(tab)?' studio-editorial-page shop-reference-page':'')+'"'+(deskRailExpanded?' data-rail-expanded':'')+'><div class="dark-main"><header class="arcade-deck"><div class="arcade-deck-inner"><div class="arcade-deck-mast"><div class="arcade-deck-brand">'+sameHuhPerksWordmark('#dashboard/today')+'<span class="arcade-deck-identity"><span class="arcade-deck-shop-mark" aria-hidden="true">'+hpMerchantBranding(p)+'</span><span class="arcade-deck-shop" title="'+shopName+'">'+shopName+'</span></span></div><div class="arcade-deck-meta">'+deskLink('Open counter','counter')+'</div></div><nav class="arcade-deck-nav" aria-label="Merchant workspace">'+deskNavLinks(deskTabs,navTab)+'</nav><nav class="arcade-deck-mobile" aria-label="Merchant workspace">'+deskNavLinks(quick,navTab,true)+'<details class="dark-more"><summary '+(more.some(t=>t[0]===navTab)?'data-active':'')+'><span class="desk-nav-icon" aria-hidden="true">···</span><span>More</span></summary><div>'+deskNavLinks(more,navTab)+'</div></details></nav></div></header><div class="desk-sidebar-layout">'+deskRailMarkup(navTab)+'<div class="desk-workarea" data-desk-page="'+tab+'"><div class="desk-content"><div class="desk-notice" '+(deskNotice?'':'hidden')+' role="status">'+esc(deskNotice)+'</div>'+pages[tab](d,p)+'</div></div></div><footer class="desk-foot"><a href="#home">Back to the HuhPerks site</a><span>Private practice workspace</span></footer></div></div>';

 deskRailBind(navTab);
 if(tab==='today'){runQrSpray();setupTodayBrandMotion();}
 if(tab==='shop'&&location.hash==='#dashboard/shop/details/phone')requestAnimationFrame(()=>document.getElementById('phone-setup')?.scrollIntoView({block:'center',behavior:'instant'}));
 if(tab==='card'){
  updateStudioPreview();
  const f=root.querySelector('#desk-card-form');
  if(f&&cardPart==='kinds')studioShowPanel(f,'kind',false);
  else if(f&&cardPart==='design'&&location.hash.split('/')[3]==='reward')studioShowPanel(f,'reward',false);
 }
 if(cardPart==='full')celebrationPaint();
 if(tab==='program'){const f=root.querySelector('#programme-form'),setup=root.querySelector('#programme-setup');if(f)programmePaint(f);else if(setup)programmeSetupPaint(setup);}
 if(focus)root.querySelector('h1')?.focus({preventScroll:true});
}
document.addEventListener('click',e=>{
 const menu=root.querySelector('.dark-more[open]');
 if(menu&&(!menu.contains(e.target)||e.target.closest('a')))menu.open=false;
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const menu=root.querySelector('.dark-more[open]');if(menu){menu.open=false;menu.querySelector('summary')?.focus();}}});
function deskTransition(d,p,type,options={}){
 const id=d.id,m=d.members[id],t=d.open,c=t?.id===id?t:null;
 let feedback=''; 
 if(type==='join'&&!m){d.members[id]={balance:0,visits:0,cycle:1,redeemed:false};deskEvent(d,'join',id);feedback='Sample card saved. No stamp added.';}
 if(type==='checkout'&&m&&!m.redeemed&&m.balance<p.count&&t?.status!=='ready'){d.open={id,serial:d.sequence++,status:'ready'};feedback='Checkout is open. Confirm after payment.';}
 if(type==='cancel'&&t?.status==='ready'){d.open=null;feedback='Checkout cancelled. No stamp was added.';}
 const quantity=options.quantity??1;
 if(type==='stamp'&&m&&c?.status==='ready'&&!m.redeemed&&[1,2,3].includes(quantity)&&m.balance+quantity<=p.count){c.status='stamped';m.balance+=quantity;m.visits++;deskEvent(d,'stamp',id,{serial:c.serial,cycle:m.cycle,quantity,balanceAfter:m.balance,goal:p.count,cents:options.cents??null,currency:options.currency??null});feedback=m.balance===p.count?'Stamp'+(quantity===1?'':'s')+' added. A reward is ready.':(quantity===1?'One stamp':quantity+' stamps')+' added for checkout #'+c.serial+'.';}
 if(type==='undo'&&m&&!m.redeemed){const e=d.events.find(e=>e.type==='stamp'&&e.id===id&&!e.void&&e.cycle===m.cycle);if(e){e.void=true;m.balance=Math.max(0,m.balance-(e.quantity||1));m.visits=Math.max(0,m.visits-1);if(c&&c.serial===e.serial)c.status='void';deskEvent(d,'void',id,{serial:e.serial});feedback='Last stamp voided and recorded.';}}
 if(type==='redeem'&&m&&!m.redeemed&&m.balance>=p.count){m.redeemed=true;m.nextBonus=fullStored(p).bonus;deskEvent(d,'redeem',id,{cycle:m.cycle});feedback='Reward redeemed once for this card cycle.';}
 if(type==='cycle'&&m?.redeemed){
  m.balance=Math.min(p.count-1,Math.max(0,Number(m.nextBonus)||0));delete m.nextBonus;m.redeemed=false;m.cycle++;
  if(c)d.open=null;
  deskEvent(d,'cycle',id,{bonus:m.balance});
  feedback=m.balance?'New reward cycle started with '+m.balance+' thank-you '+(m.balance===1?'stamp.':'stamps.'):'New reward cycle started. Previous visits are retained.';
 }
 return feedback;
}
function deskMutation(type,b){
 const feedback=deskTransition(getDesk(),deskProgram(),type);
 if(!feedback)return;
 if(type==='stamp'||type==='redeem')burst(b);
 celebrationJustUnlocked=type==='stamp'&&getDesk().members[getDesk().id]?.balance===deskProgram().count;
 deskNotice=feedback;putDesk();drawDesk();celebrationJustUnlocked=false;root.querySelector('.desk-notice')?.setAttribute('tabindex','-1');root.querySelector('.desk-notice')?.focus({preventScroll:true});
}
document.addEventListener('click',e=>{
 const brandDownload=e.target.closest('[data-brand-download]');
 if(brandDownload){e.preventDefault();downloadTodayBrandGif(brandDownload);return;}
 const slot=e.target.closest('#studio-frame [data-studio-slot]');
 if(slot){studioTapSlot(slot);return;}
 const b=e.target.closest('button');
 if(!b||!location.hash.startsWith('#dashboard'))return;
 if(location.hash==='#dashboard/card/full'){
  const feedback=root.querySelector('#celebration-feedback');
  if(['apple','android'].includes(b.dataset.celebrationWallet)){
   celebrationPlatform=b.dataset.celebrationWallet;
   const p=studioAppearance(deskProgram());
   root.querySelector('#full-wallet-frame').innerHTML=fullWalletContent(p);
   fullStage='card';celebrationPaint();return;
  }
  if(b.dataset.celebrationChoice&&deskHas(celebrationOptions,b.dataset.celebrationChoice)){
   celebrationDraft.effect=b.dataset.celebrationChoice;
   root.querySelector('#full-wallet-frame').innerHTML=fullWalletContent(studioAppearance(deskProgram()));
   fullStage='reveal';celebrationPaint(true);
   feedback.textContent='Unsaved effect.';return;
  }
  if(b.hasAttribute('data-celebration-replay')){
   fullStage='reveal';celebrationPaint(true,true);
   if(innerWidth<780)root.querySelector('.reward-phone').scrollIntoView({block:'start'});return;
  }
  if(b.hasAttribute('data-reward-dismiss')){fullStage='card';celebrationPaint();root.querySelector('.full-play-moment')?.focus({preventScroll:true});return;}
  if(b.dataset.rewardBonus){
   celebrationDraft.bonus=Math.max(0,Math.min(deskProgram().count-1,3,celebrationDraft.bonus+Number(b.dataset.rewardBonus)));celebrationPaint();return;
  }
  if(b.dataset.rewardToken&&deskHas(rewardTokens,b.dataset.rewardToken)){
   const f=root.querySelector('#reward-message'),from=f.selectionStart,to=f.selectionEnd,token='{'+b.dataset.rewardToken+'}';
   if(f.value.length-(to-from)+token.length>200){feedback.textContent='There’s no room for that placeholder. Shorten the message first.';return;}
   f.setRangeText(token,from,to,'end');f.dispatchEvent(new Event('input',{bubbles:true}));f.focus();return;
  }
 }

 if(b.dataset.pilotHistory&&location.hash==='#dashboard/pilot'&&pilotView){
  const step=Number(b.dataset.pilotHistory);if(step!==1&&step!==-1)return;
  pilotHistoryPage+=step;pilotRender();
  const next=root.querySelector('[data-pilot-history="'+step+'"]:not([disabled])')||root.querySelector('#pilot-history-range');
  next?.focus({preventScroll:true});return;
 }
 if(b.dataset.pilot&&location.hash==='#dashboard/pilot'){pilotAction(b.dataset.pilot);return;}
 if(b.dataset.rehearse&&location.hash==='#dashboard/rehearsal'){changeRehearsal(b.dataset.rehearse);return;}
 const d=getDesk();
 if(b.hasAttribute('data-studio-remove-photo')){
  const f=b.closest('#desk-card-form');
  if(f){studioPhotoRead++;studioPhotoDraft='';f.elements.designSource.value='gallery';f.querySelector('#studio-photo-upload').value='';f.querySelector('#studio-photo-info').textContent='Photo removed from this draft. Save to keep the change.';updateStudioPreview();}return;
 }
 if(b.dataset.openStudioPanel){
  const f=b.closest('#desk-card-form');if(f)studioShowPanel(f,b.dataset.openStudioPanel);return;
 }
 if(b.hasAttribute('data-studio-next')){
  const f=b.closest('#desk-card-form'), i=f?studioSections.findIndex(x=>x[0]===f.dataset.studioView):-1;
  if(i>=0&&i<studioSections.length-1)studioShowPanel(f,studioSections[i+1][0]);return;
 }
 if(b.hasAttribute('data-studio-art-follow')){
  const f=b.closest('#desk-card-form');if(!f)return;
  f.elements.logoMark.value='business';updateStudioPreview();
  f.querySelector('#studio-art-link-status').setAttribute('role','status');return;
 }
 if(b.dataset.studioStampStep){const f=b.closest('#desk-card-form');if(f)studioStepStamp(f,b.dataset.studioStampStep==='-1'?-1:1);return;}
 if(b.dataset.studioSymbol){const f=b.closest('#desk-card-form');if(f)studioSelectStamp(f,b.dataset.studioSymbol);return;}
 if(b.dataset.studioReward||b.dataset.studioBadge||b.dataset.studioArtMode||b.hasAttribute('data-studio-full')||b.id==='studio-remove-logo'){
  const f=b.closest('#desk-card-form');if(!f)return;
  if(b.dataset.studioReward){f.elements.reward.value=b.dataset.studioReward;studioSampleBalance=null;}
  if(b.dataset.studioBadge)f.elements.designBadge.value=b.dataset.studioBadge;
  if(b.dataset.studioArtMode){if(b.dataset.studioArtMode==='photo'&&f.elements.designMode.value!=='photo')studioLastPattern=f.elements.designMode.value;f.elements.designMode.value=b.dataset.studioArtMode==='photo'?'photo':studioLastPattern;}
  if(b.hasAttribute('data-studio-full'))studioSampleBalance=studioDraft(deskProgram(),f).count;
  if(b.id==='studio-remove-logo'){studioLogoRead++;studioLogoDraft='';if(f.elements.logoMark.value==='upload')f.elements.logoMark.value='business';f.querySelector('#studio-logo-upload').value='';f.querySelector('#studio-logo-info').textContent='Logo removed from this draft.';f.querySelector('#studio-logo-upload').focus();}
  updateStudioPreview();return;
 }
 if(b.dataset.designPalette){
  const f=b.closest('#desk-card-form'),p=cardPalettes.find(r=>r[0]===b.dataset.designPalette);
  if(f&&p){
   f.elements.designBase.value=p[2];f.elements.designLine.value=p[3];f.elements.designFill.value=p[4];
   f.elements.designLink.checked=false;f.elements.designFillOn.checked=true;updateStudioPreview();
  }return;
 }
 if(b.dataset.designMode){
  const f=b.closest('#desk-card-form');
  if(f){f.elements.designMode.value=b.dataset.designMode; updateStudioPreview();}return;
 }
 if(b.dataset.hpOpsCustomerGroup){const href=hpOpsCustomerGroupHref(b.dataset.hpOpsCustomerGroup,deskCustomerSamples);if(location.hash!==href)location.hash=href;return;}
 if(b.hasAttribute('data-customer-fixtures')&&root.querySelector('#hp-ops-customer-results')){location.hash=hpOpsCustomerGroupHref('all',!deskCustomerSamples);return;}
 if(b.hasAttribute('data-customer-fixtures')){deskCustomerSamples=!deskCustomerSamples;deskCustomerPage=1;deskFilter='all';deskSearch='';drawDesk(true);root.querySelector('[data-customer-fixtures]')?.focus();return;}
 if(b.dataset.customerPage){deskCustomerPage+=Number(b.dataset.customerPage);const e=root.querySelector('#desk-members');if(e)e.innerHTML=deskRows(d,deskProgram());(e?.querySelector('[data-customer-page="'+b.dataset.customerPage+'"]:not(:disabled)')||e?.querySelector('[data-customer-page]:not(:disabled)'))?.focus();return;}
 if(b.hasAttribute('data-brand-replay')){runTodayBrandMotion();return;}
 if(b.hasAttribute('data-spray-replay')){runQrSpray();return;}
 if(b.dataset.deskAction){if(b.dataset.deskAction==='print')print();else deskMutation(b.dataset.deskAction,b);return;}
 if(b.dataset.studioJump==='editor'){const f=root.querySelector('#desk-card-form');if(f)studioShowPanel(f,'overview');return;}
 if(b.dataset.studioJump){const to=root.querySelector(b.dataset.studioJump==='editor'?'#desk-card-form h2':'#studio-frame');to?.scrollIntoView({block:'start'});to?.focus({preventScroll:true});return;}
 if(b.dataset.studioColor){const f=b.closest('#desk-card-form');if(f){f.elements.color.value=b.dataset.studioColor;updateStudioPreview();}return;}
 if(b.dataset.cardPreview){deskCardView=b.dataset.cardPreview;updateStudioPreview();return;}
 if(b.dataset.deskPerson){if(d.id!==b.dataset.deskPerson&&d.open?.status==='ready'){deskNotice='Finish this checkout or switch back to it before opening another.';}else{deskNotice='';}d.id=b.dataset.deskPerson;putDesk();drawDesk();root.querySelector('[data-desk-person="'+d.id+'"]')?.focus();return;}
 if(b.dataset.deskOpenPerson){d.id=b.dataset.deskOpenPerson;putDesk();if(location.hash==='#dashboard/counter'){deskNotice='';drawDesk(true);}else location.hash='dashboard/counter';return;}
 if(b.dataset.deskFilter){deskFilter=b.dataset.deskFilter;deskCustomerPage=1;drawDesk();root.querySelector('[data-desk-filter="'+deskFilter+'"]')?.focus();return;}
 if(b.dataset.deskMessage){const samples={winback:'Fancy another visit? Your stamp card is ready when you are.',reward:'Your reward is ready. Show your card next time you’re in.',news:'A little something new at the shop. Pop by when it suits you.'};const t=root.querySelector('#desk-message-form textarea');t.value=samples[b.dataset.deskMessage];root.querySelector('#desk-lock-text').textContent=t.value;t.focus();}
});
document.addEventListener('input',e=>{const n=e.target;
 if(n.closest('#desk-card-form')){if(n.id==='studio-count-range')n.form.elements.count.value=n.value;if(n.name==='reward'||n.name==='count'||n.id==='studio-count-range')studioSampleBalance=null;updateStudioPreview();}
 if(n.id==='desk-search'){deskSearch=n.value;deskCustomerPage=1;const x=root.querySelector('#desk-members');if(x)x.innerHTML=deskRows(getDesk(),deskProgram());}
 if(n.matches('#desk-message-form textarea'))root.querySelector('#desk-lock-text').textContent=n.value||'Your draft will appear here.';
});
document.addEventListener('change',e=>{
 if(e.target.id==='studio-photo-upload'&&e.target.form?.id==='desk-card-form'){
  const input=e.target,file=input.files[0], msg=root.querySelector('#studio-photo-info'), seq=++studioPhotoRead;
  if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5242880){
   input.value='';msg.textContent='Choose a PNG, JPG or WebP under 5 MB.';return;
  }
  const reader=new FileReader(), image=new Image();
  image.onload=()=>{
   if(seq!==studioPhotoRead||!input.isConnected)return;
   const f=input.form, canvas=document.createElement('canvas'), k=Math.min(1,1032/Math.max(image.width,image.height));
   canvas.width=Math.max(1,Math.round(image.width*k));canvas.height=Math.max(1,Math.round(image.height*k));
   const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const payload=canvas.toDataURL('image/webp',.78);
   if(!cardImageSafe(payload)){msg.textContent='This image is too detailed. Try a smaller picture.';return;}
   studioPhotoDraft=payload;f.elements.designSource.value='upload';updateStudioPreview();
   msg.textContent='Photo ready. Save to keep it in this browser.';
  };
  image.onerror=()=>{if(seq===studioPhotoRead&&input.isConnected)msg.textContent='This photo couldn’t be opened.';};
  reader.onload=()=>{if(seq===studioPhotoRead&&input.isConnected)image.src=String(reader.result);};reader.onerror=image.onerror;reader.readAsDataURL(file);return;
 }
 if(e.target.id==='studio-logo-upload'&&e.target.form?.id==='desk-card-form'){
  const input=e.target,seq=++studioLogoRead,msg=input.form.querySelector('#studio-logo-info');
  readStudioLogo(input,()=>seq===studioLogoRead&&input.isConnected,value=>{studioLogoDraft=value;input.form.elements.logoMark.value='upload';updateStudioPreview();},msg);return;
 }
 if(e.target.closest('#desk-card-form'))updateStudioPreview();if(e.target.id!=='desk-customer-sort')return;deskCustomerSort=e.target.value;deskCustomerPage=1;const list=root.querySelector('#desk-members');if(list)list.innerHTML=deskRows(getDesk(),deskProgram());});
document.addEventListener('reset',e=>{if(e.target.id==='desk-card-form'){studioLogoDraft=null;studioLogoRead++;studioPhotoDraft=null;studioPhotoRead++;requestAnimationFrame(()=>{updateStudioPreview();const msg=root.querySelector('#studio-save-status');if(msg)msg.textContent='Unsaved edits discarded.';});}});
document.addEventListener('submit',e=>{const f=e.target;
 if(f.id==='desk-card-form'){
  e.preventDefault();
  const invalid=Array.from(f.elements).find(el=>el.willValidate&&!el.validity.valid);
  if(invalid){studioShowPanel(f,invalid.closest('[data-studio-panel]')?.dataset.studioPanel,false);invalid.reportValidity();return;}
  const next=studioDraft(deskProgram(),f),where=state.location;
  if(!state.tpl)selectTemplate(next.t);
  Object.assign(state,{shop:next.name,reward:next.reward,count:next.count,color:next.color,look:next.look,mark:next.mark,logoMark:next.logoMark,location:where,cardDesign:next.design});logo=next.branding;studioLogoDraft=null;studioLogoRead++;f.querySelector('#studio-logo-upload').value='';f.querySelector('#studio-logo-info').textContent=logo?'Logo saved in this browser.':'No logo added.';const didSave=save();
  studioPhotoDraft=null;studioPhotoRead++;
  f.querySelector('#studio-photo-upload').value='';
  f.querySelector('#studio-photo-info').textContent=next.design.upload?'Photo saved to this browser.':'PNG, JPG or WebP up to 5 MB. The photo stays in this browser.';

  for(const [k,v] of Object.entries({designMode:next.design.mode,designBase:next.design.base,designLine:next.design.line,designFill:next.design.fill||next.color,designStrength:next.design.opacity,designShade:next.design.shade,designCrop:next.design.crop,designSource:next.design.own?'upload':'gallery',designPhoto:next.design.photo,designBadge:next.design.badge,name:next.name,reward:next.reward,count:next.count,color:next.color,look:next.look,mark:next.mark,logoMark:next.logoMark})){
   const el=f.elements.namedItem(k);el.value=v;el.defaultValue=v;
   if(el.tagName==='SELECT')for(const o of el.options)o.defaultSelected=o.value===v;
  }
  for(const [k,v] of Object.entries({designLink:next.design.same,designFillOn:!!next.design.fill,designWatermark:next.design.watermark})){f.elements[k].checked=v;f.elements[k].defaultChecked=v;}
  updateStudioPreview();const label=root.querySelector('.arcade-deck-shop');if(label){label.textContent=next.name;label.title=next.name;const mark=root.querySelector('.arcade-deck-shop-mark');if(mark)mark.innerHTML=hpMerchantBranding(next);}root.querySelector('#studio-save-status').textContent=didSave?'Saved for this browser’s practice workspace.':'Could not save this design to browser storage. Nothing was published.';return;
 }
if(!['desk-message-form','desk-shop-form','desk-options-form'].includes(f.id))return;e.preventDefault();const fd=new FormData(f), d=getDesk();
 if(f.id==='desk-message-form'){const message=String(fd.get('text')||'').trim();if(!message)return;d.drafts=[{text:message.slice(0,180),audience:String(fd.get('audience')||'all')}];putDesk();deskNotice='Draft saved in this browser. Nothing was sent.';}
 else if(f.id==='desk-options-form'){const n=Number(fd.get('reviewAfter'));if(!Number.isInteger(n)||n<1||n>30)return;d.config={...d.config,reviewAfter:n,bonus:Number(fd.get('bonus'))===1?1:0};putDesk();deskNotice='Pilot preferences saved. Nothing was activated.';}
 else {const name=String(fd.get('name')||'').trim();if(!name)return;state.shop=name.slice(0,45);state.location=String(fd.get('location')||'').trim().slice(0,45);const reg=String(fd.get('region')||'ie');if(deskHas(deskRegions,reg)){d.config={...d.config,region:reg};putDesk();}save();deskNotice='Practice shop details saved.';}
 drawDesk(true);
});
