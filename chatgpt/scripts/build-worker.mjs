import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',webp:'image/webp',gif:'image/gif'};
const assets={};
const brandGifs=(await readdir('dist/assets/brand-motion')).filter(file=>/^[a-z0-9-]+\.gif$/.test(file)).sort().map(file=>'assets/brand-motion/'+file);
for(const file of ['index.html','starter-plan.js','starter-plan.css','brand-skate.js','gifenc-vendor.js','poster-studio.js','poster-studio.css','range-controls.css','range-controls.js','card-design.js','card-kind.js','program-rules.js','wheel-art.js','program-studio.js','app.js','desk.js','customer.js','wallet-publish.js','shop-settings.js','shop-settings.css','shop-tablet.js','shop-tablet.css','style.css','desk.css','qrcode-vendor.js','practice-brand.js','reward-browser.js','reward-browser.css','spin-customer.js','spin-customer.css','jsqr-vendor.js','merchant-operations.js','merchant-operations.css','merchant-messaging.js','merchant-messaging.css','select-controls.js','select-controls.css','assets/arcade-action.svg','assets/arcade-cursor.svg','assets/join-preview-qr.svg','assets/shop-workspace-qr.svg','assets/templates.webp','assets/titanium.webp','assets/jade-crt.webp','assets/studio-coffee-ceramic.webp',...brandGifs,...Array.from({length:20},(_,i)=>'assets/card-backgrounds/'+String(i+1).padStart(2,'0')+'.webp')]){
  assets['/'+file]=[types[file.split('.').pop()],(await readFile('dist/'+file)).toString('base64')];
}
assets['/licenses/jsqr.txt']=['text/plain; charset=utf-8',(await readFile('docs/JSQR-LICENSE.txt')).toString('base64')];
assets['/licenses/gifenc.txt']=['text/plain; charset=utf-8',(await readFile('docs/GIFENC-LICENSE.txt')).toString('base64')];
assets['/']=assets['/index.html'];
const source=(await readFile('worker/pilot.mjs','utf8')).replace('export async function pilot','async function pilot');
const shopSource=(await readFile('worker/shop.mjs','utf8')).replace('export async function shop','async function shop');
const birthdaySource=(await readFile('worker/wallet-birthday.mjs','utf8')).replace('export const birthdayDemoDay','const birthdayDemoDay').replace('export async function runBirthdayDemo','async function runBirthdayDemo');
const walletSource=(await readFile('worker/wallet-test.mjs','utf8')).replace('export async function walletTest','async function walletTest').replace('export async function walletMessageTest','async function walletMessageTest').replace('export async function walletBirthdayDemo','async function walletBirthdayDemo').replace("import {birthdayDemoDay,runBirthdayDemo} from './wallet-birthday.mjs';",'').replace("import {hpRewardConfig} from './reward-browser.mjs';",'');
const rewardSource=(await readFile('worker/reward-browser.mjs','utf8')).replace('export async function rewardBrowser','async function rewardBrowser').replace('export async function hpRewardConfig','async function hpRewardConfig');
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js','const assets='+JSON.stringify(assets)+';\n'+source+'\n'+shopSource+'\n'+birthdaySource+'\n'+walletSource+'\n'+rewardSource+'\n'+await readFile('worker/entry.inc','utf8'));
