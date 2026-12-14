'use strict';
const templates=[
 {id:'barber',name:'Barber',hint:'Cuts & grooming',art:[20,272,512,300],icon:'✂',join:'Paid haircut',reward:'Free beard tidy',shop:'Form & Fringe',weeks:4,days:28,count:4,color:'#234dff'},
 {id:'cafe',name:'Café',hint:'Coffee & quick bites',art:[539,272,506,300],icon:'☕',join:'Paid drink',reward:'Free regular coffee',shop:'Flat Out Coffee',weeks:1,count:6,color:'#d5ff39'},
 {id:'beauty',name:'Beauty',hint:'Nails & beauty',art:[1054,272,514,300],icon:'✦',join:'Paid treatment',reward:'Free nail art upgrade',shop:'Gloss Club',weeks:3,count:4,color:'#ff776c'},
 {id:'bakery',name:'Bakery',hint:'Bakes & bread',art:[19,584,513,304],icon:'◇',join:'Paid bakery purchase',reward:'Free croissant',shop:'The Daily Fold',weeks:1,count:6,color:'#ffc849'},
 {id:'fitness',name:'Fitness',hint:'Studios & classes',art:[539,584,506,304],icon:'◆',join:'Paid class',reward:'One free guest pass',shop:'Spot Club',weeks:1,count:8,color:'#2edaff'},
 {id:'pet',name:'Pet care',hint:'Grooming & care',art:[1054,584,514,304],icon:'●',join:'Paid grooming visit',reward:'Free nail trim',shop:'Zoomies Studio',weeks:4,count:4,color:'#d47aff'}
];
templates.push(
 {id:'restaurant',name:'Restaurant & takeaway',hint:'Meals & orders',icon:'+',join:'Paid meal',reward:'Free dessert',shop:'Side Street Kitchen',weeks:2,count:5,color:'#ff776c'},
 {id:'retail',name:'Independent retail',hint:'Books, gifts & specialist shops',icon:'◇',join:'Eligible purchase',reward:'€5 off an eligible purchase',shop:'Open Shelf Books',weeks:3,count:4,color:'#d47aff'},
 {id:'florist',name:'Florist',hint:'Bouquets & arrangements',icon:'✿',join:'Paid bouquet purchase',reward:'Free bouquet upgrade',shop:'Stem Club',weeks:4,count:4,color:'#ffc849'},
 {id:'auto',name:'Car wash & care',hint:'Washes & repeat services',icon:'◆',join:'Paid car wash',reward:'Free wheel clean',shop:'Rinse Club',weeks:3,count:4,color:'#2edaff'},
 {id:'custom',name:'Start from scratch',hint:'Any business with repeat customers',icon:'✦',join:'Paid visit or purchase',reward:'Your choice of reward',shop:'Your shop',weeks:2,count:5,color:'#234dff'}
);
const segments=[['all','All shops'],['food','Food & drink'],['appointments','Appointments'],['sessions','Classes & services'],['retail','Retail']];
const groups={cafe:'food',bakery:'food',restaurant:'food',barber:'appointments',beauty:'appointments',pet:'appointments',fitness:'sessions',auto:'sessions',retail:'retail',florist:'retail'};
let homeFilter='all',lab={id:'cafe',name:'Flat Out Coffee',reward:'Free regular coffee',count:6,color:'#d5ff39',stamps:2,trade:''};
const suggestions={barber:['Free beard tidy','€5 off a standard cut','Free styling upgrade'],cafe:['Free regular coffee','Free pastry','Free size upgrade'],beauty:['Free nail art upgrade','Free finishing treatment','€5 off an eligible treatment'],bakery:['Free croissant','Free loaf','Free pastry'],fitness:['One free guest pass','One free class','Free equipment rental'],pet:['Free nail trim','Free brush-out','€5 off a groom'],restaurant:['Free dessert','Free side','€5 off a meal'],retail:['€5 off an eligible purchase','Free accessory','Free gift wrap'],florist:['Free bouquet upgrade','Free vase','€5 off a bouquet'],auto:['Free wheel clean','Free wash upgrade','€5 off a full clean'],custom:['Free add-on','Small discount','Bonus item']};
const suggestedDays={barber:[21,28,42],cafe:[2,7,14],beauty:[14,21,28],bakery:[2,7,14],fitness:[3,7,14],pet:[28,42,56],restaurant:[7,14,28],retail:[14,21,30],florist:[21,28,42],auto:[14,21,28],custom:[7,14,30]};
const goals=[['first','Bring first-timers back','Measure how many return for a second paid visit.'],['regulars','Keep regulars coming','Measure how many members make their next paid visit.'],['quiet','Fill a quiet window','Measure paid visits in a slot you choose. This demo does not send reminders.']];
const palette=[['Cobalt','#234dff'],['Lime','#d5ff39'],['Coral','#ff776c'],['Cyan','#2edaff'],['Lilac','#d47aff'],['Gold','#ffc849']];
const $=s=>document.querySelector(s), root=$('#main'), key='huhperks-demo-v1';
const initial=()=>({step:0,version:2,tpl:null,goal:'',quiet:'Tuesday afternoon',qualify:'',weeks:4,count:4,reward:'',cost:'',shop:'',location:'',motion:true,trade:'',mark:'custom',color:'#234dff',progress:'progress',look:'arcade',tab:'wallet',done:false,visit:false,stamps:0,checkout:1,joined:false,scanOpened:false,redeemed:false});
let state=initial(), logo='';
try{const x=JSON.parse(localStorage.getItem(key)||'null');if(x&&typeof x==='object'){state={...state,...x};logo=studioLogoSafe(x.brandingLogo)?x.brandingLogo:'';delete state.brandingLogo;if(!state.trade)state.trade='';if(!stampSafe(state.mark))state.mark='custom';if(x.days===undefined)state.days=(Number(state.weeks)||4)*7;if(x.version!==2&&Number(x.step)>=6)state.step=Number(x.step)+1;state.version=2;if(x.stamps===undefined&&x.visit)state.stamps=1;if(x.joined===undefined&&x.visit)state.joined=true;state.step=Math.max(0,Math.min(8,Number(state.step)||0));if(state.tpl!==null&&!templates.some(t=>t.id===state.tpl)){state=initial();logo='';}}}catch{}
// Replace the retired ribbon only when an older practice design used it.
if(state.look==='titanium'){
 state.cardDesign=cardDesignForLook(state.cardDesign,state.look);
 state.look='arcade';
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tpl=()=>templates.find(t=>t.id===state.tpl)||templates[0];
function stampSafe(x){return ['custom','bolt','heart','retail','gift','cafe','barber','pet','beauty','bakery','fitness','florist','restaurant','auto','tea','pizza','book','camera','bike','music','massage','icecream'].includes(x);}
function studioLogoSafe(x){return typeof x==='string'&&x.length<=230000&&/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+={0,2}$/i.test(x);}
function save(){try{localStorage.setItem(key,JSON.stringify({...state,brandingLogo:studioLogoSafe(logo)?logo:''}));return true;}catch{return false;}}
function art(t){if(!t.art)return '<span class="tile-new '+(t.color==='#234dff'?'cobalt':'')+'" style="--tile-accent:'+t.color+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+stampSymbols[t.id]+'</svg></span><strong class="tile-name">'+esc(t.name)+'</strong>';return '<svg viewBox="'+t.art.join(' ')+'" width="'+t.art[2]+'" height="'+t.art[3]+'" aria-hidden="true"><image href="assets/templates.webp" width="1586" height="992"/></svg>';}
function grid(which){return templates.filter(t=>which!=='home'||(homeFilter==='all'?t.id!=='custom':groups[t.id]===homeFilter)).map(t=>'<button type="button" class="tile" data-template="'+t.id+'" data-origin="'+which+'" aria-label="'+esc(t.name)+' template" aria-pressed="'+(which==='quiz'&&state.tpl===t.id)+'">'+art(t)+'<small>'+esc(t.hint)+'</small></button>').join('');}
function selectTemplate(t){if(state.tpl===t.id)return;state.tpl=t.id;state.cardDesign=null;state.trade='';state.location='';state.mark='custom';state.qualify=t.join;state.weeks=t.weeks;state.days=t.weeks*7;state.count=t.count;state.reward=t.reward;state.color=t.color;state.cost='';state.shop='';state.done=false;resetVisit();logo='';save();}
function choice(field,value,title,sub){return '<button type="button" class="choice" data-choice="'+field+'" data-value="'+esc(value)+'" aria-pressed="'+(String(state[field])===String(value))+'">'+esc(title)+(sub?'<small>'+esc(sub)+'</small>':'')+'</button>';}
const label=(i,copy)=>'<p class="kicker">'+copy+' · '+(i+1)+' / 9</p>';
const countFor=()=>Math.max(2,Math.min(12,Number(state.count)||4));
const daysFor=()=>Math.max(1,Math.min(365,Number(state.days)||1));
const waitLabel=()=>{const n=(countFor()-1)*daysFor();return n+' day'+(n===1?'':'s')+(n%7===0?' ('+n/7+' week'+(n===7?'':'s')+')':'');};
const demoBalance=()=>Math.max(0,Math.min(countFor(),Number(state.stamps)||0));
function resetVisit(){state.visit=false;state.stamps=0;state.checkout=1;state.joined=false;state.scanOpened=false;state.redeemed=false;state.tab='wallet';}
const stampSymbols={
 barber:'<circle cx="7" cy="7" r="3.2"/><circle cx="7" cy="17" r="3.2"/><path d="M10 9l11 9M10 15l11-9"/>',
 cafe:'<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8ZM17 9h2a2 2 0 1 1 0 4h-2M3 22h17M8 3v2m4-2v2"/>',
 beauty:'<path d="M12 2c1.6 6 3.5 8 9.5 10-6 2-8 4-9.5 10C10 16 8 14 2 12c6-2 8-4 10-10Z"/>',
 bakery:'<path d="M2 16c1-6 5-10 10-10s9 4 10 10l-6-3-4 4-4-4-6 3Zm6-8 2 7m6-7-2 7"/>',
 fitness:'<path d="M3 7v10M6 4v16M18 4v16M21 7v10M6 12h12"/>',
 pet:'<ellipse cx="5" cy="9" rx="1.7" ry="2.7"/><ellipse cx="10" cy="5" rx="1.6" ry="2.5"/><ellipse cx="15" cy="6" rx="1.6" ry="2.5"/><ellipse cx="20" cy="10" rx="1.65" ry="2.6"/><path d="M5 18c0-2 4-6 7-6s7 4 7 6c0 3-3 4-7 2-4 2-7 1-7-2Z"/>',
 restaurant:'<path d="M3 16h18v2H3zM5 15a7 7 0 1 1 14 0M12 6V3"/>',
 retail:'<path d="M5 7h14l2 14H3L5 7Zm4 2V5a3 3 0 1 1 6 0v4"/>',
 florist:'<path d="M12 14c-6 2-9-4-4-6-2-5 5-7 6-2 5-3 8 3 3 5 1 4-4 5-5 3Zm0 0v8m0-4c-3-3-6-2-7-1 2 3 5 4 7 1Z"/>',
 auto:'<path d="M3 17v3m18-3v3M5 10l2-5h10l2 5M3 11h18v6H3zM6 14h2m8 0h2"/>',
 custom:'<path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z"/>',
 bolt:'<path d="M13 2 4 14h7l-1 8 10-13h-7z"/>',
 heart:'<path d="M12 21 3.8 13A5 5 0 0 1 12 7a5 5 0 0 1 8.2 6Z"/>',
 tea:'<path d="M5 8h13l-1.6 12H6.6L5 8Zm-1 0h15M6 4h11v4m-4 4 2-2m-5 5 2-2"/>',
 pizza:'<path d="M3 5a18 18 0 0 1 18 0l-9 16L3 5Zm2 3a14 14 0 0 1 14 0"/><circle cx="10" cy="10" r="1"/><circle cx="14" cy="12" r="1"/>',
 book:'<path d="M12 6C9 3 6 3 3 4v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2Zm0 0v15"/>',
 camera:'<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.1"/><path d="M8 6l1-2h6l1 2m2 3h.1"/>',
 bike:'<circle cx="5.5" cy="16.5" r="3.8"/><circle cx="18.5" cy="16.5" r="3.8"/><path d="m5.5 16.5 4-7h5l4 7m-13 0h7l4-11h3M8 7h3"/>',
 music:'<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="6" cy="17" rx="3" ry="2.3"/><ellipse cx="18" cy="15" rx="3" ry="2.3"/>',
 massage:'<path d="M12 19c-6 0-9-3-9-8 4 0 7 2 9 5 2-3 5-5 9-5 0 5-3 8-9 8Zm0-3c-3-2-4-7 0-11 4 4 3 9 0 11Z"/>',
 icecream:'<path d="M7 12a5 5 0 1 1 10 0H7Zm0 0 5 9 5-9m-9 3 4 2 4-2"/>',
 gift:'<path d="M4 10h16v11H4zM3 6h18v5H3zM12 6v15M12 6C7 7 5 2 8 2c2 0 4 4 4 4ZM12 6c5 1 7-4 4-4-2 0-4 4-4 4Z"/>'
};
function renderStampArt(t,color,look,n,count,redeemed,backdrop,design,label,stampLogo,interactive=false,finishWithStamp=false){
 const d=cardDesignForLook(design,look);
 const layered=backdrop!=='jade-crt'&&d.mode!=='legacy';
 const light=look==='clean';
 const jade=backdrop==='jade-crt';
 const ink=layered?(d.mode==='photo'?'#f3f5ff':cardTextInk(d.base)):light&&!jade?'#17233b':'#f3f5ff';
 const photoBackdrop=layered&&d.mode==='photo';
 const bg=photoBackdrop?'#111116':layered?d.base:jade?'#081716':light?'#f4f6fd':look==='mono'?'#111726':'#142143';
 const brand=d.fill|| (layered?color:look==='mono'?'#f2f6ff':color);
 const fillInk=cardTextInk(brand);
 const cols=Math.ceil(count/2), gap=Math.min(122,Math.floor(432/cols)), radius=Math.min(28,Math.round(gap*.34));
 const slot=(i)=>{
   const row=i<cols?0:1, j=row?i-cols:i, rowCount=row?count-cols:cols;
   const x=240+(j-(rowCount-1)/2)*gap,y=row?127:57,last=i===count-1,on=i<n;
   const stroke=on?brand:(last?brand:ink), opacity=on||last||photoBackdrop?1:.52;
   const shape='<circle cx="0" cy="0" r="'+radius+'" fill="'+(on?brand:bg)+'" fill-opacity="'+(on?1:photoBackdrop?.78:.38)+'" stroke="'+stroke+'" stroke-width="'+(on?2:1.75)+'" '+(on?'':'stroke-dasharray="4 4"')+' opacity="'+opacity+'"/>'+(on?'<circle cx="0" cy="0" r="'+(radius-5)+'" fill="none" stroke="'+fillInk+'" stroke-opacity=".46"/>':'');
   const custom=on&&!last&&d.badge!=='symbol'?(d.badge==='logo'&&stampLogo?'<image x="-12" y="-12" width="24" height="24" href="'+esc(stampLogo)+'"/>':'<text x="0" y="5" text-anchor="middle" fill="'+fillInk+'" font-size="13" font-weight="850">'+esc(cardInitials(label))+'</text>'):'';
   const icon=custom||((on||last)?'<svg x="-14" y="-14" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="'+(on?fillInk:ink)+'" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+stampSymbols[last&&!(on&&finishWithStamp)?'gift':t.mark||t.id]+'</svg>':'<text x="0" y="6" text-anchor="middle" fill="'+ink+'" fill-opacity=".72" font-size="17" font-weight="700">'+(i+1)+'</text>');
   return '<g data-slot="'+(i+1)+'" data-state="'+(on?'filled':last?'reward':'empty')+'" '+(interactive?'role="button" tabindex="0" aria-label="Preview '+(i+1)+' of '+count+' stamps" data-studio-slot="'+(i+1)+'" ':'')+'transform="translate('+x+' '+y+')">'+shape+icon+(interactive?'<circle r="'+(radius+8)+'" fill="transparent"/>':'')+'</g>';
 };
 return '<svg class="stamp-panel" viewBox="0 0 480 185" role="'+(interactive?'group':'img')+'" aria-label="'+n+' of '+count+' stamps'+(redeemed?', reward redeemed':'')+'"><rect width="480" height="185" fill="'+bg+'"/>'+(layered?cardBackdropMarkup(d,brand,label):jade?'<image data-backdrop="jade-crt" href="assets/jade-crt.webp" width="480" height="185" preserveAspectRatio="xMidYMid slice"/>':'<g fill="none" stroke="'+brand+'" opacity="'+(light?'.18':'.27')+'" stroke-width=".75">'+Array.from({length:13},(_,i)=>'<path d="M-25 '+(i*15-9)+' Q103 '+(i*14-45)+' 240 '+(i*15+9)+' T505 '+(i*15+10)+'"/>').join('')+'</g>')+'<line x1="20" y1="167" x2="460" y2="167" stroke="'+ink+'" opacity=".22"/>'+Array.from({length:count},(_,i)=>slot(i)).join('')+'</svg>';
}
function previewHTML(){
 const t=tpl(), color=palette.some(p=>p[1]===state.color)?state.color:t.color, count=countFor();
 const n=state.done?demoBalance():state.progress==='zero'?0:state.progress==='full'?count:Math.min(count-1,3);
 const full=n===count, reward=esc(state.reward.trim()||t.reward), shop=esc(state.shop.trim()||t.shop);
 const look=['arcade','clean','mono'].includes(state.look)?state.look:'arcade';
 const tab=['shop','join','wallet','checkout'].includes(state.tab)?state.tab:'wallet';
 const modes='<div class="preview-tabs" aria-label="Phone preview modes">'+[['shop','Shopfront'],['join','Join'],['wallet','Wallet'],['checkout','Checkout']].map(([v,k])=>'<button type="button" class="p-tab" data-preview="'+v+'" aria-pressed="'+(v===tab)+'">'+k+'</button>').join('')+'</div>';
 const stampArt=renderStampArt({...t,mark:state.mark==='custom'?undefined:state.mark},color,look,n,count,state.redeemed,undefined,state.cardDesign,shop,logo);
 const wallet='<div class="pass-head"><span class="pass-shop">'+(logo?'<img src="'+esc(logo)+'" alt="">':'')+shop+'</span><span class="pass-counter"><small>STAMPS</small>'+n+'/'+count+'</span></div>'+stampArt+'<div class="pass-metadata"><div><small>REWARD</small><p class="pass-rule">'+(state.redeemed?'Reward redeemed':full?'Reward ready: '+reward:reward)+'</p></div><div><small>TO GO</small><p class="pass-rule">'+Math.max(0,count-n)+'</p></div></div><p class="sr-only">'+n+' of '+count+' stamps</p><div class="barcode" aria-hidden="true"></div><small>NON-SCANNABLE DEMO</small>';
 const join='<div class="pass-head">'+shop+'</div>'+renderStampArt({...t,mark:state.mark==='custom'?undefined:state.mark},color,look,0,count,false,undefined,state.cardDesign,shop,logo)+'<p class="pass-stamps">Join the rewards club</p><p class="pass-rule">Earn one stamp per qualifying visit: '+esc(state.qualify||t.join)+'.</p><p class="pass-rule">Your reward: '+reward+'</p><p class="screen-note">The counter QR opens a page like this. No customer app account in this preview.</p>';
 const checkout='<div class="pass-head">Staff checkout</div><div class="scan-frame">'+esc(t.icon)+'</div><p class="pass-stamps">'+(state.redeemed?'Reward redeemed':full?'Reward ready':state.done&&state.visit?'Visit recorded':'Ready to scan')+'</p><p class="pass-rule">'+n+' of '+count+' stamps · '+shop+'</p><p class="screen-note">A scan identifies the card. Only confirming a paid visit adds a stamp.</p>';
 if(tab==='shop')return shopfront(t,color,shop,modes);
 return '<div class="preview-kicker"><span>LIVE PHONE PREVIEW</span><span>DEMO</span></div>'+modes+'<div class="handset"><div class="device"><span>9:41</span><b aria-hidden="true"></b><span>● ▰</span></div><div class="screen-title">'+(tab==='wallet'?'Wallet mockup':tab==='join'?'Customer join':'Staff checkout')+'</div><div class="pass-body" style="--accent:'+color+';--stamp-ink:'+(['#234dff'].includes(color)?'#fff':'#111')+'">'+(tab==='join'?join:tab==='checkout'?checkout:wallet)+'</div><div class="device-bottom" aria-hidden="true"><span></span></div></div><p class="preview-note">The stamp panel is one artwork layer. The balance stays readable separately.</p>';
}
function shopWalker(){return '<div class="shop-walker" aria-hidden="true"><div class="walker-shadow"></div><svg class="walker-svg" viewBox="0 0 90 106" width="90" height="106"><g stroke="#191d35" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><g class="walker-leg leg-back"><path d="M37 69l14 1 4 22-11 3-10-13z" fill="#354275"/><path d="M43 91c9 0 12 0 18 2l6 5-2 5H43z" fill="#202c58"/><path d="M44 100h20" stroke="#fff"/></g><g class="walker-leg leg-front"><path d="M29 70l16-1 1 13-7 14-13-3 5-12z" fill="#5b70cb"/><path d="M28 91l12 2c5 1 10 5 10 8l-3 3H25z" fill="#d5ff39"/><path d="M26 101h21" stroke="#fff"/></g><g class="walker-arm arm-back"><path d="M41 49c7-8 12-4 17 2l6 10-9 5-9-10z" fill="#3654d7"/><path d="M57 63c4-5 9-4 11 1 1 2-1 5-3 6-4 0-7-2-8-7z" fill="#ffb483"/></g><path d="M23 51c4-9 25-11 29-1l6 20c-4 7-25 9-34 2z" fill="var(--shop-accent,#3154ff)"/><path d="M28 67c8 2 17 1 25-2M32 46c1 6 8 7 11 0" fill="none" stroke="#252957"/><path d="M24 50c-6 2-10 8-7 17l7 3 6-12z" fill="#596be6"/><path d="M23 67c-7-3-7 4-5 7 2 2 5 1 7-1z" fill="#ffb483"/><path d="M27 41c-4-4-4-11-3-17 1-12 26-15 33 0l1 14-8 7-15 1z" fill="#f3a277"/><path d="M38 31h2m12 0h2m-11 8c3 2 5 1 7-1" fill="none"/><path d="M22 30v-8C19 9 44 5 54 16l7 9-6 3-11-5-7 5-6-2-3 7z" fill="#192344"/><path d="M22 20c-1-8 7-12 20-12 9 0 16 6 17 12l-21 1z" fill="#ff826e"/><path d="M41 21c7-3 23-5 26-1s-8 7-17 7z" fill="#ffb39e"/><g class="walker-card"><path d="M59 50l12-3 6 7 2 17-17 4-5-5z" fill="#d5ff39"/><path d="M64 57l3 2 3-4m-6 10 9-2" fill="none"/></g></g></svg></div>';}
function shopfront(t,color,shop,modes){
 const symbol=stampSymbols[t.id==='custom'?state.mark:t.id]||stampSymbols.custom;
 const loc=state.location.trim();
 const isLocation=state.step===6;
 const walkup='<div class="loc-sidewalk" aria-hidden="true"><b>JOIN HERE</b><svg viewBox="0 0 42 42" class="loc-qr"><rect width="42" height="42" rx="3" fill="#fff"/><path fill="#161530" d="M4 4h12v12H4zm22 0h12v12H26zM4 26h12v12H4zM20 5h3v7h-3zm-1 12h6v5h-6zM5 19h8v4H5zm10 3h7v4h-7zm9 3h6v6h-6zm8-6h5v9h-5zm-13 9h3v9h-3zm10 5h8v4h-8z"/><path fill="#fff" d="M7 7h6v6H7zm22 0h6v6h-6zM7 29h6v6H7z"/><path fill="#161530" d="M9 9h2v2H9zm22 0h2v2h-2zM9 31h2v2H9z"/></svg><small>DEMO QR</small></div><div class="loc-alert" aria-hidden="true"><small>WALLET · CONCEPT</small><strong>'+shop+' is nearby</strong><span>Your rewards card is ready.</span></div>';
 return '<div class="preview-kicker"><span>LIVE SHOPFRONT</span><span>CONCEPT ART</span></div>'+modes+'<div class="shop-scene '+(isLocation?'location-scene':state.motion?'walk-run':'motion-paused')+'" style="--shop-accent:'+color+'"><div class="scene-sky" aria-hidden="true"><span class="sun-ball"></span><span class="cloud cloud-a"></span><span class="cloud cloud-b"></span><span class="back-building bb-left"></span><span class="back-building bb-right"></span></div><div class="street" aria-hidden="true"></div><div class="shop-building"><div class="shop-sign"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+symbol+'</svg><span data-scene-name>'+shop+'</span></div><div class="shop-awning" aria-hidden="true"></div><div class="shop-ground"><div class="shop-window" aria-hidden="true"><span>REGULARS<br>WELCOME</span></div><div class="shop-door" aria-hidden="true"><div class="door-leaf"><i></i></div></div></div></div>'+(isLocation?walkup:'')+shopWalker()+'<div class="scene-loc"><span aria-hidden="true">⌖</span> <span data-scene-location>'+esc(loc||'Your neighbourhood')+'</span></div><span class="scene-spark spark-one" aria-hidden="true">✦</span><span class="scene-spark spark-two" aria-hidden="true">✷</span></div><div class="scene-footer"><span>'+(isLocation?'Sidewalk QR for new customers. Nearby alert for existing passholders. Demo only · no GPS.':'Illustration only · no map or GPS')+'</span><div class="scene-controls"><button type="button" class="scene-motion" data-replay '+(state.motion?'':'disabled')+'>'+(isLocation?'Replay nearby demo':'Replay walkout')+'</button><button type="button" class="scene-motion" data-motion aria-pressed="'+(!state.motion)+'">'+(state.motion?'Pause motion':'Play motion')+'</button></div></div>';
}
let scenePulse;
function showLocationWalk(){
 const scene=root.querySelector('.location-scene');
 if(!scene)return;
 const actor=scene.querySelector('.shop-walker'),door=scene.querySelector('.shop-door');
 const frame=scene.getBoundingClientRect(),opening=door.getBoundingClientRect();
 const center=actor.offsetWidth*.46+actor.offsetLeft,sole=actor.offsetTop+actor.offsetHeight;
 const endX=opening.left-frame.left+opening.width*.49-center;
 const endY=opening.bottom-frame.top-sole-3;
 scene.style.setProperty('--loc-door-x',endX+'px');scene.style.setProperty('--loc-door-y',endY+'px');
 scene.style.setProperty('--loc-pause-x',Math.round(endX*.46)+'px');scene.style.setProperty('--loc-walk-x',Math.round(endX*.72)+'px');
 scene.classList.remove('nearby-run');
 if(!state.motion||matchMedia('(prefers-reduced-motion: reduce)').matches){scene.classList.add('nearby-still');return;}
 scene.classList.remove('nearby-still');
 requestAnimationFrame(()=>requestAnimationFrame(()=>{if(scene.isConnected)scene.classList.add('nearby-run');}));
}

function updateScene(){
 const name=root.querySelector('[data-scene-name]'),loc=root.querySelector('[data-scene-location]');
 if(name)name.textContent=state.shop.trim()||tpl().shop;
 if(loc)loc.textContent=state.location.trim()||'Your neighbourhood';
 if(!name)return false;
 clearTimeout(scenePulse);
 if(state.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  scenePulse=setTimeout(()=>{if(!name.isConnected)return;const sign=name.closest('.shop-sign');sign.classList.remove('settled');requestAnimationFrame(()=>requestAnimationFrame(()=>sign.classList.add('settled')));},140);
 }
 return true;
}
const stepNames=['Template','Goal','Visits','Timing','Reward','Brand','Location','Review','Signup'];
function summary(){const t=tpl(), waits=waitLabel();
 const cost=state.cost!==''&&Number.isFinite(Number(state.cost))&&Number(state.cost)>=0?'€'+(Number(state.cost)/state.count).toFixed(2)+' per qualifying visit if everyone redeems.':'';
 return '<div class="summary">'+(state.tpl==='custom'&&state.trade.trim()?'<div><strong>Business type</strong> · '+esc(state.trade)+'</div>':'')+(state.location.trim()?'<div><strong>Location</strong> · '+esc(state.location)+'</div>':'')+'<div><strong>Qualifying visit</strong> · '+esc(state.qualify)+'</div><div><strong>Reward</strong> · '+esc(state.reward)+' after '+state.count+' stamps</div><div><strong>Time to reward</strong> · about '+waits+' from the first paid visit at that pace</div><div><strong>Measure</strong> · '+esc(state.goal==='quiet'?'Paid visits in '+state.quiet:goals.find(g=>g[0]===state.goal)?.[2]||'Repeat paid visits')+'</div>'+(cost?'<div><strong>Reward cost</strong> · '+cost+'</div>':'')+'</div>';}
function question(){let content='', title='', sub='';
 switch(state.step){
 case 0:title='What kind of shop is it?';sub='Pick a starting look. You can change the name, colours and reward later.';content='<div class="gallery">'+grid('quiz')+'</div>';break;
 case 1:title='What would a good month look like?';sub='Choose one thing you’d like to see more of.';content='<div class="choices">'+goals.map(g=>choice('goal',...g)).join('')+'</div>'+(state.goal==='quiet'?'<label class="field">Which quiet window?<input id="quiet" maxlength="60" value="'+esc(state.quiet)+'" required></label>':'');break;
 case 2:title='What earns a stamp?';sub='Keep it simple enough to explain at the till. Only paid visits count.';content=(state.tpl==='custom'?'<label class="field">Your type of business, optional<input id="trade" maxlength="55" value="'+esc(state.trade)+'" placeholder="e.g. Tailor, bike repair, music studio"></label>':'')+'<label class="field">One stamp for<input id="qualify" maxlength="80" required value="'+esc(state.qualify)+'"></label><p class="status">Example: '+esc(tpl().join)+'.</p>';break;
 case 3:title='How often do regulars come in?';sub='An estimate is fine. We’ll show how long the reward might take.';content='<div class="preset-row">'+suggestedDays[tpl().id].map(n=>choice('days',n,n===1?'Every day':'Every '+n+' days')).join('')+'</div><label class="field">Days between visits<input id="days" type="number" step="1" min="1" max="365" required inputmode="numeric" value="'+esc(state.days)+'"></label><p class="insight" id="timing-insight"></p>';break;
 case 4:title='What’s worth coming back for?';sub='Pick a reward your regulars actually want, then set the stamp count.';content='<div class="stepper"><button type="button" data-count="-1" aria-label="Remove one required stamp" '+(state.count<=2?'disabled':'')+'>−</button><span>'+state.count+' stamps</span><button type="button" data-count="1" aria-label="Add one required stamp" '+(state.count>=12?'disabled':'')+'>+</button></div><div class="preset-row" aria-label="Suggested rewards">'+suggestions[tpl().id].map(n=>choice('reward',n,n)).join('')+'</div><label class="field">Reward<input id="reward" maxlength="70" required value="'+esc(state.reward)+'"></label><label class="field">Direct cost to you (€), optional<input id="cost" type="number" step="0.01" min="0" max="10000" inputmode="decimal" value="'+esc(state.cost)+'"></label><p class="insight" id="reward-insight"></p>';break;
 case 5:title='Put your name on it.';sub='See your name and colours on the shopfront. Add a logo if you have one.';content='<label class="field">Shop name<input id="shop" maxlength="45" placeholder="'+esc(tpl().shop)+'" value="'+esc(state.shop)+'"></label><label class="field">Demo logo (PNG, JPG or WebP under 2 MB)<input type="file" id="logo" accept="image/png,image/jpeg,image/webp"></label><p class="status" id="logo-feedback">'+(logo?'Logo loaded for this session.':'Logo previews locally and isn’t uploaded.')+'</p><div class="swatches" aria-label="Card color">'+palette.map(([n,c])=>'<button type="button" class="swatch" style="--sw:'+c+'" data-choice="color" data-value="'+c+'" data-dark="'+(c==='#234dff')+'" aria-pressed="'+(state.color===c)+'">'+esc(n)+'</button>').join('')+'</div><div class="preset-row" aria-label="Artwork style">'+[['arcade','Arcade'],['clean','Clean'],['mono','Mono']].map(([v,n])=>choice('look',v,n)).join('')+'</div>'+(state.tpl==='custom'?'<div class="preset-row" aria-label="Stamp symbol">'+[['custom','Star'],['bolt','Lightning'],['heart','Heart'],['retail','Shopping bag'],['gift','Gift']].map(([v,n])=>choice('mark',v,n)).join('')+'</div>':'');break;
 case 6:title='Where do people find you?';sub='Pick a town to see a nearby customer walk past, get a sample Wallet alert, and head inside.';content='<label class="field">Town or neighbourhood, optional<input id="location" maxlength="45" autocomplete="off" placeholder="e.g. Limerick" value="'+esc(state.location)+'"></label><div class="preset-row" aria-label="Example locations">'+['Limerick','Cork','Galway','Dublin'].map(n=>choice('location',n,n)).join('')+'</div><p class="status">No GPS, address search or customer tracking. You can leave this blank.</p>';break;
 case 7:title='Give it a once-over.';sub='Check the deal, then preview an empty, part-filled or full card.';content=summary()+'<div class="swatches" aria-label="Card progress preview">'+[['zero','New'],['progress','In progress'],['full','Reward ready']].map(([v,n])=>choice('progress',v,n)).join('')+'</div>';break;
 case 8:title=state.done?'Try the full stamp flow.':'Ready to try it at the till?';sub=state.done?'Simulate a customer joining, then make one confirmed checkout per stamp. Watch the artwork change on the same card.':'This is a practice shop. Nothing goes live, and you don’t need an account.';content=state.done?demoActions():'<label class="field">Fictional account<input value="owner@example.test" readonly></label><p class="status">No email sent. No password, payment or Wallet account needed.</p>';break;
 }
 return label(state.step,stepNames[state.step])+'<h1 tabindex="-1">'+title+'</h1><p>'+sub+'</p>'+content;
}
function demoActions(){
 if(!state.joined)return state.scanOpened?'<div class="actions"><button type="button" class="btn lime" data-join>Save demo card</button></div><p class="status">Approve the branded card before moving to checkout.</p>':'<div class="actions"><button type="button" class="btn lime" data-scan>Simulate counter QR scan</button></div><p class="status">This opens the customer join preview. No camera or real QR required.</p>';
 const n=demoBalance(), full=n===countFor();
 const msg=state.redeemed?'Reward redeemed in this demo.':full?'Full card. The reward is ready to redeem.':state.visit?'Checkout '+state.checkout+' recorded. Open a new checkout to test another visit.':n?'Checkout '+state.checkout+' is ready.':'Demo card saved. Confirm the first paid visit.';
 return '<div class="summary"><div><strong>One saved card</strong> · '+n+' of '+countFor()+' stamps</div><div><strong>Demo checkout</strong> · #'+state.checkout+'</div></div><div class="actions"><button type="button" class="btn lime" data-test '+(state.visit||full||state.redeemed?'disabled':'')+'>Confirm paid visit</button>'+(state.visit&&!full?'<button type="button" class="btn" data-next>Open next checkout</button>':'')+(full&&!state.redeemed?'<button type="button" class="btn" data-redeem>Redeem reward</button>':'')+(state.visit&&!state.redeemed?'<button type="button" class="text-btn" data-undo>Undo this visit</button>':'')+'<button type="button" class="text-btn" data-restart>Restart stamp test</button></div><p class="status" role="status">'+msg+'</p>';
}
function timingHint(){const e=$('#timing-insight');if(e)e.textContent=canContinue()?'At this pace, '+countFor()+' stamps take about '+waitLabel()+' after the first visit.':'Enter a whole number from 1 to 365.';}
function renderBuild(focus){root.innerHTML='<section class="wizard wrap"><div class="wizard-banner"><a class="wizard-home" href="#home">HUHPERKS <span>ARCADE</span></a><span>YOUR SHOP SETUP</span><strong>STEP '+(state.step+1)+' / 9</strong></div><div class="wizard-progress" aria-hidden="true"><i style="--done:'+((state.step+1)/9*100)+'%"></i></div><ol class="crumbs" aria-label="Setup progress">'+stepNames.map((n,i)=>'<li '+(state.step===i?'aria-current="step"':'')+'>'+n+'</li>').join('')+'</ol><div class="wizard-grid"><form class="question" id="quiz">'+question()+'<div class="q-actions"><button type="button" class="text-btn" data-back>'+ (state.step===0?'Back to home':'Back')+'</button>'+(state.done&&state.step===8?'':'<button type="submit" class="btn lime" '+(canContinue()?'':'disabled')+'>'+(state.step===0?'Use this template':state.step===6?(state.location.trim()?'Use this location':'Skip for now'):state.step===7?'Save my card':state.step===8?'Open practice shop':'Continue')+'</button>')+'</div></form><aside class="preview" id="preview" aria-label="Card preview">'+previewHTML()+'</aside></div></section>';
 if(state.step===4)rewardHint();if(state.step===3)timingHint();if(state.step===6)showLocationWalk();if(focus)root.querySelector('h1')?.focus({preventScroll:true});}
function rewardHint(){const e=$('#reward-insight');if(!e)return;const w=waitLabel();const ok=state.cost!==''&&Number.isFinite(+state.cost)&&+state.cost>=0&&+state.cost<=10000;e.textContent='About '+w+' from the first paid visit.'+(ok?' €'+(+state.cost/state.count).toFixed(2)+' per qualifying visit if everyone redeems.':'');}
function canContinue(){return state.step===0?!!state.tpl:state.step===1?!!state.goal&&(state.goal!=='quiet'||!!state.quiet.trim()):state.step===2?!!state.qualify.trim():state.step===3?Number.isInteger(Number(state.days))&&Number(state.days)>=1&&Number(state.days)<=365:state.step===4?!!state.reward.trim():true;}
function showPreview(){const p=$('#preview');if(p)p.innerHTML=previewHTML();if(state.step===6)showLocationWalk();}
function labArt(t,name,reward,color,n,count,look='arcade',branding='',design){return '<article class="lab-pass"><div class="pass-head"><span class="pass-shop">'+(branding?'<img alt="" src="'+esc(branding)+'">':'')+esc(name||t.shop)+'</span><span class="pass-counter"><small>STAMPS</small>'+n+'/'+count+'</span></div>'+renderStampArt(t,color,look,n,count,false,undefined,design,name,branding)+'<div class="pass-metadata"><div><small>REWARD</small><p class="pass-rule">'+esc(reward||t.reward)+'</p></div><div><small>TO GO</small><p class="pass-rule">'+(count-n)+'</p></div></div><span class="lab-footnote">'+(n===count?'Reward unlocked · demo':'Illustrative card · no Wallet pass issued')+'</span></article>';}
function landingCardArt(t,name,reward,color,n,count){
 return labArt(t,name,reward,color,n,count,'arcade','',circuitTracksDesign());
}
function labControls(){
 const t=templates.find(x=>x.id===lab.id)||templates[1];$('#lab-template').innerHTML=templates.map(x=>'<option value="'+x.id+'" '+(x.id===t.id?'selected':'')+'>'+esc(x.id==='custom'?'Something else':x.name)+'</option>').join('');
 $('#lab-name').value=lab.name;$('#lab-reward').value=lab.reward;$('#lab-count').value=lab.count;
 $('#lab-custom').innerHTML=lab.id==='custom'?'<label class="field">What do people come back for?<input id="lab-trade" maxlength="55" placeholder="e.g. Guitar lessons or bike repairs" value="'+esc(lab.trade)+'"></label>':'';
 $('#lab-colors').innerHTML=palette.map(([n,c])=>'<button type="button" class="swatch" style="--sw:'+c+'" data-lab-color="'+c+'" data-dark="'+(c==='#234dff')+'" aria-pressed="'+(lab.color===c)+'">'+esc(n)+'</button>').join('');
}
function drawLab(){const t=templates.find(x=>x.id===lab.id)||templates[1];const n=Math.max(0,Math.min(lab.count,lab.stamps));$('#lab-card').innerHTML=landingCardArt(t,lab.name||lab.trade,lab.reward,lab.color,n,lab.count);$('#lab-progress').textContent=n===lab.count?'Reward ready':n+' of '+lab.count+' demo stamps';$('[data-lab-stamp]').disabled=n===lab.count;$('[data-lab-reset]').disabled=n===0;}
function drawFilters(){ $('#filters').innerHTML=segments.map(([id,n])=>'<button type="button" class="filter" data-filter="'+id+'" aria-pressed="'+(id===homeFilter)+'">'+esc(n)+'</button>').join('');$('[data-grid]').innerHTML=grid('home');}
const taleScenes=[
 {tag:'OPEN',tone:'day'},
 {tag:'SCAN THE SIGN',tone:'mint'},
 {tag:'PAID VISIT',tone:'gold'},
 {tag:'INVITE A FRIEND',tone:'pink',label:'REFERRAL · PREVIEW',title:'Coffee together?',copy:'A link to a new card. Not a copy of Maya’s.',action:'Invite link · illustration'},
 {tag:'HONEST REVIEWS',tone:'blue',label:'GOOGLE REVIEW · PREVIEW',title:'How was your visit?',copy:'Honest feedback. No benefit for posting.',action:'Google review link · illustration'},
 {tag:'COFFEE ON US',tone:'lime',stamps:6}
];
let taleFrame=0,taleIndex=-1,talePhase='';
function rider(){
 return '<svg viewBox="0 0 145 120" aria-hidden="true"><g stroke="#191d35" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 104h103" stroke="#1b245550" stroke-width="5"/><g class="rider-board"><path d="M26 101c5 4 11 5 18 5h63c8 0 13-2 17-6" fill="none" stroke="#191d35" stroke-width="7"/><path d="M28 99c5 4 11 5 18 5h60c7 0 13-2 17-6" fill="none" stroke="#d5ff39" stroke-width="3"/><circle cx="47" cy="111" r="5" fill="#fd9c88"/><circle cx="101" cy="111" r="5" fill="#fd9c88"/></g><g class="rider-body"><path d="M67 63c11 4 22 5 33 11l-8 12-15 7-10-10 12-8-19-3z" fill="#3c57c0"/><path d="M55 65l15 5-11 13-10 15-14-6 7-15z" fill="#5571e5"/><path d="M31 91l16 2 7 6-3 5H30z" fill="#dcff41"/><path d="M83 85l8-5 12 13-1 6-14 3-10-6z" fill="#f3f5ff"/><path d="M52 39l14-4 14 13-5 16-21 7-13-7z" fill="#8f72f9"/><path d="M47 48 32 69 21 73l-4-8 11-4 12-20z" fill="#b09bff"/><path d="M24 64c1 5 0 10-5 11-2 0-5-3-7-7z" fill="#ffb88d"/><path d="M72 44l17 10 16-6 7 8-20 10-20-10z" fill="#624ace"/><path d="M103 49c2-7 12-6 14-1 1 4-2 8-6 8z" fill="#ffb88d"/><path d="M46 35c1-8 7-18 17-20 11-2 20 4 20 15l-3 10-13 6-13-3z" fill="#f8a779"/><path d="M65 30h2m9 0h2m-11 7c3 2 7 2 9-1" fill="none"/><path d="M45 31C40 22 47 10 56 7c13-4 26 1 30 13l1 7-15-3-12 5z" fill="#27d9f9"/><path d="m51 16 6-5m3 9 10-4m-21 8 8-1" fill="none" stroke="#f8fdff"/><path d="m78 28 15 1 4 6-13 1" fill="#21294c"/><path d="M65 43l-3 8-7-2 1-8" fill="#f8a779"/></g></g><path d="M3 88h15m-4 8h11m99-16h14" stroke="#fbf8ff" stroke-width="3" stroke-linecap="round"/></svg>';
}
function taleWalker(){return shopWalker().replace('#ff826e','#27d9f9').replace('#ffb39e','#bff6ff').replace('--shop-accent,#3154ff','--shop-accent,#8f72f9');}
function talePanel(index,scene,phase){
 if(phase==='arrival'||phase==='door')return '<div class="tale-sign"><span class="badge">FLAT OUT COFFEE</span><strong>Good coffee.<br>Better company.</strong><p>Six paid visits. Your next coffee is on us.</p><span class="tale-glyph">✦</span></div>';
 if(phase==='scan')return '<div class="phone-camera"><small>CAMERA · DEMO</small><span class="camera-view"><i></i><b>▦</b></span><strong>Point at the counter QR</strong></div>';
 if(phase==='join')return '<div class="tale-sign join"><span class="badge">FLAT OUT COFFEE</span><strong>Join the regulars.</strong><p>Six visits. A free coffee.</p><span class="tale-demo-action">Save to Google Wallet · demo</span></div>';
 if(phase==='confirm')return '<div class="tale-sign"><span class="badge">STAFF VIEW · DEMO</span><strong>Confirm paid visit</strong><p>One stamp for this checkout.</p><span class="tale-demo-action">Payment checked</span></div>';
 if(scene.label)return '<div class="tale-sign join"><span class="badge">'+scene.label+'</span><strong>'+scene.title+'</strong><p>'+scene.copy+'</p><span class="tale-demo-action">'+scene.action+'</span></div>';
 const t=templates[1], n=phase==='saved'?0:index===2?1:scene.stamps;
 return '<span class="badge">'+(phase==='saved'?'SAVED · DEMO':(phase==='stamped'||phase==='exit')?'STAMP ADDED · DEMO':'REWARD READY · DEMO')+'</span>'+landingCardArt(t,t.shop,t.reward,t.color,n,6);
}
function getTalePhase(index,p){
 if(index===0)return p<.48?'arrival':'door';
 if(index===1)return p<.40?'scan':p<.72?'join':'saved';
 if(index===2)return p<.34?'confirm':p<.69?'stamped':'exit';
 return ['referral','review','reward'][index-3];
}
function drawTale(){
 const street=$('#story-street'),stage=$('.tale-stage'),actor=$('#street-actor');
 if(!street||!stage||!actor)return;
 const steps=[...root.querySelectorAll('[data-tale]')];
 const compact=matchMedia('(max-width:680px)').matches;
 const marker=innerHeight*(compact?.67:.53);
 const rects=steps.map(s=>s.getBoundingClientRect());let index=0;
 rects.forEach((rect,i)=>{if(rect.top<=marker)index=i;});
 const scene=taleScenes[index],rect=rects[index];
 const p=Math.max(0,Math.min(1,(marker-rect.top)/Math.max(1,rect.height)));
 const phase=getTalePhase(index,p);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(index!==taleIndex){
  taleIndex=index;street.dataset.beat=String(index);stage.dataset.tone=scene.tone;
  $('#tale-count').textContent=String(index+1).padStart(2,'0')+' / '+String(taleScenes.length).padStart(2,'0');
  steps.forEach((step,i)=>step.toggleAttribute('data-current',i===index));
 }
 if(phase!==talePhase){
  talePhase=phase;stage.dataset.phase=phase;
  actor.innerHTML=phase==='arrival'?rider():index===5?'<div class="walker-pair">'+taleWalker()+shopWalker()+'</div>':taleWalker()+(phase==='exit'?'<span class="walkout-cup">☕</span>':'');
  $('#tale-sticker').textContent=({door:'THROUGH THE DOOR',join:'JOIN THE CAFÉ',saved:'CARD SAVED',stamped:'+1 PAID VISIT',exit:'SEE YOU NEXT TIME'})[phase]||scene.tag;
  $('#story-card').innerHTML=talePanel(index,scene,phase);
 }
 const inside=index===1||(index===2&&phase!=='exit');
 street.dataset.inside=String(inside);
 const aperture=street.querySelector('.street-door').getBoundingClientRect(), view=street.getBoundingClientRect(), w=street.clientWidth;
 const door=aperture.left-view.left+aperture.width/2-w*.1-actor.offsetWidth*.32;
 const t=phase==='door'?(p-.48)/.52:phase==='exit'?(p-.69)/.31:p;
 const x=phase==='arrival'?door*.83*Math.min(p/.48,1):phase==='door'?door*(.83+.17*t):phase==='exit'?door+w*.09*t:inside?w*.23:index===5?w*(.15+.28*t):w*.48;
 const y=phase==='door'?-29*t:phase==='exit'?-29*(1-t):0;
 actor.style.transform='translate('+Math.round(reduced?door*.84:x)+'px,'+Math.round(reduced?0:y)+'px) scale('+((phase==='door'&&!reduced?1-.19*t:phase==='exit'&&!reduced?.81+.19*t:1).toFixed(2))+')';
 actor.style.opacity=String(phase==='door'&&!reduced?Math.max(0,1-Math.max(0,t-.86)/.14):phase==='exit'&&!reduced?Math.min(1,.12+t*4):1);
 street.dataset.walking=String(!reduced&&['arrival','door','exit','reward'].includes(phase)&&p<.97&&rect.top<=marker);
 $('#tale-meter').style.width=((index+p)/taleScenes.length*100)+'%';
}
function scheduleTale(){if(!taleFrame&&$('#story-street'))taleFrame=requestAnimationFrame(()=>{taleFrame=0;drawTale();});}
function renderHome(){root.replaceChildren($('#home').content.cloneNode(true));$('#landing-hero-card').innerHTML=landingCardArt(templates[1],templates[1].shop,templates[1].reward,templates[1].color,3,6);$('#hero-rider').innerHTML=rider();labControls();drawLab();drawFilters();taleIndex=-1;talePhase='';drawTale();const h=location.hash;if(['#how','#story','#features','#maker','#templates','#cards','#scoreboard','#counter-kit','#pricing','#faq','#demo-details'].includes(h))requestAnimationFrame(()=>document.querySelector(h)?.scrollIntoView());}
function route(){hpStopStation();if(location.hash==='#wallet-updates'){document.body.classList.add('desk-mode');huhWalletCustomer();scrollTo(0,0);return;}if(location.hash==='#station'||location.hash.startsWith('#station/check-in/')){document.body.classList.add('desk-mode');hpRenderStation();scrollTo(0,0);return;}if(location.hash==='#spin-rehearsal'){document.body.classList.add('desk-mode');renderSpinCustomer();scrollTo(0,0);return;}if(location.pathname==='/reward'||location.hash==='#reward-browser-rehearsal'){document.body.classList.add('desk-mode');renderBrowserReward();return;}const menu=$('.mobile-nav');if(menu)menu.open=false;const isDesk=location.hash==='#dashboard'||location.hash.startsWith('#dashboard/');const isJoin=location.hash==='#join-preview',isLogin=location.hash==='#login';document.body.classList.toggle('desk-mode',isDesk||isJoin||isLogin);if(isLogin){drawDemoLogin();scrollTo({top:0,behavior:'instant'});return;}if(isJoin){joinPreviewSaved=false;joinPreviewFirstName='';renderJoinPreview();scrollTo({top:0,behavior:'instant'});return;}if(isDesk){joinPreviewFirstName='';deskNotice='';drawDesk(true);scrollTo({top:0,behavior:'instant'});return;}if(location.hash==='#build'||location.hash.startsWith('#build/')){const edit={brand:5,reward:4}[location.hash.split('/')[1]];if(edit!==undefined){if(!state.tpl)selectTemplate(templates[1]);state.step=edit;state.tab=edit===5?'shop':'wallet';save();}renderBuild(false);scrollTo(0,0);}else{renderHome();if(location.hash==='#home')scrollTo(0,0);}}
function start(){if(location.hash==='#build'){renderBuild(true);scrollTo(0,0);}else location.hash='build';}
function advance(){if(!canContinue())return;const step=state.step;if(step===8){state.done=true;resetVisit();state.tab='join';save();location.hash='dashboard/today';return;}else{state.step++;if(state.step===5||state.step===6)state.tab='shop';if(state.step===7)state.tab='wallet';}save();renderBuild(true);scrollTo({top:0,behavior:'instant'});}
function burst(btn){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;const r=btn.getBoundingClientRect();for(let i=0;i<7;i++){const a=i/7*2*Math.PI,e=document.createElement('span');e.className='fx';e.textContent=i%2?'✦':'✶';e.setAttribute('aria-hidden','true');e.style.cssText='--x:'+Math.round(r.left+r.width/2)+'px;--y:'+Math.round(r.top+r.height/2)+'px;--a:'+Math.round(Math.cos(a)*84)+'px;--b:'+Math.round(Math.sin(a)*84)+'px;'+(i%2?'color:#4971ff':'');document.body.append(e);setTimeout(()=>e.remove(),430);}}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.matches('[data-start]')){start();return;}
 if(b.id==='reset'){if((state.tpl||getDesk().events.length)&&!confirm('Reset the demo and discard this browser’s draft and practice activity?'))return;deskMemory=deskReset();putDesk();state=initial();logo='';save();location.hash='home';route();return;}
 if(b.dataset.filter){homeFilter=b.dataset.filter;drawFilters();root.querySelector('[data-filter="'+homeFilter+'"]')?.focus();return;}
 if(b.dataset.labColor){lab.color=b.dataset.labColor;root.querySelectorAll('[data-lab-color]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.labColor===lab.color)));drawLab();return;}
 if(b.hasAttribute('data-lab-stamp')){if(lab.stamps>=lab.count)return;lab.stamps++;drawLab();burst(b);return;}
 if(b.hasAttribute('data-lab-reset')){lab.stamps=0;drawLab();return;}
 if(b.hasAttribute('data-lab-start')){const t=templates.find(x=>x.id===lab.id);if(!t||!$('#lab-count').checkValidity())return;if(state.tpl&&state.step>0&&!confirm('Start with this design? This replaces your saved draft.'))return;state=initial();selectTemplate(t);state.shop=lab.name.trim();state.trade=lab.trade.trim();state.reward=lab.reward.trim()||t.reward;state.color=lab.color;state.count=lab.count;state.step=1;state.progress='zero';save();start();return;}
 if(b.dataset.template){const t=templates.find(t=>t.id===b.dataset.template);if(!t)return;burst(b);const hasEdits=state.tpl&&state.tpl!==t.id&&state.step>0;if(hasEdits&&!confirm('Switch template? This replaces the draft with the new template’s defaults.'))return;if(state.tpl!==t.id)state.step=0;selectTemplate(t);if(b.dataset.origin==='home'){start();}else{renderBuild(false);root.querySelector('[data-template="'+t.id+'"]')?.focus({preventScroll:true});}return;}
 if(b.dataset.choice){const f=b.dataset.choice,v=b.dataset.value;if(f==='location'||f==='color'||f==='look')burst(b);if(!['goal','days','color','progress','look','reward','mark','location'].includes(f))return;state[f]=f==='days'?Number(v):v;if(f==='progress'||f==='look'||f==='mark')state.tab='wallet';if(f==='location')state.tab='shop';save();renderBuild(false);root.querySelector('[data-choice="'+f+'"][data-value="'+v+'"]')?.focus({preventScroll:true});return;}
 if(b.dataset.count){const d=Number(b.dataset.count);state.count=Math.max(2,Math.min(12,state.count+d));save();renderBuild(false);(root.querySelector('[data-count="'+d+'"]:not(:disabled)')||root.querySelector('[data-count]:not(:disabled)'))?.focus({preventScroll:true});return;}
 if(b.hasAttribute('data-back')){if(!state.step){location.hash='home';return;}state.done=false;resetVisit();state.step--;if(state.step===5||state.step===6)state.tab='shop';save();renderBuild(true);return;}
 if(b.hasAttribute('data-replay')){if(root.querySelector('.location-scene')){showLocationWalk();return;}const scene=root.querySelector('.shop-scene');if(!scene||!state.motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return;scene.classList.remove('walk-run');requestAnimationFrame(()=>requestAnimationFrame(()=>{if(scene.isConnected)scene.classList.add('walk-run');}));return;}
 if(b.hasAttribute('data-motion')){state.motion=!state.motion;save();showPreview();root.querySelector('[data-motion]')?.focus();return;}
 if(b.dataset.preview){state.tab=b.dataset.preview;save();showPreview();root.querySelector('[data-preview="'+state.tab+'"]')?.focus();return;}
 if(b.hasAttribute('data-scan')){state.scanOpened=true;state.tab='join';save();renderBuild(true);return;}
 if(b.hasAttribute('data-join')){if(!state.scanOpened)return;state.joined=true;state.tab='wallet';save();renderBuild(true);return;}
 if(b.hasAttribute('data-next')){if(!state.visit||demoBalance()>=countFor())return;state.checkout++;state.visit=false;state.tab='checkout';save();renderBuild(true);return;}
 if(b.hasAttribute('data-test')){if(!state.joined||state.visit||state.redeemed||demoBalance()>=countFor())return;state.stamps=demoBalance()+1;state.visit=true;state.tab='wallet';save();burst(b);renderBuild(true);return;}
 if(b.hasAttribute('data-undo')){if(!state.visit||state.redeemed)return;state.stamps=Math.max(0,demoBalance()-1);state.visit=false;state.tab='wallet';save();renderBuild(true);return;}
 if(b.hasAttribute('data-redeem')){if(state.redeemed||demoBalance()!==countFor())return;state.redeemed=true;state.tab='wallet';save();renderBuild(true);return;}
 if(b.hasAttribute('data-restart')){resetVisit();state.tab='join';save();renderBuild(true);}

});
document.addEventListener('submit',e=>{if(e.target.id!=='quiz')return;e.preventDefault();const button=e.submitter;if((state.step===0||state.step===8)&&button)burst(button);advance();});
document.addEventListener('input',e=>{const el=e.target;
 if(['lab-name','lab-trade','lab-reward','lab-count'].includes(el.id)){
 const key=el.id.slice(4);
 if(key==='count'){const valid=el.value!==''&&el.checkValidity();$('#lab-error').textContent=valid?'':'Enter a whole number from 2 to 12.';$('[data-lab-start]').disabled=!valid;if(!valid)return;lab.count=Number(el.value);lab.stamps=Math.min(lab.stamps,lab.count);}
 else lab[key]=el.value;
 drawLab();return;}
 if(!['shop','qualify','cost','reward','quiet','days','trade','location'].includes(el.id))return;state[el.id]=el.value;save();if(!(['shop','location'].includes(el.id)&&updateScene()))showPreview();rewardHint();timingHint();if(el.id==='days'||el.id==='reward'||el.id==='location')root.querySelectorAll('[data-choice="'+el.id+'"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===el.value)));const next=$('#quiz button[type=submit]');if(next){next.disabled=!canContinue();if(state.step===6)next.textContent=state.location.trim()?'Use this location':'Skip for now';}});
document.addEventListener('change',e=>{if(e.target.id==='lab-template'){const t=templates.find(x=>x.id===e.target.value);if(!t)return;lab={id:t.id,name:t.id==='custom'?'':t.shop,reward:t.id==='custom'?'':t.reward,count:t.count,color:t.color,stamps:Math.min(2,t.count-1),trade:''};labControls();drawLab();$('#lab-error').textContent='';$('[data-lab-start]').disabled=false;return;}if(e.target.id!=='logo')return;const f=e.target.files[0], msg=$('#logo-feedback');if(!f)return;if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>2e6){msg.textContent='Pick a PNG, JPG or WebP under 2 MB.';return;}const r=new FileReader();r.onload=()=>{logo=String(r.result);showPreview();if($('#logo-feedback'))$('#logo-feedback').textContent='Logo loaded for this session.';};r.readAsDataURL(f);});
addEventListener('hashchange',route);addEventListener('resize',scheduleTale);addEventListener('scroll',scheduleTale,{passive:true});route();
