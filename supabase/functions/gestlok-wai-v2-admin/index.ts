// DRAFT separate authenticated portal route. Deploy with platform JWT verification,
// exact origin CORS, never service-role operations or raw device credentials.
import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {createPublicKey} from 'node:crypto';
import {continuityAdmin} from './v2-continuidad-admin.mjs';
import {issueCommercialTicketFromHash,createCommercialHttpRateGate} from './v2-http-commercial.mjs';
const env=(k:string)=>Deno.env.get(k)||'';
const limit=createCommercialHttpRateGate();const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const cors={'access-control-allow-origin':'https://gestlok.com.ar','access-control-allow-headers':'authorization, apikey, content-type','access-control-allow-methods':'POST, OPTIONS','vary':'Origin','cache-control':'no-store'};
const reply=(status:number,obj:object)=>new Response(JSON.stringify(obj),{status,headers:{...cors,'content-type':'application/json'}});
Deno.serve(async req=>{
 if(req.headers.get('origin')!=='https://gestlok.com.ar')return new Response(null,{status:403});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST'||env('WAI_V2_COMERCIAL_GATEWAY')!=='enabled')return reply(403,{error:'pausado'});
 const renewalRoute=new URL(req.url).pathname.endsWith('/continuidad'),continuityEnabled=env('WAI_V2_CONTINUIDAD')==='enabled';if(renewalRoute&&!continuityEnabled)return reply(403,{error:'pausado'});const bodyLimit=renewalRoute?2400:1000;
 try{
  const jwt=req.headers.get('authorization')?.replace(/^Bearer /,'')||'';
  if(jwt.length>8192||!/^[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+$/.test(jwt)||!limit(jwt,'admin'))return reply(403,{error:'cerrado'});
  if(Number(req.headers.get('content-length')||'0')>bodyLimit||!req.body)return reply(400,{error:'inválido'});
  const reader=req.body.getReader();let total=0;const chunks:Uint8Array[]=[];try{while(true){const x=await reader.read();if(x.done)break;total+=x.value.byteLength;if(total>bodyLimit){await reader.cancel();return reply(400,{error:'inválido'});}chunks.push(x.value);}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(total);let offset=0;for(const x of chunks){bytes.set(x,offset);offset+=x.byteLength;}const b=JSON.parse(new TextDecoder().decode(bytes));const localPc=b.modo==='pc-local';if(!renewalRoute&&(localPc?(!uuid.test(b.sucursal||'')||!uuid.test(b.equipo||'')||!uuid.test(b.instancia||'')||typeof b.hash!=='string'||!/^[a-f0-9]{64}$/.test(b.hash)||b.central!=null):(!uuid.test(b.central||'')||(b.sucursal!=null&&!uuid.test(b.sucursal))||(b.equipo!=null&&!uuid.test(b.equipo)))))return reply(400,{error:'inválido'});
  const url=env('SUPABASE_URL'),anon=env('SUPABASE_ANON_KEY');if(!anon||new URL(url).hostname!==env('WAI_V2_COMERCIAL_EXPECTED_HOST'))return reply(403,{error:'cerrado'});
  // The authenticated user JWT is forwarded to PostgREST, which verifies it;
  // the private admin helper also checks auth.uid and creator/admin role.
  const client=createClient(url,anon,{global:{headers:{Authorization:'Bearer '+jwt}},auth:{persistSession:false,autoRefreshToken:false}});
  if(renewalRoute){const result=await continuityAdmin({enabled:continuityEnabled,client,body:b,ticketKey:env('WAI_V2_COMERCIAL_TICKET_KEY'),privateKey:env('WAI_V2_COMERCIAL_SIGNING_PRIVATE_PEM')});return reply(result.status,result.body);}
  const{data,error}=localPc?await client.rpc('gestlok_chat_wai_v2_pc_ticket_local',{p_sucursal:b.sucursal,p_equipo:b.equipo,p_instancia:b.instancia,p_hash:b.hash}):await client.rpc('gestlok_chat_wai_v2_admin_ticket',{p_central:b.central,p_sucursal:b.sucursal??null,p_equipo:b.equipo??null});if(error||!data||(localPc&&(data.kind!=='equipo'||data.sucursal!==b.sucursal||data.equipo!==b.equipo||data.hash!==b.hash)))return reply(403,{error:'denegado'});
  const now=Date.now(),expires=now+86400000,ticket=issueCommercialTicketFromHash({key:env('WAI_V2_COMERCIAL_TICKET_KEY'),kind:data.kind,scope:data,hash:data.hash,expires,now});
  const publicKey=createPublicKey(env('WAI_V2_COMERCIAL_SIGNING_PRIVATE_PEM')).export({type:'spki',format:'pem'}).toString();return reply(200,{...(localPc?{sucursal:b.sucursal,equipo:b.equipo,instancia:b.instancia}:{central:b.central}),ticket,expires,publicKey});
 }catch{return reply(403,{error:'cerrado'})}
});
