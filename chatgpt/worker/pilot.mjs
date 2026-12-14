const goal = 6;
const empty = () => ({phase:'empty', balance:0, checkoutId:null, events:[]});
const reply = (status, type, view) => Response.json({type, ...(view ? {view} : {})}, {
  status, headers:{'cache-control':'private, no-store', 'x-content-type-options':'nosniff'}
});
const show = (revision, row) => ({...row, revision, goal, wallet:'not_connected'});
const validIdentity = v => typeof v === 'string' && v.length > 0 && v.length <= 256;
const allowed = new Set(['join','open','stamp','cancel','redeem','restart']);

function next(row, action, checkoutId){
  const confirmedSameCheckout = row.phase === 'stamped' && checkoutId === row.checkoutId;
  if (action === 'stamp' && confirmedSameCheckout) return null;
  switch (action){
    case 'join': return row.phase==='empty'?{...row,phase:'active'}:null;
    case 'open': return row.balance<goal&&['active','stamped'].includes(row.phase)?{...row,phase:'checkout',checkoutId:crypto.randomUUID()}:null;
    case 'cancel': return row.phase==='checkout'&&checkoutId===row.checkoutId?{...row,phase:'active',checkoutId:null}:null;
    case 'stamp': return row.phase==='checkout'&&checkoutId===row.checkoutId&&row.balance<goal?{...row,phase:'stamped',balance:row.balance+1}:null;
    case 'redeem': return row.phase==='stamped'&&row.balance===goal&&checkoutId===row.checkoutId?{...row,phase:'redeemed'}:null;
    case 'restart': return row.phase==='redeemed'?{...empty(),phase:'active',events:row.events}:null;
    default: return null;
  }
}

export async function pilot(request, env){
  // Supplied by trusted Sites dispatch. Never accept an identity from browser JSON.
  const owner=request.headers.get('oai-authenticated-user-id');
  if(!validIdentity(owner))return reply(401,'sign_in_required');
  if(!['GET','POST'].includes(request.method))return reply(405,'method_not_allowed');
  let body;
  if(request.method==='POST'){
    if(request.headers.get('origin')!==new URL(request.url).origin)return reply(403,'origin_not_allowed');
    if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415,'json_required');
    try{
      const reader=request.body?.getReader();
      if(!reader)return reply(400,'invalid_request');
      let size=0,raw='';const decoder=new TextDecoder();
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;
        if(size>768){await reader.cancel();return reply(413,'request_too_large');}
        raw+=decoder.decode(value,{stream:true});
      }
      body=JSON.parse(raw+decoder.decode());
    }catch{return reply(400,'invalid_request');}
    if(!body||!allowed.has(body.action)||!Number.isSafeInteger(body.revision)||body.revision<0||
       !(body.checkoutId===null||typeof body.checkoutId==='string'&&/^[a-f0-9-]{36}$/.test(body.checkoutId)))return reply(400,'invalid_request');
  }
  if(!env.DB)return reply(503,'ledger_unavailable');
  try{
    // Use the primary for both the read and the compare-and-set write.
    const db=typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
    async function read(){
      const stored=await db.prepare('SELECT revision, snapshot FROM hp_pilot_checkout WHERE owner = ?').bind(owner).first();
      return stored?{revision:stored.revision,row:JSON.parse(stored.snapshot)}:{revision:0,row:empty()};
    }
    const {revision,row}=await read();
    if(request.method==='GET')return reply(200,'ok',show(revision,row));
    if(body.revision!==revision)return reply(409,'state_changed',show(revision,row));
    const updated=next(row,body.action,body.checkoutId);
    if(!updated)return reply(409,'action_not_available',show(revision,row));
    const entry={action:body.action,stampCount:updated.balance,at:new Date().toISOString()};
    updated.events=[entry,...row.events].slice(0,20);
    const change=revision===0
      ? await db.prepare('INSERT INTO hp_pilot_checkout (owner, revision, snapshot) VALUES (?, 1, ?) ON CONFLICT(owner) DO NOTHING').bind(owner,JSON.stringify(updated)).run()
      : await db.prepare('UPDATE hp_pilot_checkout SET revision = ?, snapshot = ? WHERE owner = ? AND revision = ?').bind(revision+1,JSON.stringify(updated),owner,revision).run();
    if(change.meta?.changes!==1){
      // A new primary session avoids presenting a stale read after concurrent work wins.
      const current=await env.DB.prepare('SELECT revision, snapshot FROM hp_pilot_checkout WHERE owner = ?').bind(owner).first();
      return current?reply(409,'state_changed',show(current.revision,JSON.parse(current.snapshot))):reply(503,'ledger_unavailable');
    }
    return reply(200,'recorded',show(revision+1,updated));
  }catch{return reply(503,'ledger_unavailable');}
}
