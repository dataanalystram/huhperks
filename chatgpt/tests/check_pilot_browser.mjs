/* Local-only fixture bridge; no real user, pass, or Sites authentication is used. */
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {Miniflare,convertV4MiniflareOptions=(x)=>x}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:resolve('dist/server/index.js'),d1Databases:{DB:'hp-browser-fixture'},compatibilityDate:'2026-01-10'}));
const db=await mf.getD1Database('DB');
await db.prepare(await readFile('drizzle/0000_pilot_checkout.sql','utf8')).run();
const server=createServer(async(req,res)=>{
 try{
  const parts=[];for await(const p of req)parts.push(p);
  const headers={};
  if(req.headers.origin)headers.origin=req.headers.origin;
  if(req.headers['content-type'])headers['content-type']=req.headers['content-type'];
  headers['oai-authenticated-user-id']='browser-test-owner';
  const upstream=await mf.dispatchFetch('http://127.0.0.1:'+server.address().port+req.url,{method:req.method,headers,body:req.method==='POST'?Buffer.concat(parts):undefined});
  res.writeHead(upstream.status,Object.fromEntries(upstream.headers));
  res.end(Buffer.from(await upstream.arrayBuffer()));
 }catch(e){console.error(e.message);res.writeHead(500).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const code=await new Promise((ok,fail)=>{
   const child=spawn('python',['tests/check_pilot_browser.py'],{stdio:'inherit',env:{...process.env,HP_TEST_ORIGIN:'http://127.0.0.1:'+server.address().port}});
   child.once('error',fail);child.once('exit',ok);
 });
 process.exitCode=code||0;
}finally{server.closeAllConnections();server.close();await mf.dispose();}
