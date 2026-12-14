const c=document.querySelector('canvas'), skip=document.querySelector('#skip');
if(c&&skip){ const ctx=c.getContext('2d',{willReadFrequently:true});let active=false,last, revealed=false;
const reveal=()=>{revealed=true;c.hidden=true;skip.hidden=true;};
function paint(){if(revealed)return;const b=c.getBoundingClientRect();c.width=Math.round(b.width);c.height=Math.round(b.height);const g=ctx.createLinearGradient(0,0,c.width,c.height);g.addColorStop(0,'#84623d');g.addColorStop(.45,'#f3d9a8');g.addColorStop(1,'#af8854');ctx.fillStyle=g;ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#24342b';ctx.font='bold 14px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('S C R A T C H   H E R E',c.width/2,c.height/2);}
paint();new ResizeObserver(paint).observe(c.parentElement);
function mark(e){const b=c.getBoundingClientRect(),p=[e.clientX-b.left,e.clientY-b.top];ctx.globalCompositeOperation='destination-out';ctx.lineCap='round';ctx.lineWidth=44;ctx.beginPath();ctx.moveTo(...(last??[p[0]-.01,p[1]]));ctx.lineTo(...p);ctx.stroke();last=p;}
c.addEventListener('pointerdown',e=>{c.setPointerCapture(e.pointerId);active=true;last=null;mark(e);});
c.addEventListener('pointermove',e=>{if(active)mark(e);});
c.addEventListener('pointerup',()=>{active=false;const d=ctx.getImageData(0,0,c.width,c.height).data;let empty=0,total=0;for(let i=3;i<d.length;i+=40){total++;if(d[i]<32)empty++;}if(empty/total>.36)reveal();});
c.addEventListener('pointercancel',()=>{active=false;});skip.addEventListener('click',reveal);}
