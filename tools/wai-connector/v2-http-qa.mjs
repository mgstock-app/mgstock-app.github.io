// HTTP contract for isolated QA. No listener, public deployment, credentials, database migration,
// or WhatsApp activation. The supplied database adapter must use server-only credentials.
import {createHash,createPrivateKey,sign} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {lifecycleSigningBytes} from './v2-device-lifecycle.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const TOKEN=/^[a-f0-9]{64}$/;
const validId=x=>typeof x==='string'&&UUID.test(x);
const scoped=['sucursal','linea','equipo','instancia'];
const actions=new Set(['solicitar','renovar','liberar']);
const validControl=x=>x&&scoped.every(k=>validId(x[k]))&&TOKEN.test(x.token||'')&&actions.has(x.accion)&&
 (x.accion==='solicitar'?x.generacion==null:validId(x.generacion))&&
 (x.accion!=='renovar'||typeof x.ping_ok==='boolean')&&(!x.ping_ok||/^[1-9][0-9]{7,14}$/.test(x.numero||''));
const validBatch=(x,max=30)=>Array.isArray(x)&&x.length<=max&&x.every(validControl)&&new Set(x.map(r=>r.sucursal)).size===x.length;
const controlStates=new Set(['titular','espera','ceder','cerrar','liberado','deshabilitado']);
const allowedOps=new Set(['admitir','alerta','recibir','tomar','resultado','entrega']);
const safeDigest=x=>typeof x==='string'&&TOKEN.test(x);
function safeOperation(name,d){
 if(!d||typeof d!=='object'||Array.isArray(d))return false;
 const keys=Object.keys(d);
 if(name==='admitir'||name==='alerta')return keys.length===1&&safeDigest(d.evento);
 if(name==='recibir')return keys.length===4&&safeDigest(d.evento)&&/^[1-9][0-9]{7,14}$/.test(d.contacto||'')&&typeof d.texto==='string'&&Buffer.byteLength(d.texto)<=4096&&Number.isSafeInteger(d.fecha);
 if(name==='tomar')return keys.length===1&&validId(d.peticion);
 if(name==='resultado')return keys.length===3&&validId(d.trabajo_id)&&validId(d.reserva)&&['enviado','incierto','cancelado'].includes(d.estado);
 if(name==='entrega')return keys.length===2&&validId(d.trabajo_id)&&validId(d.reserva);
 return false;
}
function json(status,body){
 const encoded=JSON.stringify(body);
 if(Buffer.byteLength(encoded)>65536)return new Response('{"error":"respuesta_excesiva"}',{status:503,headers:{'content-type':'application/json','cache-control':'no-store'}});
 return new Response(encoded,{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
}
async function readBody(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))throw Error('content');
 const cl=req.headers.get('content-length');if(cl!==null&&(!/^\d+$/.test(cl)||Number(cl)>24000))throw Error('size');
 if(!req.body)throw Error('body');
 const reader=req.body.getReader(),chunks=[];let n=0;
 try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>24000){await reader.cancel();throw Error('size');}chunks.push(Buffer.from(x.value));}}
 finally{reader.releaseLock();}
 const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!body||typeof body!=='object'||Array.isArray(body))throw Error('body');return body;
}
// Bounded in-memory pre-DB QA gate. Real deployment needs equivalent shared edge rate
// limiting; never trust this per-process map as the only production abuse protection.
export function createQaHttpRateGate({now=Date.now,maxKeys=5000}={}){
 const buckets=new Map();
 return (identity,kind)=>{
  const t=now(),key=createHash('sha256').update(kind+'|'+identity).digest('hex');
  const old=buckets.get(key),min=kind==='control'?3000:0,max=kind==='control'?60:kind==='operacion'?60:10;
  if(old&&t-old.start<300000&&(old.count>=max||t-old.last<min))return false;
  if(!old&&buckets.size>=maxKeys){for(const [k,v] of buckets)if(t-v.start>=300000)buckets.delete(k);if(buckets.size>=maxKeys)return false;}
  buckets.set(key,{start:old&&t-old.start<300000?old.start:t,count:old&&t-old.start<300000?old.count+1:1,last:t});return true;
 };
}
export function createWaiQaHttp({db,authenticateAdmin,authorizeAdmin,privateKey,rateGate,preauthorizeMachine=null,now=Date.now}={}){
 if(!db||['centralControl','deviceControl','operation','requestRetirement','confirm'].some(k=>typeof db[k]!=='function')||
 typeof authenticateAdmin!=='function'||typeof authorizeAdmin!=='function'||typeof rateGate!=='function'||(preauthorizeMachine!==null&&typeof preauthorizeMachine!=='function'))throw Error('Puente incompleto');
 const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Firma inválida');
 function sanitizeControls(raw,requests){
  const result={};if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  for(const r of requests){
   const x=raw[r.sucursal],safe={sucursal:r.sucursal,linea:r.linea,equipo:r.equipo,instancia:r.instancia,estado:'deshabilitado'};
   if(x&&scoped.every(k=>x[k]===r[k])&&controlStates.has(x.estado)){
    safe.estado=x.estado;
    if(x.estado==='titular'&&validId(x.generacion)&&Number.isSafeInteger(x.lease_ms)&&x.lease_ms>0&&x.lease_ms<=45000){
     Object.assign(safe,{generacion:x.generacion,lease_ms:x.lease_ms,senal:x.senal===true,pendiente:x.pendiente===true});
    }else if(x.estado==='titular')safe.estado='deshabilitado';
    if(Number.isSafeInteger(x.retry_ms)&&x.retry_ms>=5000&&x.retry_ms<=120000)safe.retry_ms=x.retry_ms;
    const p=x.retiro_metadata;
    if(safe.estado==='deshabilitado'&&p?.version===1&&['sucursal','equipo','instancia'].every(k=>p[k]===r[k])&&
     validId(p.orden)&&Number.isSafeInteger(p.secuencia)&&p.secuencia>0&&['apagar','desinstalar'].includes(p.accion)){
     const emitida=now(),c={version:1,sucursal:r.sucursal,equipo:r.equipo,instancia:r.instancia,
      orden:p.orden,secuencia:p.secuencia,accion:p.accion,emitida,vence:emitida+120000};
     safe.retiro={...c,firma:sign(null,lifecycleSigningBytes(c),key).toString('base64url')};
    }
   }
   result[r.sucursal]=safe;
  }
  return result;
 }
 function sanitizeRegistry(x,central){
  if(!x||x.central!==central||!Number.isSafeInteger(x.version)||x.version<0)return null;
  if(x.sin_cambios===true&&!Object.hasOwn(x,'locales'))return {central,version:x.version,sin_cambios:true};
  if(!Array.isArray(x.locales)||x.locales.length>30)return null;
  const rows=[];
  for(const a of x.locales){
   if(!scoped.every(k=>validId(a?.[k]))||typeof a.autorizada!=='boolean'||typeof a.revocada!=='boolean'||
    !/^[1-9][0-9]{7,14}$/.test(a.number||'')||!/^[1-9][0-9]{7,14}$/.test(a.tester||'')||!Number.isSafeInteger(a.revision))return null;
   rows.push({sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia,number:a.number,tester:a.tester,
    autorizada:a.autorizada,revocada:a.revocada,revision:a.revision});
  }
  return {central,version:x.version,locales:rows};
 }
 const bearer=req=>{const h=req.headers.get('authorization')||'';return h.startsWith('Bearer ')?h.slice(7):'';};
 function sanitizeOp(name,x){
  if(!x||typeof x.estado!=='string')return null;
  if(name==='tomar'&&x.estado==='reservado'){
   if(!validId(x.trabajo_id)||!validId(x.reserva)||!['enlace_web','pedido','aviso_retira','publicidad'].includes(x.tipo)||
    !/^[1-9][0-9]{7,14}$/.test(x.destino||'')||typeof x.texto!=='string'||x.texto.length>2048)return null;
   return {estado:x.estado,trabajo_id:x.trabajo_id,reserva:x.reserva,tipo:x.tipo,destino:x.destino,texto:x.texto};
  }
  return {estado:x.estado.slice(0,40)};
 }
 return async function handle(req){
  if(req.method!=='POST')return json(405,{error:'método'});
  let body;try{body=await readBody(req);}catch{return json(400,{error:'solicitud_inválida'});}
  const path=new URL(req.url).pathname,secret=bearer(req);
  try{
   if(path==='/control/central'){
    if(!validId(body.central)||!TOKEN.test(secret)||!Number.isSafeInteger(body.version)||body.version< -1||!validBatch(body.solicitudes))return json(400,{error:'solicitud_inválida'});
    if(preauthorizeMachine&&await preauthorizeMachine(secret,'central',body)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'control'))return json(429,{error:'límite'});
    const raw=await db.centralControl(body.central,secret,body.version,body.solicitudes);
    if(!raw)return json(403,{error:'cerrado'});
    const registro=sanitizeRegistry(raw.registro,body.central),controles=sanitizeControls(raw.controles,body.solicitudes);
    return registro&&controles?json(200,{registro,controles}):json(503,{error:'control_inválido'});
   }
   if(path==='/control/equipo'){
    // PC uses only its own single-device token, never a central batch.
    if(!validBatch(body.solicitudes,1)||body.solicitudes.length!==1||body.solicitudes[0].token!==secret||!TOKEN.test(secret))return json(400,{error:'solicitud_inválida'});
    if(preauthorizeMachine&&await preauthorizeMachine(secret,'equipo',body.solicitudes[0])!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'control'))return json(429,{error:'límite'});
    const raw=await db.deviceControl(body.solicitudes);const controles=sanitizeControls(raw,body.solicitudes);
    return controles?json(200,{controles}):json(403,{error:'cerrado'});
   }
   if(path==='/operacion'){
    if(!TOKEN.test(secret)||!scoped.every(k=>validId(body.scope?.[k]))||!validId(body.scope.generacion)||
     !allowedOps.has(body.name)||!safeOperation(body.name,body.data))return json(400,{error:'solicitud_inválida'});
    if(preauthorizeMachine&&await preauthorizeMachine(secret,'equipo',body.scope)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'operacion'))return json(429,{error:'límite'});
    const out=sanitizeOp(body.name,await db.operation(body.scope,secret,body.name,body.data));
    return out?json(200,out):json(403,{error:'cerrado'});
   }
   if(path==='/admin/retirar'){
    if(!secret||!['sucursal','equipo','orden'].every(k=>validId(body[k]))||!['apagar','desinstalar'].includes(body.accion)||body.confirmar!==true)return json(400,{error:'solicitud_inválida'});
    if(!rateGate(secret,'admin'))return json(429,{error:'límite'});
    const actor=await authenticateAdmin(secret);
    if(!validId(actor)||await authorizeAdmin(actor,{sucursal:body.sucursal,equipo:body.equipo,accion:body.accion})!==true)return json(403,{error:'denegado'});
    const x=await db.requestRetirement({sucursal:body.sucursal,equipo:body.equipo,orden:body.orden,accion:body.accion,confirmar:true,actor});
    if(!x||!validId(x.orden)||!Number.isSafeInteger(x.secuencia)||!['solicitado','apagado_confirmado','retirado_confirmado'].includes(x.estado)||!['apagar','desinstalar'].includes(x.accion))return json(403,{error:'denegado'});
    return json(200,{sucursal:body.sucursal,equipo:body.equipo,orden:x.orden,secuencia:x.secuencia,estado:x.estado,accion:x.accion});
   }
   if(path==='/admin/manual'){
    if(typeof db.manual!=='function'||!secret||!validId(body.sucursal)||!safeDigest(body.evento)||
     !/^[1-9][0-9]{7,14}$/.test(body.contacto||'')||!['aviso_retira','publicidad'].includes(body.tipo)||body.confirmar!==true)return json(400,{error:'solicitud_inválida'});
    if(!rateGate(secret,'admin'))return json(429,{error:'límite'});
    const actor=await authenticateAdmin(secret);
    if(!validId(actor)||await authorizeAdmin(actor,{sucursal:body.sucursal,accion:body.tipo})!==true)return json(403,{error:'denegado'});
    const x=await db.manual({sucursal:body.sucursal,actor,evento:body.evento,contacto:body.contacto,tipo:body.tipo});
    return x&&['encolado','duplicado'].includes(x.estado)?json(200,{estado:x.estado}):json(403,{error:'denegado'});
   }
   if(path==='/parear'){
    if(typeof db.pair!=='function'||!TOKEN.test(secret)||!scoped.every(k=>validId(body.scope?.[k]))||
     !['solicitar','confirmar','cancelar'].includes(body.accion)||
     (body.accion==='solicitar'?body.orden!=null:!validId(body.orden))||
     (body.accion==='confirmar'?!/^[1-9][0-9]{7,14}$/.test(body.numero||''):body.numero!=null))return json(400,{error:'solicitud_inválida'});
    if(preauthorizeMachine&&await preauthorizeMachine(secret,'equipo',body.scope)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'parear'))return json(429,{error:'límite'});
    const x=await db.pair(body.scope,secret,body.accion,body.orden??null,body.numero??null);
    if(x?.estado==='autorizado'&&validId(x.orden)&&Number.isSafeInteger(x.vence_ms)&&/^[1-9][0-9]{7,14}$/.test(x.numero||''))return json(200,{estado:x.estado,orden:x.orden,vence_ms:x.vence_ms,numero:x.numero});
    if(['confirmado','cancelado'].includes(x?.estado))return json(200,{estado:x.estado});
    return json(403,{error:'cerrado'});
   }
   if(path==='/retiro/confirmar'){
    if(!TOKEN.test(secret)||!['sucursal','equipo','orden'].every(k=>validId(body[k]))||!Number.isSafeInteger(body.secuencia)||body.secuencia<1||
     !['apagado_confirmado','retirado_confirmado'].includes(body.estado))return json(400,{error:'solicitud_inválida'});
    if(preauthorizeMachine&&await preauthorizeMachine(secret,'equipo',body)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'confirmar'))return json(429,{error:'límite'});
    const ok=await db.confirm({sucursal:body.sucursal,equipo:body.equipo,orden:body.orden,secuencia:body.secuencia,estado:body.estado,token:secret});
    return ok===true?json(200,{confirmado:true}):json(403,{error:'denegado'});
   }
   return json(404,{error:'ruta'});
  }catch{return json(503,{error:'cerrado'});} // never leak database/keys or retry autonomously
 };
}
