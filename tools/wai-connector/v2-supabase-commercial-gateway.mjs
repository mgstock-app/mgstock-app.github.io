// Draft service-role-only commercial adapter; no deployment or env secrets in source.
import {createWaiCommercialHttp,createCommercialHttpRateGate} from './v2-http-commercial.mjs';
async function rpc(client,name,args){const {data,error}=await client.rpc(name,args);if(error)throw Error('Control cerrado');return data;}
export function createSupabaseCommercialGateway({serviceClient,privateKey,ticketKey,now=Date.now,enabled=false}={}){
 if(enabled!==true)return async()=>new Response('{"error":"pausado"}',{status:403,headers:{'content-type':'application/json','cache-control':'no-store'}});
 if(typeof serviceClient?.rpc!=='function')throw Error('Servidor comercial inválido');
 const handle=createWaiCommercialHttp({privateKey,ticketKey,now,rateGate:createCommercialHttpRateGate({now}),db:{
  centralControl:(c,t,v,reqs)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_central',{p_central:c,p_token:t,p_version:v,p_solicitudes:reqs}),
  deviceControl:reqs=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_equipo',{p_solicitudes:reqs}),
  operation:(s,t,n,d)=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_operacion',{p_sucursal:s.sucursal,p_linea:s.linea,p_equipo:s.equipo,p_instancia:s.instancia,p_generacion:s.generacion,p_token:t,p_operacion:n,p_datos:d}),
  confirm:r=>rpc(serviceClient,'gestlok_chat_wai_v2_gateway_confirmar',{p_sucursal:r.sucursal,p_equipo:r.equipo,p_orden:r.orden,p_secuencia:r.secuencia,p_token:r.token,p_estado:r.estado})
 }});
 return req=>{const u=new URL(req.url),prefix='/functions/v1/gestlok-wai-v2';if(u.pathname.startsWith(prefix+'/'))u.pathname=u.pathname.slice(prefix.length);else if(u.pathname.startsWith('/gestlok-wai-v2/'))u.pathname=u.pathname.slice('/gestlok-wai-v2'.length);return handle(new Request(u,req));};
}
