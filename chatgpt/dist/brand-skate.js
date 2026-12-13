/* One vector choreography for the dashboard and the downloadable HD export. */
const hpSkateView='-11 -10 270 244';
const hpSkateTime=1480;
const hpSkateTrack=[
 [0,0,0,-10,0],[.12,-23,1,-17,.25],[.25,-12,-12,-13,.86],
 [.40,8,-25,2,1],[.55,26,-9,-3,.82],[.68,27,1,-16,.62],
 [.82,16,2,-13,.3],[.95,2,0,-10,0],[1,0,0,-10,0]
];
const hpSkateStreak='<path class="hp-skate-streak" d="M5 64h25m-13 9h30M3 154h23m-12 10h17m188-31h23m-17 10h20M12 192h20" stroke="#d8f746" stroke-width="2.7" fill="none" stroke-linecap="round" opacity="0"/>';
function hpSkatePrepare(svg){
 svg.setAttribute('viewBox',hpSkateView);
 svg.firstElementChild.insertAdjacentHTML('afterbegin',hpSkateStreak);
}
function hpSkateDraw(character,streak,t){
 let i=1;
 while(i<hpSkateTrack.length-1&&t>hpSkateTrack[i][0])i++;
 const a=hpSkateTrack[i-1],b=hpSkateTrack[i];
 const f=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0])));
 const v=k=>(a[k]+(b[k]-a[k])*f).toFixed(2);
 character.setAttribute('transform','translate('+v(1)+' '+v(2)+') rotate('+v(3)+' 124 102)');
 streak.setAttribute('opacity',v(4));
}
async function hpSkateMakeGif(original,continueExport=()=>true){
 const {GIFEncoder,quantize,applyPalette}=await import('./gifenc-vendor.js?v=1.0.3');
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
 const palette=quantize(await frame(.4),63),transparentIndex=palette.length;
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
