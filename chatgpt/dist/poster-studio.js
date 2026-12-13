/* Counter kit exports and anonymous, browser-local practice attribution. */
const hpPosterSources=Object.freeze({direct:'Direct link',poster:'Counter poster',story:'Instagram story',website:'Your website'});
const hpPosterFormats=Object.freeze({a4:'A4',a5:'A5',tent:'Table tent'});
const hpPosterStyles=Object.freeze({arcade:'Arcade',paper:'Paper',brand:'Your card',bold:'Bold'});
const hpPosterStyleNotes=Object.freeze({
 arcade:'Full-colour counter art with your selected mascot.',
 paper:'White paper, dark ink, and a quiet border. Best for everyday printers.',
 brand:'Uses the colours from your loyalty card.',
 bold:'A high-visibility lime sign for busy counters.'
});
const hpPosterFormatNotes=Object.freeze({a4:'210 × 297 mm · portrait',a5:'148 × 210 mm · portrait',tent:'One A4 sheet · two faces · fold at the centre'});
const hpPosterSettingsKey='huhperks-practice-poster-v1',hpPosterCountsKey='huhperks-practice-join-sources-v1';
let hpPosterJoinSession=null;
function hpPosterUrl(source){
 return source==='direct'?hpPracticeUrl('join'):Object.hasOwn(hpPosterSources,source)?hpPracticeOrigin+'/?src='+source+'#join-preview':hpPracticeUrl('join');
}
function hpPosterRead(key){try{return JSON.parse(localStorage.getItem(key)||'null')||{};}catch{return {};}}
function hpPosterWrite(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
function hpPosterSourceCount(n){return Number.isSafeInteger(n)&&n>=0?Math.min(n,1000000000):0;}
function hpPosterCounts(){
 const all=hpPosterRead(hpPosterCountsKey);
 return Object.fromEntries(Object.keys(hpPosterSources).map(k=>{
  const opens=hpPosterSourceCount(all[k]?.opens);
  return [k,{opens,joined:Math.min(opens,hpPosterSourceCount(all[k]?.joined))}];
 }));
}
function hpPosterRecordJoin(saved){
 const raw=new URLSearchParams(location.search).get('src'),source=raw&&Object.hasOwn(hpPosterSources,raw)?raw:'direct';
 // Count a join page open once per document, not on internal re-renders. No PII.
 if(!hpPosterJoinSession){
  hpPosterJoinSession={source,joined:false};
  const counts=hpPosterCounts();counts[source].opens++;hpPosterWrite(hpPosterCountsKey,counts);
 }
 if(saved&&!hpPosterJoinSession.joined){
  hpPosterJoinSession.joined=true;
  const counts=hpPosterCounts(),row=counts[hpPosterJoinSession.source];
  if(row.joined<row.opens){row.joined++;hpPosterWrite(hpPosterCountsKey,counts);}
 }
}
function hpPosterSettings(){
 let raw=hpPosterRead(hpPosterSettingsKey);
 // Keep explicit drafts from the former Shop editor without replacing a Poster Studio draft.
 const legacy=getDesk().config?.shopSettings;
 if(!Object.keys(raw).length&&legacy&&(legacy.posterHeadline||legacy.posterSubline||(legacy.posterFormat&&legacy.posterFormat!=='a4')||(legacy.posterTheme&&legacy.posterTheme!=='brand'))){
  raw={format:legacy.posterFormat,style:legacy.posterTheme,headline:legacy.posterHeadline,line:legacy.posterSubline};
 }
 return {format:Object.hasOwn(hpPosterFormats,raw.format)?raw.format:'a5',style:Object.hasOwn(hpPosterStyles,raw.style)?raw.style:'arcade',
  headline:typeof raw.headline==='string'?raw.headline.slice(0,65):null,line:typeof raw.line==='string'?raw.line.slice(0,135):null};
}
function hpPosterDefaultLine(p){return 'Scan with your camera. '+p.reward+' after '+p.count+(p.count===1?' stamp.':' stamps.');}
function hpPosterText(p,config){
 return [config.headline?.trim()||'Get your stamp card',config.line?.trim()||hpPosterDefaultLine(p)];
}
function hpPosterTheme(p,style){
 if(style==='arcade')return {base:'#181330',ink:'#fff5dc',accent:'#d8f746'};
 if(style==='paper')return {base:'#ffffff',ink:'#151820',accent:'#151820'};
 if(style==='bold')return {base:'#cafa40',ink:'#192840',accent:'#1e3a58'};
 const base=cardInk(p.design?.base,'#17263d');
 return {base,ink:cardTextInk(base),accent:cardInk(p.design?.fill||p.color,'#d7f63b')};
}
function hpPosterQr(source){
 const svg=hpPracticeQrForUrl(hpPosterUrl(source));
 return svg?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg):'';
}
function hpPosterFace(p,config,hidden=false){
 const theme=hpPosterTheme(p,config.style),[headline,line]=hpPosterText(p,config);
 return '<article class="desk-poster hp-poster-sheet'+(hidden?' hp-poster-fold-back':'')+'"'+(hidden?' aria-hidden="true"':' aria-label="Print preview"')+' data-size="'+config.format+'" data-style="'+config.style+'" style="--poster-base:'+theme.base+';--poster-ink:'+theme.ink+';--poster-accent:'+theme.accent+'">'+
  '<div class="hp-poster-art" aria-hidden="true">'+shopArcadeArt(p)+'</div><div class="hp-poster-business"><span>'+hpMerchantBranding(p)+'</span><b>'+esc(p.name)+'</b></div>'+
  '<div class="hp-poster-type"><h2'+(headline.length>38?' data-poster-long':'')+'>'+esc(headline)+'</h2><p'+(line.length>86?' data-poster-long':'')+'>'+esc(line)+'</p></div>'+
  '<div class="hp-poster-scan"><img class="desk-qr-real hp-practice-qr" width="216" height="216" alt="QR code for the private practice join page" src="'+hpPosterQr('poster')+'"><strong>Scan to join</strong></div>'+
  '<footer><strong>HuhPerks</strong><span>Private practice link</span></footer></article>';
}
function hpPosterRenderFaces(shell,p,config){
 shell.dataset.size=config.format;
 shell.innerHTML=hpPosterFace(p,config)+(config.format==='tent'?hpPosterFace(p,config,true):'');
}
function hpPosterAttribution(){
 const counts=hpPosterCounts();
 return Object.entries(hpPosterSources).map(([k,label])=>{
  const {opens,joined}=counts[k],rate=opens?new Intl.NumberFormat('en-IE',{style:'percent',maximumFractionDigits:1}).format(joined/opens):'—';
  return '<tr><th scope="row">'+label+'</th><td>'+opens.toLocaleString('en-IE')+'</td><td>'+joined.toLocaleString('en-IE')+'</td><td>'+rate+'</td></tr>';
 }).join('');
}
function hpPosterPage(_d,card){
 const p=studioAppearance(card),config=hpPosterSettings(),story=hpPosterUrl('story');
 const choices=(map,key,current)=>'<div class="hp-poster-choices" role="group" aria-label="'+(key==='format'?'Format':'Style')+'">'+Object.entries(map).map(([id,label])=>'<button type="button" data-poster-'+key+'="'+id+'" aria-pressed="'+(current===id)+'">'+(key==='style'?'<span class="hp-poster-style-key" aria-hidden="true"></span>':'')+label+'</button>').join('')+'</div>';
 return '<section class="join-manager join-manager-refined hp-poster-studio" aria-labelledby="hp-poster-title"><header class="join-manager-hero"><div><a href="#dashboard/shop" class="join-manager-back">‹ Shop</a><h1 id="hp-poster-title" tabindex="-1">Posters and stories</h1><p>Make a sign for your counter or a story for your followers. These codes open your private practice join page.</p></div><div class="join-manager-seal" aria-hidden="true">'+hpMerchantBranding(p,'stamp')+'</div></header>'+
 '<div class="hp-poster-workbench"><section class="join-manager-panel hp-poster-tools" aria-label="Poster settings"><div><strong>Format</strong>'+choices(hpPosterFormats,'format',config.format)+'<small data-poster-format-note>'+hpPosterFormatNotes[config.format]+'</small></div><div><strong>Style</strong>'+choices(hpPosterStyles,'style',config.style)+'<small data-poster-style-note>'+hpPosterStyleNotes[config.style]+'</small></div>'+
 '<label>Headline<input data-poster-field="headline" maxlength="65" value="'+esc(config.headline??'Get your stamp card')+'"></label><label>Line under it<input data-poster-field="line" maxlength="135" value="'+esc(config.line??hpPosterDefaultLine(p))+'"></label>'+
 '<button type="button" class="desk-btn" data-desk-action="print">Print or save as PDF</button><small>Print at 100% (actual size). Turn off printer headers and footers.</small><p data-poster-feedback role="status"></p></section>'+
 '<div class="hp-poster-stage"><div class="hp-poster-print-area" data-size="'+config.format+'">'+hpPosterFace(p,config)+(config.format==='tent'?hpPosterFace(p,config,true):'')+'</div></div></div>'+
 '<div class="hp-poster-extras"><section class="join-manager-panel"><h2>Instagram story</h2><p>Download a 1080 × 1920 image. For private testing, add the story link as a link sticker.</p><div class="hp-poster-story-actions"><button type="button" class="desk-btn" data-poster-story>Download story image</button><button type="button" class="desk-btn desk-btn-alt" data-poster-copy>Copy story link</button></div><label class="hp-poster-story-link"><span class="sr-only">Private story link</span><input readonly value="'+esc(story)+'"></label><p data-poster-story-feedback role="status"></p></section>'+
 '<section class="join-manager-panel"><h2>Where customers come from</h2><p>Practice opens and cards saved on this browser only. Not live scans or cross-device tracking.</p><table class="hp-poster-attribution"><thead><tr><th scope="col">From</th><th scope="col">Opens</th><th scope="col">Saved</th><th scope="col">Rate</th></tr></thead><tbody>'+hpPosterAttribution()+'</tbody></table></section></div></section>';
}
function hpPosterFitText(ctx,value,x,y,width,maxLines,size,weight){
 let lines=[],unit=0;
 for(;size>=20;size-=2){
  ctx.font=weight+' '+size+'px system-ui, sans-serif';lines=[];let line='';
  for(const word of value.split(/\s+/)){
   const combined=line?line+' '+word:word;
   if(line&&ctx.measureText(combined).width>width){lines.push(line);line='';}
   if(ctx.measureText(word).width>width){
    if(line){lines.push(line);line='';}
    for(const c of word){if(line&&ctx.measureText(line+c).width>width){lines.push(line);line='';}line+=c;}
   }else line=combined.length&&ctx.measureText(combined).width<=width?combined:word;
  }
  if(line)lines.push(line);
  if(lines.length<=maxLines)break;
 }
 unit=size*1.16;
 lines.slice(0,maxLines).forEach((line,i)=>ctx.fillText(line,x,y+i*unit,width));
}
async function hpPosterStoryPng(card,config){
 const p=studioAppearance(card),theme=hpPosterTheme(p,config.style),[headline,line]=hpPosterText(p,config);
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
 const svg=hpPosterQr('story'),qr=new Image();qr.src=svg;await qr.decode();
 ctx.fillStyle=theme.base;ctx.fillRect(0,0,1080,1920);
 ctx.fillStyle=theme.ink;ctx.globalAlpha=.12;ctx.lineWidth=3;ctx.strokeStyle=theme.ink;
 for(let r=95;r<=505;r+=44){ctx.beginPath();ctx.arc(940,240,r,0,Math.PI*2);ctx.stroke();}ctx.globalAlpha=1;
 ctx.textAlign='center';ctx.textBaseline='top';
 const brand=hpCounterBrand(p),logoImage=new Image();
 const brandGlyph=stampSymbols[brand.kind]||stampSymbols.custom;
 const markSvg='<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 24 24"><g fill="none" stroke="'+theme.ink+'" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+brandGlyph+'</g></svg>';
 logoImage.src=brand.kind==='upload'?brand.img:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markSvg);
 try{
  await logoImage.decode();
  ctx.beginPath();ctx.arc(540,162,54,0,Math.PI*2);ctx.strokeStyle=theme.ink;ctx.lineWidth=2;ctx.stroke();
  const scale=76/Math.max(logoImage.naturalWidth,logoImage.naturalHeight);
  const w=scale*logoImage.naturalWidth,h=scale*logoImage.naturalHeight;
  ctx.drawImage(logoImage,540-w/2,162-h/2,w,h);
 }catch{}
 hpPosterFitText(ctx,p.name,540,245,900,2,54,750);
 hpPosterFitText(ctx,headline,540,500,890,3,102,850);
 hpPosterFitText(ctx,line,540,910,820,3,40,550);
 ctx.fillStyle='#fff';ctx.beginPath();ctx.roundRect(304,1120,472,472,30);ctx.fill();
 ctx.imageSmoothingEnabled=false;ctx.drawImage(qr,324,1140,432,432);
 ctx.fillStyle=theme.ink;
 hpPosterFitText(ctx,'HuhPerks · Private practice link',540,1680,820,1,32,685);
 return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG unavailable')),'image/png'));
}
document.addEventListener('input',e=>{
 const field=e.target.closest?.('[data-poster-field]'),area=field?.closest('.hp-poster-studio');if(!area)return;
 const key=field.dataset.posterField;if(key!=='headline'&&key!=='line')return;
 const config={...hpPosterSettings(),[key]:field.value.slice(0,key==='headline'?65:135)};
 const saved=hpPosterWrite(hpPosterSettingsKey,config);area.querySelector('[data-poster-feedback]').textContent=saved?'':'Edits could not be saved in this browser.';
 hpPosterRenderFaces(area.querySelector('.hp-poster-print-area'),studioAppearance(deskProgram()),config);
});
document.addEventListener('click',async e=>{
 const b=e.target.closest?.('[data-poster-format],[data-poster-style],[data-poster-story],[data-poster-copy]');
 const area=b?.closest('.hp-poster-studio');if(!area)return;
 if(b.dataset.posterFormat||b.dataset.posterStyle){
  const key=b.dataset.posterFormat?'format':'style',value=key==='format'?b.dataset.posterFormat:b.dataset.posterStyle;
  if(!Object.hasOwn(key==='format'?hpPosterFormats:hpPosterStyles,value))return;
  const config={...hpPosterSettings(),[key]:value};
  const saved=hpPosterWrite(hpPosterSettingsKey,config);area.querySelector('[data-poster-feedback]').textContent=saved?'':'Edits could not be saved in this browser.';
  for(const control of area.querySelectorAll('[data-poster-'+key+']'))control.setAttribute('aria-pressed',String(control===b));
  area.querySelector('[data-poster-'+key+'-note]').textContent=(key==='style'?hpPosterStyleNotes:hpPosterFormatNotes)[value];
  hpPosterRenderFaces(area.querySelector('.hp-poster-print-area'),studioAppearance(deskProgram()),config);return;
 }
 const status=area.querySelector('[data-poster-story-feedback]');
 if(b.hasAttribute('data-poster-copy')){
  try{await navigator.clipboard.writeText(hpPosterUrl('story'));status.textContent='Story link copied.';}
  catch{const input=area.querySelector('.hp-poster-story-link input');input.focus();input.select();status.textContent='Link selected. Copy it from the field.';}
  return;
 }
 b.disabled=true;
 try{
  const blob=await hpPosterStoryPng(deskProgram(),hpPosterSettings()),url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='huhperks-practice-story-1080x1920.png';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);status.textContent='Story image downloaded.';
 }catch{status.textContent='The story image could not be created. Try again.';}finally{b.disabled=false;}
});
