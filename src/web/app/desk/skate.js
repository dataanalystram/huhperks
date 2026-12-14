// @ts-nocheck -- verbatim port of Ram's chatgpt/dist/brand-skate.js (origin/main 91fe8c2): one vector choreography
// for the Today counter print and its downloadable HD GIF. Typed wrappers live in skateMotion.ts.
/* One vector choreography for the dashboard and the downloadable HD export. */
export const hpSkateView='-11 -10 270 244';
export const hpSkateTime=1480;
export const hpSkateTrack=[
 [0,0,0,-10],[.12,-20,2,-16],[.23,-16,-4,-18],[.36,2,-23,-5],
 [.51,22,-24,5],[.64,29,-5,-3],[.71,23,2,-14],[.83,11,0,-12],[.95,1,0,-10],[1,0,0,-10]
];
export const hpSkateInk=['#d8f746','#70f4f0','#ff89b4','#fff2cb'];
// y, entry, exit, length, weight, tint. The leading tips move left at two speeds.
export const hpSkateLanes=[
 [35,.14,.67,45,1.3,1],[52,.18,.79,82,1.1,2],[68,.13,.61,104,1,1],
 [90,.22,.73,65,1.5,3],[113,.26,.88,57,.95,1],[130,.20,.63,48,1.15,2],
 [150,.22,.75,72,1.2,1],[169,.17,.62,104,2.4,0],[183,.29,.76,83,2,1],
 [194,.40,.89,121,2.6,0],[208,.33,.79,81,1.8,2],[223,.42,.90,73,1.25,3],
 [26,.29,.78,77,.9,3],[74,.38,.84,91,1,0],[106,.33,.75,56,1.1,3],
 [144,.35,.91,85,1.2,0],[162,.37,.87,94,1.5,0],[215,.49,.93,107,1.9,1]
];
export const hpSkateStreak='<g class="hp-skate-streak" opacity="0" stroke-linecap="round">'+hpSkateLanes.map(([y,, ,len,w,tint],i)=>
 '<g data-skate-lane="'+i+'" opacity="0"><path d="M0 '+y+'h'+len+'" fill="none" stroke="'+hpSkateInk[tint]+'" stroke-width="'+w+'"/><path d="M'+Math.round(len*.38)+' '+(y+3)+'h'+Math.round(len*.42)+'" fill="none" stroke="'+hpSkateInk[tint]+'" stroke-opacity=".43" stroke-width="'+(w*.58)+'"/></g>').join('')+
 '<g data-skate-burst opacity="0" fill="#d8f746" stroke="#19152a" stroke-width="1.25"><path d="m-4-1-20-5 5 6-13 3 19 1-3 6 13-7zm5-1 13-8-4 9 10 2-17 2 6 4-9-1z"/><circle cx="-25" cy="12" r="1.6"/><circle cx="-32" cy="9" r="1.1"/><circle cx="19" cy="-6" r="1.45"/></g></g>';
const hpSkateParts=new WeakMap();
export function hpSkatePrepare(svg){
 svg.setAttribute('viewBox',hpSkateView);
 svg.firstElementChild.insertAdjacentHTML('afterbegin',hpSkateStreak);
}
export function hpSkateDraw(character,streak,t){
 // Hold the figure on twos (about 12 poses/sec), while the camera streaks keep moving.
 const q=t>=1?1:Math.floor(Math.max(0,t)*hpSkateTime*.012)/(hpSkateTime*.012);
 let i=1;
 while(i<hpSkateTrack.length-1&&q>hpSkateTrack[i][0])i++;
 const a=hpSkateTrack[i-1],b=hpSkateTrack[i],f=Math.max(0,Math.min(1,(q-a[0])/(b[0]-a[0])));
 const v=k=>(a[k]+(b[k]-a[k])*f).toFixed(2);
 character.setAttribute('transform','translate('+v(1)+' '+v(2)+') rotate('+v(3)+' 124 102)');
 let parts=hpSkateParts.get(streak);
 if(!parts){parts={lanes:[...streak.querySelectorAll('[data-skate-lane]')],burst:streak.querySelector('[data-skate-burst]')};hpSkateParts.set(streak,parts);}
 if(t<=0||t>=1){streak.setAttribute('opacity','0');return;}
 streak.setAttribute('opacity','1');
 for(let n=0;n<parts.lanes.length;n++){
  const path=parts.lanes[n], [,enter,exit,len,weight]=hpSkateLanes[n], p=(t-enter)/(exit-enter);
  if(p<=0||p>=1){path.setAttribute('opacity','0');continue;}
  // All visible lane positions are strictly decreasing: never reverse or wrap on screen.
  const x=268-(285+len)*p, alpha=(weight>1.5?.96:.63)*Math.min(1,p*9,(1-p)*6);
  path.setAttribute('transform','translate('+x.toFixed(2)+')');
  path.setAttribute('opacity',alpha.toFixed(2));
 }
 const land=(t-.65)/.2;
 if(land>0&&land<1){
  parts.burst.setAttribute('transform','translate('+(178-50*land).toFixed(2)+' '+(209+land*3).toFixed(2)+') scale('+(0.65+land*.6).toFixed(2)+')');
  parts.burst.setAttribute('opacity',Math.min(1,land*10,(1-land)*4).toFixed(2));
 }else parts.burst.setAttribute('opacity','0');
}
export async function hpSkateMakeGif(original,continueExport=()=>true){
 const { GIFEncoder, quantize, applyPalette } = await import('./vendor/gifenc.js');
 const width=1280,height=1156,interval=50,frames=31;
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)throw new Error('Canvas unavailable');
 const svg=original.cloneNode(true),css=getComputedStyle(original),character=svg.querySelector('.arc-character'),streak=svg.querySelector('.hp-skate-streak');
 svg.setAttribute('width',width);svg.setAttribute('height',height);
 svg.firstElementChild.setAttribute('stroke',css.color);
 for(const id of ['lime','coral','cream'])for(const el of svg.querySelectorAll('.arc-'+id))
  el.setAttribute('fill',css.getPropertyValue('--arc-'+id).trim());
 for(const el of svg.querySelectorAll('.arc-track'))el.setAttribute('opacity','.42');
 const xml=new XMLSerializer(),image=new Image();
 async function frame(t){
  hpSkateDraw(character,streak,t);
  const url=URL.createObjectURL(new Blob([xml.serializeToString(svg)],{type:'image/svg+xml;charset=utf-8'}));
  try{
   image.src=url;await image.decode();
   ctx.clearRect(0,0,width,height);ctx.drawImage(image,0,0);
   return ctx.getImageData(0,0,width,height).data;
  }finally{URL.revokeObjectURL(url);}
 }
 // Sample the jump so the common palette also captures its speed lines.
 const accents=hpSkateInk.map(hex=>hex.slice(1).match(/../g).map(ch=>parseInt(ch,16)));
 const palette=[...quantize(await frame(.4),59),...accents],transparentIndex=palette.length;
 const gif=GIFEncoder();
 for(let i=0;i<frames;i++){
  if(!continueExport())throw new Error('Artwork changed');
  const rgba=await frame(i/(frames-1)),indices=applyPalette(rgba,palette);
  for(let j=0;j<indices.length;j++)if(rgba[j*4+3]<128)indices[j]=transparentIndex;
  gif.writeFrame(indices,width,height,{palette:i===0?[...palette,[0,0,0]]:undefined,transparent:true,transparentIndex,
   dispose:2,delay:i===frames-1?200:interval,repeat:-1});
 }
 gif.finish();
 return new Blob([gif.bytesView()],{type:'image/gif'});
}
