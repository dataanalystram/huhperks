import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
const desk=readFileSync(new URL('../dist/desk.js',import.meta.url),'utf8');
const practice=readFileSync(new URL('../dist/practice-brand.js',import.meta.url),'utf8');
const svgCss=readFileSync(new URL('../dist/desk.css',import.meta.url),'utf8');
const pick=(source,begin,end)=>{
 const a=source.indexOf(begin),b=source.indexOf(end,a+begin.length);
 if(a===-1||b<=a)throw new Error('Cannot locate existing artwork: '+begin);
 return source.slice(a,b).trim();
};
const colors=Object.fromEntries([...svgCss.matchAll(/--arc-(ink|lime|coral|cream):(#\w{6})(?=[;}])/g)].map(([,id,color])=>[id,color]));
for(const id of ['ink','lime','coral','cream'])if(!colors[id])throw new Error('Missing artwork color '+id);
const art=runInNewContext([
 pick(app,'const stampSymbols={','\n};')+'\n};',
 practice,
 pick(desk,'function shopArcadeArt(p){','\n}')+'\n}',
 'Object.keys(hpBrandArtThemes).map(kind=>[kind,shopArcadeArt({logoMark:kind})])'
].join('\n'));
process.stdout.write(JSON.stringify({colors,art}));
