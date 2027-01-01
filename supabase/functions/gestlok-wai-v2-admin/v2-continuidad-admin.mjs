// Optional admin route, default OFF. Called with an authenticated user-scoped
// Supabase client only; SQL checks creator/admin and all exact local scopes.
import {createPrivateKey,sign} from 'node:crypto';
import {issueContinuityCredential} from './v2-continuidad-credential.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;const HEX=/^[a-f0-9]{64}$/;const validId=x=>typeof x==='string'&&UUID.test(x);
const fail=(status=403)=>({status,body:{error:'denegado'}});
export async function continuityAdmin({enabled=false,client,body,ticketKey,privateKey,now=Date.now}={}){
 if(enabled!==true||typeof client?.rpc!=='function')return fail();
 try{
  if(!body||typeof body!=='object'||Array.isArray(body))return fail(400);
  if(body.accion==='listar'&&Object.keys(body).length===1){
   const {data,error}=await client.rpc('gestlok_chat_wai_v2_admin_continuidad_listar',{});if(error||!Array.isArray(data)||data.length>60)return fail();
   const permisos=data.map(x=>({permiso:x.permiso,clase:x.clase,identidad:x.identidad,sucursal:x.sucursal,hasta:x.hasta,locales:x.locales}));
   if(permisos.some(x=>!validId(x.permiso)||!validId(x.identidad)||!['central','equipo'].includes(x.clase)||!Array.isArray(x.locales)||x.locales.length>30||x.locales.some(v=>!validId(v))||typeof x.hasta!=='string'))return fail();
   return {status:200,body:{permisos}};
  }
  if(body.accion==='revocar'&&Object.keys(body).length===3&&validId(body.permiso)&&body.confirma===true){
   const {data,error}=await client.rpc('gestlok_chat_wai_v2_admin_continuidad_revocar',{p_permiso:body.permiso,p_confirma:true});
   return error||data!==true?fail():{status:200,body:{revocado:true}};
  }
  if(body.accion==='baseline'){
   const central=validId(body.central),pc=validId(body.sucursal)&&validId(body.equipo);
   if(body.confirma!==true||central===pc||central&&(body.sucursal!=null||body.equipo!=null)||pc&&body.central!=null||!HEX.test(body.prueba_hash||''))return fail(400);
   const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);if(key.asymmetricKeyType!=='ed25519')return fail();
   const {data,error}=await client.rpc('gestlok_chat_wai_v2_admin_continuidad_baseline',{p_central:body.central??null,p_sucursal:body.sucursal??null,p_equipo:body.equipo??null,p_prueba_hash:body.prueba_hash,p_confirma:true});
   const t=now(),day=typeof data?.day==='string'?Date.parse(data.day+'T00:00:00Z'):NaN;
   if(error||!data||data.kind!==(central?'central':'equipo')||central&&data.central!==body.central||pc&&(data.sucursal!==body.sucursal||data.equipo!==body.equipo)||data.proofHash!==body.prueba_hash||!HEX.test(data.hash||'')||!Number.isSafeInteger(data.issued)||Math.abs(t-data.issued)>10000||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==data.day||day>data.issued||data.issued-day>=86400000)return fail();
   const envelope={v:1,kind:data.kind,...(central?{central:body.central}:{sucursal:body.sucursal,equipo:body.equipo}),tokenHash:data.hash,proofHash:data.proofHash,day:data.day,issued:data.issued};
   return {status:200,body:{...envelope,firma:sign(null,Buffer.from('WAI_V2_CONTINUIDAD_BASELINE\0'+JSON.stringify(envelope)),key).toString('base64url')}};
  }
  const central=validId(body.central),pc=validId(body.sucursal)&&validId(body.equipo),locales=body.locales;
  if(body.accion!=='emitir'||!validId(body.solicitud)||body.confirma!==true||(central===pc)||central&&(body.sucursal!=null||body.equipo!=null)||pc&&body.central!=null
   ||!Array.isArray(locales)||locales.length<1||locales.length>30||locales.some(x=>!validId(x))||new Set(locales).size!==locales.length||pc&&(locales.length!==1||locales[0]!==body.sucursal)
   ||!HEX.test(body.prueba_hash||'')||!Number.isSafeInteger(body.dias)||body.dias<1||body.dias>30||!HEX.test(ticketKey||''))return fail(400);
  const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);if(key.asymmetricKeyType!=='ed25519')return fail();
  const {data,error}=await client.rpc('gestlok_chat_wai_v2_admin_continuidad_emitir',{p_central:body.central??null,p_sucursal:body.sucursal??null,p_equipo:body.equipo??null,p_locales:locales,p_prueba_hash:body.prueba_hash,p_dias:body.dias,p_confirma:true,p_solicitud:body.solicitud});
  if(error||!data||data.kind!==(central?'central':'equipo')||central&&data.central!==body.central||pc&&(data.sucursal!==body.sucursal||data.equipo!==body.equipo)||data.proofHash!==body.prueba_hash||!HEX.test(data.hash||'')||!validId(data.permiso)||!validId(data.epoca))return fail();
  const t=now(),credential=issueContinuityCredential({key:ticketKey,kind:data.kind,scope:data,permiso:data.permiso,epoca:data.epoca,tokenHash:data.hash,proofHash:data.proofHash,expires:data.expires,now:t});
  const envelope={v:1,kind:data.kind,...(central?{central:body.central}:{sucursal:body.sucursal,equipo:body.equipo}),permiso:data.permiso,epoca:data.epoca,tokenHash:data.hash,proofHash:data.proofHash,credential,expires:data.expires,issued:t};
  return {status:200,body:{...envelope,firma:sign(null,Buffer.from('WAI_V2_CONTINUIDAD_PERMISO\0'+JSON.stringify(envelope)),key).toString('base64url')}};
 }catch{return fail()}
}
