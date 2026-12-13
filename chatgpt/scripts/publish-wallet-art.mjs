/* Operator utility. The credential stays on the operator's computer.
   Run inspect, then stage, then apply only after reviewing the prepared art. */
import {createHash,sign} from 'node:crypto';
import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const oauth='https://oauth2.googleapis.com/token';
const api='https://walletobjects.googleapis.com/walletobjects/v1';
const digest=b=>createHash('sha256').update(b).digest('hex');
const pngHeader=Buffer.from('89504e470d0a1a0a','hex');
export function decodeArtwork(o){
 if(o?.schema!=='huhperks-wallet-art-v1'||o.scope!=='single-test-pass-artwork-only'||o.total!==9||!Number.isInteger(o.balance)||o.balance<0||o.balance>9)throw Error('Unexpected artwork package.');
 if(typeof o.heroPng!=='string'||o.heroPng.length>1400000||!/^data:image\/png;base64,[a-z\d+/]+={0,2}$/i.test(o.heroPng))throw Error('Invalid PNG artwork.');
 const bytes=Buffer.from(o.heroPng.slice(22),'base64');
 if(bytes.length<33||!bytes.subarray(0,8).equals(pngHeader)||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==1032||bytes.readUInt32BE(20)!==352)throw Error('Expected 1032×352 PNG artwork.');
 return {balance:o.balance,bytes,name:'huhperks-'+digest(bytes).slice(0,24)+'.png'};
}
function testId(value){
 if(typeof value!=='string'||!/^[0-9]{6,32}\.[a-zA-Z0-9_.-]{1,120}$/.test(value))throw Error('Configure the exact personal test object and class.');
 return value;
}
export function publicArtworkURL(raw,name){
 if(!/^huhperks-[a-f0-9]{24}\.png$/.test(name))throw Error('Invalid versioned artwork filename.');
 const base=new URL(raw);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.port||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(base.hostname)||/\.(?:localhost|local|internal|trycloudflare\.com)$/i.test(base.hostname))throw Error('Use a durable, signed-out HTTPS artwork host.');
 return new URL(name,base.href.replace(/\/?$/,'/')).href;
}
function currentBalance(object){
 const n=object?.loyaltyPoints?.balance?.int;
 if(!Number.isInteger(n)||n<0||n>9)throw Error('The saved test pass does not use a valid integer stamp balance.');
 return n;
}
export async function publishPreparedArtwork({art,base,objectId,classId,get,patch,fetchAsset}){
 testId(objectId);testId(classId);
 if(objectId.split('.')[0]!==classId.split('.')[0])throw Error('The configured pass and class must belong to the same test issuer.');
 const before=await get();
 if(before.id!==objectId||before.classId!==classId||String(before.state).toUpperCase()!=='ACTIVE')throw Error('The expected active test pass was not found.');
 if(currentBalance(before)!==art.balance)throw Error('The export balance differs from Google Wallet. Prepare artwork for the current balance.');
 const url=publicArtworkURL(base,art.name),bytes=await fetchAsset(url);
 if(digest(bytes)!==digest(art.bytes))throw Error('The signed-out public PNG does not match your prepared artwork.');
 if(before.heroImage?.sourceUri?.uri===url)return {status:'already-current',balance:art.balance};
 const check=await get();
 if(check.id!==objectId||check.classId!==classId||currentBalance(check)!==art.balance||JSON.stringify(check.barcode)!==JSON.stringify(before.barcode))throw Error('The pass changed before publishing; inspect and prepare again.');
 await patch({heroImage:{sourceUri:{uri:url},contentDescription:{defaultValue:{language:'en-IE',value:'Loyalty stamp artwork'}}}});
 const after=await get();
 if(after.id!==objectId||after.classId!==classId||currentBalance(after)!==art.balance||JSON.stringify(after.barcode)!==JSON.stringify(before.barcode)||after.heroImage?.sourceUri?.uri!==url)throw Error('Google’s read-back did not match. Inspect the pass before retrying.');
 return {status:'verified-by-google',balance:art.balance};
}
const b64=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
async function auth(path){
 const key=JSON.parse(await readFile(path,'utf8'));
 if(key.type!=='service_account'||key.token_uri!==oauth||typeof key.client_email!=='string'||typeof key.private_key!=='string')throw Error('Expected the local test service account credential.');
 const issue=Math.floor(Date.now()/1000);
 const unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:key.client_email,aud:oauth,scope:'https://www.googleapis.com/auth/wallet_object.issuer',iat:issue,exp:issue+300});
 const assertion=unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),key.private_key).toString('base64url');
 const r=await fetch(oauth,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Google authorization failed (HTTP '+r.status+').');
 const token=(await r.json()).access_token;
 if(typeof token!=='string'||!token)throw Error('Google did not return authorization.');
 return token;
}
async function run(){
 const [cmd,file,dir,flag]=process.argv.slice(2);
 if(!['inspect','stage','apply'].includes(cmd))throw Error('Use inspect, stage <export.json> <artwork-directory>, or apply <export.json> <artwork-directory> --confirm-test-pass.');
 const art=cmd==='inspect'?null:decodeArtwork(JSON.parse(await readFile(file,'utf8')));
 if(cmd==='stage'){
  if(!dir)throw Error('Provide the generic public artwork directory.');
  const folder=resolve(dir);await mkdir(folder,{recursive:true});
  const path=resolve(folder,art.name);
  try{await writeFile(path,art.bytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST'||digest(await readFile(path))!==digest(art.bytes))throw e;}
  console.log(art.name);return;
 }
 if(cmd==='apply'&&flag!=='--confirm-test-pass')throw Error('Apply requires --confirm-test-pass.');
 const objectId=testId(process.env.WALLET_OBJECT_ID),classId=testId(process.env.WALLET_TEST_CLASS_ID),path=process.env.WALLET_CREDENTIALS_FILE;
 if(!path)throw Error('Configure the approved local credential file.');
 if((await stat(path)).mode&0o077)throw Error('Keep the local credential readable only by its owner.');
 const token=await auth(path);
 async function request(method,body){
  const res=await fetch(api+'/loyaltyObject/'+encodeURIComponent(objectId),{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('Google Wallet '+method+' failed (HTTP '+res.status+').');
  return res.json();
 }
 const get=()=>request('GET');
 if(cmd==='inspect'){
  const object=await get(); if(object.classId!==classId||object.id!==objectId)throw Error('The configured test pass did not match.');
  console.log(JSON.stringify({status:'test-pass-read',balance:currentBalance(object),hasHeroImage:!!object.heroImage?.sourceUri?.uri}));return;
 }
 if(!dir||digest(await readFile(resolve(dir,art.name)))!==digest(art.bytes))throw Error('Stage the prepared artwork before applying.');
 const fetchAsset=async url=>{
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok||!/^image\/png(?:;|$)/i.test(r.headers.get('content-type')||''))throw Error('The public artwork did not return a PNG.');
  const reader=r.body.getReader(),pieces=[];let size=0;
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1050000){await reader.cancel();throw Error('Public artwork exceeds the export size limit.');}pieces.push(Buffer.from(value));}
  return Buffer.concat(pieces);
 };
 const result=await publishPreparedArtwork({art,base:process.env.WALLET_ART_BASE_URL,objectId,classId,get,patch:body=>request('PATCH',body),fetchAsset});
 console.log(JSON.stringify(result));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)run().catch(e=>{console.error(e.message);process.exitCode=1;});
