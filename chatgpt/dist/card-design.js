/* Card background is independent from stamp geometry and colours.
   These settings affect practice cards, not issued Wallet objects. */
const cardPatterns=[
 ['legacy','Original artwork'],['plain','Solid ink'],['rings','Arcade Rings'],['contour','Contour Lines'],
 ['maze','Circuit Tracks'],['ribbon','Silk Lines'],['pinstripe','Speed Stripes'],['grid','Pixel Grid'],['dots','Print Dots']
];
const cardPalettes=[
 ['violet','Midnight Arcade','#14141a','#7954bd','#d5ff39'],
 ['espresso','Espresso','#241713','#b37742','#ffc849'],
 ['porcelain','Ink & Cream','#f6f1e7','#38528f','#234dff'],
 ['jade','Pine & Jade','#102821','#308467','#75ffc4'],
 ['cobalt','Electric Cobalt','#141d3d','#436bea','#2edaff']
];
const cardPhotos=['Blue Topography','Oxblood Deco','Pine Contours','Bronze Terrazzo','Plum Jacquard','Oyster Paper','Sage Halftone','Indigo Weave','Brick Blockprint','Slate Offset','Cobalt Maze','Jade CRT','Cassis Interference','Petrol Carbon','Espresso Halftone','Anodised Midnight','Violet Foil','Moss Mineral','Glazed Porcelain','Pressed Terracotta'];
const cardInk=(v,f)=>typeof v==='string'&&/^#[a-f\d]{6}$/i.test(v)?v.toLowerCase():f;
const cardRange=(n,min,max,base)=>n==null||n===''||!Number.isFinite(+n)?base:Math.max(min,Math.min(max,Math.round(+n)));
const cardImageSafe=v=>typeof v==='string'&&v.length<=230000&&/^data:image\/webp;base64,[a-z\d+/]+={0,2}$/i.test(v);
function cardDesignClean(d={}){
 const mode=['legacy','photo',...cardPatterns.map(x=>x[0])].includes(d?.mode)?d.mode:'legacy';
 return {mode,base:cardInk(d?.base,'#14141a'),line:cardInk(d?.line,'#7c62ff'),fill:cardInk(d?.fill,''),same:d?.same!==false,
  opacity:cardRange(d?.opacity,5,85,32), shade:cardRange(d?.shade,0,85,22), crop:cardRange(d?.crop,0,100,50),
  photo:/^(0[1-9]|1\d|20)$/.test(d?.photo)?d.photo:'12',upload:cardImageSafe(d?.upload)?d.upload:'',own:d?.own===true,
  badge:['symbol','seal','logo'].includes(d?.badge)?d.badge:'symbol',watermark:d?.watermark===true};
}
// Use the very same Circuit Tracks palette and linework as the picker reference.
function circuitTracksDesign(design){
 return cardDesignClean({...design,mode:'maze',base:'#121224',line:'#a49cff',same:false,opacity:65});
}
function cardDesignForLook(design,look){
 const d=cardDesignClean(design);
 return d.mode==='legacy'&&look==='titanium'
  ?circuitTracksDesign({...d,fill:d.fill||'#2556e8'}):d;
}
function cardLum(hex){const rgb=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;}
function cardTextInk(hex){return cardLum(hex)>.179?'#08080c':'#ffffff';}
function cardInitials(v){return (String(v||'').trim().match(/[\p{L}\p{N}]+/gu)||[]).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase().slice(0,4)||'HP';}
function cardPatternPaths(mode){
 const list=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const path=d=>'<path d="'+d+'"/>';
 switch(mode){
  case 'rings':return list(19,i=>'<ellipse cx="437" cy="107" rx="'+(13+i*19)+'" ry="'+(11+i*16)+'" />');
  case 'contour':return list(15,i=>{let y=12*i-65;return path('M-16 '+y+' C70 '+(y+70)+' 128 '+(y-28)+' 239 '+(y+35)+' S411 '+(y+112)+' 503 '+(y+21));});
  case 'maze':return list(11,i=>{let y=i*19-17;return path('M-4 '+y+' H'+(49+(i%3)*15)+' l32 32 h67 l17 -17 h'+(63+(i%4)*19)+' l32 32 H508');});
  case 'ribbon':return list(19,i=>{let y=8*i-31;return path('M-12 '+(y+94)+' C174 '+(y+125)+' 298 '+(y-75)+' 499 '+(y+10));});
  case 'pinstripe':return list(32,i=>{let x=i*25-260;return path('M'+x+' 188 l215 -200')+(i%4===0?path('M'+(x+4)+' 188 l215 -200'):'');});
  case 'grid':return list(19,i=>path('M'+i*27+' 0 v185'))+list(9,i=>path('M0 '+i*24+' H480'));
  case 'dots':return '<g fill="currentColor" stroke="none">'+list(14,j=>list(42,i=>'<circle cx="'+i*12+'" cy="'+j*15+'" r="'+(Math.round((.5+3*(i/41)**1.7)*10)/10)+'"/>'))+'</g>';
  default:return '';
 }
}
function cardBackdropMarkup(d,stampColor,label){
 const tint=d.same?stampColor:d.line;
 let out='<rect width="480" height="185" fill="'+d.base+'"/>';
 if(d.mode==='photo'){
  const href=d.own&&d.upload?d.upload:'assets/card-backgrounds/'+d.photo+'.webp';
  const position=d.crop<34?'xMinYMin':d.crop>66?'xMaxYMax':'xMidYMid';
  out+='<image data-artwork-photo href="'+href+'" width="480" height="185" preserveAspectRatio="'+position+' slice"/><rect width="480" height="185" fill="'+d.base+'" opacity="'+d.shade/100+'"/>';
 }else{
  out+='<g data-linework="'+d.mode+'" fill="none" stroke="'+tint+'" color="'+tint+'" stroke-width="1.25" opacity="'+d.opacity/100+'">'+cardPatternPaths(d.mode==='legacy'?'contour':d.mode)+'</g>';
 }
 if(d.watermark)out+='<text x="452" y="175" text-anchor="end" font-family="system-ui,sans-serif" font-weight="850" font-size="142" fill="'+cardTextInk(d.base)+'" opacity=".055">'+esc(cardInitials(label))+'</text>';
 return out;
}
function challengeProgress(layout,length,progress,art,closed=[]){
 const accent=art.accent,base=art.base,ink=cardTextInk(base),full=progress>=length,kind=ProgramRules.challengeLayouts.some(([k])=>k===layout)?layout:'weeks';
 const count=Math.max(0,Math.min(length,progress)),pending=count<length;
 const windowSize=kind==='calendar'||kind==='stamps'?30:kind==='weeks'?35:length;
 const start=windowSize<length?Math.min(length-windowSize,Math.floor(count/windowSize)*windowSize):0;
 const stop=Math.min(length,start+windowSize);
 const inactive=ink+'32';
 const svgText=(x,y,n,value,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+n+'" '+extra+'>'+value+'</text>';
 let artBody='';
 if(['weeks','ring','count'].includes(kind)){
  const showTiming=kind==='ring'&&!!art.previewTiming;
  artBody+=svgText(25,40,13,showTiming?'TODAY COUNTS AT':kind==='weeks'?'YOUR CHALLENGE':kind==='ring'?'DAILY PROGRESS':length+'-DAY CHALLENGE','fill="'+(showTiming?accent:ink)+'" letter-spacing="2.1"');
  artBody+=svgText(23,91,47,showTiming?art.previewTiming.time:'Day '+count,'font-weight="850"');
  artBody+=svgText(25,118,17,showTiming?'Sample scan at 6:05 am':full?'Reward ready':(length-count)+((length-count)===1?' day to go':' days to go'),'font-weight="560"');
 }
 for(let i=start;i<stop;i++){
  const j=i-start,done=i<count,final=i===length-1,off=!!closed[i%7],today=i===count&&pending;
  const tone=done?accent:off?ink+'14':base;
  const stroke=done||today||final?accent:inactive;
  if(kind==='ring'||kind==='count'){
   const a=-Math.PI/2+((i+.5)/length)*Math.PI*2;
   const x=kind==='ring'?379+67*Math.cos(a):24+j*432/length, y=kind==='ring'?88+67*Math.sin(a):153;
   const width=kind==='ring'?Math.min(14,330/length):Math.max(3,432/length-2);
   artBody+='<rect data-day="'+(i+1)+'" width="'+width+'" height="'+(kind==='ring'?11:16)+'" rx="1.5" x="'+(kind==='ring'?-width/2:0)+'" y="'+(kind==='ring'?-5:0)+'" transform="translate('+x+' '+y+')'+(kind==='ring'?' rotate('+(a*180/Math.PI+90)+')':'')+'" fill="'+(done?accent:inactive)+'" stroke="'+(today?accent:'none')+'"/>';
  } else {
   const cols=kind==='weeks'?7:10, gap=kind==='weeks'?27:42, x=(kind==='weeks'?267:51)+j%cols*gap, y=(kind==='weeks'?40:43)+Math.floor(j/cols)*(kind==='weeks'?29:44);
   const r=kind==='weeks'?8.5:15,shape=kind==='stamps'?'<circle r="'+r+'"':'<rect x="'+(-r)+'" y="'+(-r)+'" width="'+r*2+'" height="'+r*2+'" rx="4"';
   const glyphInk=done?cardTextInk(accent):ink;
   const stampSymbol=art.mark==='custom'?art.businessMark:art.mark;
   const custom=kind==='stamps'&&done&&!final&&art.design?.badge!=='symbol'&&art.design?.badge
    ?(art.design.badge==='logo'&&studioLogoSafe(art.branding)?'<image x="-11" y="-11" width="22" height="22" href="'+esc(art.branding)+'"/>':svgText(0,4,10,esc(cardInitials(art.name)),'text-anchor="middle" fill="'+glyphInk+'" font-weight="830"')):'';
   const stamps=custom||(kind==='stamps'&&(done||final)?'<svg x="-10" y="-10" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="'+glyphInk+'" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(stampSymbols[final?'gift':stampSymbol]||stampSymbols.custom)+'</svg>':'');
   artBody+='<g data-day="'+(i+1)+'" transform="translate('+x+' '+y+')">'+shape+' fill="'+tone+'" stroke="'+stroke+'" stroke-width="'+(today?2:1.2)+'"/>'+(off&&!done?'<path d="M-'+(r-2)+' '+(r-2)+' L'+(r-2)+' -'+(r-2)+'" stroke="'+inactive+'"/>':'')+
    (stamps||(kind==='weeks'&&!final?'':svgText(0,4,kind==='weeks'?10:12,final?'✧':i+1,'text-anchor="middle" fill="'+(done?cardTextInk(accent):ink)+'" font-weight="'+(done||today?800:560)+'"')))+'</g>';
  }
 }
 if(kind==='ring')artBody+=svgText(379,98,27,Math.round(count/length*100)+'%','text-anchor="middle" font-weight="830"');
 if(start>0||stop<length)artBody+=svgText(25,173,10,'Days '+(start+1)+'–'+stop+' of '+length);
 const background=cardBackdropMarkup(art.design?{...art.design,base}:cardDesignClean({mode:art.pattern,base,line:accent,opacity:12}),accent,art.name);
 return '<svg class="challenge-art" viewBox="0 0 480 185" role="img" aria-label="Day '+count+' of '+length+'" data-challenge-layout="'+kind+'" fill="'+ink+'" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="185" fill="'+base+'"/>'+background+artBody+'</svg>';
}
