import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { createContext, runInContext } from 'node:vm';
const read = name => readFileSync(new URL('../dist/'+name, import.meta.url), 'utf8');
const ctx = createContext({
 document:{addEventListener(){}},
 location:{hash:''},
 localStorage:{getItem:()=>null},
 esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
});
runInContext(read('program-rules.js'),ctx);
const desk=read('desk.js');
runInContext("let deskCardView='android';"+desk.slice(desk.indexOf('function studioPreviewHeader('),desk.indexOf('function studioFrame(')),ctx);
runInContext(read('program-studio.js')+`
 programmeArt=()=>({});
 programmeWallet=()=>'<article data-test-wallet></article>';
`,ctx);
const render = type => runInContext('programmeSetupPage('+JSON.stringify(type)+',null)',ctx);
const cases={prepaid:'How much can they top up?', membership:'What does membership cost?', pack:'How many visits are in a pack?', coupon:'What is the offer?', points:'How do they earn points?', levels:'When do they reach the next level?', wheel:'How many stamps to a spin?', challenge:'How many days in a row?'};
for(const [kind,title] of Object.entries(cases)){
 const html=render(kind);
 assert.match(html,/programme-workspace programme-onboarding/);
 assert.ok(html.includes('tabindex="-1">'+title+'</h1>'),kind+' title');
 assert.equal([...html.matchAll(/data-setup-panel="\d+"/g)].length,kind==='challenge'?8:3);
 for(const control of ['data-setup-previous','data-setup-preview','data-setup-done','data-setup-next','data-setup-review','data-setup-platform="apple"','data-setup-platform="google"'])assert.ok(html.includes(control),kind+' missing '+control);
 assert.match(html,/It does not publish to Wallet/);
}
const prepaid=render('prepaid');
for(const field of ['topup','preset1','preset2','preset3','preset4','sale','bonus','bonusCap'])assert.ok(prepaid.includes('name="'+field+'"'),field);
assert.match(prepaid,/<details class="programme-question-example">/);
assert.match(render('coupon'),/type="radio" name="discountType" value="percent" checked/);
assert.match(render('coupon'),/data-programme-discount="fixed" hidden/);
assert.match(render('membership'),/type="radio" name="period" value="month" checked/);
assert.match(render('challenge'),/class="challenge-setup-panel"/);
assert.match(render('wheel'),/data-prize-editor/);
console.log('PASS: focused setup shell, Wallet modes, practice boundary and template-specific controls across all eight onboarding routes');
