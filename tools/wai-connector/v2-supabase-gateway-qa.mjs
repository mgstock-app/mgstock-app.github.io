// Deployment adapter for a future isolated QA Edge function. No credentials in source,
// no production deployment, and no external requests unless an explicit caller invokes handle.
import {createHash,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {createWaiQaHttp,createQaHttpRateGate} from './v2-http-qa.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const validId=x=>typeof x==='string'&&UUID.test(x);
export function createQaMachineGate(entries){
 if(!Array.isArray(entries)||entries.length<1||entries.length>2||entries.some(x=>!DIGEST.test(x?.hash||'')||!['central','equipo'].includes(x.kind)||
 (x.kind==='central'?!validId(x.central):!validId(x.sucursal)||!validId(x.equipo))))throw Error('Autorización local QA incompleta');
 const copy=entries.map(e=>({...e,hash:Buffer.from(e.hash,'hex')}));
 return (secret,kind,scope)=>{
  if(!DIGEST.test(secret||''))return false;
  const h=createHash('sha256').update(secret,'utf8').digest();
  return copy.some(x=>x.kind===kind&&timingSafeEqual(x.hash,h)&&
   (kind==='central'?x.central===scope.central:x.sucursal===scope.sucursal&&x.equipo===scope.equipo));
 };
}
async function rpc(client,name,args){
 const {data,error}=await client.rpc(name,args);
 if(error)throw Error('Control cerrado');return data;
}
export function createSupabaseQaGateway({serviceClient,createUserClient,privateKey,machineEntries,now=Date.now}={}){
 if(typeof serviceClient?.rpc!=='function'||typeof createUserClient!=='function')throw Error('Adaptador QA inválido');
 const gate=createQaMachineGate(machineEntries),rateGate=createQaHttpRateGate({now});
 return async function gateway(req){
  const incoming=new URL(req.url),prefix='/functions/v1/gestlok-wai-v2-qa';
  if(incoming.pathname.startsWith(prefix+'/'))incoming.pathname=incoming.pathname.slice(prefix.length);
  else if(incoming.pathname.startsWith('/gestlok-wai-v2-qa/'))incoming.pathname=incoming.pathname.slice('/gestlok-wai-v2-qa'.length);
  const normalized=new Request(incoming,req);
  let user=null,actor=null;
  // Per-request client with caller JWT; never store JWT on shared service client.
  const handle=createWaiQaHttp({privateKey,now,rateGate,preauthorizeMachine:gate,
   authenticateAdmin:async jwt=>{
    user=createUserClient(jwt);const result=await user.auth.getUser(jwt);actor=result.error?null:result.data?.user?.id;
    return validId(actor)?actor:null;
   },authorizeAdmin:async (u,s)=>actor===u&&user&&await rpc(user,'gestlok_chat_wai_v2_qa_admin_permiso',{p_sucursal:s.sucursal,p_equipo:s.equipo??null,p_accion:s.accion})===true,
   db:{
    centralControl:(c,t,v,reqs)=>rpc(serviceClient,'gestlok_chat_wai_v2_qa_gateway_central',{p_central:c,p_token:t,p_version:v,p_solicitudes:reqs}),
    deviceControl:reqs=>rpc(serviceClient,'gestlok_chat_wai_v2_qa_gateway_equipo',{p_solicitudes:reqs}),
    operation:(s,t,n,d)=>rpc(serviceClient,'gestlok_chat_wai_v2_qa_gateway_operacion',{p_sucursal:s.sucursal,p_linea:s.linea,p_equipo:s.equipo,p_instancia:s.instancia,p_generacion:s.generacion,p_token:t,p_operacion:n,p_datos:d}),
    pair:(s,t,a,o,n)=>rpc(serviceClient,'gestlok_chat_wai_v2_qa_gateway_parear',{p_sucursal:s.sucursal,p_linea:s.linea,p_equipo:s.equipo,p_instancia:s.instancia,p_token:t,p_accion:a,p_orden:o,p_numero:n}),
    confirm:r=>rpc(serviceClient,'gestlok_chat_wai_v2_qa_gateway_confirmar',{p_sucursal:r.sucursal,p_equipo:r.equipo,p_orden:r.orden,p_secuencia:r.secuencia,p_token:r.token,p_estado:r.estado}),
    requestRetirement:r=>actor===r.actor&&user?rpc(user,'gestlok_chat_wai_v2_qa_admin_retirar',{p_sucursal:r.sucursal,p_equipo:r.equipo,p_orden:r.orden,p_accion:r.accion,p_confirma:true}):null,
    manual:r=>actor===r.actor&&user?rpc(user,'gestlok_chat_wai_v2_qa_admin_manual',{p_sucursal:r.sucursal,p_evento:r.evento,p_contacto:r.contacto,p_tipo:r.tipo,p_confirma:true}):null
   }});
  return handle(normalized);
 };
}
