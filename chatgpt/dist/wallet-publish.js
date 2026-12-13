/* The hosted test adapter is owner-only. Secrets and barcode values never enter this browser. */
const hpWalletTest={total:9,seen:2};
let hpWalletReview=null;
const hpNativeTestMessages={
 not_configured:'The hosted test connection has not been configured or has expired.',
 test_pass_mismatch:'Google did not return the agreed active test pass. Nothing was changed.',
 google_auth_failed:'Google did not accept the test credential. Nothing was changed.',
 google_wallet_failed:'Google Wallet did not confirm the requested operation. Inspect the pass before retrying.',
 artwork_not_hosted:'The exact PNG is not available on the public artwork host. Nothing was changed.',
 balance_changed:'The Wallet balance changed. Check it again before publishing.',
 readback_mismatch:'Google did not verify the expected result. Open the pass and check before retrying.'
};
async function hpNativeTestRequest(payload){
 const opts=payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{};
 const r=await fetch('/api/wallet-test',{...opts,credentials:'same-origin',cache:'no-store'});
 let b;try{b=await r.json();}catch{throw Error('The hosted Wallet connection is unavailable here.');}
 if(!r.ok)throw Error(hpNativeTestMessages[b?.status]||'Google Wallet could not be verified.');
 return b;
}
async function hpNativeTestInit(dialog){
 const badge=dialog.querySelector('[data-hp-native-state]'),note=dialog.querySelector('[data-hp-native-note]');
 try{
   if(location.hostname!=='huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site')return;
   badge.textContent='Checking connection';
   const c=await hpNativeTestRequest();if(!dialog.isConnected)return;
   if(c.status!=='configured'){
    badge.textContent='Test connection off';
    note.textContent='The temporary Google Wallet test connection is off. You can still save a practice design or download the artwork. Nothing will update on your phone.';
    return;
   }
   badge.textContent='Test connection ready';badge.removeAttribute('data-locked');
   note.textContent=c.artwork?'You can verify the existing test pass and publish matching artwork. This does not change the stamp balance or QR.':'You can verify the test pass, but the matching artwork must be hosted before it can be published.';
   dialog.querySelector('[data-hp-native-tools]').hidden=false;
   dialog.querySelector('[data-hp-native-publish]').hidden=!c.artwork;
 }catch{badge.textContent='Couldn’t check';note.textContent='Google Wallet test availability could not be checked. Close and reopen this review to retry.';}
}

function hpWalletControls(){
 return '<section class="hp-wallet-publish" aria-label="Publish your card"><button type="button" class="desk-btn" data-hp-publish>Publish changes <span aria-hidden="true">↗</span></button><span>Review practice and Google Wallet separately</span></section>';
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
 dialog.innerHTML='<div class="hp-wallet-top"><span class="hp-wallet-kicker"><span aria-hidden="true">✦</span> Card Studio</span><button type="button" data-hp-close aria-label="Close publish review" autofocus>×</button></div><h2 id="hp-wallet-title">Review your changes</h2><p class="hp-wallet-subtitle">'+esc(draft.name)+'</p><div class="hp-wallet-options"><article><div><h3>Private practice preview</h3><span class="hp-wallet-state">Available</span></div><p>Save this design in this browser. You can reopen it from Card Studio.</p><button class="desk-btn" type="button" data-hp-save>Publish to practice preview</button></article><article><div><h3>Google Wallet test pass</h3><span class="hp-wallet-state" data-hp-native-state data-locked>Not linked</span></div><p data-hp-native-note>Save practice changes here. Updating the Android test pass needs an active Wallet test connection.</p><label>Artwork for this stamp balance <select data-hp-balance aria-label="Test pass stamp balance">'+Array.from({length:10},(_,i)=>'<option value="'+i+'"'+(i===hpWalletTest.seen?' selected':'')+'>'+i+' of 9'+(i===hpWalletTest.seen?' (last verified)':'')+'</option>').join('')+'</select></label><div class="hp-wallet-sample"></div><button class="desk-btn desk-btn-alt" type="button" data-hp-art>Download test artwork</button><div class="desk-actions" data-hp-native-tools hidden><button type="button" class="desk-btn desk-btn-alt" data-hp-native-action="inspect">Check test pass</button><button type="button" class="desk-btn desk-btn-alt" data-hp-native-action="open">Get Wallet link</button><button type="button" class="desk-btn desk-btn-alt" data-hp-native-action="install_spin_demo_link">Add Spin trial link</button><button type="button" class="desk-btn desk-btn-alt" data-hp-native-action="remove_spin_demo_link">Remove Spin trial link</button><button type="button" class="desk-btn" data-hp-native-action="publish" data-hp-native-publish hidden>Publish artwork to test pass</button><a class="desk-btn" data-hp-native-link rel="noopener noreferrer" target="_blank" hidden>Open in Google Wallet ↗</a></div></article></div><p role="status" id="hp-wallet-status">Your phone pass has not changed.</p>';
 document.body.append(dialog);
 hpWalletPreview(dialog,draft,hpWalletTest.seen);
 dialog.addEventListener('close',()=>{hpWalletReview=null;dialog.remove();root.querySelector('[data-hp-publish]')?.focus();},{once:true});
 dialog.showModal();
 void hpNativeTestInit(dialog);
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
 if(el.dataset.hpNativeAction&&hpWalletReview){
  const action=el.dataset.hpNativeAction;
  const actions=[...dialog.querySelectorAll('[data-hp-native-action]')];actions.forEach(b=>b.disabled=true);
  const link=dialog.querySelector('[data-hp-native-link]');link.hidden=true;link.removeAttribute('href');
  status.textContent='Checking the existing Google Wallet test pass…';
  try{
   const payload={action};
   if(action==='publish'){
    payload.balance=Number(dialog.querySelector('[data-hp-balance]').value);
    const png=await hpWalletRaster(hpWalletReview,payload.balance);
    const bytes=Uint8Array.from(atob(png.slice(22)),c=>c.charCodeAt(0));
    payload.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   }
   const result=await hpNativeTestRequest(payload);if(!dialog.isConnected)return;
   const signedOnly=action==='open'&&result.status==='link_signed_unverified';
   if(!signedOnly){
    if(!Number.isInteger(result.balance)||result.balance<0||result.balance>9)throw Error('Google did not return a valid test balance.');
    dialog.querySelector('[data-hp-balance]').value=String(result.balance);hpWalletPreview(dialog,hpWalletReview,result.balance);
    const stateEl=dialog.querySelector('[data-hp-native-state]');if(stateEl)stateEl.textContent='Google verified';
   }
   if(action==='open'){
    const u=new URL(result.url);if(u.origin!=='https://pay.google.com'||!u.pathname.startsWith('/gp/v/save/'))throw Error('Wallet link could not be verified.');
    link.href=u.href;link.hidden=false;status.textContent=signedOnly?'Open this link on Android to confirm the same test pass. The Site could not read its live balance.':'Use this link on Android with your test Google account. It points to the same pass.';
   }else if(action==='publish')status.textContent='Google verified the test artwork. The pass is still '+result.balance+' of 9, with the same QR.';
   else if(action==='install_spin_demo_link')status.textContent='Google verified the Spin trial link. It opens a private rehearsal; your stamps, artwork and QR are unchanged.';
   else if(action==='remove_spin_demo_link')status.textContent='The Spin trial link is removed. Your stamps, artwork and QR are unchanged.';
   else status.textContent='Google verified your existing test pass at '+result.balance+' of 9. Nothing was changed.';
  }catch(error){status.textContent=error.message||'The test action did not complete.';}
  finally{actions.forEach(b=>b.disabled=false);}
  return;
 }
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
