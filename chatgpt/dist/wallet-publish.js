/* The private Site never receives Google credentials or a customer barcode. */
const hpWalletTest={total:9,seen:2};
let hpWalletReview=null;
function hpWalletControls(){
 return '<section class="hp-wallet-publish" aria-label="Publish your card"><button type="button" class="desk-btn" data-hp-publish>Publish changes <span aria-hidden="true">↗</span></button><span>Private preview · Google Wallet not linked to this editor</span></section>';
}
function hpWalletDraft(){
 const form=root.querySelector('#desk-card-form');
 return form?studioDraft(studioAppearance(deskProgram()),form):null;
}
function hpWalletModal(draft){
 hpWalletReview=draft;
 const dialog=document.createElement('dialog');
 dialog.id='hp-wallet-dialog';dialog.className='hp-wallet-dialog';
 dialog.setAttribute('aria-labelledby','hp-wallet-title');
 dialog.innerHTML='<header><span>CARD STUDIO</span><button type="button" data-hp-close aria-label="Close publish review">×</button></header><h2 id="hp-wallet-title">Review your changes</h2><p class="hp-wallet-subtitle">'+esc(draft.name)+'</p><div class="hp-wallet-options"><article><div><h3>Private practice preview</h3><span class="hp-wallet-state">Available</span></div><p>Save this design in this browser. You can reopen it from Card Studio.</p><button class="desk-btn" type="button" data-hp-save>Publish to practice preview</button></article><article><div><h3>Google Wallet test pass</h3><span class="hp-wallet-state" data-locked>Not linked</span></div><p>The saved pass and Card Studio are separate. Prepare artwork for the existing nine-stamp test card without issuing a new pass or changing its balance.</p><label>Artwork for this stamp balance <select data-hp-balance aria-label="Test pass stamp balance">'+Array.from({length:10},(_,i)=>'<option value="'+i+'"'+(i===hpWalletTest.seen?' selected':'')+'>'+i+' of 9'+(i===hpWalletTest.seen?' (last verified)':'')+'</option>').join('')+'</select></label><div class="hp-wallet-sample"></div><button class="desk-btn desk-btn-alt" type="button" data-hp-art>Download test artwork</button></article></div><p role="status" id="hp-wallet-status">Your phone pass has not changed.</p>';
 document.body.append(dialog);
 hpWalletPreview(dialog,draft,hpWalletTest.seen);
 dialog.addEventListener('close',()=>{hpWalletReview=null;dialog.remove();root.querySelector('[data-hp-publish]')?.focus();},{once:true});
 dialog.showModal();
}
function hpWalletSvg(p,n){
 const t={...p.t,mark:p.mark==='custom'?undefined:p.mark};
 return renderStampArt(t,p.color,p.look,n,hpWalletTest.total,false,undefined,p.design,p.name,p.branding??'');
}
function hpWalletPreview(dialog,p,n){dialog.querySelector('.hp-wallet-sample').innerHTML=hpWalletSvg(p,n);}
async function hpWalletRaster(p,n){
 const temp=document.createElement('div');temp.innerHTML=hpWalletSvg(p,n);
 const svg=temp.firstElementChild;
 svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
 svg.setAttribute('width','1032');svg.setAttribute('height','352');
 for(const image of svg.querySelectorAll('image')){
  const path=image.getAttribute('href')||'';
  if(path.startsWith('data:image/'))continue;
  const url=new URL(path,location.href);
  if(url.origin!==location.origin||!url.pathname.startsWith('/assets/'))throw Error('Unsupported artwork source.');
  const result=await fetch(url,{credentials:'same-origin',redirect:'error'});
  if(!result.ok)throw Error('A card background could not be loaded.');
  const imageData=await result.blob();
  if(!/^image\/(?:png|webp|jpeg)$/i.test(imageData.type))throw Error('Unsupported card background.');
  const inline=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(imageData);});
  image.setAttribute('href',inline);
 }
 const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
 try{
  const bitmap=await new Promise((ok,fail)=>{const image=new Image();image.onload=()=>ok(image);image.onerror=()=>fail(Error('Could not render this stamp design.'));image.src=url;});
  const canvas=document.createElement('canvas');canvas.width=1032;canvas.height=352;
  const paint=canvas.getContext('2d');paint.fillStyle=p.design.base||'#191918';paint.fillRect(0,0,1032,352);paint.drawImage(bitmap,0,0);
  return canvas.toDataURL('image/png');
 }catch{throw Error('Could not render this stamp design.');}
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button');
 if(!el)return;
 if(el.hasAttribute('data-hp-publish')){
  const f=root.querySelector('#desk-card-form');if(!f||document.querySelector('#hp-wallet-dialog'))return;
  const bad=[...f.elements].find(entry=>entry.willValidate&&!entry.validity.valid);
  if(bad){studioShowPanel(f,bad.closest('[data-studio-panel]')?.dataset.studioPanel,false);bad.reportValidity();return;}
  const draft=hpWalletDraft();if(draft)hpWalletModal(draft);
  return;
 }
 const dialog=el.closest('#hp-wallet-dialog');if(!dialog)return;
 if(el.hasAttribute('data-hp-close')){dialog.close();return;}
 const status=dialog.querySelector('#hp-wallet-status');
 if(el.hasAttribute('data-hp-save')){
  const f=root.querySelector('#desk-card-form');if(!f)return;
  f.requestSubmit();
  const saved=root.querySelector('#studio-save-status')?.textContent?.startsWith('Saved for');
  status.textContent=saved?'Saved to the private practice preview. Your phone pass has not changed.':'The practice design could not be saved. Your phone pass has not changed.';
  if(saved)el.textContent='Practice preview saved';
 }
 if(el.hasAttribute('data-hp-art')&&hpWalletReview){
  el.disabled=true;status.textContent='Preparing artwork…';
  try{
   const balance=Number(dialog.querySelector('[data-hp-balance]').value);
   const p=hpWalletReview;
   const data={schema:'huhperks-wallet-art-v1',scope:'single-test-pass-artwork-only',balance,total:9,heroPng:await hpWalletRaster(p,balance)};
   if(!dialog.isConnected)return;
   const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='huhperks-wallet-'+balance+'-of-9.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
   status.textContent='Artwork ready. Nothing has been sent to Google Wallet.';
  }catch{status.textContent='Artwork could not be prepared. Your phone pass has not changed.';}
  finally{el.disabled=false;}
 }
});
document.addEventListener('change',e=>{
 if(e.target.matches('[data-hp-balance]')&&hpWalletReview)hpWalletPreview(e.target.closest('dialog'),hpWalletReview,Number(e.target.value));
});
