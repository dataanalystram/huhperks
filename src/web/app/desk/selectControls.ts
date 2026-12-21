// @ts-nocheck -- verbatim port of the prototype's vanilla script (typed loosely on purpose; see below)
/**
 * Ram's custom select control, PORTED from the prototype (chatgpt/dist/select-controls.js), the same code: a progressive
 * enhancement that keeps the native <select> as the submitted, validated control and draws the prototype's trigger
 * (.hp-select-host / .hp-select-trigger) and listbox popup (.hp-select-popup) beside it; desk/proto.css styles both.
 *
 * Ours: it only enhances selects inside SCOPE (the ported join screens), so every other select in the app stays native,
 * and the popup is placed inside the nearest .hp-desk (proto.css is scoped there). Choosing an option sets the native
 * select and dispatches input + change, which React's onChange receives.
 */
const SCOPE = '.hp-customer-join';
let started = false;
export function startSelectControls(): void {
 if (started || typeof window === 'undefined' || !window.MutationObserver || !window.requestAnimationFrame || !Element.prototype.closest || !document.body) return;
 started = true;

 const known=new WeakMap(),records=new Set();
 // ours: only selects inside a ported surface (SCOPE); every other select in the app stays native
 const canEnhance=s=>s instanceof HTMLSelectElement&&!s.multiple&&s.size<=1&&!s.hasAttribute('data-native-select')&&!!s.closest(SCOPE);
 let sequence=0,opened=null,refreshFrame=0,placeFrame=0;
 const text=x=>String(x??'').replace(/\s+/g,' ').trim();
 const simplify=x=>text(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function labelOf(s){
  const labelled=text((s.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' '));
  if(labelled)return labelled;
  const aria=text(s.getAttribute('aria-label'));if(aria)return aria;
  const labels=[...(s.labels||[])].map(label=>{const clone=label.cloneNode(true);clone.querySelectorAll('select,button,input,textarea,.hp-select-host,svg,[aria-hidden=true]').forEach(x=>x.remove());return text(clone.textContent);});
  return text(labels.join(' '))||text(s.getAttribute('title'))||text(s.name)||'Option';
 }
 function optionsOf(s){
  return Array.from(s.options,(node,index)=>{
   const group=node.parentElement instanceof HTMLOptGroupElement?node.parentElement:null;
   return {index,node,label:text(node.label)||text(node.textContent),group,disabled:node.disabled||!!group?.disabled,hidden:node.hidden||!!group?.hidden};
  }).filter(x=>!x.hidden);
 }
 function cleanup(r){
  if(opened?.r===r)close(false);
  records.delete(r);known.delete(r.s);r.host.remove();
  for(const [name,value] of [['tabindex',r.tab],['aria-hidden',r.aria]])value===null?r.s.removeAttribute(name):r.s.setAttribute(name,value);
  r.s.removeAttribute('data-hp-select-enhanced');
 }
 function sync(r){
  if(!r.s.isConnected||!canEnhance(r.s)||!r.host.isConnected){cleanup(r);return;}
  const s=r.s,label=labelOf(s),choice=s.selectedOptions[0];
  const value=text(choice?.label)||text(choice?.textContent)||'Select an option';
  r.b.setAttribute('aria-label',label+': '+value);
  r.b.disabled=s.matches(':disabled');
  r.b.toggleAttribute('data-required',s.required);
  r.b.setAttribute('aria-invalid',String(s.getAttribute('aria-invalid')==='true'||(r.touched&&!s.validity.valid)));
  const desc=s.getAttribute('aria-describedby');if(desc)r.b.setAttribute('aria-describedby',desc);else r.b.removeAttribute('aria-describedby');
  r.value.textContent=value;
  r.b.toggleAttribute('data-placeholder',!choice||(!choice.value&&!choice.hasAttribute('data-option-value')));
  if(opened?.r===r){
   if(r.b.disabled||!r.b.getClientRects().length){close(false);return;}
   opened.filter.setAttribute('aria-label','Search '+label.toLowerCase()+' options');opened.list.setAttribute('aria-label',label+' options');
   const nodes=optionsOf(s);const next=nodes.map(x=>[x.index,x.label,x.disabled,x.group?.label]).join('|')+'#'+s.selectedIndex;
   if(next!==opened.signature){opened.signature=next;render(opened,true);}
   schedulePlace();
  }
 }
 function scan(node){
  if(node instanceof HTMLSelectElement)enhance(node);
  else if(node.querySelectorAll)node.querySelectorAll('select').forEach(enhance);
 }
 function enhance(s){
  if(!canEnhance(s)||known.has(s)||!s.isConnected)return;
  const host=document.createElement('span');host.className='hp-select-host';
  const b=document.createElement('button');b.type='button';b.className='hp-select-trigger';
  // ours: the trigger carries the select's analytics id (src/shared/ui-ids.ts) with '-trigger'
  if(s.dataset.hpId)b.dataset.hpId=s.dataset.hpId+'-trigger';
  const value=document.createElement('span');value.className='hp-select-value';
  const icon=document.createElement('span');icon.className='hp-select-chevron';icon.setAttribute('aria-hidden','true');
  b.append(value,icon);host.append(b);
  b.setAttribute('aria-haspopup','listbox');b.setAttribute('aria-expanded','false');
  const r={s,host,b,value,id:'hp-select-'+(++sequence),tab:s.getAttribute('tabindex'),aria:s.getAttribute('aria-hidden'),touched:false};
  s.after(host);known.set(s,r);records.add(r);
  s.setAttribute('data-hp-select-enhanced','');s.setAttribute('aria-hidden','true');s.tabIndex=-1;
  if(r.tab!==null)b.tabIndex=Number(r.tab)||0;
  b.addEventListener('click',e=>{e.preventDefault();if(opened?.r===r)close(true);else open(r);});
  b.addEventListener('keydown',e=>{
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();open(r,e.key==='End'?'last':e.key==='Home'?'first':'selected');return;}
   if(e.key.length===1&&e.key!==' '&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&optionsOf(s).length){e.preventDefault();open(r,'selected',e.key);}
  });
  sync(r);
 }
 function refresh(){
  refreshFrame=0;scan(document);
  for(const r of records)sync(r);
 }
 function requestRefresh(){if(!refreshFrame)refreshFrame=requestAnimationFrame(refresh);}
 function schedulePlace(){if(opened&&!placeFrame)placeFrame=requestAnimationFrame(()=>{placeFrame=0;if(opened)place(opened);});}
 function place(o){
  const anchor=o.r.b.getBoundingClientRect(),v=window.visualViewport;
  const top=v?.offsetTop||0,left=v?.offsetLeft||0,h=v?.height||window.innerHeight,w=v?.width||window.innerWidth;
  if(anchor.bottom<top||anchor.top>top+h||anchor.right<left||anchor.left>left+w){close(false);return;}
  const gap=6,pad=8,above=anchor.top-top-gap-pad,below=top+h-anchor.bottom-gap-pad;
  const useAbove=below<Math.min(260,o.popup.scrollHeight)&&above>below,maxHeight=Math.max(1,Math.min(340,useAbove?above:below));
  const width=Math.max(1,Math.min(w-2*pad,Math.max(anchor.width,194)));
  o.popup.style.width=width+'px';
  o.popup.style.maxHeight=maxHeight+'px';
  o.popup.style.left=Math.max(left+pad,Math.min(anchor.left,left+w-pad-width))+'px';
  o.popup.style.top=0;o.popup.style.bottom='auto';
  const height=Math.min(maxHeight,o.popup.getBoundingClientRect().height);
  o.popup.style.top=Math.max(top+pad,useAbove?anchor.top-gap-height:anchor.bottom+gap)+'px';
 }
 function open(r,start='selected',initial=''){
  if(r.b.disabled||!r.s.isConnected)return;
  if(opened?.r===r)return;
  if(opened)close(false);
  const popup=document.createElement('div');popup.className='hp-select-popup';popup.dataset.hpSelectPortal='';
  const filter=document.createElement('input');filter.type='search';filter.autocomplete='off';filter.className='hp-select-search';filter.placeholder='Search options';
  filter.setAttribute('aria-label','Search '+labelOf(r.s).toLowerCase()+' options');filter.setAttribute('role','combobox');filter.setAttribute('aria-autocomplete','list');filter.setAttribute('aria-expanded','true');
  const list=document.createElement('div');list.className='hp-select-list';list.id=r.id+'-list';list.tabIndex=-1;list.setAttribute('role','listbox');list.setAttribute('aria-label',labelOf(r.s)+' options');
  filter.setAttribute('aria-controls',list.id);
  const announce=document.createElement('p');announce.className='hp-select-result-count';announce.setAttribute('role','status');
  popup.append(filter,list,announce);(r.s.closest('dialog[open]')||r.s.closest('.hp-desk')||document.body).append(popup);
  const o=opened={r,popup,filter,list,announce,active:-1,shown:[],signature:'',searchable:false,typeahead:'',lastKey:0};
  r.b.setAttribute('aria-expanded','true');r.b.setAttribute('aria-controls',list.id);
  if(optionsOf(r.s).filter(x=>!x.disabled).length>=10)filter.value=initial;
  render(o,false,start);
  if(initial&&!o.searchable)typeahead(o,initial);
  popup.addEventListener('keydown',e=>key(e,o));filter.addEventListener('input',()=>render(o,false,'first'));
  popup.addEventListener('click',e=>{
   const option=e.target.closest('[data-hp-option]');
   if(option){e.preventDefault();choose(o,Number(option.dataset.hpOption));}
  });
  place(o);
  if(opened===o)(o.searchable?filter:list).focus({preventScroll:true});
  if(o.active>=0)o.list.querySelector('[data-hp-active]')?.scrollIntoView({block:'nearest'});
 }
 function render(o,keep=true,start='selected'){
  const all=optionsOf(o.r.s),selected=o.r.s.selectedIndex;
  o.signature=all.map(x=>[x.index,x.label,x.disabled,x.group?.label]).join('|')+'#'+selected;
  const transferFocus=document.activeElement===o.filter||document.activeElement===o.list;
  o.searchable=all.filter(x=>!x.disabled).length>=10;
  o.filter.hidden=!o.searchable;
  if(transferFocus){const target=o.searchable?o.filter:o.list;if(document.activeElement!==target)target.focus({preventScroll:true});}
  const q=o.searchable?simplify(o.filter.value):'';
  o.shown=all.filter(x=>!q||simplify(x.label+' '+(x.group?.label||'')).includes(q));
  const live=o.shown.filter(x=>!x.disabled);
  if(!keep||!live.some(x=>x.index===o.active)){
   const current=live.find(x=>x.index===selected);
   o.active=(start==='last'?live[live.length-1]:start==='first'?live[0]:(current||live[0]))?.index??-1;
  }
  o.list.replaceChildren();let group=null,panel=o.list;
  for(const x of o.shown){
   if(x.group!==group){
    group=x.group;panel=o.list;
    if(group){
     panel=document.createElement('div');panel.setAttribute('role','group');panel.setAttribute('aria-label',text(group.label));
     const heading=document.createElement('div');heading.className='hp-select-group';heading.setAttribute('aria-hidden','true');heading.textContent=text(group.label);panel.append(heading);o.list.append(panel);
    }
   }
   const el=document.createElement('div');el.className='hp-select-option';el.id=o.r.id+'-option-'+x.index;
   el.dataset.hpOption=String(x.index);el.setAttribute('role','option');el.setAttribute('aria-selected',String(x.index===selected));
   if(x.disabled)el.setAttribute('aria-disabled','true');
   const title=document.createElement('span');title.textContent=x.label||'Empty option';el.append(title);
   if(x.index===selected){const check=document.createElement('span');check.className='hp-select-check';check.setAttribute('aria-hidden','true');check.textContent='✓';el.append(check);}
   panel.append(el);
  }
  if(!o.shown.length){const empty=document.createElement('div');empty.className='hp-select-empty';empty.textContent=q?'No matching options.':'No options available.';o.list.append(empty);}
  o.announce.textContent=q?(o.shown.length===0?'No matching options':o.shown.length+' matching '+(o.shown.length===1?'option':'options')):'';
  active(o,o.active,false);schedulePlace();
 }
 function active(o,index,scroll=true){
  o.active=index;
  o.list.querySelector('[data-hp-active]')?.removeAttribute('data-hp-active');
  const el=o.list.querySelector('[data-hp-option="'+index+'"]');
  for(const target of [o.filter,o.list]){if(el)target.setAttribute('aria-activedescendant',el.id);else target.removeAttribute('aria-activedescendant');}
  if(el){el.setAttribute('data-hp-active','');if(scroll)el.scrollIntoView({block:'nearest'});}
 }
 function typeahead(o,char){
  const t=Date.now();o.typeahead=t-o.lastKey>700?char:o.typeahead+char;o.lastKey=t;
  const matches=o.shown.filter(x=>!x.disabled),needle=simplify(o.typeahead);
  const match=matches.find(x=>simplify(x.label).startsWith(needle));if(match)active(o,match.index);
 }
 function key(e,o){
  const current=o.shown.filter(x=>!x.disabled),i=current.findIndex(x=>x.index===o.active);
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
  if(e.key==='Tab'){close(true);return;}
  if(['ArrowDown','ArrowUp','Home','End','PageDown','PageUp'].includes(e.key)){
   if(e.target===o.filter&&['Home','End'].includes(e.key)&&!e.ctrlKey)return;
   e.preventDefault();
   const target=e.key==='Home'?0:e.key==='End'?current.length-1:Math.max(0,Math.min(current.length-1,i+({ArrowDown:1,ArrowUp:-1,PageDown:8,PageUp:-8}[e.key]||0)));
   active(o,current[target]?.index??-1);return;
  }
  if(e.key==='Enter'||(e.key===' '&&!o.searchable)){e.preventDefault();choose(o,o.active);return;}
  if(!o.searchable&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();typeahead(o,e.key);}
 }
 function choose(o,index){
  const option=optionsOf(o.r.s).find(x=>x.index===index);
  if(!option||option.disabled||o.r.s.matches(':disabled'))return;
  const r=o.r,s=r.s,changed=s.selectedIndex!==index;
  r.touched=true;s.selectedIndex=index;close(true);
  if(changed){s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));}
  requestRefresh();
 }
 function close(focus){
  const o=opened;if(!o)return;opened=null;
  o.r.b.setAttribute('aria-expanded','false');o.r.b.removeAttribute('aria-controls');o.popup.remove();
  if(focus&&o.r.b.isConnected)o.r.b.focus({preventScroll:true});
 }
 document.addEventListener('pointerdown',e=>{if(opened&&!opened.popup.contains(e.target)&&!opened.r.b.contains(e.target))close(false);},true);
 document.addEventListener('focusin',e=>{
  const r=known.get(e.target);
  if(r&&!r.b.disabled)r.b.focus({preventScroll:true});
  if(opened&&!opened.popup.contains(e.target)&&!opened.r.b.contains(e.target))close(false);
  requestRefresh();
 },true);
 document.addEventListener('invalid',e=>{
  const r=known.get(e.target);if(r){r.touched=true;sync(r);requestAnimationFrame(()=>{
    if(r.s.isConnected&&r.s.matches(':invalid')&&!r.b.disabled&&(document.activeElement===r.s||document.activeElement===document.body))r.b.focus({preventScroll:true});
  });}
 },true);
 document.addEventListener('click',e=>{
  const label=e.target.closest?.('label'),r=label?known.get(label.control):null;
  if(r&&e.target!==r.s&&!r.host.contains(e.target)&&!e.target.closest('a,button,input,textarea,select')){e.preventDefault();r.b.focus();}
  requestRefresh();
 },true);
 for(const kind of ['input','change','reset','submit','keyup'])document.addEventListener(kind,requestRefresh,true);
 window.addEventListener('pageshow',requestRefresh);
 window.addEventListener('resize',schedulePlace);
 document.addEventListener('scroll',e=>{if(opened&&!opened.popup.contains(e.target))schedulePlace();},true);
 window.visualViewport?.addEventListener('resize',schedulePlace);window.visualViewport?.addEventListener('scroll',schedulePlace);
 new MutationObserver(list=>{
  if(list.some(x=>x.type==='childList'?(x.target.closest?.('[data-hp-select-portal],.hp-select-host')?false:[...x.addedNodes,...x.removedNodes].some(n=>n instanceof Element)||!!x.target.closest?.('select')):!!x.target.matches?.('select,option,optgroup,fieldset,[hidden]')))requestRefresh();
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','hidden','selected','label','required','multiple','size','aria-label','aria-labelledby','aria-invalid','aria-describedby']});
 refresh();
}
