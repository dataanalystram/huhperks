/* One-pass Google Wallet smoke test. Never part of the hosted composer. */
import {createHash,randomUUID,sign} from 'node:crypto';
import {readFile,lstat,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const oauth='https://oauth2.googleapis.com/token';
const api='https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/';
const idPattern=/^[0-9]{6,32}\.[a-zA-Z0-9_.-]{1,120}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const modes={silent:'TEXT',notify:'TEXT_AND_NOTIFY'};
const typeKey=t=>String(t).replaceAll('_','').toLowerCase();
const canonical=o=>Array.isArray(o)?o.map(canonical):o&&typeof o==='object'?Object.fromEntries(Object.keys(o).sort().map(k=>[k,canonical(o[k])])):o;
const eq=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const unrelated=(o,id)=>messages(o).filter(x=>x.id!==id);
const messages=o=>Array.isArray(o.messages)?o.messages:[];
const unaffected=o=>[o.id,o.classId,o.state,o.accountId,o.accountName,o.barcode,o.heroImage,o.loyaltyPoints,o.linksModuleData,o.textModulesData];
function check(o,objectId,classId){
 const n=o?.loyaltyPoints?.balance?.int;
 if(o?.id!==objectId||o.classId!==classId||String(o.state).toUpperCase()!=='ACTIVE'||
    !Number.isInteger(n)||n<0||n>9||!o.barcode?.value||o.hasUsers!==true)throw Error('Expected the exact active, saved test pass.');
 return n;
}
export async function testMessage({action,runId,objectId,classId,request,now=Date.now(),reserve=async()=>{}}){
 if(!idPattern.test(objectId||'')||!idPattern.test(classId||'')||objectId.split('.')[0]!==classId.split('.')[0]||!classId.endsWith('.form_and_fringe_demo'))throw Error('Expected the existing demo class and its exact test object.');
 if(!['inspect','silent','notify','remove-silent','remove-notify'].includes(action)||!uuid.test(runId||''))throw Error('Invalid test action or run ID.');
 const before=await request('GET'),balance=check(before,objectId,classId);
 if(action==='inspect')return {status:'google-readback',balance,saved:true};
 const mode=action.replace('remove-',''),id='hp_wallet_qa_'+runId+'_'+mode;
 const existing=messages(before).filter(x=>x.id===id);
 if(existing.length>1)throw Error('Duplicate test messages already present; stop and inspect.');
 if(action.startsWith('remove-')){
  if(!existing.length)return {status:'already-absent',balance};
  if(!eq(before,await request('GET')))throw Error('Pass changed during cleanup, so no write was attempted.');
  await request('PATCH',{messages:unrelated(before,id)});
  const after=await request('GET');check(after,objectId,classId);
  if(!eq(unaffected(before),unaffected(after))||!eq(unrelated(before,id),messages(after)))throw Error('Cleanup read-back differed; inspect without repeating.');
  return {status:'removed-verified-by-google',balance};
 }
 const header='HuhPerks Wallet test',body=mode==='silent'?'Silent card-only test. No action needed.':'Android notification test. No action needed.';
 const matches=m=>m.header===header&&m.body===body&&typeKey(m.messageType)===typeKey(modes[mode])&&Number.isFinite(Date.parse(m.displayInterval?.end?.date))&&Date.parse(m.displayInterval.end.date)>now;
 if(existing.length){
  if(!matches(existing[0]))throw Error('Existing test entry does not match; use a different run only after reconciling.');
  return {status:'already-present-no-resend',balance,mode,expiresAt:existing[0].displayInterval.end.date};
 }
 if(messages(before).length>=10)throw Error('No message space; do not remove unrelated entries.');
 const expiry=new Date(now+3600000).toISOString();
 const message={id,header,body,messageType:modes[mode],displayInterval:{end:{date:expiry}}};
 await reserve(mode); // Persist the attempt before sending; never blindly retry a timeout.
 try{await request('POST', {message}, '/addMessage');}catch{
  const read=await request('GET').catch(()=>null);
  if(!read||!messages(read).some(x=>x.id===id&&matches(x)))throw Error('Send was not verified. Do not retry; inspect the same run first.');
 }
 const after=await request('GET');check(after,objectId,classId);
 const matching=messages(after).filter(x=>x.id===id);
 if(matching.length!==1||!matches(matching[0])||Date.parse(matching[0].displayInterval.end.date)!==Date.parse(expiry)||
    !eq(unaffected(before),unaffected(after))||!eq(unrelated(before,id),unrelated(after,id)))throw Error('Google read-back differed; do not resend.');
 return {status:'message-verified-by-google',balance,mode,expiresAt:expiry};
}
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
async function cli(){
 const [action,run,confirm]=process.argv.slice(2);
 if(process.argv.length>5||!['inspect','silent','notify','remove-silent','remove-notify'].includes(action)||action!=='inspect'&&(confirm!=='--confirm-single-test-pass'||!uuid.test(run||'')))throw Error('Use inspect or silent|notify|remove-silent|remove-notify <test UUID> --confirm-single-test-pass.');
 const file=process.env.WALLET_CREDENTIALS_FILE,objectId=process.env.WALLET_OBJECT_ID,classId=process.env.WALLET_TEST_CLASS_ID;
 if(!file||!idPattern.test(objectId||'')||!idPattern.test(classId||'')||!classId.endsWith('.form_and_fringe_demo')||objectId.split('.')[0]!==classId.split('.')[0])throw Error('Set the approved local credential and exact existing test object/class.');
 const s=await lstat(file).catch(()=>null);
 if(!s?.isFile()||s.mode&0o077||s.uid!==process.getuid())throw Error('The local credential must be a regular, owner-only file.');
 let token;
 try{
  const key=JSON.parse(await readFile(file,'utf8'));
  if(key.type!=='service_account'||key.token_uri!==oauth||!/^[-.\w]+@[-.\w]+\.iam\.gserviceaccount\.com$/.test(key.client_email||''))throw Error();
  const iat=Math.floor(Date.now()/1000);
  const claims={iss:key.client_email,aud:oauth,scope:'https://www.googleapis.com/auth/wallet_object.issuer',iat,exp:iat+300};
  const unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64(claims);
  const assertion=unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),key.private_key).toString('base64url');
  const r=await fetch(oauth,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok){console.error('Google OAuth HTTP '+r.status);process.exitCode=1;return;}
  token=(await r.json()).access_token;
 }catch{throw Error('Could not authenticate with the local Google test credential.');}
 if(!token)throw Error('No Google access token was returned.');
 const request=async(method,body,sub='')=>{
  let r;try{r=await fetch(api+encodeURIComponent(objectId)+sub,{method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(10000)});}catch{throw Error('Google Wallet '+method+' did not respond.');}
  if(!r.ok)throw Error('Google Wallet '+method+' HTTP '+r.status);
  return r.json();
 };
 const reserve=async mode=>{
  const dir=process.env.WALLET_QA_JOURNAL_DIR;
  if(!dir?.startsWith('/'))throw Error('Set WALLET_QA_JOURNAL_DIR to an existing owner-only absolute directory.');
  const d=await lstat(dir).catch(()=>null);if(!d?.isDirectory()||d.mode&0o077||d.uid!==process.getuid())throw Error('The attempt journal directory must be owner-only.');
  const target=createHash('sha256').update(objectId).digest('hex').slice(0,16);
  try{await writeFile(dir+'/'+target+'-'+run+'-'+mode+'.attempt',new Date().toISOString()+'\n',{flag:'wx',mode:0o600});}
  catch{throw Error('Could not reserve this send, or this run was already attempted. Do not resend.');}
 };
 console.log(JSON.stringify(await testMessage({action,runId:run||randomUUID(),objectId,classId,request,reserve})));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)cli().catch(e=>{console.error(e.message);process.exitCode=1;});
