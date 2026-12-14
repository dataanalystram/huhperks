/* Private simulation. QR checking is informational and never grants stamps or access. */
let hpTabletTimer=0;
function hpShopTabletDisplay(shop){
 const rotate=shop.tabletRotate!==false,mode=rotate?'20-second rotation':'Fixed QR';
 return '<section class="hp-tablet-sim" data-hp-tablet-sim data-rotate="'+rotate+'" aria-labelledby="hp-tablet-title">'+
 '<div class="hp-tablet-instructions"><span class="hp-tablet-tag">Private practice</span><h2 id="hp-tablet-title">Test the tablet scan</h2>'+
 '<p>Start the display, then scan it with a phone signed in to this private Site. No stamp or payment is created.</p>'+
 '<dl><div><dt>Tablet</dt><dd>'+esc(shop.tabletName||'Main till')+'</dd></div><div><dt>Saved mode</dt><dd>'+mode+'</dd></div></dl>'+
 '<div class="hp-tablet-actions"><button type="button" class="desk-btn hp-tablet-toggle" data-hp-tablet-toggle aria-pressed="false">Start practice display</button> <a class="desk-btn desk-btn-alt" href="#dashboard/counter">Open staff counter</a></div>'+
 '<p class="hp-tablet-feedback" data-hp-tablet-feedback role="status">Display stopped.</p></div>'+
 '<div class="hp-tablet-screen" aria-label="Tablet preview"><div data-hp-tablet-idle><b>Screen standby</b><p>Start the display to show a working QR.</p></div>'+
 '<div data-hp-tablet-active hidden><a data-hp-tablet-link target="_blank" rel="noopener" aria-label="Test this practice QR in a new tab"><img data-hp-tablet-qr width="216" height="216" alt="Scan this QR to verify the practice counter code"></a>'+
 '<div class="hp-tablet-time" data-hp-tablet-time></div><progress data-hp-tablet-meter max="20" value="20" aria-label="Seconds remaining before QR rotation"></progress>'+
 '<p>Scan with your phone or select the code to open a test tab.</p></div></div></section>';
}
function hpTabletStop(panel,message='Display stopped.'){
 clearTimeout(hpTabletTimer);hpTabletTimer=0;
 if(!panel)return;
 const toggle=panel.querySelector('[data-hp-tablet-toggle]'),active=panel.querySelector('[data-hp-tablet-active]');
 toggle.setAttribute('aria-pressed','false');toggle.textContent='Start practice display';
 active.hidden=true;panel.querySelector('[data-hp-tablet-idle]').hidden=false;
 delete panel.dataset.previewKey;
 panel.querySelector('[data-hp-tablet-qr]').removeAttribute('src');
 panel.querySelector('[data-hp-tablet-link]').removeAttribute('href');
 panel.querySelector('[data-hp-tablet-feedback]').textContent=message;
}
function hpTabletTick(panel){
 clearTimeout(hpTabletTimer);hpTabletTimer=0;
 if(!panel.isConnected||panel.querySelector('[data-hp-tablet-toggle]').getAttribute('aria-pressed')!=='true')return;
 const rotate=panel.dataset.rotate==='true',now=Date.now(),slot=hpStationSlot(now),key=rotate?String(slot):'fixed';
 if(panel.dataset.previewKey!==key){
  const hash=rotate?hpStationHash(slot):'#station/check-in/fixed';
  const svg=hpPracticeQrForUrl(hpPracticeOrigin+'/'+hash);
  if(!svg){hpTabletStop(panel,'Could not create the QR. Reload this page and try again.');return;}
  panel.dataset.previewKey=key;
  panel.querySelector('[data-hp-tablet-qr]').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  panel.querySelector('[data-hp-tablet-link]').href=hash;
 }
 const ms=(slot+1)*hpStationInterval-now,seconds=Math.ceil(ms/1000);
 panel.querySelector('[data-hp-tablet-time]').textContent=rotate?'New QR in '+seconds+'s':'Fixed QR · No countdown';
 const meter=panel.querySelector('[data-hp-tablet-meter]');meter.hidden=!rotate;meter.value=seconds;
 if(rotate)hpTabletTimer=setTimeout(()=>hpTabletTick(panel),Math.min(ms,250));
}
document.addEventListener('click',event=>{
 const button=event.target.closest?.('[data-hp-tablet-toggle]');
 if(!button)return;
 const panel=button.closest('[data-hp-tablet-sim]');
 if(button.getAttribute('aria-pressed')==='true'){hpTabletStop(panel);return;}
 button.setAttribute('aria-pressed','true');button.textContent='Stop practice display';
 panel.querySelector('[data-hp-tablet-idle]').hidden=true;
 panel.querySelector('[data-hp-tablet-active]').hidden=false;
 panel.querySelector('[data-hp-tablet-feedback]').textContent='Display running. This is a private practice scan.';
 hpTabletTick(panel);
});
window.addEventListener('hashchange',()=>{clearTimeout(hpTabletTimer);hpTabletTimer=0;});
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden){const panel=document.querySelector('[data-hp-tablet-sim]');if(panel)hpTabletTick(panel);}
});
