// DRAFT trusted Edge adapter for isolated PC transition/control/operation only.
// All unknown routes (QR, start, retire ACK, central, renewal) fail before DB.
// Never falls back to legacy v1. No deployment or operational issuer.
import {createHash,createPrivateKey,sign} from 'node:crypto';
import {verifyMeteredPcTicket} from './v2-migracion-ticket.mjs';
import {verifyMeteredPcBaseline} from './v2-metered-pc-baseline.mjs';
import {createCommercialHttpRateGate} from './v2-http-commercial.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,HEX=/^[a-f0-9]{64}$/;
const scopeKeys=['sucursal','linea','equipo','instancia','epoca'],receiptKeys=[...scopeKeys,'migracion','nonce'];
const validScope=x=>x&&scopeKeys.every(k=>UUID.test(x[k]||''));
const okScope=(a,b,keys=scopeKeys)=>keys.every(k=>a?.[k]===b?.[k]);
const json=(status,x)=>{const raw=JSON.stringify(x);return new Response(Buffer.byteLength(raw)>65536?'{"error":"respuesta_excesiva"}':raw,{status:Buffer.byteLength(raw)>65536?503:status,headers:{'cache-control':'no-store','content-type':'application/json'}});};
async function bounded(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')||!req.body||Number(req.headers.get('content-length')||0)>16000)throw Error();
 const reader=req.body.getReader(),chunks=[];let n=0;
 try{for(;;){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>16000){await reader.cancel();throw Error();}chunks.push(Buffer.from(v.value));}}finally{reader.releaseLock();}
 const x=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!x||typeof x!=='object'||Array.isArray(x))throw Error();return x;
}
const scopedArgs=(s,t)=>({p_sucursal:s.sucursal,p_linea:s.linea,p_equipo:s.equipo,p_instancia:s.instancia,p_epoca:s.epoca,p_protocol:2,p_token:t});
function controlData(x){
 if(!x||!['solicitar','renovar','liberar'].includes(x.accion)||!(x.accion==='solicitar'?x.generacion==null:UUID.test(x.generacion||'')))return null;
 if(x.accion==='renovar'&&(typeof x.ping_ok!=='boolean'||x.ping_ok&&!/^[1-9][0-9]{7,14}$/.test(x.numero||'')))return null;
 return {accion:x.accion,generacion:x.generacion??null,...(x.accion==='renovar'?{ping_ok:x.ping_ok,...(x.ping_ok?{numero:x.numero}:{})}:{})};
}
function operationData(name,d){
 if(!d||typeof d!=='object'||Array.isArray(d))return false;
 const n=Object.keys(d).length;
 if(name==='recibir')return n===4&&HEX.test(d.evento||'')&&/^[1-9][0-9]{7,14}$/.test(d.contacto||'')&&typeof d.texto==='string'&&Buffer.byteLength(d.texto)<=4096&&Number.isSafeInteger(d.fecha);
 if(name==='tomar')return n===1&&UUID.test(d.peticion||'');
 if(name==='resultado')return n===3&&UUID.test(d.trabajo_id||'')&&UUID.test(d.reserva||'')&&['enviado','incierto','cancelado'].includes(d.estado);
 if(name==='entrega')return n===2&&UUID.test(d.trabajo_id||'')&&UUID.test(d.reserva||'');
 return false;
}
function controlReply(raw,scope){
 const r=raw?.controles?.[scope.sucursal];
 if(!r||!okScope(r,scope,['sucursal','linea','equipo','instancia'])||!['titular','espera','ceder','cerrar','liberado','deshabilitado'].includes(r.estado))return null;
 const x={...Object.fromEntries(scopeKeys.slice(0,4).map(k=>[k,r[k]])),estado:r.estado};
 if(r.estado==='titular'){if(!UUID.test(r.generacion||'')||!Number.isSafeInteger(r.lease_ms)||r.lease_ms<1||r.lease_ms>45000)return null;
  Object.assign(x,{generacion:r.generacion,lease_ms:r.lease_ms,senal:r.senal===true,pendiente:r.pendiente===true});}
 if(Number.isSafeInteger(r.retry_ms)&&r.retry_ms>=5000&&r.retry_ms<=120000)x.retry_ms=r.retry_ms;
 return {[scope.sucursal]:x};
}
function safeResult(name,x){
 if(typeof x?.estado!=='string'||x.estado.length>40)return null;
 if(name==='tomar'&&x.estado==='reservado'){
  // This slice deliberately refuses native polls and media, not silently
  // transform a real order/menu. It is not a full product-release adapter.
  if(x.media!=null||x.interaccion!=null||!UUID.test(x.trabajo_id||'')||!UUID.test(x.reserva||'')||!['enlace_web','pedido','aviso_retira','texto','nuevo_chat'].includes(x.tipo)||!(/^[1-9][0-9]{7,14}$/.test(x.destino||''))||typeof x.texto!=='string'||x.texto.length>2048)return null;
  return {estado:x.estado,trabajo_id:x.trabajo_id,reserva:x.reserva,tipo:x.tipo,destino:x.destino,texto:x.texto,mas:x.mas===true};
 }
 return {estado:x.estado,...(typeof x.mas==='boolean'?{mas:x.mas}:{})};
}
export function createMeteredPcGateway({enabled=false,serviceClient,ticketKey,privateKey,publicKey,now=Date.now,rateGate=createCommercialHttpRateGate({now})}={}){
 if(enabled!==true)return async()=>json(403,{error:'pausado'});
 if(typeof serviceClient?.rpc!=='function'||!HEX.test(ticketKey||''))throw Error('Gateway inválido');
 const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Firma inválida');
 async function rpc(name,args){const r=await serviceClient.rpc(name,args);if(r.error)throw Error();return r.data;}
 return async req=>{
  const path=new URL(req.url).pathname;if(req.method!=='POST'||!['/metered/confirmar-baseline','/metered/control','/metered/operacion'].includes(path))return json(403,{error:'cerrado'});
  const token=req.headers.get('authorization')?.replace(/^Bearer /,'')??'';if(!HEX.test(token))return json(403,{error:'cerrado'});
  try{
   const b=await bounded(req);
   if(path==='/metered/confirmar-baseline'){
    const receipt=b.receipt;if(!receipt||receipt.v!==2||Object.keys(receipt).length!==receiptKeys.length+2||!receiptKeys.every(k=>UUID.test(receipt[k]||''))||!HEX.test(receipt.ledgerHash||''))return json(403,{error:'cerrado'});
    const x=verifyMeteredPcBaseline({envelope:b.envelope,scope:receipt,token,proof:b.proof,publicKey,now:now()});
    if(!x||receipt.ledgerHash!==x.ledgerHash||!rateGate(token,'transicion'))return json(403,{error:'cerrado'});
    const data=await rpc('gestlok_chat_wai_v2_metered_pc_confirmar',{...scopedArgs(x,token),p_migracion:x.migracion,p_nonce:x.nonce,p_prueba:b.proof,p_ledger:x.ledgerHash});
    return data===true?json(200,{estado:'preparado_no_activo'}):json(403,{error:'cerrado'});
   }
   const s=b.scope,t=req.headers.get('x-wai-ticket')||'';
   if(b.protocol!==2||!validScope(s)||!verifyMeteredPcTicket(t,{key:ticketKey,scope:s,token,now:now()}))return json(403,{error:'cerrado'});
   if(path==='/metered/control'){
    const q=controlData(b.control);if(!q||!UUID.test(b.nonce||''))return json(400,{error:'inválido'});
    if(!rateGate(token,'control'))return json(429,{error:'límite'});
    const raw=await rpc('gestlok_chat_wai_v2_metered_pc_control',{...scopedArgs(s,token),p_solicitudes:[{...Object.fromEntries(scopeKeys.slice(0,4).map(k=>[k,s[k]])),token,...q}]});
    const controles=controlReply(raw,s),cal=raw?.calendario,day=Date.parse(cal?.dia+'T00:00:00Z'),issued=cal?.servidor_ms;
    if(!controles||!Number.isFinite(day)||!Number.isSafeInteger(issued)||Math.abs(now()-issued)>10000||issued<day||issued>=day+86400000)return json(403,{error:'cerrado'});
    const signed={v:2,kind:'equipo',...Object.fromEntries(scopeKeys.map(k=>[k,s[k]])),tokenHash:createHash('sha256').update(token).digest('hex'),nonce:b.nonce,day:cal.dia,issued};
    return json(200,{controles,calendario:{...signed,firma:sign(null,Buffer.from('WAI_V2_METERED_CALENDARIO\0'+JSON.stringify(signed)),key).toString('base64url')}});
   }
   if(!UUID.test(b.generacion||'')||!operationData(b.name,b.data))return json(400,{error:'inválido'});
   if(!rateGate(token,'operacion'))return json(429,{error:'límite'});
   const raw=await rpc('gestlok_chat_wai_v2_metered_pc_operacion',{...scopedArgs(s,token),p_generacion:b.generacion,p_operacion:b.name,p_datos:b.data});
   const out=safeResult(b.name,raw);return out?json(200,out):json(403,{error:'cerrado'});
  }catch{return json(403,{error:'cerrado'});}
 };
}
