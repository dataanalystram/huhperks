/* Private plan preview. This module has no network calls or billing effects. */
const hpStarterLimit=100;
const hpStarterPilotEuro=29;
function hpStarterUsage(d){
 const events=Array.isArray(d?.events)?d.events:[];
 const serial=e=>(typeof e.serial==='number'&&Number.isSafeInteger(e.serial)&&e.serial>0)?e.serial:null;
 const voided=new Set(events.filter(e=>e&&(e.type==='void'||(e.type==='stamp'&&e.void))).map(serial).filter(Boolean));
 const seen=new Set();let visits=0;
 for(const e of events){
  if(e?.type!=='stamp'||e.void)continue;
  const key=serial(e);
  if(key&&(voided.has(key)||seen.has(key)))continue;
  if(key)seen.add(key);
  visits++;
 }
 return {visits,left:Math.max(0,hpStarterLimit-visits),progress:Math.min(visits,hpStarterLimit),limit:hpStarterLimit};
}
function hpStarterMeter(d,{link=false}={}){
 const {visits,left,progress,limit}=hpStarterUsage(d);
 const count=new Intl.NumberFormat('en-IE').format(visits);
 const copy=!left?'Target reached. Practice continues with no charge.':left<=10?left+' included practice '+(left===1?'visit':'visits')+' remaining.':'Practice only · No card needed';
 return '<section class="hp-starter-meter'+(link?' hp-starter-today':'')+'" aria-label="Starter plan usage" data-starter-usage data-usage-state="'+(!left?'full':left<=10?'near':'open')+'"><div class="hp-starter-meter-inner"><div class="hp-starter-meter-label"><span>Starter</span><strong>'+count+' of '+limit+' practice visits used</strong></div><progress aria-label="Starter practice visit usage" aria-valuetext="'+count+' of '+limit+' practice visits used" value="'+progress+'" max="'+limit+'"></progress><p>'+copy+'</p></div>'+(link?'<a class="desk-btn hp-starter-action" href="#dashboard/shop/billing">See plans <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></a>':'')+'</section>';
}
function hpStarterBilling(d){
 return '<div class="hp-plan-studio"><div class="hp-plan-safety"><strong>Private practice</strong><span>€0 charged · No payment method, subscription or renewal.</span></div><div class="hp-plan-grid"><article class="hp-plan-card"><span class="hp-plan-kicker">Try it at your till</span><h2>Starter</h2><p class="hp-plan-price">€0</p><p>First 100 confirmed paid visits in the proposed launch offer. No card or automatic upgrade.</p>'+hpStarterMeter(d)+'<a href="#dashboard/counter" class="desk-btn desk-btn-alt">Try the counter</a></article><article class="hp-plan-card hp-plan-paid"><span class="hp-plan-kicker">Proposed pilot price</span><h2>Unlimited</h2><p class="hp-plan-price">€'+hpStarterPilotEuro+' <small>/ location / month</small></p><p>Before VAT, if applicable. This is a pricing preview, not an offer you can buy here.</p><ul><li>No per-visit fees</li><li>Branded card and counter kit</li><li>Help setting up at the till</li><li>First-to-second-visit report</li></ul><span class="hp-plan-inactive">Paid checkout isn’t enabled</span></article></div><details class="hp-plan-help"><summary>What counts towards Starter?</summary><p>One confirmed paid checkout counts as one visit, even if it awards multiple stamps. Joins, welcome stamps, bonuses, cancellations, voids and isolated rehearsals don’t count. This meter uses practice activity from this browser only.</p><p>The preview keeps working at 100. In a future paid launch, any cap would be announced up front, and shoppers would keep their earned rewards.</p></details></div>';
}
