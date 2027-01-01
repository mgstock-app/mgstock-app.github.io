// Commercial HTTP contract; production remains OFF until explicitly configured.
// No listener/deployment in this module. Only server-owned keys, bounded request and response.
import {createHash,createPrivateKey,sign,createHmac,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
import{validCommercialJobMedia}from'./v2-commercial-media.mjs';
import {deriveDeviceToken,deviceDigest} from './v2-derived-device-token.mjs';
import {lifecycleSigningBytes} from './v2-device-lifecycle.mjs';
import {authorizeRenewal,signRenewedMachineTicket} from './v2-continuidad-credential.mjs';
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
const allowedOps=new Set(['recibir','tomar','resultado','entrega']);
const safeDigest=x=>typeof x==='string'&&TOKEN.test(x);
function safeOperation(name,d){
 if(!d||typeof d!=='object'||Array.isArray(d))return false;
 const keys=Object.keys(d);
 
 if(name==='recibir')return keys.length===4&&safeDigest(d.evento)&&/^[1-9][0-9]{7,14}$/.test(d.contacto||'')&&typeof d.texto==='string'&&Buffer.byteLength(d.texto)<=4096&&Number.isSafeInteger(d.fecha);
 if(name==='tomar')return keys.length===1&&validId(d.peticion);
 if(name==='resultado')return (keys.length===3&&!Object.hasOwn(d,'media_enviada')||keys.length===4&&d.media_enviada===true&&d.estado==='enviado')&&validId(d.trabajo_id)&&validId(d.reserva)&&['enviado','incierto','cancelado'].includes(d.estado);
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
export function createCommercialHttpRateGate({now=Date.now,maxKeys=5000}={}){
 const buckets=new Map();
 return (identity,kind)=>{
  const t=now(),key=createHash('sha256').update(kind+'|'+identity).digest('hex');
  const old=buckets.get(key),min=kind==='control'?3000:0,max=kind==='control'?6:kind==='operacion'?30:kind==='arrancar'?2:4;
  if(old&&t-old.start<60000&&(old.count>=max||t-old.last<min))return false;
  if(!old&&buckets.size>=maxKeys){for(const [k,v] of buckets)if(t-v.start>=60000)buckets.delete(k);if(buckets.size>=maxKeys)return false;}
  buckets.set(key,{start:old&&t-old.start<60000?old.start:t,count:old&&t-old.start<60000?old.count+1:1,last:t});return true;
 };
}
// Ticket is issued only by an authorized enrollment route, never by this public handler.
// Machine token alone cannot reach the database; HMAC binds its digest and exact identity.
export function issueCommercialTicketFromHash({key,kind,scope,hash,expires,now=Date.now()}={}){
 if(!TOKEN.test(key||'')||!TOKEN.test(hash||'')||!['central','equipo'].includes(kind)||!Number.isSafeInteger(expires)||expires<=now||expires-now>86400000||
 (kind==='central'?!validId(scope?.central):!validId(scope?.sucursal)||!validId(scope?.equipo)))throw Error('Ticket inválido');
 const p={v:1,kind,...(kind==='central'?{central:scope.central}:{sucursal:scope.sucursal,equipo:scope.equipo}),h:hash,expires};
 const enc=Buffer.from(JSON.stringify(p)).toString('base64url');return enc+'.'+createHmac('sha256',Buffer.from(key,'hex')).update(enc).digest('base64url');
}
export function issueCommercialTicket({key,kind,scope,raw,expires,now=Date.now()}={}){
 if(!TOKEN.test(raw||''))throw Error('Ticket inválido');return issueCommercialTicketFromHash({key,kind,scope,hash:createHash('sha256').update(raw).digest('hex'),expires,now});
}
export function verifyCommercialTicket(ticket,{key,raw,kind,scope,now=Date.now()}={}){
 if(typeof ticket!=='string'||ticket.length>800||!TOKEN.test(key||'')||!TOKEN.test(raw||''))return false;
 try{const [enc,sig,other]=ticket.split('.');if(other!==undefined||!enc||!sig)return false;const actual=Buffer.from(sig,'base64url'),expected=createHmac('sha256',Buffer.from(key,'hex')).update(enc).digest();if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return false;
 const p=JSON.parse(Buffer.from(enc,'base64url').toString());return p.v===1&&p.kind===kind&&Number.isSafeInteger(p.expires)&&p.expires>now&&p.expires-now<=86400000&&p.h===createHash('sha256').update(raw).digest('hex')&&(kind==='central'?p.central===scope.central:p.sucursal===scope.sucursal&&p.equipo===scope.equipo);
 }catch{return false;}
}
export function createWaiCommercialHttp({db,privateKey,rateGate,ticketKey,now=Date.now,continuityEnabled=false}={}){
 if(!db||['centralControl','deviceControl','operation','confirm'].some(k=>typeof db[k]!=='function')||
 typeof rateGate!=='function'||!TOKEN.test(ticketKey||''))throw Error('Puente incompleto');
 const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Firma inválida');
 const continuity=continuityEnabled===true&&typeof db.centralContinuity==='function'&&typeof db.deviceContinuity==='function';
 function renewable(body,secret,kind,scope,ticket){
  const x=body.continuidad;if(!continuity||x==null)return null;
  if(!x||typeof x!=='object'||Object.keys(x).length!==3||typeof x.credencial!=='string'||!TOKEN.test(x.prueba||'')||!validId(x.nonce))throw Error('Continuidad inválida');
  const a=authorizeRenewal({credential:x.credencial,ticket,key:ticketKey,kind,scope,token:secret,proof:x.prueba,now:now(),verifyCommercialTicket});
  if(!a)throw Error('Continuidad inválida');return {authorization:a,proof:x.prueba,nonce:x.nonce};
 }
 function calendarOnly(body){
  if(!continuity||body.calendario==null)return null;const x=body.calendario;
  if(body.continuidad!=null||!x||typeof x!=="object"||Object.keys(x).length!==1||!validId(x.nonce))throw Error("Calendario inválido");return {nonce:x.nonce};
 }
 function renewalResponse(raw,r,kind,scope,secret){
  if(!r?.authorization||raw?.renovacion==null)return {};
  const t=now(),result=signRenewedMachineTicket({key:ticketKey,kind,scope,token:secret,authorization:r.authorization,renewalResult:raw.renovacion,now:t,issueCommercialTicketFromHash});
  const x={v:1,kind,...(kind==='central'?{central:scope.central}:{sucursal:scope.sucursal,equipo:scope.equipo}),tokenHash:createHash('sha256').update(secret).digest('hex'),nonce:r.nonce,oldExpires:r.authorization.oldExpires,expires:result.expires,issued:t,ticket:result.ticket};
  const data=Buffer.from('WAI_V2_CONTINUIDAD_RESPUESTA\0'+JSON.stringify(x));return {continuidad:{...x,firma:sign(null,data,key).toString('base64url')}};
 }
 function calendarResponse(raw,r,kind,scope,secret){
  if(!r||raw?.calendario==null)return {};
  const d=raw.calendario,t=d.servidor_ms,day=typeof d.dia==='string'?Date.parse(d.dia+'T00:00:00Z'):NaN;
  if(!Number.isSafeInteger(t)||Math.abs(now()-t)>10000||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==d.dia||day>t||t-day>=86400000+10000)throw Error('Calendario no confirmado');
  const x={v:1,kind,...(kind==='central'?{central:scope.central}:{sucursal:scope.sucursal,equipo:scope.equipo}),tokenHash:createHash('sha256').update(secret).digest('hex'),nonce:r.nonce,day:d.dia,issued:t};
  return {calendario:{...x,firma:sign(null,Buffer.from('WAI_V2_CONTINUIDAD_CALENDARIO\0'+JSON.stringify(x)),key).toString('base64url')}};
 }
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
 async function sanitizeRegistry(x,central,secret){
  if(!x||x.central!==central||!Number.isSafeInteger(x.version)||x.version<0)return null;
  if(x.sin_cambios===true&&!Object.hasOwn(x,'locales'))return {central,version:x.version,sin_cambios:true};
  if(!Array.isArray(x.locales)||x.locales.length>30)return null;
  const rows=[];
  for(const a of x.locales){
   if(!scoped.every(k=>validId(a?.[k]))||typeof a.autorizada!=='boolean'||typeof a.revocada!=='boolean'||
    !/^[1-9][0-9]{7,14}$/.test(a.number||'')||!Number.isSafeInteger(a.revision))return null;
   let deviceTicket=null;
   if(!a.revocada&&TOKEN.test(a.token_hash||'')){const derived=deriveDeviceToken(secret,a),hash=deviceDigest(derived);
    if(a.bootstrap_pendiente===true&&!continuity&&typeof db.bootstrap==='function'){const ok=await db.bootstrap(central,secret,a,hash);if(ok===true)deviceTicket=issueCommercialTicketFromHash({key:ticketKey,kind:'equipo',scope:a,hash,expires:now()+86400000,now:now()});}
    else if(a.token_hash===hash)deviceTicket=issueCommercialTicketFromHash({key:ticketKey,kind:'equipo',scope:a,hash,expires:now()+86400000,now:now()});
   }
   rows.push({sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia,number:a.number,
    autorizada:a.autorizada,revocada:a.revocada,revision:a.revision,...(deviceTicket?{deviceTicket}:{}),...(a.pareo&&validId(a.pareo.orden)&&Number.isSafeInteger(a.pareo.vence_ms)&&a.pareo.vence_ms>now()?{pareo:{orden:a.pareo.orden,vence_ms:a.pareo.vence_ms}}:{})});
  }
  return {central,version:x.version,locales:rows};
 }
 const bearer=req=>{const h=req.headers.get('authorization')||'';return h.startsWith('Bearer ')?h.slice(7):'';};
 function sanitizeOp(name,x,scope){
  if(!x||typeof x.estado!=='string')return null;
  if(name==='tomar'&&x.estado==='reservado'){
   if(!validId(x.trabajo_id)||!validId(x.reserva)||!['enlace_web','pedido','aviso_retira','publicidad','texto','nuevo_chat'].includes(x.tipo)||
    !/^[1-9][0-9]{7,14}$/.test(x.destino||'')||typeof x.texto!=='string'||x.texto.length>2048)return null;
   let media=null,interaccion=null;
   if(x.media!=null){
    if(!validCommercialJobMedia(x,scope.sucursal)){
     if(x.tipo!=='texto')return null; // malformed category: send original text only
    }else{
     // Project exact descriptor fields; never expose file content, storage metadata or unknown keys.
     const m=x.media;media={url:m.url,bytes:m.bytes,caption:m.caption,...(m.kind==='carta'?{kind:'carta',sucursal:scope.sucursal}:{})};
    }
   }
   if(x.tipo==='texto'&&x.media==null&&x.interaccion&&typeof x.interaccion==='object'&&!Array.isArray(x.interaccion)){
    const i=x.interaccion;
    if(i.consulta==='inicio'||i.consulta==='promos')interaccion={consulta:i.consulta};
    else if(i.consulta==='foto_nav'&&typeof i.categoria==='string'&&/^[a-z0-9]+(?: [a-z0-9]+)*$/.test(i.categoria)&&i.categoria.length<=90&&['otras','promos','pedido'].every(k=>typeof i[k]==='boolean'))interaccion={consulta:'foto_nav',categoria:i.categoria,otras:i.otras,promos:i.promos,pedido:i.pedido};
    else if(i.consulta==='carta'&&Array.isArray(i.categorias)&&i.categorias.length>=1&&i.categorias.length<=8&&i.categorias.every(c=>typeof c==='string'&&c.trim().length>0&&c.length<=60&&!/[\u0000-\u001f\u007f]/.test(c))){
     const normalized=i.categorias.map(c=>c.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim());
     if(normalized.every(Boolean)&&new Set(normalized).size===normalized.length)interaccion={consulta:'carta',categorias:i.categorias.map(c=>c.trim())};
    }
   }
   return {estado:x.estado,trabajo_id:x.trabajo_id,reserva:x.reserva,tipo:x.tipo,destino:x.destino,texto:x.texto,mas:x.mas===true,...(media?{media}:{}),...(interaccion?{interaccion}:{})};
  }
  return {estado:x.estado.slice(0,40),...(name==='tomar'||name==='resultado'&&x.estado==='registrado'&&x.mas===true?{mas:x.mas===true}:{})};
 }
 return async function handle(req){
  if(req.method!=='POST')return json(405,{error:'método'});
  let body;try{body=await readBody(req);}catch{return json(400,{error:'solicitud_inválida'});}
  const path=new URL(req.url).pathname,secret=bearer(req),ticket=req.headers.get('x-wai-ticket')||'';
  const preauthorizeMachine=(raw,kind,scope)=>verifyCommercialTicket(ticket,{key:ticketKey,raw,kind,scope,now:now()});
  try{
   if(path==='/control/central'){
    if(!validId(body.central)||!TOKEN.test(secret)||!Number.isSafeInteger(body.version)||body.version< -1||!validBatch(body.solicitudes))return json(400,{error:'solicitud_inválida'});
    if(await preauthorizeMachine(secret,'central',body)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'control'))return json(429,{error:'límite'});
    const renewal=renewable(body,secret,'central',body,ticket)??calendarOnly(body);
    const raw=renewal?await db.centralContinuity(body.central,secret,body.version,body.solicitudes,renewal):await db.centralControl(body.central,secret,body.version,body.solicitudes);
    if(!raw)return json(403,{error:'cerrado'});
    const registro=await sanitizeRegistry(raw.registro,body.central,secret),controles=sanitizeControls(raw.controles,body.solicitudes);
    return registro&&controles?json(200,{registro,controles,...renewalResponse(raw,renewal,'central',body,secret),...calendarResponse(raw,renewal,'central',body,secret)}):json(503,{error:'control_inválido'});
   }
   if(path==='/control/equipo'){
    // PC uses only its own single-device token, never a central batch.
    if(!validBatch(body.solicitudes,1)||body.solicitudes.length!==1||body.solicitudes[0].token!==secret||!TOKEN.test(secret))return json(400,{error:'solicitud_inválida'});
    if(await preauthorizeMachine(secret,'equipo',body.solicitudes[0])!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'control'))return json(429,{error:'límite'});
    const renewal=renewable(body,secret,'equipo',body.solicitudes[0],ticket)??calendarOnly(body);
    const raw=renewal?await db.deviceContinuity(body.solicitudes,renewal):await db.deviceControl(body.solicitudes);const controles=sanitizeControls(renewal?raw?.controles:raw,body.solicitudes);
    return controles?json(200,{controles,...renewalResponse(raw,renewal,'equipo',body.solicitudes[0],secret),...calendarResponse(raw,renewal,'equipo',body.solicitudes[0],secret)}):json(403,{error:'cerrado'});
   }
   if(path==='/operacion'){
    if(!TOKEN.test(secret)||!scoped.every(k=>validId(body.scope?.[k]))||!validId(body.scope.generacion)||
     !allowedOps.has(body.name)||!safeOperation(body.name,body.data))return json(400,{error:'solicitud_inválida'});
    if(await preauthorizeMachine(secret,'equipo',body.scope)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'operacion'))return json(429,{error:'límite'});
    const out=sanitizeOp(body.name,await db.operation(body.scope,secret,body.name,body.data),body.scope);
    return out?json(200,out):json(403,{error:'cerrado'});
   }
   if(path==='/parear'){
    if(typeof db.pair!=='function'||!TOKEN.test(secret)||!scoped.every(k=>validId(body.scope?.[k]))||!['solicitar','publicar','confirmar','cancelar','activar'].includes(body.accion)||!validId(body.orden))return json(400,{error:'solicitud_inválida'});
    if(body.accion==='publicar'?(typeof body.sobre!=='object'||!body.sobre||Object.keys(body.sobre).length!==3||!/^[A-Za-z0-9_-]{342,344}$/.test(body.sobre.clave||'')||!/^[A-Za-z0-9_-]{16}$/.test(body.sobre.iv||'')||!/^[A-Za-z0-9_-]{24,3500}$/.test(body.sobre.cifrado||'')):body.sobre!=null)return json(400,{error:'solicitud_inválida'});
    if(body.accion==='confirmar'?!/^[1-9][0-9]{7,14}$/.test(body.numero||''):body.numero!=null)return json(400,{error:'solicitud_inválida'});
    if(await preauthorizeMachine(secret,'equipo',body.scope)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,body.accion==='activar'?'arrancar':'parear'))return json(429,{error:'límite'});
    const x=await db.pair(body.scope,secret,body.accion,body.orden,body.numero??null,body.sobre??null);
    if(x?.estado==='autorizado'&&validId(x.orden)&&x.orden===body.orden&&Number.isSafeInteger(x.vence_ms)&&/^[1-9][0-9]{7,14}$/.test(x.numero||'')&&x.clave_publica?.kty==='RSA'&&x.clave_publica.e==='AQAB'&&/^[A-Za-z0-9_-]{342,344}$/.test(x.clave_publica.n||''))return json(200,{estado:x.estado,orden:x.orden,vence_ms:x.vence_ms,numero:x.numero,clave_publica:{kty:'RSA',e:'AQAB',n:x.clave_publica.n}});
    if(['qr','confirmado','cancelado','activado'].includes(x?.estado))return json(200,{estado:x.estado});
    return json(403,{error:'cerrado'});
   }
   if(path==='/retiro/confirmar'){
    if(!TOKEN.test(secret)||!['sucursal','equipo','orden'].every(k=>validId(body[k]))||!Number.isSafeInteger(body.secuencia)||body.secuencia<1||
     !['apagado_confirmado','retirado_confirmado'].includes(body.estado))return json(400,{error:'solicitud_inválida'});
    if(await preauthorizeMachine(secret,'equipo',body)!==true)return json(403,{error:'cerrado'});
    if(!rateGate(secret,'confirmar'))return json(429,{error:'límite'});
    const ok=await db.confirm({sucursal:body.sucursal,equipo:body.equipo,orden:body.orden,secuencia:body.secuencia,estado:body.estado,token:secret});
    return ok===true?json(200,{confirmado:true}):json(403,{error:'denegado'});
   }
   return json(404,{error:'ruta'});
  }catch{return json(503,{error:'cerrado'});} // never leak database/keys or retry autonomously
 };
}
