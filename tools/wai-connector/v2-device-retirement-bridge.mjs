// Private server-side adapter contract only. No HTTP server, production keys, or Supabase client.
// A future handler must authenticate the caller and provide a scoped admin authorization callback.
import {sign, createPrivateKey} from 'node:crypto';
import {lifecycleSigningBytes} from './v2-device-lifecycle.mjs';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TOKEN=/^[a-f0-9]{64}$/;
const validId=x=>typeof x==='string'&&UUID.test(x);
const scopeKeys=['sucursal','linea','equipo','instancia'];
const validRequest=r=>r&&scopeKeys.every(k=>validId(r[k]))&&TOKEN.test(r.token||'')&&
 ['solicitar','renovar','liberar'].includes(r.accion)&&(r.generacion==null||validId(r.generacion));
export function createRetirementBridge({control,readPending,requestRetirement,confirm,authorizeAdmin,privateKey,now=Date.now}={}){
 if([control,readPending,requestRetirement,confirm,authorizeAdmin].some(f=>typeof f!=='function'))throw Error('Puente incompleto');
 const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Firma no compatible');
 function envelope(data,request){
  if(!data||data.version!==1||!['sucursal','equipo','instancia'].every(k=>data[k]===request[k])||
   !validId(data.orden)||!Number.isSafeInteger(data.secuencia)||data.secuencia<1||!['apagar','desinstalar'].includes(data.accion))return null;
  // Construct only the known fields. Never echo any credentials or arbitrary SQL payload.
  const emitida=now();
  const command={version:1,sucursal:data.sucursal,equipo:data.equipo,instancia:data.instancia,
   orden:data.orden,secuencia:data.secuencia,accion:data.accion,emitida,vence:emitida+120000};
  return {...command,firma:sign(null,lifecycleSigningBytes(command),key).toString('base64url')};
 }
 async function batch(requests){
  if(!Array.isArray(requests)||requests.length===0||requests.length>30||!requests.every(validRequest)||
   new Set(requests.map(x=>x.sucursal)).size!==requests.length)return null;
  const raw=await control(requests);
  // A globally OFF commercial control may return null. Still allow a scoped retirement
  // receipt, never a business permission. Unknown/malformed responses fail closed.
  const response=raw===null?new Map():raw;
  if(!(response instanceof Map))return null;
  const result=new Map();
  for(const r of requests){
   const answer=response.get(r.sucursal);
   if(answer&&answer.estado!=='deshabilitado'&&scopeKeys.every(k=>answer[k]===r[k])){
    result.set(r.sucursal,answer);
    continue;
   }
   // Only missing/denied controls may look for a retirement order. The normal active
   // path costs exactly the existing one batch; no additional periodic client RPC.
   const pending=await readPending(r);
   const command=envelope(pending,r);
   const safe={sucursal:r.sucursal,linea:r.linea,equipo:r.equipo,instancia:r.instancia,estado:'deshabilitado'};
   if(command)safe.retiro=command;
   result.set(r.sucursal,safe);
  }
  return result;
 }
 async function admin(actor,request){
  if(!validId(actor)||!request||!['sucursal','equipo','orden'].every(k=>validId(request[k]))||
   !['apagar','desinstalar'].includes(request.accion)||request.confirmar!==true)return null;
  if(await authorizeAdmin(actor,{sucursal:request.sucursal,equipo:request.equipo,accion:request.accion})!==true)return null;
  const result=await requestRetirement({sucursal:request.sucursal,equipo:request.equipo,orden:request.orden,accion:request.accion,confirmar:true,actor});
  if(!result||!validId(result.orden)||!Number.isSafeInteger(result.secuencia)||!['solicitado','apagado_confirmado','retirado_confirmado'].includes(result.estado)||!['apagar','desinstalar'].includes(result.accion))return null;
  return {sucursal:request.sucursal,equipo:request.equipo,orden:result.orden,secuencia:result.secuencia,estado:result.estado,accion:result.accion};
 }
 async function acknowledge(request){
  if(!request||!['sucursal','equipo','orden'].every(k=>validId(request[k]))||
   !TOKEN.test(request.token||'')||!Number.isSafeInteger(request.secuencia)||request.secuencia<1||
   !['apagado_confirmado','retirado_confirmado'].includes(request.estado))return false;
  return confirm({sucursal:request.sucursal,equipo:request.equipo,orden:request.orden,secuencia:request.secuencia,estado:request.estado,token:request.token});
 }
 return {batch,admin,acknowledge};
}
