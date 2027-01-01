// Commercial client adapter: one explicit HTTPS request per due control or authorized operation.
// No automatic starts, retries, Supabase imports, service-role key, or legacy endpoints.
import{deriveDeviceToken}from'./v2-derived-device-token.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const TOKEN=/^[a-f0-9]{64}$/;
const validId=x=>typeof x==='string'&&UUID.test(x);
const scoped=['sucursal','linea','equipo','instancia'];
export function createWaiHttpCommercialClient({base,role,central,centralToken,centralTicket,ticketFor,tokenFor,fetchFn=fetch,maxCalls=6000,maxResponse=8*1024*1024,continuitySession=null,dailyBudget=null}={}){
 let origin;try{origin=new URL(base);}catch{throw Error('Origen comercial inválido');}
 if(origin.protocol!=='https:'||origin.username||origin.password||!['/','/functions/v1/gestlok-wai-v2/'].includes(origin.pathname)||origin.search||origin.hash||
 !['central','pc'].includes(role)||(role==='pc'&&(typeof tokenFor!=='function'||typeof ticketFor!=='function'))||typeof fetchFn!=='function'||
 (role==='central'&&(!validId(central)||!TOKEN.test(centralToken||'')||typeof centralTicket!=='string'||!centralTicket))||
 !Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>6000||!Number.isSafeInteger(maxResponse)||maxResponse<1||maxResponse>8*1024*1024)throw Error('Cliente comercial inválido');
 if(continuitySession!==null&&!['request','accept','cancel','ticket','within'].every(k=>typeof continuitySession?.[k]==='function'))throw Error('Continuidad inválida');
 if(dailyBudget!==null&&(!['begin','settle','stats','canRequest'].every(k=>typeof dailyBudget?.[k]==='function')||dailyBudget.stats().maxCalls>maxCalls||dailyBudget.stats().maxBytes>maxResponse))throw Error('Presupuesto diario inválido');
 let stopped=false,calls=0,bytes=0;const issued=new Map(),active=new Set();
 const identity=s=>scoped.map(k=>s[k]).join('|');
 function scopeTicket(s){const original=issued.get(identity(s))??ticketFor?.(s);return role==='pc'&&original&&continuitySession?continuitySession.ticket():original;}
 function scopeToken(s){return issued.has(identity(s))&&role==='central'?deriveDeviceToken(centralToken,s):tokenFor?.(s);}
 function ingest(registry){if(role!=='central'||!Array.isArray(registry?.locales))return;const retained=new Set();for(const r of registry.locales){if(!scoped.every(k=>validId(r?.[k]))||r.revocada===true)continue;const key=identity(r);retained.add(key);if(typeof r.deviceTicket==='string'&&r.deviceTicket.length<=800)issued.set(key,r.deviceTicket);}for(const k of issued.keys())if(!retained.has(k))issued.delete(k);}
 
 function token(scope){const t=scopeToken(scope);if(!TOKEN.test(t||''))throw Error('Equipo no provisionado');return t;}
 async function performPost(path,secret,body,signal,ticket){
  if(stopped||signal?.aborted||continuitySession&&!continuitySession.within()||typeof ticket!=='string'||!ticket||ticket.length>800)return null;
  if(dailyBudget?!dailyBudget.canRequest():calls>=maxCalls||bytes>=maxResponse){stopped=true;return null;}
  const payload=JSON.stringify(body);if(Buffer.byteLength(payload)>24000)return null;
  let reservation=null,actual=null;if(dailyBudget){const available=dailyBudget.stats().maxBytes-dailyBudget.stats().bytes;reservation=await dailyBudget.begin('bytes',Math.min(65536,available));if(!reservation){stopped=true;return null;}if(stopped||signal?.aborted||continuitySession&&!continuitySession.within()){await dailyBudget.settle(reservation,0);return null;}}
  calls++;
  try{
   const res=await fetchFn(new URL(path.slice(1),origin),{method:'POST',redirect:'error',headers:{'content-type':'application/json',authorization:'Bearer '+secret,'x-wai-ticket':ticket},body:payload,signal});
   if(!res.ok){if([401,403,429].includes(res.status))stopped=true;return null;}
   if(!res.body){stopped=true;return null;}
   const reader=res.body.getReader(),chunks=[];let n=0;
   try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;bytes+=x.value.byteLength;
    if(n>65536||(reservation?n>reservation.amount:bytes>maxResponse)){stopped=true;await reader.cancel();return null;}chunks.push(Buffer.from(x.value));}}
   finally{reader.releaseLock();}
   const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));actual=n;return parsed;
  }catch{stopped=true;return null;}finally{if(reservation&&!await dailyBudget.settle(reservation,actual??reservation.amount)){stopped=true;return null;}}
 }
 function tracked(promise){active.add(promise);void promise.then(()=>active.delete(promise),()=>active.delete(promise));return promise;}
 function post(...args){return tracked(performPost(...args));}
 async function drain(){while(active.size)await Promise.allSettled([...active]);}
 async function performControl(requests,{signal,registryVersion=-1}={}){
  if(stopped||signal?.aborted||!Array.isArray(requests)||requests.length>30||(role==='pc'&&requests.length!==1)||
   requests.some(r=>!scoped.every(k=>validId(r?.[k]))))return null;
  // Missing per-device token: do not send a bogus request or inherit another local's token.
  const accepted=[],denied={};
  for(const r of requests){
   try{accepted.push({...r,token:token(r)});}
   catch{denied[r.sucursal]={sucursal:r.sucursal,linea:r.linea,equipo:r.equipo,instancia:r.instancia,estado:'deshabilitado'};}
  }
  if(role==='pc'&&accepted.length===0)return new Map(Object.entries(denied));
  const renewal=continuitySession?.request(),body=role==='central'?{central,version:registryVersion,solicitudes:accepted}:{solicitudes:accepted};
  if(renewal){if(Object.hasOwn(renewal,"credencial"))body.continuidad=renewal;else body.calendario=renewal;}
  let out;try{
   out=await post(role==='central'?'/control/central':'/control/equipo',role==='central'?centralToken:accepted[0].token,
   body,signal,role==='central'?continuitySession?.ticket()??centralTicket:scopeTicket(accepted[0]));
   if(stopped||signal?.aborted)return null;
   if(out?.calendario&&(!renewal||typeof continuitySession.acceptCalendar!=='function'||!await continuitySession.acceptCalendar(out.calendario))){stopped=true;return null;}
   if(stopped||signal?.aborted)return null;
   if(out?.continuidad&&(!renewal?.credencial||!await continuitySession.accept(out.continuidad))){stopped=true;return null;}
  }finally{continuitySession?.cancel();}
  if(stopped||signal?.aborted||!out||!out.controles||typeof out.controles!=='object')return null;
  ingest(out.registro);const controles=new Map(Object.entries({...out.controles,...denied}));
  return role==='central'?{registro:out.registro,controles}:controles;
 }
 function control(...args){return tracked(performControl(...args));}
 async function operation(scope,name,data,{signal}={}){
  if(!scope||!scoped.every(k=>validId(scope[k]))||!validId(scope.generacion))return null;
  let t;try{t=token(scope);}catch{return null;}
  return post('/operacion',t,{scope:Object.fromEntries([...scoped,'generacion'].map(k=>[k,scope[k]])),name,data},signal,scopeTicket(scope));
 }
 async function pair(scope,accion,{orden,numero=null,sobre=null,signal}={}){
  if(!scope||!scoped.every(k=>validId(scope[k]))||!validId(orden)||!['solicitar','publicar','confirmar','cancelar','activar'].includes(accion))return null;
  let t;try{t=token(scope);}catch{return null;}
  return post('/parear',t,{scope:Object.fromEntries(scoped.map(k=>[k,scope[k]])),accion,orden,numero,sobre},signal,scopeTicket(scope));
 }
 return {control,operation,pair,scopeToken,scopeTicket,stop:()=>{stopped=true;},drain,stats:()=>({calls,bytes,stopped,...(dailyBudget?{dailyBudget:dailyBudget.stats()}: {})})};
}
