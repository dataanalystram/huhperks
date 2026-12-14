import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {createContext,runInContext} from 'node:vm';
const read=n=>readFileSync(new URL('../dist/'+n,import.meta.url),'utf8');
let stored={};
const ctx=createContext({
 localStorage:{getItem:k=>JSON.stringify(stored[k]||null)},
 programmeDraftKey:k=>k, palette:[['Lime','#d5ff39'],['Lilac','#d47aff']],stampSafe:()=>true,
 studioLooks:[['arcade']],studioLogoSafe:()=>false,stampSymbols:{cafe:'x'},
});
const s=read('program-studio.js');
runInContext(read('card-design.js')+s.slice(s.indexOf('function programmeArt('),s.indexOf('function programmeFillArt(')),ctx);
const art=k=>runInContext('programmeArt('+JSON.stringify(k)+',{name:"Form & Fringe",t:{id:"cafe"}})',ctx);
assert.equal(art('wheel').base,'#2d2040');
assert.equal(art('wheel').accent,'#d47aff');
assert.equal(art('wheel').design.line,'#ebbd83');
assert.equal(art('points').accent,'#d5ff39');
stored['wheel:art']={design:{mode:'grid',base:'#123456',fill:'#abcdef'}};
assert.equal(art('wheel').base,'#123456');
assert.equal(art('wheel').accent,'#abcdef');
assert.equal(art('wheel').pattern,'grid');
console.log('PASS: Spin starts with its own palette, and saved art is preserved.');
