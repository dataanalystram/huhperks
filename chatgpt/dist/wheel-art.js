/* Original HuhPerks wheel. One vector rotor shared by the editor and both rehearsals. */
let hpWheelArtSerial=0;
function hpPremiumWheelRotor(rows,{className='',description=''}={}){
 const id='hpwr'+(++hpWheelArtSerial), sizes=rows.map(r=>Math.max(1,Number(r.weight)||1));
 const total=sizes.reduce((a,b)=>a+b,0), point=(r,t)=>[(160+r*Math.sin(t*2*Math.PI)).toFixed(2),(160-r*Math.cos(t*2*Math.PI)).toFixed(2)];
 const colors=[['#f1ff9d','#c5f240','#84a816','#182318'],['#fffdf4','#f1e9d8','#afa79b','#20273c'],['#7580a8','#455276','#283447','#fffdf4'],['#fce0a7','#eebe70','#ab763c','#282720'],['#bee4fc','#67b0ed','#4476ab','#132b42'],['#f8ccea','#d485ae','#884d77','#321d2b']];
 const base=(name,stops,attributes='',kind='linearGradient')=>'<'+kind+' id="'+id+name+'" '+attributes+'>'+stops.map(([offset,color,alpha])=>'<stop offset="'+offset+'" stop-color="'+color+'"'+(alpha===undefined?'':' stop-opacity="'+alpha+'"')+'/>').join('')+'</'+kind+'>';
 const gradient=(n,colors)=>base(n,colors,'x1="0" x2="1" y1="0" y2="1"');
 const ring=gradient('r',[[0,'#2c3442'],[.21,'#667281'],[.39,'#222b39'],[.72,'#101722'],[1,'#323c49']]);
 const gloss=base('gl',[[0,'#fff',.20],[.59,'#fff',0],[.88,'#101210',.02],[1,'#101210',.30]],'cx=".39" cy=".32" r=".7"','radialGradient');
 const pin=gradient('p',[[0,'#fff9db'],[.38,'#b3c4d2'],[1,'#364656']]);
 const rings=gradient('h',[[0,'#f8f6df'],[.24,'#a5b0b6'],[.47,'#586471'],[.79,'#121d2c'],[1,'#96a4ad']]);
 const fields=colors.map(([a,b,c],i)=>gradient('c'+i,[[0,a],[.60,b],[1,c]])).join('');
 let cursor=0;
 const segments=rows.map((r,i)=>{
  const a=cursor/total;cursor+=sizes[i];const b=cursor/total, width=b-a, mid=(a+b)/2;
  const [x,y]=point(131,a),[x2,y2]=point(131,b),[tx,ty]=point(width<.12?94:width<.23?84:77,mid);
  const title=String(r.name||'Prize '+(i+1)).trim()||'Prize '+(i+1);
  const tokens=title.toUpperCase().split(/\s+/);
  const capacity=width<.105?7:width<.17?9:12;
  let lines=[''];
  const lineLimit=tokens.length===2?Math.min(capacity,9):capacity;
  for(const token of tokens){let j=lines.length-1, line=lines[j];if(j===0&&line&&line.length+1+token.length>lineLimit)lines.push(token);else lines[j]=line?(line+' '+token):token;}
  lines=lines.map(t=>t.length>capacity?t.slice(0,capacity-1)+'…':t);
  const size=width<.095?7.2:width<.14?9.5:width<.23?11.2:13.6;
  const angle=mid*360-90, read=(angle>90?angle-180:angle)/3;
  return '<g><title>'+esc(title)+'</title><path d="M160 160L'+x+' '+y+'A131 131 0 '+(width>.5?1:0)+' 1 '+x2+' '+y2+'Z" fill="url(#'+id+'c'+i+')" stroke="#162130" stroke-width="1.25"/><text transform="translate('+tx+' '+ty+') rotate('+read.toFixed(1)+')" x="0" y="0" style="font-family:system-ui,sans-serif;font-weight:840;font-size:'+size+'px;letter-spacing:.065em" text-anchor="middle" fill="'+colors[i][3]+'">'+lines.map((t,j)=>'<tspan x="0" y="'+((j-(lines.length-1)/2)*size*1.09+3)+'">'+esc(t)+'</tspan>').join('')+'</text></g>';
 }).join('');
 const studs=Array.from({length:28},(_,i)=>{const [x,y]=point(143,i/28);return '<circle cx="'+x+'" cy="'+y+'" r="3.1" fill="#121d28"/><circle cx="'+x+'" cy="'+y+'" r="2.35" fill="url(#'+id+'p)"/>';}).join('');
 return '<svg class="hp-premium-rotor '+className+'" viewBox="0 0 320 320" '+(description?'role="img" aria-label="'+esc(description)+'"':'aria-hidden="true"')+' xmlns="http://www.w3.org/2000/svg"><defs>'+ring+gloss+pin+rings+fields+'</defs><circle cx="160" cy="162" r="152" fill="#111a24"/><circle cx="160" cy="159" r="152" fill="url(#'+id+'r)" stroke="#5d6874" stroke-width="1"/><circle cx="160" cy="159" r="149.5" fill="none" stroke="#96a6b0" stroke-opacity=".52"/><circle cx="160" cy="160" r="133" fill="#101722" stroke="#9eacb4" stroke-opacity=".55" stroke-width="1.5"/>'+segments+'<circle cx="160" cy="160" r="130.4" fill="url(#'+id+'gl)" pointer-events="none"/><circle cx="160" cy="160" r="131" fill="none" stroke="#121b24" stroke-width="1.6"/>'+studs+'<circle cx="160" cy="162" r="25" fill="#07101b"/><circle cx="160" cy="160" r="24" fill="url(#'+id+'h)" stroke="#142231" stroke-width="1.3"/><circle cx="160" cy="160" r="18.5" fill="#222e40" stroke="#abb99f" stroke-opacity=".75"/><circle cx="160" cy="160" r="14.7" fill="url(#'+id+'c0)" stroke="#142231" stroke-width="1.2"/><path d="M160 150Q160 160 170 160Q160 160 160 170Q160 160 150 160Q160 160 160 150Z" fill="#233129"/></svg>';
}
function hpPremiumWheelPointer(){
 return '<span class="hp-premium-pointer" aria-hidden="true"><i></i><b></b></span>';
}
