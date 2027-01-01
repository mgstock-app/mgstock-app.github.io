// Draft service-role-only commercial adapter; no deployment or env secrets in source.
import{createPublicKey}from'node:crypto';
import {createWaiCommercialHttp,createCommercialHttpRateGate,issueCommercialTicketFromHash} from './v2-http-commercial.mjs';
async function rpc(client,name,args){const {data,error}=await client.rpc(name,args);if(error)throw Error('Control cerrado');return data;}
export function createSupabaseCommercialGateway({serviceClient,createUserClient=null,privateKey,ticketKey,now=Date.now,enabled=false,continuityEnabled=false}={}){
 if(enabled!==true)return async()=>new Response('{"error":"pausado"}',{status:403,headers:{'content-type':'application/json','cache-control':'no-store'}});
 if(typeof serviceClient?.rpc!=='function')throw Error('Servidor comercial inválido');
 const renewalArgs=r=>r.authorization?({p_permiso:r.authorization.permiso,p_epoca:r.authorization.epoca,p_prueba:r.proof,p_ticket_hasta:new Date(r.authorization.oldExpires).toISOString(),p_cred_hasta:new Date(r.authorization.expires).toISOString()}):({p_permiso:null,p_epoca:null,p_prueba:null,p_ticket_hasta:null,p_cred_hasta:null});
 const handle=createWaiCommercialHttp({privateKey,ticketKey,now,continuityEnabled,rateGate:createCommercialHttpRateGate({now}),db:{
  centralContinuity:(c,t,v,reqs,r)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_central_continuidad',{p_central:c,p_token:t,p_version:v,p_solicitudes:reqs,...renewalArgs(r)}),
  deviceContinuity:(reqs,r)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_equipo_continuidad',{p_solicitudes:reqs,...renewalArgs(r)}),
  centralControl:(c,t,v,reqs)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_central',{p_central:c,p_token:t,p_version:v,p_solicitudes:reqs}),
  bootstrap:(c,t,s,h)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_bootstrap',{p_central:c,p_token:t,p_sucursal:s.sucursal,p_equipo:s.equipo,p_instancia:s.instancia,p_hash:h}),
  deviceControl:reqs=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_equipo',{p_solicitudes:reqs}),
  operation:(s,t,n,d)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_operacion',{p_sucursal:s.sucursal,p_linea:s.linea,p_equipo:s.equipo,p_instancia:s.instancia,p_generacion:s.generacion,p_token:t,p_operacion:n,p_datos:d}),
  pair:(s,t,a,o,n,e)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_parear',{p_sucursal:s.sucursal,p_linea:s.linea,p_equipo:s.equipo,p_instancia:s.instancia,p_token:t,p_accion:a,p_orden:o,p_numero:n,p_sobre:e}),
  confirm:r=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_confirmar',{p_sucursal:r.sucursal,p_equipo:r.equipo,p_orden:r.orden,p_secuencia:r.secuencia,p_token:r.token,p_estado:r.estado})
 }});
 return async req=>{const u=new URL(req.url),prefix='/functions/v1/gestlok-wai-v2';if(u.pathname.startsWith(prefix+'/'))u.pathname=u.pathname.slice(prefix.length);else if(u.pathname.startsWith('/gestlok-wai-v2/'))u.pathname=u.pathname.slice('/gestlok-wai-v2'.length);if(u.pathname==='/admin/ticket'){
   const response=(status,obj)=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
   try{if(req.method!=='POST'||typeof createUserClient!=='function')return response(403,{error:'cerrado'});const jwt=req.headers.get('authorization')?.replace(/^Bearer /,'');if(!jwt||jwt.length>8192)return response(403,{error:'cerrado'});if(!req.body||Number(req.headers.get('content-length')||'0')>1000)return response(400,{error:'inválido'});const reader=req.body.getReader(),chunks=[];let n=0;try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>1000){await reader.cancel();return response(400,{error:'inválido'});}chunks.push(x.value);}}finally{reader.releaseLock()}const bodyText=Buffer.concat(chunks.map(x=>Buffer.from(x))).toString('utf8');if(bodyText.length>1000)return response(400,{error:'inválido'});const b=JSON.parse(bodyText);if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.central||''))return response(400,{error:'inválido'});const user=createUserClient(jwt),auth=await user.auth.getUser(jwt);if(auth.error||!auth.data?.user?.id)return response(403,{error:'cerrado'});
    const x=await rpc(user,'gestlok_chat_wai_v2_admin_ticket',{p_central:b.central,p_sucursal:b.sucursal??null,p_equipo:b.equipo??null});if(!x)return response(403,{error:'cerrado'});const nowAt=now(),expires=nowAt+86400000;const ticket=issueCommercialTicketFromHash({key:ticketKey,kind:x.kind,scope:x,hash:x.hash,expires,now:nowAt});return response(200,{central:b.central,ticket,expires,publicKey:createPublicKey(privateKey).export({type:'spki',format:'pem'}).toString()});
   }catch{return response(403,{error:'cerrado'})}
  }return handle(new Request(u,req));};
}
