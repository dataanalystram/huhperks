/* One browser-local practice identity. QR payloads never include names, Wallet IDs or credentials. */
const hpPracticeMember={id:'ram',name:'Ram',mark:'R',tone:'green',code:'HP-TEST-RAM'};
const hpPracticeOrigin='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site';
const hpPracticeRoutes={join:'#join-preview',counter:'#dashboard/counter/scan/HP-TEST-RAM',shop:'#dashboard/shop',card:'#dashboard/card/design'};
const hpStationInterval=20000;
const hpStationSlot=(now=Date.now())=>Math.floor(now/hpStationInterval);
const hpStationHash=slot=>'#station/check-in/'+slot.toString(36);
const hpStationState=(hash,now=Date.now())=>{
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
  (typeof href==='string'&&href.startsWith(hpPracticeOrigin+'/')&&/^#station\/check-in\/[0-9a-z]{1,9}$/.test(href.slice(hpPracticeOrigin.length+1)))||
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
 const symbol=p?.mark&&p.mark!=='custom'?p.mark:p?.t?.id;
 if(selected==='brand'){
  const img=p?.branding??(typeof logo==='string'?logo:'');
  if(typeof img==='string'&&/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/i.test(img))return '<img class="hp-merchant-logo" alt="" src="'+esc(img)+'">';
 }
 const art=(typeof stampSymbols!=='undefined'&&(stampSymbols[symbol]||stampSymbols.custom))||'';
 return art?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+art+'</svg>':'<span aria-hidden="true">✦</span>';
}
