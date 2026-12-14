import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
const js=readFileSync(new URL('../dist/desk.js',import.meta.url),'utf8');
let writes=0;
const env=createContext({
 hpPracticeMember:{id:'ram'},deskMember:(d,id)=>d.members[id]||null,
 deskEvent:(d,type,id,extra={})=>d.events.push({type,id,...extra}),putDesk:()=>writes++,
 deskProgram:()=>({location:'Limerick'})
});
const slice=(from,to)=>js.slice(js.indexOf(from),js.indexOf(to,js.indexOf(from)));
runInContext(slice('function hpEnsureRam','function deskEvent')+slice('const hpJoinText','function hpJoinSwitch'),env);
for (const [input,want] of [['@test_shop','test_shop'],['https://www.instagram.com/test.shop/','test.shop'],['javascript:alert(1)',''],['https://example.test/test.shop',''],['https://instagram.com/test.shop/edit',''],['https://instagram.com/test.shop?tracking=foo','']]) assert.equal(env.hpJoinInstagram(input),want);
const blank=()=>({members:{},events:[],id:'maya',config:{}});
const d=blank();
assert.equal(env.hpJoinPageSettings(d).birthday,true);
assert.equal(env.hpJoinPageSettings(d).email,false);
assert.equal(env.hpJoinPageSettings(d).welcomeStamp,false);
assert.equal(env.hpEnsureRam(d,true,{welcomeStamp:true}).balance,1);
assert.equal(d.members.ram.visits,0);
assert.deepEqual(JSON.parse(JSON.stringify(d.events)),[{type:'join',id:'ram',welcomeStamp:1}]);
assert.equal(d.id,'ram');
assert.equal(writes,1);
assert.equal(env.hpEnsureRam(d,true,{welcomeStamp:true}).balance,1);
assert.equal(writes,1);
const older=blank();
assert.equal(env.hpEnsureRam(older).balance,0);
assert.equal(env.hpEnsureRam(older,true,{welcomeStamp:true}).balance,0,'enabling a welcome stamp is not retroactive');
const custom={config:{joinPage:{headline:'x'.repeat(90),welcome:'x'.repeat(240),birthday:false,email:true,welcomeStamp:true,hours:'',instagram:'@sample_shop',address:''},shopSettings:{hours:'Earlier hours',address:'Earlier address'}}};
const next=env.hpJoinPageSettings(custom);
assert.equal(next.headline.length,60);
assert.equal(next.welcome.length,200);
assert.equal(next.hours,'');
assert.equal(next.address,'');
assert.equal(next.instagram,'sample_shop');
assert.equal(next.birthday,false);
assert.equal(next.email,true);
console.log('PASS: join field bounds, canonical Instagram, intentional blanks, legacy defaults, one welcome bonus and zero paid visits.');
