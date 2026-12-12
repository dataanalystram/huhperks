/*
 * Card Kind showcase. Motion reference: 21st.dev Coverflow Carousel.
 * Original, dependency-free graphics and interaction. Only the existing
 * stamp-card engine is active. Browsing never changes a customer or pass.
 */
const studioKindTypes=[
 ['stamps','Stamps','One stamp per qualifying visit. Fill the card to unlock the reward.','CURRENT CARD',''],
 ['wheel','Spin to win','A full card would unlock a prize reveal.','EXAMPLE PRIZES','Reward wheel'],
 ['points','Points','A balance that would grow with qualifying purchases.','EXAMPLE BALANCE','240 pts'],
 ['levels','Levels','More visits would move a member into a new tier.','EXAMPLE TIER','Regular'],
 ['prepaid','Prepaid','A prepaid balance could be used on later visits.','EXAMPLE BALANCE','€20.00'],
 ['membership','Membership','A recurring allowance could cover a set number of visits.','EXAMPLE ALLOWANCE','4 visits'],
 ['pack','Visit pack','A bundle could track a fixed number of visits or classes.','EXAMPLE REMAINING','5 of 10'],
 ['coupon','Coupon','A single-use offer could reward the next visit.','EXAMPLE OFFER','20% off']
];
let studioKindIndex=0, studioKindPointer=null, studioKindIgnoreUntil=0;
function studioKindArt(p,i){
 const [id,title,_description,kicker,value]=studioKindTypes[i];
 const n=Math.min(3,p.count-1);
 const badge='<span class="kind-pass-logo">'+(p.branding?'<img src="'+esc(p.branding)+'" alt="">':studioGlyph(stampSymbols[p.t.id]||stampSymbols.custom))+'</span>';
 const stamp=id==='stamps'?renderStampArt({...p.t,mark:p.mark==='custom'?undefined:p.mark},p.color,p.look,n,p.count,false,undefined,p.design,p.name,p.branding):'';
 const shape={
  wheel:'<div class="kind-wheel" aria-hidden="true"></div>',
  points:'<div class="kind-coin-stack" aria-hidden="true"><i></i><i></i><i></i></div>',
  levels:'<div class="kind-tier-art" aria-hidden="true"><i></i><i></i><i></i><i></i></div>',
  prepaid:'<div class="kind-mag-stripe" aria-hidden="true"></div>',
  membership:'<div class="kind-member-badge" aria-hidden="true">M</div>',
  pack:'<div class="kind-pack-pips" aria-hidden="true">'+Array.from({length:10},(_,i)=>'<i'+(i<5?' data-checked':'')+'></i>').join('')+'</div>',
  coupon:'<div class="kind-perf" aria-hidden="true"></div>'
 }[id]||'';
 const body=id==='stamps'?'<div class="kind-stamp-art">'+stamp+'</div><div class="kind-art-values"><div><small>REWARD</small><strong>'+esc(p.reward)+'</strong></div><div><small>TO GO</small><strong>'+(p.count-n)+'</strong></div></div>':
 '<div class="kind-example-art"><span>'+kicker+'</span><strong>'+value+'</strong>'+shape+'</div>';
 const code=id==='stamps'?'<span class="kind-demo-code">'+studioSampleQR+'</span>':'<span class="kind-example-ticket">'+studioGlyph(stampSymbols[id==='coupon'?'gift':id==='points'?'bolt':'custom'])+'</span>';
 const colour=id==='stamps'?(p.design.mode==='legacy'?'#181c24':p.design.base):'';
 return '<span class="kind-pass-face"'+(colour?' style="--kind-active-base:'+colour+';--kind-active-ink:'+cardTextInk(colour)+'"':'')+' aria-hidden="true"><span class="kind-pass-head">'+badge+'<strong>'+esc(p.name)+'</strong><span>'+title+(id==='stamps'?'<b>'+n+' / '+p.count+'</b>':'')+'</span></span>'+body+'<span class="kind-pass-footer">'+code+'<small>'+ (id==='stamps'?'SAMPLE PASS · NOT SCANNABLE':'CONCEPT CARD · PREVIEW ONLY')+'</small></span></span>';
}
function studioKindChooser(p){
 return '<div class="studio-kind-gallery" role="region" aria-label="Card type carousel"><p class="studio-kind-deck-intro">Explore the card formats. Your stamp card stays active while you browse.</p><div class="studio-kind-scene" aria-label="Card previews" tabindex="0">'+studioKindTypes.map(([k,t],i)=>'<button type="button" class="studio-kind-pass" data-studio-kind-card="'+i+'" data-kind-type="'+k+'" aria-label="Preview '+esc(t)+'" '+(i===0?'aria-current="true"':'tabindex="-1"')+'>'+studioKindArt(p,i)+'</button>').join('')+'</div>'+
 '<div class="studio-kind-meta"><div aria-live="polite" aria-atomic="true"><span id="studio-kind-state" class="studio-kind-label">Your card now</span><strong id="studio-kind-name">Stamps</strong><p id="studio-kind-description">'+studioKindTypes[0][2]+'</p></div><div class="studio-kind-nav"><button type="button" class="studio-kind-arrow" data-studio-kind-step="-1" aria-label="Previous card type">‹</button><button type="button" class="desk-btn" data-studio-keep-stamps>Keep stamp card</button><button type="button" class="studio-kind-arrow" data-studio-kind-step="1" aria-label="Next card type">›</button></div><a class="desk-btn studio-kind-configure" id="studio-kind-configure" href="#dashboard/card" hidden>Configure demo card</a><div class="studio-kind-dots" role="group" aria-label="Jump to a card type">'+studioKindTypes.map(([k,t],i)=>'<button type="button" data-studio-kind-dot="'+i+'" aria-label="'+esc(t)+' card" title="'+esc(t)+'"></button>').join('')+'</div><p class="studio-kind-note">Configure other formats in their own sample checkout. Stamps stays active.</p></div></div>';
}
function studioKindPaint(f,p){
 const stage=f.querySelector('.studio-kind-gallery');
 if(!stage||f.dataset.studioView!=='kind')return;
 const [key,title,description]=studioKindTypes[studioKindIndex],total=studioKindTypes.length;
 const nextKey=JSON.stringify([p.name,p.count,p.reward,p.color,p.design,p.look,p.mark,p.branding]);
 const refresh=stage.dataset.artSignature!==nextKey;
 if(refresh)stage.dataset.artSignature=nextKey;
 stage.dataset.kindSelected=key;
 for(const b of stage.querySelectorAll('[data-studio-kind-card]')){
  const i=+b.dataset.studioKindCard;
  let d=i-studioKindIndex;if(d>total/2)d-=total;if(d<-total/2)d+=total;
  b.dataset.position=String(d);
  b.tabIndex=d===0?0:-1;
  if(d===0)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');
  b.setAttribute('aria-hidden',String(Math.abs(d)>2));
  if(refresh)b.innerHTML=studioKindArt(p,i);
 }
 stage.querySelector('#studio-kind-state').textContent=key==='stamps'?'Your card now':'Design preview';
 stage.querySelector('#studio-kind-name').textContent=title;
 stage.querySelector('#studio-kind-description').textContent=description;
 stage.querySelector('[data-studio-keep-stamps]').textContent=key==='stamps'?'Keep stamp card':'Keep using stamps';
 const open=stage.querySelector('#studio-kind-configure');
 open.hidden=key==='stamps';
 if(key!=='stamps'){open.href='#dashboard/program/'+key;open.textContent='Set up '+title+' demo';}
 for(const b of stage.querySelectorAll('[data-studio-kind-dot]'))b.setAttribute('aria-pressed',String(+b.dataset.studioKindDot===studioKindIndex));
}
function studioChooseKind(f,index,focusCard=false){
 if(f?.dataset.studioView!=='kind'||!Number.isInteger(index))return;
 studioKindIndex=(index+studioKindTypes.length)%studioKindTypes.length;
 updateStudioPreview();
 if(focusCard)f.querySelector('[data-studio-kind-card="'+studioKindIndex+'"]')?.focus({preventScroll:true});
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-studio-kind-step],[data-studio-kind-card],[data-studio-kind-dot],[data-studio-keep-stamps]');
 if(!b)return;
 const f=b.closest('#desk-card-form');
 if(b.hasAttribute('data-studio-keep-stamps')){studioShowPanel(f,'overview');return;}
 if(b.dataset.studioKindCard!==undefined&&performance.now()<studioKindIgnoreUntil){e.preventDefault();return;}
 const index=b.dataset.studioKindStep?studioKindIndex+Number(b.dataset.studioKindStep):Number(b.dataset.studioKindCard??b.dataset.studioKindDot);
 studioChooseKind(f,index);
});
document.addEventListener('keydown',e=>{
 const stage=e.target.closest?.('.studio-kind-gallery');
 if(!stage||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 e.preventDefault();
 const i=e.key==='Home'?0:e.key==='End'?studioKindTypes.length-1:studioKindIndex+(e.key==='ArrowRight'?1:-1);
 studioChooseKind(stage.closest('#desk-card-form'),i,!!e.target.closest('[data-studio-kind-card]'));
});
document.addEventListener('pointerdown',e=>{
 const scene=e.target.closest?.('.studio-kind-scene');
 if(scene&&e.isPrimary&&(e.pointerType!=='mouse'||e.button===0))studioKindPointer={id:e.pointerId,x:e.clientX,y:e.clientY,f:scene.closest('#desk-card-form')};
});
document.addEventListener('pointercancel',e=>{if(studioKindPointer?.id===e.pointerId)studioKindPointer=null;});
document.addEventListener('pointerup',e=>{
 const t=studioKindPointer;if(!t||t.id!==e.pointerId)return;studioKindPointer=null;
 const dx=e.clientX-t.x,dy=e.clientY-t.y;
 if(Math.abs(dx)>=45&&Math.abs(dx)>Math.abs(dy)*1.25){
  studioKindIgnoreUntil=performance.now()+350;studioChooseKind(t.f,studioKindIndex+(dx<0?1:-1));
 }
});
