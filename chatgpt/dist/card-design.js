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
  out+='<g data-linework="'+d.mode+'" fill="none" stroke="'+tint+'" color="'+tint+'" stroke-width="1.25" opacity="'+d.opacity/100+'">'+cardPatternPaths(d.mode)+'</g>';
 }
 if(d.watermark)out+='<text x="452" y="175" text-anchor="end" font-family="system-ui,sans-serif" font-weight="850" font-size="142" fill="'+cardTextInk(d.base)+'" opacity=".055">'+esc(cardInitials(label))+'</text>';
 return out;
}
