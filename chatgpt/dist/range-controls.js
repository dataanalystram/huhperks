/* Decorate settings sliders without intercepting input or changing their values. */
(()=>{
 'use strict';
 const selector='input[type="range"]:not(#reward-swipe-input):not(#hp-red-swipe)';
 const paint=el=>{
  const min=el.min===''?0:Number(el.min),max=el.max===''?100:Number(el.max);
  const pct=max>min?Math.min(100,Math.max(0,100*(el.valueAsNumber-min)/(max-min))):0;
  if(!el.hasAttribute('data-hp-settings-range'))el.setAttribute('data-hp-settings-range','');
  el.style.setProperty('--hp-settings-fill',pct+'%');
 };
 let pending=0;
 const refresh=()=>{
  if(pending)return;
  pending=requestAnimationFrame(()=>{pending=0;document.querySelectorAll(selector).forEach(paint);});
 };
 const onEdit=event=>{
  if(event.target.matches?.(selector))paint(event.target);
  // Sibling number fields sometimes drive a range through its value property.
  refresh();
 };
 document.addEventListener('input',onEdit);
 document.addEventListener('change',onEdit);
 document.addEventListener('click',refresh);
 document.addEventListener('reset',refresh);
 new MutationObserver(list=>{
  if(list.some(x=>x.type==='attributes'?x.target.matches(selector):
   Array.from(x.addedNodes).some(n=>n instanceof Element&&(n.matches(selector)||n.querySelector(selector)))))refresh();
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['min','max','value']});
 refresh();
})();
