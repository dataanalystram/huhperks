import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../dist/'+p,import.meta.url),'utf8');
const ctx={stampSymbols:{cafe:'<path id="cup"/>',barber:'<path id="scissors"/>',custom:'<path id="generic"/>'},esc:v=>String(v).replaceAll('"','&quot;')};
runInNewContext(read('qrcode-vendor.js')+'\n'+read('practice-brand.js')+';this.lib={hpPracticeQrSvg,hpPracticeQrForUrl,hpPracticeUrl,hpPracticeInviteUrl,hpPracticeMember,hpMerchantBranding};',ctx);
const p=ctx.lib;
assert.equal(p.hpPracticeMember.name,'Ram');
assert.match(p.hpMerchantBranding({t:{id:'cafe'},mark:'custom'}),/id="cup"/);
assert.match(p.hpMerchantBranding({t:{id:'cafe'},mark:'barber'},'stamp'),/id="scissors"/);
assert.match(p.hpMerchantBranding({t:{id:'cafe'},mark:'barber'}),/id="scissors"/);
assert.match(p.hpMerchantBranding({t:{id:'barber'},mark:'cafe',logoMark:'business'}),/id="cup"/);
assert.match(p.hpMerchantBranding({t:{id:'barber'},mark:'cafe',logoMark:'barber'}),/id="scissors"/);
assert.match(p.hpMerchantBranding({t:{id:'cafe'},mark:'cafe',logoMark:'barber'}),/id="scissors"/);
assert.match(p.hpMerchantBranding({t:{id:'barber'},logoMark:'invalid'}),/id="scissors"/);
const image='data:image/png;base64,abc=';
assert.match(p.hpMerchantBranding({t:{id:'cafe'},branding:image}),/data:image\/png/);
assert.match(p.hpMerchantBranding({t:{id:'cafe'},branding:'https://outside.invalid/x.png'}),/id="cup"/);
assert.equal(p.hpPracticeQrForUrl('https://outside.invalid/anything'),'');
assert.equal(p.hpPracticeInviteUrl('practice-../../join'),'');
const kinds=['join','counter','shop','card'];
if(process.argv.includes('--qr-json'))console.log(JSON.stringify([...kinds.map(k=>[p.hpPracticeUrl(k),p.hpPracticeQrSvg(k)]),[p.hpPracticeInviteUrl('practice-12ab5678'),p.hpPracticeQrForUrl(p.hpPracticeInviteUrl('practice-12ab5678'))]]));
else{
 for(const k of kinds)assert.match(p.hpPracticeQrSvg(k),/<svg /);
 assert.notEqual(p.hpPracticeQrSvg('join'),p.hpPracticeQrSvg('counter'));
 assert(!p.hpPracticeUrl('counter').includes('Ram'));
 console.log('PASS: stable private QR routes, explicit practice member, selected stamp fallbacks, and raster-only logo source.');
}
