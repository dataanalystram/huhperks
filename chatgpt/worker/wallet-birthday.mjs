/* One explicitly armed birthday rehearsal. Does not enroll customers or schedule production sends. */
export const birthdayDemoDay = now => {
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit'})
  .formatToParts(new Date(now)).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
};
export async function runBirthdayDemo({db,objectId,day,now,google,before,start,art,verifyArt,body}) {
 const year=day.slice(0,4), id='hp_birthday_'+year, slot=objectId+':'+year;
 const read=()=>db.prepare('SELECT phase, before_balance, after_balance FROM hp_birthday_demo WHERE slot = ?').bind(slot).first();
 const status=async()=>{const r=await read();return r?{status:r.phase,balance:r.phase==='accepted'||r.phase==='stamped'||r.phase==='alert_uncertain'?r.after_balance:null}:{status:'ready'};};
 // Once reserved, never replay a provider write from another request, even after a timeout.
 if(await read())return status();
 const n=before.loyaltyPoints?.balance?.int, target=n+1;
 if(n!==start||!Number.isInteger(n)||n<0||n>=9)return {status:'unexpected_balance'};
 const owned=(o)=>o.id===before.id&&o.classId===before.classId&&o.accountId===before.accountId&&o.accountName===before.accountName&&JSON.stringify(o.barcode)===JSON.stringify(before.barcode);
 const modules=Array.isArray(before.textModulesData)?before.textModulesData:[];
 const older=Array.isArray(before.messages)?before.messages:[];
 if(older.length>=10||older.some(x=>x.id===id)||modules.some(x=>x.id===id)||modules.length>=10)return {status:'pass_requires_review'};
 // Do not publish a 3/9 balance on top of a 2/9 image.
 await verifyArt(art,target);
 const current=await google('GET');
 if(!owned(current)||JSON.stringify(current)!==JSON.stringify(before))return {status:'pass_changed'};
 const locked=await db.prepare("INSERT OR IGNORE INTO hp_birthday_demo(slot, phase, before_balance, after_balance, created_ms) VALUES (?, 'reserved', ?, ?, ?)")
  .bind(slot,n,target,now).run();
 if(Number(locked?.meta?.changes)!==1)return status();
 const phase=(value)=>db.prepare('UPDATE hp_birthday_demo SET phase=? WHERE slot=?').bind(value,slot).run();
 const fields=modules.map(x=>String(x.header??'').trim().toLowerCase()==='stamps'?{...x,body:target+' of 9'}:
  String(x.header??'').trim().toLowerCase()==='to go'?{...x,body:(9-target)+' more stamps'}:x);
 fields.push({id,header:'Birthday bonus (demo)',body:'1 stamp added'});
 const heroImage={sourceUri:{uri:art},contentDescription:{defaultValue:{language:'en-IE',value:target+' of 9 stamps'}}};
 try{await google('PATCH',{loyaltyPoints:{...before.loyaltyPoints,balance:{int:target}},heroImage,textModulesData:fields});}catch{/* Read back once; no write retry. */}
 const updated=await google('GET').catch(()=>null);
 if(!updated||!owned(updated)||updated.loyaltyPoints?.balance?.int!==target||updated.heroImage?.sourceUri?.uri!==art||
  !updated.textModulesData?.some(x=>x.id===id&&x.body==='1 stamp added')){
  await phase('stamp_uncertain');return status();
 }
 await phase('stamped');
 const message={id,header:'Happy birthday, Ram!',body,messageType:'TEXT_AND_NOTIFY',
  displayInterval:{end:{date:new Date(now+120000).toISOString()}}};
 try{await google('POST',{message},'/addMessage');}catch{/* Google may have accepted it; reconcile instead of resending. */}
 const after=await google('GET').catch(()=>null);
 const recorded=after?.messages?.filter(x=>x.id===id)||[];
 const accepted=after&&owned(after)&&after.loyaltyPoints?.balance?.int===target&&after.heroImage?.sourceUri?.uri===art&&
  recorded.length===1&&recorded[0].header===message.header&&recorded[0].body===body&&
  String(recorded[0].messageType).toLowerCase().replaceAll('_','')==='textandnotify'&&
  Date.parse(recorded[0].displayInterval?.end?.date)===Date.parse(message.displayInterval.end.date);
 await phase(accepted?'accepted':'alert_uncertain');
 return status();
}
