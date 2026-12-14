/*
 * Card Kind showcase. Motion reference: 21st.dev Coverflow Carousel.
 * Original, dependency-free graphics and interaction. Only the existing
 * stamp-card engine is active. Browsing never changes a customer or pass.
 */
const studioKindTypes=[
 ['stamps','Stamps','One stamp per qualifying visit. Fill the card to unlock the reward.','CURRENT CARD',''],
 ['challenge','Challenge','A daily check-in keeps a streak going. Finish the challenge to earn the reward.','DAY','12 / 30'],
 ['wheel','Spin to win','A full card would unlock a prize reveal.','EXAMPLE PRIZES','Reward wheel'],
 ['points','Points','A balance that would grow with qualifying purchases.','EXAMPLE BALANCE','240 pts'],
 ['levels','Levels','More visits would move a member into a new tier.','EXAMPLE TIER','Regular'],
 ['prepaid','Prepaid','A prepaid balance could be used on later visits.','EXAMPLE BALANCE','€20.00'],
 ['membership','Membership','A recurring allowance could cover a set number of visits.','EXAMPLE ALLOWANCE','4 visits'],
 ['pack','Visit pack','A bundle could track a fixed number of visits or classes.','EXAMPLE REMAINING','5 of 10'],
 ['coupon','Coupon','A single-use offer could reward the next visit.','EXAMPLE OFFER','20% off']
];
let studioKindIndex=0, studioKindPointer=null, studioKindIgnoreUntil=0;
const studioKindSample={
 challenge:['Day','12 / 30',[['Today','Check in'],['To go','18 days']]],
 wheel:['Stamps','3 / 8',[['Prizes','Spin for a treat'],['To go','5 to go']]],
 points:['Points','240',[['Next reward','Free coffee'],['To go','10 points']]],
 levels:['Level','Regular',[['Your perk','Free size upgrade'],['Next level','2 visits']]],
 prepaid:['Balance','€20.00',[['Top up','10% extra'],['Pay','With balance']]],
 membership:['Visits left','4',[['Plan','Monthly club'],['Renews','1 Jan']]],
 pack:['Visits left','5 / 10',[['Pack','10-visit pack'],['Valid until','30 Jun']]],
 coupon:['Coupon','Ready',[['Offer','20% off'],['Valid until','31 Jan']]]
};
function studioKindArt(p,i){
 const [id,title]=studioKindTypes[i],n=Math.min(3,p.count-1);
 const [metric,value,fields]=id==='stamps'?['Stamps',n+' / '+p.count,[['Reward',p.reward],['To go',(p.count-n)+' to go']]]:studioKindSample[id];
 const badge='<span class="kind-pass-logo">'+(p.branding?'<img src="'+esc(p.branding)+'" alt="">':hpMerchantBranding(p))+'</span>';
 const isStamp=id==='stamps',isWheel=id==='wheel',grid=id==='pack'||isWheel;
 const {mode,base}=p.design;
 const colour=isStamp?(mode==='legacy'?'#181c24':base):'';
 const stamp=isStamp?renderStampArt({...p.t,mark:p.mark==='custom'?undefined:p.mark},p.color,p.look,n,p.count,false,undefined,p.design,p.name,p.branding):'';
 const icon=isWheel?hpMerchantBranding(p):studioGlyph(stampSymbols[id==='points'?'bolt':id==='coupon'?'gift':'custom']);
 const slots=grid?'<span class="kind-member-slots">'+Array.from({length:isWheel?8:10},(_,j)=>'<i'+(j<(isWheel?3:5)?' data-earned':'')+'>'+(j<(isWheel?3:5)?(isWheel?icon:'✓'):isWheel&&j===7?'✦':j+1)+'</i>').join('')+'</span>':'';
 const art=id==='challenge'?'<span class="kind-stamp-art">'+challengeProgress('weeks',30,12,{base:'#1c2a42',accent:'#d5ff39',pattern:'grid'})+'</span>':isStamp?'<span class="kind-stamp-art">'+stamp+'</span>':'<span class="kind-member-strip">'+(grid?slots:'<span class="kind-member-signal"><b>'+esc(value)+'</b><small>'+esc(metric)+'</small></span><i class="kind-member-motif">'+icon+'</i>')+'</span>';
 return '<span class="kind-pass-face"'+(colour?' style="--kind-active-base:'+colour+';--kind-active-ink:'+cardTextInk(colour)+'"':'')+' aria-hidden="true"><span class="kind-pass-head">'+badge+'<strong>'+esc(p.name)+'</strong><span>'+esc(metric)+'<b>'+esc(value)+'</b></span></span>'+art+
 '<span class="kind-art-values">'+[...fields,['Member','Ram (sample)']].map(([label,v])=>'<span><small>'+esc(label)+'</small><strong>'+esc(v)+'</strong></span>').join('')+'</span><span class="kind-pass-footer"><span class="kind-demo-code">'+studioSampleQR+'</span><small>HP-DEMO · NOT SCANNABLE</small></span></span>';
}
function studioKindChooser(p){
 return '<div class="studio-kind-gallery" role="region" aria-label="Card type carousel"><p class="studio-kind-deck-intro">Explore nine card types. Browsing won’t change your active card.</p><div class="studio-kind-scene" aria-label="Card previews" tabindex="0">'+studioKindTypes.map(([k,t],i)=>'<button type="button" class="studio-kind-pass" data-studio-kind-card="'+i+'" data-kind-type="'+k+'" aria-label="Preview '+esc(t)+'" '+(i===0?'aria-current="true"':'tabindex="-1"')+'>'+studioKindArt(p,i)+'</button>').join('')+'</div>'+
 '<div class="studio-kind-meta"><div aria-live="polite" aria-atomic="true"><span id="studio-kind-state" class="studio-kind-label">Your card now</span><strong id="studio-kind-name">Stamps</strong><p id="studio-kind-description">'+studioKindTypes[0][2]+'</p></div><div class="studio-kind-nav"><button type="button" class="studio-kind-arrow" data-studio-kind-step="-1" aria-label="Previous card type">‹</button><button type="button" class="desk-btn" data-studio-kind-action>Keep this card</button><button type="button" class="studio-kind-arrow" data-studio-kind-step="1" aria-label="Next card type">›</button></div><div class="studio-kind-dots" role="group" aria-label="Jump to a card type">'+studioKindTypes.map(([k,t],i)=>'<button type="button" data-studio-kind-dot="'+i+'" aria-label="'+esc(t)+' card" title="'+esc(t)+'"></button>').join('')+'</div></div></div>';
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
 stage.querySelector('[data-studio-kind-action]').textContent=key==='stamps'?'Keep this card':'Use this card';
 for(const b of stage.querySelectorAll('[data-studio-kind-dot]'))b.setAttribute('aria-pressed',String(+b.dataset.studioKindDot===studioKindIndex));
}
function studioChooseKind(f,index,focusCard=false){
 if(f?.dataset.studioView!=='kind'||!Number.isInteger(index))return;
 studioKindIndex=(index+studioKindTypes.length)%studioKindTypes.length;
 updateStudioPreview();
 if(focusCard)f.querySelector('[data-studio-kind-card="'+studioKindIndex+'"]')?.focus({preventScroll:true});
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-studio-kind-step],[data-studio-kind-card],[data-studio-kind-dot],[data-studio-kind-action]');
 if(!b)return;
 const f=b.closest('#desk-card-form');
 if(b.hasAttribute('data-studio-kind-action')){
  const [key]=studioKindTypes[studioKindIndex];
  if(key==='stamps')studioShowPanel(f,'overview');else location.hash='#dashboard/program/'+key+'/setup';
  return;
 }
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
/* A horizontal trackpad gesture advances one card, without trapping vertical page scroll. */
let kindWheelAmount=0,kindWheelTime=0,kindWheelLocked=false;
document.addEventListener('wheel',e=>{
 const scene=e.target.closest?.('.studio-kind-scene');
 if(!scene||e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY)*1.3)return;
 if(e.cancelable)e.preventDefault();
 const now=performance.now();
 if(now-kindWheelTime>180){kindWheelAmount=0;kindWheelLocked=false;}
 kindWheelTime=now;
 if(kindWheelLocked)return;
 const scale=e.deltaMode===1?16:e.deltaMode===2?scene.clientWidth:1;
 kindWheelAmount+=e.deltaX*scale;
 if(Math.abs(kindWheelAmount)>=50){kindWheelLocked=true;studioChooseKind(scene.closest('#desk-card-form'),studioKindIndex+(kindWheelAmount>0?1:-1));}
},{passive:false});
