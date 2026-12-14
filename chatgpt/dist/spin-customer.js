/* Private simulation. This page never calls Wallet, ledger, or payment APIs. */
function renderSpinCustomer(){
 const defaults=[{name:'Free coffee',weight:5},{name:'Free pastry',weight:3},{name:'Extra stamp',weight:2}];
 let saved;
 try{
  const raw=JSON.parse(localStorage.getItem(programmeDraftKey('wheel'))||'null');
  if(raw)saved=ProgramRules.validate('wheel',raw).config;
 }catch{}
 const goal=saved?.target||8;
 const prizes=(saved?.prizes||defaults).map(({name,weight})=>({name,weight}));
 const signature=JSON.stringify({goal,prizes:prizes.map(({name,weight})=>[name,weight])});
 const key='huhperks.spin-rehearsal.v1';
 const initial={balance:goal-1,ready:false,result:null};
 let reveal=false,timer,animating=false,storageOK=true,done=false;
 let state=read();
 function read(){
  try{
   const v=JSON.parse(localStorage.getItem(key));
   if(v?.signature===signature&&Number.isInteger(v.balance)&&v.balance>=0&&v.balance<goal&&typeof v.ready==='boolean'&&(v.result===null||Number.isInteger(v.result)&&prizes[v.result]))return v;
  }catch{storageOK=false;}
  return {...initial};
 }
 function save(v){
  try{localStorage.setItem(key,JSON.stringify({...v,signature}));state=v;return true;}
  catch{storageOK=false;draw();return false;}
 }
 const shell=document.createElement('section');shell.className='hp-spin-page';shell.setAttribute('aria-label','Spin to win rehearsal');root.replaceChildren(shell);
 const total=prizes.reduce((a,p)=>a+p.weight,0);
 function wheel(){return hpPremiumWheelRotor(prizes,{className:'hp-spin-disc',description:'Wheel with '+prizes.length+' weighted prizes'});}
 function draw(){
  if(!shell.isConnected)return;
  const won=state.result===null?'':prizes[state.result].name;
  const full=state.ready&&reveal;
  const stage=(full||animating||won&&!done)?'<section class="hp-spin-stage" aria-label="Spin wheel"><span class="hp-spin-kicker">'+(animating?'Staff draw in progress':won?'Result saved':'Spin unlocked')+'</span><div class="hp-spin-wheel hp-premium-wheel-frame">'+hpPremiumWheelPointer()+wheel()+'</div><h2 tabindex="-1">'+(animating?'Here we go…':won?'Ram won '+esc(won):'One spin is ready')+'</h2><p>'+(won?'Practice result. No live reward was issued.':'Show this card at the counter. Staff start the spin.')+'</p>'+(full?'<button data-spin="dismiss">Not now, show my card</button>':'')+(won&&!animating?'<button data-spin="done">Done</button>':'')+'</section>':'';
  shell.innerHTML='<header><a href="#dashboard/card" aria-label="Back to Your card">← Your card</a><span>Private rehearsal</span></header><main><p class="hp-spin-kicker">FLAT OUT COFFEE</p><h1>Spin to Win</h1><p>Ram’s practice card</p>'+
   '<div class="hp-spin-card"><strong>'+state.balance+' / '+goal+' stamps</strong><span>'+ (state.ready?'1 spin ready':won?'Last spin reported':(goal-state.balance)+' to go')+'</span><div class="hp-spin-pips" style="--count:'+goal+'" aria-hidden="true">'+Array.from({length:goal},(_,i)=>'<i'+(i<state.balance?' data-filled':'')+'></i>').join('')+'</div></div>'+
   (state.ready&&!reveal?'<button data-spin="replay">See the unlock again</button>':'')+
   stage+(won&&done?'<p class="hp-spin-receipt" role="status">Last spin: <strong>'+esc(won)+'</strong></p>':'')+'<section class="hp-spin-staff"><h2>Staff rehearsal controls</h2><p>These controls are not on the customer’s Wallet card.</p>'+(!state.ready&&!won?'<button data-spin="stamp">Add one practice stamp</button>':'')+(state.ready&&!animating?'<button data-spin="spin">Spin the wheel</button>':'')+(won&&!animating?'<button data-spin="reset">Start a fresh rehearsal</button>':'')+'</section>'+
   (!storageOK?'<p role="status">Browser storage is not available. No practice change was recorded.</p>':'')+'<footer>No real pass, purchase, or payment is changed.</footer></main>';
 }
 function stop(i,fromZero){
  const disc=shell.querySelector('.hp-spin-disc');if(!disc)return;
  const offset=prizes.slice(0,i).reduce((a,p)=>a+p.weight,0)+prizes[i].weight/2,rotation=(360-offset/total*360);
  if(fromZero&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   disc.animate([{transform:'rotate(0deg)'},{transform:'rotate('+(1440+rotation)+'deg)'}],{duration:2400,easing:'cubic-bezier(.15,.55,.09,1)',fill:'forwards'});
  }
  disc.style.transform='rotate('+rotation+'deg)';
 }
 shell.addEventListener('click',e=>{
  const action=e.target.closest('[data-spin]')?.dataset.spin;if(animating||!action)return;
  state=read();
  if(action==='stamp'&&!state.ready&&state.result===null){
   const next=state.balance+1,ready=next===goal;
   if(save({balance:ready?0:next,ready,result:null})){reveal=ready;draw(); if(ready)shell.querySelector('.hp-spin-stage h2')?.focus();}
  }else if(action==='replay'&&state.ready){reveal=true;draw();shell.querySelector('.hp-spin-stage h2')?.focus();}
  else if(action==='dismiss'){reveal=false;draw();shell.querySelector('[data-spin=replay]')?.focus();}
  else if(action==='spin'&&state.ready){
   const pick=crypto.getRandomValues(new Uint32Array(1))[0]/4294967296*total;
   let remaining=pick;const i=prizes.findIndex(p=>(remaining-=p.weight)<0);
   if(i<0||!save({balance:prizes[i].name==='Extra stamp'?1:0,ready:false,result:i}))return;
   reveal=false;animating=true;draw();stop(i,true);shell.querySelector('.hp-spin-stage h2')?.focus();
   timer=setTimeout(()=>{if(!shell.isConnected)return;animating=false;draw();stop(i,false);shell.querySelector('.hp-spin-stage h2')?.focus();},matchMedia('(prefers-reduced-motion: reduce)').matches?0:2400);
  }else if(action==='reset'&&save({...initial})){clearTimeout(timer);reveal=false;done=false;draw();shell.querySelector('[data-spin=stamp]')?.focus();}
  else if(action==='done'){done=true;draw();shell.querySelector('[data-spin=reset]')?.focus();}
 });
 reveal=state.ready;draw();if(state.result!==null)stop(state.result,false);
}
