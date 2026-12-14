import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const listeners={}, d={config:{region:'ie'}}, state={}; let writes=0, stateSaves=0;
const ctx={
 URL,state,crypto:{randomUUID:()=>String(writes+1)},Date,Number,Object,FormData:class {constructor(f){this.m=f.values;}get(k){return this.m[k]??null;} has(k){return Object.hasOwn(this.m,k);}},
 deskHref:r=>'#dashboard/'+r, deskHeading:(k,t,s,x='')=>[k,t,s,x].join(' '),
 esc:x=>String(x??'').replace(/[<>"'&]/g,'_'),deskRegions:{ie:['Ireland','EUR','Europe/Dublin'],us:['US','USD','America/New_York']},deskRegion:()=>['Ireland','EUR','Europe/Dublin'],
 document:{addEventListener:(k,fn)=>(listeners[k]??=[]).push(fn),querySelector:()=>null},window:{addEventListener:()=>{}},
 getDesk:()=>d,putDesk:()=>writes++,save:()=>stateSaves++,drawDesk:()=>{}
};
runInNewContext(readFileSync(new URL('../dist/starter-plan.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('../dist/shop-settings.js',import.meta.url),'utf8')+'; this.render=huhShopRender;',ctx);
const p={name:'Flat Out Coffee',location:'Dublin'};
const render=(part)=>ctx.render(d,p,part);
assert.match(render(),/Flat Out Coffee/);
assert.deepEqual([...render().matchAll(/data-shop-tile="([^"]+)"/g)].map(x=>x[1]),['details','reviews','posters','tablet','referrals','team','locations','account','billing','guides','videos']);
assert.match(render(),/shop-workspace-qr\.svg/);
assert.match(render('details'),/Your shop[\s\S]+Money and time[\s\S]+Your data[\s\S]+Use it as an app/);

for(const key of ['reviews','posters','tablet','referrals','team','locations','account','billing','guides','videos']){
 assert.match(render(),new RegExp('href="#dashboard/'+(key==='posters'?'poster':'shop/'+key)+'"'));
 assert.match(render(key),/Back to Your shop/);
}
assert.match(render('constructor'),/Shop settings/);
assert.match(render('details'),/Choose|EUR/);
let status='';
const submit=(key,values)=>listeners.submit.forEach(fn=>fn({preventDefault(){},target:{dataset:{hpShopForm:key},reportValidity:()=>true,values,querySelector:()=>({set textContent(v){status=v;}})}}));
submit('details',{name:'Better Coffee',location:'London',address:'10 Example Road',hours:'9–5',instagram:'@bettercoffee',region:'us',cooldown:'30'});
assert.equal(state.shop,'Better Coffee');assert.equal(state.location,'London');assert.equal(d.config.region,'us');assert.equal(d.config.shopSettings.cooldown,30);
assert.equal(stateSaves,1);assert.equal(d.config.shopSettings.instagram,'@bettercoffee');
assert.equal(d.config.shopSettings.timeZone,'America/New_York');
submit('reviews',{on:'on',after:'3',url:'https://g.page.example.invalid/shop'});assert.match(status,/HTTPS Google/);assert.equal(d.config.reviewAfter,undefined);
submit('reviews',{on:'on',after:'3',url:'https://g.page/r/example/review'});assert.equal(d.config.reviewAfter,3);assert.equal(d.config.shopSettings.reviewsOn,true);
submit('referrals',{limit:'7',bonus:'1'});assert.equal(d.config.bonus,1);assert.equal(d.config.shopSettings.referralLimit,7);
submit('team',{name:'Taylor',role:'manager'});assert.match(render('team'),/Taylor/);assert.match(render('team'),/Manager/);
submit('team',{name:'taylor',role:'staff'});assert.match(status,/already on the list/);assert.equal(d.config.shopSettings.team.length,1);
submit('locations',{name:'Main shop',address:'10 Example Road'});assert.match(render('locations'),/10 Example Road/);
submit('posters',{format:'a5',theme:'bold',headline:'Reward time',subline:'Scan for a private practice card'});assert.equal(d.config.shopSettings.posterHeadline,'Reward time');
submit('nearby',{message:'Back for coffee?'});assert.equal(d.config.shopSettings.nearbyMessage,'Back for coffee?');
submit('tablet',{name:'Front counter',rotate:'on'});assert.match(render(),/Front counter/);
submit('account',{name:'Demo owner'});assert.match(render('account'),/Demo owner/);
const id=d.config.shopSettings.team[0].id;
listeners.click.forEach(fn=>fn({target:{closest:(s)=>s.includes('remove')?{dataset:{hpShopRemove:'team',id}}:null}}));
assert.equal(d.config.shopSettings.team.length,0);
console.log('PASS: all Shop routes, details, rejected review host, review/referral settings, team/location, tablet, account and removal.');
assert.match(render('posters'),/Open Poster Studio/);
assert.match(render('posters'),/href="#dashboard\/poster"/);
const storyStat={};const body={append(){}},drawn=[];let canvas,download,downloaded=false;
ctx.URL={createObjectURL:()=> 'blob:demo',revokeObjectURL(){}};
ctx.Image=class {async decode(){assert.equal(this.src,'assets/join-preview-qr.svg');}};
const cx={fillRect(){},beginPath(){},ellipse(){},stroke(){},fillText(msg){drawn.push(msg);},drawImage(img){assert.equal(img.src,'assets/join-preview-qr.svg');}};
ctx.document.body=body;ctx.document.querySelector=()=>storyStat;
ctx.document.createElement=tag=>tag==='canvas'?(canvas={getContext:()=>cx,toBlob(fn,type){assert.equal(type,'image/png');fn({});}}):(download={click(){downloaded=true;},remove(){}});
ctx.setTimeout=fn=>fn();
ctx.button={dataset:{shopName:'Flat Out Coffee'}};
await runInNewContext('hpShopStory(button)',ctx);
assert.equal(canvas.width,1080);assert.equal(canvas.height,1920);
assert.ok(drawn.includes('Private preview · not a customer signup'));
assert.ok(drawn.includes('Flat Out Coffee'));
assert.equal(download.download,'huhperks-practice-story.png');
assert.equal(downloaded,true);
assert.match(storyStat.textContent,/downloaded/);
assert.equal(ctx.button.disabled,false);
console.log('PASS: story export uses 1080 × 1920, private-practice wording and the private join QR.');
