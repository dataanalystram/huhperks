/*
 * Author: Ram (HuhPerks by Huhbyte), from his "HuhPerks Celebration Studio" pack (huhperks-premium, Dec 2026).
 * Ram's own work, dependency-free, no network calls; kept here with this attribution (see CREDITS.md).
 * HuhPerks changes (Reward Studio, 16 Dec 2026), marked "HP:" below:
 *  - fireworks keep at least FLASH_GAP_S between bursts (under 3 flashes per second at any duration, WCAG 2.3.1)
 *  - the canvas pauses (stops) while its host is scrolled off-screen (IntersectionObserver)
 *  - maxParticles defaults to a lower cap on low-end devices (<= 4 cores or <= 2 GB device memory)
 */
/** HuhPerks celebration overlay. No dependencies. All positions are CSS pixels. */
/** HP: minimum seconds between two firework bursts (2.5 per second at most). */
export const FLASH_GAP_S=0.4;
/** HP: launch times (seconds) of the 6 fireworks rockets. Rockets climb for 0.39-0.53 s depending on their height, so launches
 * are FLASH_GAP_S + 0.15 apart and bursts stay at least FLASH_GAP_S apart. */
export const rocketTarget=i=>.15+(i*.19)% .36;
export const rocketClimb=i=>(1-rocketTarget(i))/1.6;
/** HP: (kept for the name) launch times for a play of `duration` seconds; only those inside it fire. */
export function fireworkTimes(duration){const d=Math.max(1,Math.min(10,Number(duration)||4));const out=[];for(let i=0;i<6;i++){const t=i*Math.max(.085*d,FLASH_GAP_S+.15);if(t<d-.6)out.push(t)}return out}
/** HP: a smaller particle budget for low-end phones. */
export function defaultParticleCap(nav=typeof navigator!=='undefined'?navigator:{}){const cores=nav.hardwareConcurrency||8,mem=nav.deviceMemory||8;return cores<=4||mem<=2?180:350}
export const EFFECTS = Object.freeze(['fireworks','confetti','gold-rain','streamers','magic-stars','balloons','petals','shooting-stars','hearts','bubbles','coins','butterflies','aurora','light-burst','snow','shamrocks','pumpkins','ghosts','ripple','stamp','grand']);
const DEFAULT=['#a88be8','#d9ed9e','#f2bf75','#e9a1bd','#ffffff'];
const rand=(a,b)=>a+Math.random()*(b-a), clamp=(n,a,b)=>Math.max(a,Math.min(b,n)); // nosemgrep: node_insecure_random_generator -- decorative particle motion/colour only, no security use
const valid=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c);
export function palette(brand,accent,extra=[]){return [...new Set([brand,accent,...extra,...DEFAULT].filter(valid))].slice(0,7)}
export function seasonalEffect(date=new Date()){const m=date.getMonth()+1,d=date.getDate();return m===12&&d>=24&&d<=26?'snow':m===12&&d===31||m===1&&d===1?'fireworks':m===2&&d===14?'hearts':m===3&&d===17?'shamrocks':m===10&&d===31?'pumpkins':null}
export function milestoneEffect(stage){return ({first:'stamp',halfway:'magic-stars',almost:'ripple',unlocked:'confetti',redeemed:'light-burst',vip:'gold-rain',century:'grand',birthday:'balloons'})[stage]||'confetti'}
export function createCelebration(host, defaults={}){
 if(!host||typeof host.appendChild!=='function')throw new TypeError('Expected an overlay host element');
 const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');canvas.dataset.hpCelebration='overlay';
 Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:String(defaults.zIndex??30)});
 const previous=host.style.position;const changed=getComputedStyle(host).position==='static';if(changed)host.style.position='relative';host.appendChild(canvas);
 const ctx=canvas.getContext('2d');let raf=0,particles=[],queue=[],w=0,h=0,started=0,last=0,config={},disposed=false,resolve=null;
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 function resize(){w=host.clientWidth;h=host.clientHeight;const d=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0)}
 const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;observer?.observe(host);resize();
 /* HP: pause (stop) while the host is off-screen */let onScreen=true;const io=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(es=>{for(const e of es){onScreen=e.isIntersecting;if(!onScreen&&raf)stop('offscreen')}}):null;io?.observe(host);
 function stop(reason='cancelled'){cancelAnimationFrame(raf);raf=0;particles=[];queue=[];ctx.clearRect(0,0,w,h);if(resolve){const fn=resolve;resolve=null;fn({status:reason})}}
 function visibility(){if(document.hidden)stop('hidden')};document.addEventListener('visibilitychange',visibility);const motionChange=()=>{if(motion.matches)stop('reduced-motion')};motion.addEventListener?.('change',motionChange);
 function emit(kind,x,y,count,side=1,color){const n=Math.min(Math.max(1,Math.round(count*config.factor)),config.maxParticles-particles.length);for(let i=0;i<n;i++){
 const a=rand(0,Math.PI*2),speed=rand(50,280),p={kind,x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,g:60,drag:.98,age:0,life:rand(.9,2.1),s:rand(3,8),a:rand(0,6.28),spin:rand(-5,5),phase:rand(0,6.28),c:color||config.colors[Math.floor(Math.random()*config.colors.length)],trail:[]}; // nosemgrep: node_insecure_random_generator -- decorative particle motion/colour only, no security use
 if(kind==='fire'){p.s=rand(.7,2.1);p.life=rand(.65,1.65);p.g=85;p.drag=.975}
 if(['paper','ribbon'].includes(kind)){p.vx=side*rand(100,360);p.vy=rand(-540,-230);p.g=360;p.drag=.992;p.life=rand(2,3.8);if(kind==='ribbon')p.s=rand(2,5)}
 if(['gold','coin','petal','snow','shamrock','pumpkin'].includes(kind)){p.x=rand(0,w);p.y=rand(-90,-5);p.vx=rand(-35,35);p.vy=rand(65,180);p.g=kind==='snow'?3:18;p.life=rand(3,5);p.s=kind==='coin'||kind==='pumpkin'?rand(7,15):rand(3,9)}
 if(['balloon','heart','bubble','butterfly','ghost'].includes(kind)){p.x=rand(0,w);p.y=h+rand(5,100);p.vx=rand(-25,25);p.vy=-rand(100,200);p.g=0;p.drag=1;p.life=rand(3,5);p.s=rand(9,24)}
 if(kind==='meteor'){p.x=rand(0,w+100);p.y=rand(-80,h*.45);p.vx=-rand(220,380);p.vy=rand(160,280);p.g=0;p.life=rand(.7,1.5)}
 if(['star','light'].includes(kind)){p.life=rand(.8,2);p.g=0;p.s=rand(3,11)}
 if(kind==='ring'){p.life=1.1;p.vx=p.vy=p.g=0;p.s=4}
 if(kind==='rocket'){p.x=x;p.y=h+8;p.vx=0;p.vy=-h*1.6;p.g=0;p.drag=1;p.target=y;p.life=1.8;p.s=2}
 particles.push(p)}}
 function star(s){ctx.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,r=i%2?s*.22:s;i?ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r):ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r)}ctx.closePath();ctx.fill()}
 function heart(s){ctx.beginPath();ctx.moveTo(0,s*.65);ctx.bezierCurveTo(-s*1.6,-s*.4,-s*.5,-s*1.4,0,-s*.65);ctx.bezierCurveTo(s*.5,-s*1.4,s*1.6,-s*.4,0,s*.65);ctx.fill()}
 function metallic(s,c){const g=ctx.createLinearGradient(-s,-s,s,s);g.addColorStop(0,'#80551e');g.addColorStop(.28,c);g.addColorStop(.48,'#fff7d1');g.addColorStop(.72,c);g.addColorStop(1,'#a8772b');return g}
 function drawParticle(p){const s=p.s,fade=clamp((p.life-p.age)/.45,0,1);ctx.save();ctx.globalAlpha=fade;ctx.fillStyle=p.c;ctx.strokeStyle=p.c;
 if(['fire','rocket','ribbon'].includes(p.kind)){const tr=p.trail;for(let i=1;i<tr.length;i++){ctx.globalAlpha=fade*i/tr.length*.8;ctx.lineWidth=p.kind==='ribbon'?s:Math.max(.5,s*i/tr.length);ctx.beginPath();const wave=p.kind==='ribbon'?Math.sin(i*.65+p.phase+p.age*7)*8:0;ctx.moveTo(tr[i-1][0]+wave,tr[i-1][1]);ctx.lineTo(tr[i][0]+wave,tr[i][1]);ctx.stroke()}ctx.globalAlpha=fade;if(p.kind!=='ribbon'){ctx.shadowBlur=8;ctx.shadowColor=p.c;ctx.beginPath();ctx.arc(p.x,p.y,s,0,6.283);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(p.x,p.y,s*.4,0,6.283);ctx.fill()}ctx.restore();return}
 ctx.translate(p.x+(['balloon','petal','bubble','butterfly','snow','ghost'].includes(p.kind)?Math.sin(p.age*2+p.phase)*10:0),p.y);
 switch(p.kind){
 case 'paper':case 'gold':ctx.rotate(p.a);ctx.scale(Math.cos(p.age*8+p.phase),1);if(p.kind==='gold')ctx.fillStyle=metallic(s,p.c);ctx.fillRect(-s/2,-s*.8,s,s*1.6);break;
 case 'coin':ctx.rotate(p.a);ctx.scale(Math.cos(p.age*7+p.phase),1);ctx.fillStyle=metallic(s,p.c);ctx.beginPath();ctx.arc(0,0,s,0,6.283);ctx.fill();ctx.strokeStyle='#a4772a';ctx.lineWidth=1;ctx.beginPath();ctx.arc(0,0,s*.76,0,6.283);ctx.stroke();break;
 case 'balloon':ctx.beginPath();ctx.moveTo(0,s);ctx.bezierCurveTo(9,s+16,-9,s+35,2,s+48);ctx.strokeStyle='#8c8096';ctx.lineWidth=.8;ctx.stroke();{const g=ctx.createRadialGradient(-s*.3,-s*.5,0,0,0,s*1.15);g.addColorStop(0,'#ffffff');g.addColorStop(.35,p.c);g.addColorStop(1,p.c+'99');ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(0,0,s*.78,s,0,0,6.283);ctx.fill();ctx.beginPath();ctx.moveTo(0,s-1);ctx.lineTo(-3,s+5);ctx.lineTo(3,s+5);ctx.fill()}break;
 case 'petal':ctx.rotate(p.a);ctx.scale(.3+.7*Math.abs(Math.cos(p.age*5)),1);ctx.beginPath();ctx.moveTo(0,-s);ctx.bezierCurveTo(s*1.5,-s*.4,s,s*.8,0,s);ctx.bezierCurveTo(-s,s*.5,-s,-s*.7,0,-s);ctx.fill();break;
 case 'heart':ctx.rotate(Math.sin(p.a)*.3);heart(s*.8);break;
 case 'bubble':{const g=ctx.createLinearGradient(-s,-s,s,s);g.addColorStop(0,'#ffffff99');g.addColorStop(.35,p.c+'33');g.addColorStop(.75,'#add9ef55');g.addColorStop(1,'#ffffffaa');ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,s,0,6.283);ctx.fill();ctx.strokeStyle='#ffffffbb';ctx.lineWidth=1;ctx.stroke();ctx.beginPath();ctx.arc(0,0,s*.75,3.7,4.7);ctx.lineWidth=2;ctx.stroke();break}
 case 'butterfly':ctx.rotate(Math.sin(p.a)*.35);for(const side of [-1,1]){ctx.save();ctx.scale(side*(.15+.85*Math.abs(Math.sin(p.age*15))),1);ctx.beginPath();ctx.ellipse(s*.5,-s*.3,s*.65,s*.4,-.6,0,6.283);ctx.ellipse(s*.45,s*.4,s*.5,s*.35,.7,0,6.283);ctx.fill();ctx.restore()}ctx.strokeStyle='#51445e';ctx.beginPath();ctx.moveTo(0,-s*.6);ctx.lineTo(0,s*.6);ctx.stroke();break;
 case 'meteor':case 'light':ctx.rotate(Math.atan2(p.vy,p.vx));{const len=p.kind==='meteor'?75:35,g=ctx.createLinearGradient(-len,0,0,0);g.addColorStop(0,p.c+'00');g.addColorStop(1,p.c);ctx.strokeStyle=g;ctx.lineWidth=2;ctx.shadowBlur=7;ctx.shadowColor=p.c;ctx.beginPath();ctx.moveTo(-len,0);ctx.lineTo(0,0);ctx.stroke()}break;
 case 'snow':ctx.rotate(p.a);ctx.lineWidth=.9;for(let i=0;i<6;i++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,s);ctx.moveTo(0,s*.5);ctx.lineTo(s*.25,s*.75);ctx.moveTo(0,s*.5);ctx.lineTo(-s*.25,s*.75);ctx.stroke()}break;
 case 'shamrock':ctx.rotate(p.a);for(let i=0;i<3;i++){ctx.save();ctx.rotate(i*2*Math.PI/3);ctx.translate(0,-s*.6);heart(s*.65);ctx.restore()}ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(2,s*1.3);ctx.stroke();break;
 case 'pumpkin':ctx.rotate(p.a*.2);for(let i=-1;i<=1;i++){ctx.beginPath();ctx.ellipse(i*s*.42,0,s*.65,s*.72,0,0,6.283);ctx.fill();ctx.strokeStyle='#9a5c2a88';ctx.stroke()}ctx.fillStyle='#688647';ctx.fillRect(-2,-s,4,s*.35);break;
 case 'ghost':ctx.beginPath();ctx.moveTo(-s,s);ctx.lineTo(-s,0);ctx.bezierCurveTo(-s,-s*1.5,s,-s*1.5,s,0);ctx.lineTo(s,s);ctx.quadraticCurveTo(s*.5,s*.5,0,s);ctx.quadraticCurveTo(-s*.5,s*.5,-s,s);ctx.fill();ctx.fillStyle='#51445e';for(const x of [-s*.3,s*.3]){ctx.beginPath();ctx.arc(x,-s*.2,s*.12,0,6.283);ctx.fill()}break;
 case 'ring':ctx.globalAlpha=fade*.6;ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,4+p.age*Math.min(w,h)*.42,0,6.283);ctx.stroke();break;
 default:ctx.rotate(p.a);ctx.shadowBlur=6;ctx.shadowColor=p.c;star(s*(.75+.25*Math.sin(p.age*12)));}
 ctx.restore()}
 function frame(t){const elapsed=(t-started)/1000,dt=clamp((t-last)/1000,0,.05);last=t;ctx.clearRect(0,0,w,h);if(elapsed>=config.duration){stop('completed');return}while(queue.length&&queue[0].at<=elapsed)queue.shift().run();if(config.effect==='aurora'){for(let i=0;i<7;i++){ctx.save();ctx.globalAlpha=.12*Math.min(1,elapsed*3,(config.duration-elapsed)*2);ctx.strokeStyle=config.colors[i%config.colors.length];ctx.lineWidth=12+i*4;ctx.shadowBlur=15;ctx.shadowColor=ctx.strokeStyle;ctx.beginPath();for(let x=0;x<=w;x+=4){let y=h*.35+i*12+Math.sin(x*.018+elapsed*2+i*.4)*50+Math.cos(x*.009-elapsed)*25;x?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke();ctx.restore()}}
 const next=[];for(const p of particles){p.age+=dt;if(p.age>=p.life)continue;p.trail.push([p.x,p.y]);if(p.trail.length>(p.kind==='ribbon'?24:10))p.trail.shift();p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=Math.pow(p.drag,dt*60);p.vy+=p.g*dt;p.a+=p.spin*dt;if(p.kind==='rocket'&&p.y<=p.target){emit('fire',p.x,p.y,75,1,p.c);continue}if(p.y>h+160||p.y<-180||p.x<-180||p.x>w+180)continue;drawParticle(p);next.push(p)}particles=next;raf=requestAnimationFrame(frame)}
 function play(effect='confetti',options={}){if(disposed)throw new Error('Celebration disposed');stop();if(!EFFECTS.includes(effect))throw new RangeError('Unknown effect: '+effect);config={...defaults,...options,effect};config.duration=clamp(Number(config.duration)||4,1,10);config.factor=({low:.45,medium:1,high:1.55})[config.intensity]||1;config.maxParticles=clamp(Number(config.maxParticles)||defaultParticleCap(),20,600);/* HP: low-end cap */config.colors=palette(config.brand,config.accent,Array.isArray(config.colors)?config.colors:[]);if(motion.matches||document.hidden||!w||!h)return Promise.resolve({status:motion.matches?'reduced-motion':'hidden'});
 const at=(time,run)=>queue.push({at:time*config.duration,run});const cannon=(kind,n)=>{emit(kind,0,h*.72,n,1);emit(kind,w,h*.72,n,-1)};const rain=(kind,n)=>{for(let i=0;i<9;i++)at(i*.045,()=>emit(kind,0,0,n))};const fireworks=(offset=0)=>{fireworkTimes(config.duration).forEach((t,i)=>queue.push({at:offset*config.duration+t,run:()=>emit('rocket',w*(.18+(i*0.37)% .65),h*rocketTarget(i),1,1,config.colors[i%config.colors.length])}))};/* HP: FLASH_GAP_S spacing */
 switch(effect){case 'fireworks':fireworks();break;case 'confetti':at(0,()=>cannon('paper',65));at(.15,()=>cannon('paper',45));break;case 'streamers':at(0,()=>{cannon('ribbon',20);cannon('paper',30)});at(.18,()=>cannon('ribbon',18));break;case 'gold-rain':rain('gold',22);break;case 'coins':rain('coin',10);break;case 'petals':rain('petal',12);break;case 'snow':rain('snow',12);break;case 'shamrocks':rain('shamrock',10);break;case 'pumpkins':rain('pumpkin',7);break;case 'shooting-stars':rain('meteor',4);break;case 'balloons':rain('balloon',5);break;case 'hearts':rain('heart',8);break;case 'bubbles':rain('bubble',6);break;case 'butterflies':rain('butterfly',5);break;case 'ghosts':rain('ghost',5);break;case 'magic-stars':for(let i=0;i<5;i++)at(i*.09,()=>emit('star',w/2,h*.45,35));break;case 'light-burst':at(0,()=>emit('light',w/2,h*.45,95));at(.08,()=>emit('star',w/2,h*.45,45));break;case 'ripple':case 'stamp':at(0,()=>emit('ring',w/2,h*.43,1));at(.08,()=>emit('star',w/2,h*.43,effect==='stamp'?18:8));break;case 'grand':fireworks();at(.3,()=>cannon('paper',75));at(.5,()=>cannon('ribbon',18));break;}
 queue.sort((a,b)=>a.at-b.at);if(config.haptic&&navigator.vibrate)navigator.vibrate([12,35,18]);started=last=performance.now();const promise=new Promise(r=>resolve=r);raf=requestAnimationFrame(frame);return promise}
 return {play,stop,destroy(){if(disposed)return;disposed=true;stop();observer?.disconnect();io?.disconnect();document.removeEventListener('visibilitychange',visibility);motion.removeEventListener?.('change',motionChange);canvas.remove();if(changed)host.style.position=previous}};
}
