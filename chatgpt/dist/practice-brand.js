/* One browser-local practice identity. QR payloads never include names, Wallet IDs or credentials. */
const hpPracticeMember={id:'ram',name:'Ram',mark:'R',tone:'green',code:'HP-TEST-RAM'};
const hpPracticeOrigin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
const hpPracticeRoutes={join:'#join-preview',counter:'#dashboard/counter/scan/HP-TEST-RAM',shop:'#dashboard/shop',card:'#dashboard/card/design'};
const hpStationInterval=20000;
const hpStationSlot=(now=Date.now())=>Math.floor(now/hpStationInterval);
const hpStationHash=slot=>'#station/check-in/'+slot.toString(36);
const hpStationState=(hash,now=Date.now())=>{
 if(hash==='#station/check-in/fixed')return 'fixed';
 const match=/^#station\/check-in\/([0-9a-z]{1,9})$/.exec(hash);
 if(!match)return 'invalid';
 const slot=parseInt(match[1],36),current=hpStationSlot(now);
 return slot===current?'current':slot<current?'expired':'invalid';
};
const hpPracticeQRCache=new Map();
function hpPracticeUrl(kind){
 const hash=hpPracticeRoutes[kind];if(!hash)return '';
 // Keep printed codes stable across names/logos and across development browsers.
 return hpPracticeOrigin+'/'+hash;
}
function hpPracticeQrSvg(kind){return hpPracticeQrForUrl(hpPracticeUrl(kind));}
function hpPracticeQrForUrl(href){
 const allowed=Object.keys(hpPracticeRoutes).some(k=>hpPracticeUrl(k)===href)||
  (typeof href==='string'&&href.startsWith(hpPracticeOrigin+'/')&&/^\?src=(poster|story|website)#join-preview$/.test(href.slice(hpPracticeOrigin.length+1)))||
  (typeof href==='string'&&href.startsWith(hpPracticeOrigin+'/')&&/^#station\/check-in\/(?:[0-9a-z]{1,9}|fixed)$/.test(href.slice(hpPracticeOrigin.length+1)))||
  (typeof href==='string'&&href.startsWith(hpPracticeOrigin+'/')&&/^#dashboard\/shop\/referrals\/practice-[0-9a-f]{8}$/.test(href.slice(hpPracticeOrigin.length+1)));
 if(!allowed||typeof qrcode!=='function')return '';
 if(hpPracticeQRCache.has(href))return hpPracticeQRCache.get(href);
 const model=qrcode(0,'Q');model.addData(href);model.make();
 const w=model.getModuleCount(),side=w+8,path=[];
 for(let y=0;y<w;y++)for(let x=0;x<w;x++)if(model.isDark(y,x))path.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z');
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="216" height="216" viewBox="0 0 '+side+' '+side+'" shape-rendering="crispEdges"><rect width="'+side+'" height="'+side+'" fill="#fff"/><path d="'+path.join('')+'" fill="#17191f"/></svg>';
 if(hpPracticeQRCache.size>=24)hpPracticeQRCache.clear();
 hpPracticeQRCache.set(href,svg);return svg;
}
function hpPracticeQrSource(kind){
 const svg=hpPracticeQrSvg(kind);
 return svg?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg):kind==='join'?'assets/join-preview-qr.svg':kind==='shop'?'assets/shop-workspace-qr.svg':'';
}
function hpPracticeInviteUrl(code){
 return typeof code==='string'&&/^practice-[0-9a-f]{8}$/.test(code)?hpPracticeOrigin+'/#dashboard/shop/referrals/'+code:'';
}
function hpPracticeInviteImage(code){
 const svg=hpPracticeQrForUrl(hpPracticeInviteUrl(code));
 return svg?'<img class="hp-practice-qr hp-referral-qr" width="216" height="216" src="data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)+'" alt="Private practice referral QR">':'';
}
function hpPracticeQrImage(kind,alt,attrs=''){
 const src=hpPracticeQrSource(kind);
 return src?'<img '+attrs+' width="216" height="216" src="'+src+'" alt="'+esc(alt)+'">':'';
}
function hpMerchantBranding(p,selected='brand'){
 const brand=selected==='brand'?hpCounterBrand(p):null;
 if(brand?.kind==='upload')return '<img class="hp-merchant-logo" alt="" src="'+esc(brand.img)+'">';
 const symbol=brand?.kind||(p?.mark&&p.mark!=='custom'?p.mark:p?.t?.id);
 const art=(typeof stampSymbols!=='undefined'&&(stampSymbols[symbol]||stampSymbols.custom))||'';
 return art?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+art+'</svg>':'<span aria-hidden="true">✦</span>';
}

/* Original counter-print family. A bank of pictograms gets a consistent arcade silhouette,
   while distinct palettes, props and plate shapes keep each merchant artwork recognizable. */
const hpBrandArtThemes={
 custom:['Star','#e0fb55','#ff8d81','ticket'],beauty:['Sparkle','#fac3ff','#8ee9dc','gem'],bakery:['Croissant','#ffbb75','#fff3bd','sun'],
 fitness:['Dumbbell','#dcfc56','#68ddff','octagon'],pet:['Paw','#dcfc56','#ffaa9d','round'],restaurant:['Cloche','#ffe998','#edb4f4','sun'],
 retail:['Shopping bag','#7be4ff','#f8c962','ticket'],florist:['Flower','#ff8ed0','#b6fa9b','sun'],auto:['Car','#ff8679','#ffeaa4','octagon'],
 bolt:['Lightning','#ffe55e','#9ac6ff','gem'],heart:['Heart','#ff8fa9','#fff1d0','round'],tea:['Tea and boba','#b4f18a','#eaaefd','round'],
 pizza:['Pizza','#ffba62','#ff9377','gem'],book:['Open book','#fbeb9b','#8fd6ff','ticket'],camera:['Camera','#c5a9ff','#99eff3','octagon'],
 bike:['Bicycle','#97f5ea','#ed84ad','round'],music:['Music note','#adbdff','#fefa76','gem'],massage:['Lotus','#8cdfc1','#f5a9d8','sun'],
 icecream:['Ice cream','#ff96de','#b1f2eb','sun'],gift:['Gift','#fbae8b','#e2f466','ticket'],
 cafe:['Coffee cup','#ffe6ab','#ff887c','round'],barber:['Scissors','#dcfc56','#ffaaa2','octagon']
};
function hpBrandChoice(v){
 return v==='business'||v==='upload'||Object.hasOwn(hpBrandArtThemes,v)?v:'business';
}
function hpCounterBrand(p){
 const choice=hpBrandChoice(p?.logoMark);
 const img=p?.branding??(typeof logo==='string'?logo:'');
 const valid=typeof img==='string'&&img.length<=230000&&/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/i.test(img);
 if((p?.logoMark===undefined||choice==='upload')&&valid)return {kind:'upload',img,name:'Uploaded shop logo'};
 const byCard=p?.mark!=='custom'&&Object.hasOwn(hpBrandArtThemes,p?.mark)?p.mark:p?.t?.id;
 const candidate=choice==='business'||choice==='upload'?byCard:choice;
 const kind=Object.hasOwn(hpBrandArtThemes,candidate)?candidate:'custom';
 return {kind,name:hpBrandArtThemes[kind][0]};
}
function hpCounterBrandShell(art){
 if(art.kind==='upload')return '<path d="M75 41h93l15 15v84l-15 17H75l-15-17V56z" fill="#121833"/><path d="M73 33h92l15 15v88l-15 15H73l-15-15V48z" fill="#fff5da"/><image data-brand-upload href="'+esc(art.img)+'" x="75" y="46" width="91" height="91" preserveAspectRatio="xMidYMid meet"/>';
 const [label,base,accent,tone]=hpBrandArtThemes[art.kind];
 const plate={round:'M121 35a58 58 0 1 1 0 116 58 58 0 0 1 0-116Z',gem:'M121 29l60 36v59l-60 34-60-34V65Z',octagon:'M91 36h60l27 28v57l-26 27H90l-26-27V63Z',sun:'M121 33l17 10 20-1 7 19 18 11-2 20 8 17-13 15-3 20-20 1-13 13-19-7-19 7-14-13-19-1-3-20-13-15 8-17-2-20 18-11 7-19 20 1Z',ticket:'M78 42h86q5 14 17 17v21a12 12 0 0 0 0 24v24q-13 4-17 18H78q-5-14-17-18v-24a12 12 0 0 0 0-24V59q13-4 17-17Z'}[tone];
 const prop={round:'M181 42h23m-12-10v20M42 126h14',gem:'M47 57l11-12m-5 25 14-7M183 138l14 7',octagon:'M47 39h21m-10 10h13m116 94h17',sun:'M121 12v14m-41-7 6 10m75-11-7 13M40 118l13 3',ticket:'M48 51v24m-10-12h20m136 65 11 1'}[tone];
 const icon=stampSymbols[art.kind]||stampSymbols.custom;
 return '<path d="'+plate+'" transform="translate(6 7)" fill="#172036"/><path d="'+plate+'" fill="'+base+'"/><path d="'+plate+'" transform="translate(12 9.5) scale(.9)" fill="none" stroke="#fff9dd" stroke-width="2.6"/><path d="'+prop+'" stroke="'+accent+'" stroke-width="6"/><circle cx="121" cy="93" r="37" fill="'+accent+'"/><g transform="translate(89 61) scale(2.67)" stroke="#19253c" stroke-width="1.45" fill="none" stroke-linecap="round" stroke-linejoin="round">'+icon+'</g>';
}
