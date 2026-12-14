export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/api/reward-browser')return rewardBrowser(request,env);
    if(path==='/api/wallet-birthday-demo')return walletBirthdayDemo(request,env);
    if(path==='/api/wallet-test')return walletTest(request,env);
    if(path==='/api/shop-workspace')return shop(request,env);
    if(path==='/api/pilot-checkout')return pilot(request,env);
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405});
    const asset=path==='/reward'?assets['/index.html']:Object.hasOwn(assets,path)?assets[path]:null;
    if(!asset)return new Response('Not found',{status:404});
    const [mime,base64]=asset;
    const bytes=request.method==='HEAD'?null:Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{
      'content-type':mime,
      'cache-control':mime.startsWith('text/html')?'private, no-store':'private, max-age=300',
      'content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'",
      'x-content-type-options':'nosniff',
      'referrer-policy':'same-origin'
    }});
  }
};
