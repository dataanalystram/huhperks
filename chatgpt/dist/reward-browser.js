/* Separate browser experience reached from Wallet. The server, never the animation, decides whether a reward is redeemable. */
const hpBrowserRewardPage=(()=> {
 const wallet='/api/wallet-test',practice='/api/reward-browser';
 let host,native,run,error='',demo=false,playing=false,played=false,busy=false,pointer=null;
 const moneyFree='Practice only. No live stamp, purchase, or payment is recorded.';
 const venue=()=>run?.config?.shop||'Flat Out Coffee';
 const gift=()=>run?.config?.reward||'Free regular coffee (demo)';
 const textFor=(s)=>String(s||'').replace(/\{(name|visits|reward)\}/g,(_,k)=>k==='name'?'Ram':k==='visits'?'9':gift());
 const message=type=>({ready_blocked:'The reward is ready, but counter confirmation is not connected for this pass.',earning:'Your next paid visit brings you one stamp closer.',pending:'Wallet sync is pending. Reopen this page to check before trying again.',not_configured:'The Google Wallet test connection is off or its test window expired.',google_wallet_failed:'Couldn’t read this pass from Google Wallet.',storage_unavailable:'The rehearsal store is temporarily unavailable.'}[type]||'This is a private test of the browser handoff.');
 async function rq(path,action,params={}){
  const res=await fetch(path,{credentials:'same-origin',cache:'no-store',...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...params})}:{})});
  const body=await res.json();if(!res.ok&&typeof body.status!=='string')throw Error('The server did not confirm the action.');
  return body;
 }
 const status=(s)=>'<p class="hp-red-status" role="status">'+esc(s)+'</p>';
 function ornament(effect,p){
  const motion=playing&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(effect==='finale'&&typeof arcadeFinale==='function')return arcadeFinale(p,motion);
  if(effect==='foil'&&typeof fullTicketCard==='function')return fullTicketCard(p,motion);
  return '<span class="hp-red-medal" aria-hidden="true">✦</span><div class="full-moment-effects" aria-hidden="true">'+(motion&&typeof fullParticles==='function'?fullParticles(effect,p):'')+'</div>';
 }
 function draw(focus=false){
  if(!host?.isConnected)return;
  const cfg=run?.config||{},phase=demo?run?.status:native?.status,stamp=demo?9:native?.balance;
  const eligible=['ready','ready_blocked'].includes(phase),p=typeof deskProgram==='function'?deskProgram():{};
  const headline=cfg.headline||'{name}, you made it!',body=cfg.message||'Your reward: {reward}.';
  const review='<p id="hp-red-disclosure">'+(demo?moneyFree:'Show this screen at the counter. Only an authorised confirmation records redemption.')+'</p>';
  const celebration='<section class="hp-red-celebration" data-effect="'+esc(cfg.effect||'finale')+'" data-playing="'+(playing&&!matchMedia('(prefers-reduced-motion: reduce)').matches)+'"><div class="hp-red-art">'+ornament(cfg.effect||'finale',p)+'</div><p class="hp-red-tag">Reward unlocked</p><h1 tabindex="-1">'+esc(textFor(headline))+'</h1><p>'+esc(textFor(body))+'</p></section>';
  const badge=demo?'Browser rehearsal':'From Google Wallet';
  const header='<header class="hp-red-top"><span class="hp-red-mark" aria-hidden="true">✦</span><div><strong>'+esc(venue())+'</strong><span>'+badge+'</span></div></header>';
  let card='';
  if(eligible){
   card=celebration+'<article class="hp-red-claim"><h2>'+esc(gift())+'</h2>'+review+'<div class="hp-red-buttons"><button type="button" class="hp-red-secondary" data-hp-red="play">Play it again</button></div>'+
    (demo?'<label class="hp-red-slider">Swipe to confirm test redemption<input id="hp-red-swipe" type="range" min="0" max="100" value="0" aria-describedby="hp-red-disclosure"></label><button type="button" class="hp-red-direct" data-hp-red="confirm_demo">Confirm test redemption</button>':phase==='ready'?'<button type="button" class="hp-red-main" data-hp-red="confirm_wallet">Confirm at the test counter</button>':status(message(phase)))+'</article>';
  }else if(phase==='redeemed'){
   const when=(demo?run?.redeemedAt:native?.redeemedAt);
   card='<article class="hp-red-receipt"><p class="hp-red-tag">✓ Redeemed</p><h1 tabindex="-1">'+esc(gift())+'</h1><p>'+esc(venue())+'</p>'+(when?'<time datetime="'+esc(when)+'">'+esc(new Date(when).toLocaleString('en-IE'))+'</time>':'')+'<p>'+(demo?moneyFree+((run?.config?.bonus??0)>0?' The next practice card starts with '+run.config.bonus+' bonus stamp'+(run.config.bonus===1?'':'s')+'.':''):'Google verified '+native.balance+' of 9 stamps on the next card.')+'</p>'+(demo?'<button type="button" class="hp-red-secondary" data-hp-red="begin">Start a fresh rehearsal</button>':'')+'</article>';
  }else{
   const hasCount=Number.isInteger(stamp),t=hasCount?'Your stamp card':'Checking your card';
   card='<article class="hp-red-earning"><p class="hp-red-tag">Ram · Test member</p><h1 tabindex="-1">'+t+'</h1>'+(hasCount?'<p class="hp-red-balance"><strong>'+stamp+' <small>/ 9</small></strong><span>Stamps</span></p>':'')+'<p>'+esc(phase?message(phase):'Reading the existing test pass…')+'</p>'+
    (phase?'<button type="button" class="hp-red-main" data-hp-red="check">Check Wallet again</button>':'')+'</article>';
  }
  host.innerHTML=header+card+(error?status(error):'')+'<footer class="hp-red-footer">'+(demo?'<button type="button" class="hp-red-secondary" data-hp-red="wallet">Back to the Wallet check</button>':'<button type="button" class="hp-red-secondary" data-hp-red="begin">Try a full-card rehearsal</button>')+'<small>Private HuhPerks test · No billing</small></footer>';
  for(const b of host.querySelectorAll('button,input'))b.disabled=busy;
  if(focus)host.querySelector('h1')?.focus({preventScroll:true});
 }
 function play(replay=false){
  playing=true;played=true;draw(!replay);
  if(replay)host.querySelector('[data-hp-red=play]')?.focus({preventScroll:true});
 }
 async function act(action){
  if(busy)return;
  if(action==='play'){play(true);return;}
  if(action==='wallet'){demo=false;playing=false;played=false;error='';if(location.pathname==='/reward')history.replaceState(null,'','/reward');draw();return;}
  if(action==='confirm_demo'&&(!demo||run?.status!=='ready'))return;
  if(action==='confirm_wallet'&&(demo||native?.status!=='ready'))return;
  busy=true;error='';draw();
  try{
   if(action==='begin'){const v=await rq(practice,'begin');if(v.status!=='ready')throw Error('Couldn’t start a practice reward.');run=v;demo=true;playing=true;played=true;if(location.pathname==='/reward')history.replaceState(null,'','/reward#reward-browser-rehearsal');}
   if(action==='check'){native=await rq(wallet,'wallet_reward_state');if(['ready','ready_blocked'].includes(native.status)&&!played){playing=true;played=true;}}
   if(action==='confirm_demo'){const v=await rq(practice,'redeem',{ticket:run.ticket});if(v.status!=='redeemed')throw Error('This practice confirmation wasn’t recorded. Refresh to check the latest state.');run=v;playing=false;}
   if(action==='confirm_wallet'){
    const v=await rq(wallet,'redeem_wallet_reward');native=v;playing=false;
    if(v.status!=='redeemed')error='Redemption was not verified. Check Wallet again before retrying.';
   }
  }catch(e){error=e.message||'The request was not verified.';}
  finally{busy=false;draw(true);}
 }
 function bind(el){
  el.addEventListener('click',e=>{const b=e.target.closest?.('[data-hp-red]');if(b)void act(b.dataset.hpRed);});
  el.addEventListener('pointerdown',e=>{if(e.target.id==='hp-red-swipe'&&e.isPrimary&&e.button===0)pointer=e.pointerId;});
  el.addEventListener('pointercancel',e=>{if(e.pointerId===pointer){pointer=null;if(e.target.id==='hp-red-swipe')e.target.value=0;}});
  el.addEventListener('pointerup',e=>{if(e.pointerId===pointer&&e.target.id==='hp-red-swipe'){pointer=null;if(Number(e.target.value)>=98)void act('confirm_demo');else e.target.value=0;}});
  el.addEventListener('keydown',e=>{if(e.target.id==='hp-red-swipe'&&e.key==='Enter'){e.preventDefault();void act('confirm_demo');}});
 }
 return {async open(){
  root.innerHTML='<section class="hp-red-page" aria-label="Browser reward"><div class="hp-red-inner" data-browser-reward></div></section>';
  host=root.querySelector('[data-browser-reward]');bind(host);draw();
  const view=host;
  const [a,b]=await Promise.allSettled([rq(practice),rq(wallet,'wallet_reward_state')]);
  if(!view.isConnected||host!==view)return;
  if(a.status==='fulfilled')run=a.value;
  native=b.status==='fulfilled'?b.value:{status:'not_configured'};
  if(location.hash==='#reward-browser-rehearsal'&&['ready','redeemed'].includes(run?.status)){demo=true;playing=run.status==='ready';played=playing;}
  else if(['ready','ready_blocked'].includes(native.status)){playing=true;played=true;}
  draw(true);
 }};
})();
function renderBrowserReward(){void hpBrowserRewardPage.open();}
async function hpPublishRewardStyle(draft){
 if(location.hostname!=='huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site')return false;
 const p=deskProgram(),config={effect:draft.effect,shop:p.name,reward:p.reward,headline:(draft.headline||fullDefaults.headline).replace(/\s+/g,' ').trim()||fullDefaults.headline,message:(draft.message||fullDefaults.message).replace(/\s+/g,' ').trim()||fullDefaults.message,bonus:draft.bonus};
 const r=await fetch('/api/reward-browser',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'style',config})});
 return r.ok&&(await r.json()).status==='saved';
}
