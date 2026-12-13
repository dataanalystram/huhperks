import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const get=(name)=>readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
const app=get('app.js'),desk=get('desk.js');
const slice=(file,a,b)=>file.slice(file.indexOf(a),file.indexOf(b,file.indexOf(a)));
const ctx={cardInitials:()=> 'FC',esc:s=>s,cardPatterns:[],cardPhotos:[],cardPatternPaths:()=>''};
const result=runInNewContext(slice(app,'function stampSafe','function save')+slice(app,'const stampSymbols','function renderStampArt')+slice(desk,'const studioMarks','function studioUpdateStampStage')+slice(desk,'const studioSections','function studioShowPanel')+`
const p={t:{id:'cafe'},mark:'custom',name:'Flat Out Coffee',reward:'Free coffee',count:6,color:'#d5ff39',design:{badge:'symbol',mode:'legacy'}};
const marks=studioMarks.map(([id])=>id);
const summaries=Object.fromEntries(marks.map(mark=>[mark,studioStampShowcase({...p,mark})]));
const initials=studioStampShowcase({...p,design:{...p.design,badge:'logo'}});
const branding='data:image/png;base64,abcd';
const customLogo={...p,branding,design:{...p.design,badge:'logo'}};
({marks,summaries,initials,customLogo:studioStampShowcase(customLogo),bento:studioBentoCards(customLogo),defaultCoffee:studioBentoCards(p),explicitCoffee:studioBentoCards({...p,mark:'cafe'}),barber:studioBentoCards({...p,mark:'barber'}),coverage:marks.every(id=>stampSafe(id)&&Object.hasOwn(stampSymbols,id)),unsafeLogo:studioLogoSafe('data:image/svg+xml;base64,abcd')})
`,ctx);
assert.ok(result.coverage);
assert.equal(result.marks.length,new Set(result.marks).size);
assert.equal(new Set(Object.values(result.summaries).map(s=>s.html)).size,result.marks.length-1); // Match business = cafe in this fixture.
assert.equal(result.initials.face,'initials');
assert.match(result.initials.html,/FC/);
assert.equal(result.customLogo.face,'logo');
assert.match(result.bento,/data-stamp-face="logo"/);
assert.doesNotMatch(result.bento,/studio-coffee-ceramic\.webp/);
assert.match(result.defaultCoffee,/class="studio-tile-ceramic" src="assets\/studio-coffee-ceramic\.webp"/);
assert.match(result.explicitCoffee,/studio-coffee-ceramic\.webp/);
assert.match(result.barber,/data-stamp-symbol="barber"/);
assert.doesNotMatch(result.barber,/studio-coffee-ceramic\.webp/);
assert.equal(result.unsafeLogo,false);
console.log('PASS: all '+result.marks.length+' choices resolve; initials fallback, custom image, exact original coffee artwork, dynamic non-coffee marks and safe raster validation.');
