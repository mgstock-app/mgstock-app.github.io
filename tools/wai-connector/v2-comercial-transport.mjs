// Commercial transport CONTRACT, synthetic QA only. No public RPC, credentials,
// URLs, automatic install/start, real WA socket, QR or legacy adapter.
import {randomUUID} from 'node:crypto';
import {createRelevoSupervisor} from './v2-relevo-supervisor.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const digest=/^[a-f0-9]{64}$/;
const phone=v=>typeof v==='string'?v.replace(/^\+/,''):'';
const validPhone=v=>/^[1-9][0-9]{7,14}$/.test(phone(v));
const same=(s,r)=>['sucursal','linea','equipo','instancia','generacion'].every(k=>s[k]===r?.[k]);
const jobs=new Set(['enlace_web','pedido','aviso_retira','publicidad']);
function timed(p,ms,abort){
 let timer;
 return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>{abort?.();reject(Error('Tiempo de control agotado'));},ms);})]).finally(()=>clearTimeout(timer));
}
export function createCommercialRoom({assignment,scope,fence,allowed,authReady,openTransport,business,report=()=>{},randomId=randomUUID,timeoutMs=7000}){
 if(!validPhone(assignment.number)||!validPhone(assignment.tester)||phone(assignment.number)===phone(assignment.tester)||
 !same(scope,{...assignment,generacion:scope.generacion})||!uuid.test(scope.generacion||'')||
 typeof allowed!=='function'||typeof authReady!=='function'||typeof openTransport!=='function'||typeof business!=='function'||
 !Number.isSafeInteger(timeoutMs)||timeoutMs<20||timeoutMs>7000||!['sucursal','linea','equipo','instancia'].every(k=>uuid.test(scope[k]||'')))throw Error('Sala QA inválida');
 let wa=null,opening=null,physicalStarted=false,openingUncertain=false,closed=false,fatal=false,verified=false,snapshot=null,closing=null,busy=null;
 const pending=new Set(),aborters=new Set(),attempted=new Map();
 const active=()=>!closed&&allowed()&&fence.check();
 const ready=()=>active()&&verified&&wa?.isClosed()===false;
 const safeNote=stage=>report({sucursal:scope.sucursal,stage});
 function tracked(call){
  const controller=new AbortController();aborters.add(controller);
  let p;try{p=Promise.resolve(call(controller.signal));}catch(e){p=Promise.reject(e);}
  pending.add(p);const done=()=>{pending.delete(p);aborters.delete(controller);};
  void p.then(done,done);
  return timed(p,timeoutMs,()=>controller.abort());
 }
 async function operation(name,payload){
  if(!ready()||!fence.canSend(7000))return null;
  try{
   const result=await tracked(signal=>business(scope,name,payload,{signal}));
   if(!result||typeof result!=='object'||typeof result.estado!=='string'){verified=false;closed=true;return null;}
   return result;
  }catch{verified=false;closed=true;safeNote('operación_incierta');return null;}
 }
 async function ensureTransport(){
  if(wa||opening||!active())return;
  opening=(async()=>{
   // Local encrypted auth must already be registered BEFORE any physical socket is opened.
   if(await authReady({assignment,scope})!==true){fatal=true;throw Error('Vinculación previa requerida');}
   if(!active())throw Error('Turno cerrado');
   physicalStarted=true;
   return openTransport({assignment,scope});
  })();
  try{
   wa=await opening;
   if(!wa||wa.registered!==true||typeof wa.probe!=='function'||typeof wa.send!=='function'||typeof wa.close!=='function'||typeof wa.isClosed!=='function'){
    fatal=true;closed=true;safeNote('vinculación_previa_requerida');return;
   }
   if(!active()){closed=true;try{await timed(wa.close(),timeoutMs);}catch{/* no release without confirmed close */}return;}
   safeNote('socket_preparado_sin_autorizar');
  }catch{if(physicalStarted&&!wa)openingUncertain=true;closed=true;safeNote(fatal?'vinculación_previa_requerida':'transporte_no_disponible');}
  finally{opening=null;}
 }
 // Read local WhatsApp health, not Supabase. Called just before the combined batch.
 // During a probe we pause dispatch until the new authority response is applied.
 async function probe(){
  verified=false;snapshot=null;
  if(!active()||!wa||wa.registered!==true||wa.isClosed()||!fence.canSend(7000))return {ping_ok:false};
  try{
   const state=await tracked(signal=>wa.probe({signal}));
   if(!active()||state?.ok!==true||!validPhone(state.numero))return {ping_ok:false};
   if(phone(state.numero)!==phone(assignment.number)){fatal=true;safeNote('numero_incorrecto');return {ping_ok:false};}
   return {ping_ok:true,numero:phone(state.numero)};
  }catch{safeNote('ping_no_verificado');return {ping_ok:false};}
 }
 function setControl(response){
  // Do not enable anything on network receipt alone. Supervisor accepts the lease first,
  // then tick() applies this exact generation response.
  snapshot=same(scope,response)&&response.estado==='titular'?response:null;
  verified=false;
 }
 async function consume(){
  if(!active())return;
  await ensureTransport();
  if(!active()||!wa||wa.registered!==true)return;
  const ctl=snapshot;snapshot=null;
  if(!ctl||ctl.senal!==true||!same(scope,ctl))return;
  verified=true;
  if(ctl.pendiente!==true)return; // no empty-queue polling
  const peticion=randomId();
  if(!uuid.test(peticion))return;
  const job=await operation('tomar',{peticion});
  if(job?.estado!=='reservado'||!uuid.test(job.trabajo_id||'')||!uuid.test(job.reserva||'')||
    !jobs.has(job.tipo)||!validPhone(job.destino)||typeof job.texto!=='string'||!job.texto.length||job.texto.length>2048)return;
  if(attempted.has(job.reserva)||attempted.size>=1000){safeNote('reserva_repetida_o_límite');return;}
  attempted.set(job.reserva,job.trabajo_id);
  const ref={trabajo_id:job.trabajo_id,reserva:job.reserva};
  // QA transport may only send to the explicitly supplied synthetic test contact.
  if(phone(job.destino)!==phone(assignment.tester)){await operation('resultado',{...ref,estado:'cancelado'});return;}
  if(!ready()||!fence.canSend(10000))return; // old reservation remains uncertain; no blind resend
  let result;
  try{result=await tracked(signal=>wa.send({destino:phone(job.destino),texto:job.texto,
   trabajo_id:job.trabajo_id,reserva:job.reserva,signal}));}
  catch{result=null;safeNote('envío_incierto');}
  await operation('resultado',{...ref,estado:result?.accepted===true?'enviado':'incierto'});
  if(result?.accepted!==true){verified=false;closed=true;}
 }
 function tick(){
  if(closed)return Promise.resolve();
  if(busy)return busy;
  busy=consume().finally(()=>{busy=null;});return busy;
 }
 function stop(){
  if(closing)return closing;
  closed=true;verified=false;snapshot=null;
  for(const a of aborters)a.abort();
  closing=(async()=>{
   try{
    if(opening){try{const candidate=await timed(opening,timeoutMs);wa??=candidate;}catch{if(physicalStarted&&!wa)return false;}}
    if(openingUncertain)return false;
    if(wa){
     if(typeof wa.close!=='function'||typeof wa.isClosed!=='function')return false;
     await timed(wa.close(),timeoutMs);
     if(wa.isClosed()!==true)return false;
    }
    await timed(Promise.allSettled([...pending]),timeoutMs);
    return pending.size===0;
   }catch{return false;}
  })();
  return closing;
 }
 return {scope,tick,probe,setControl,stop,stopped:()=>closed,permanentFailure:()=>fatal,
  admit:evento=>digest.test(evento||'')?operation('admitir',{evento}):Promise.resolve(null),
  alert:evento=>digest.test(evento||'')?operation('alerta',{evento}):Promise.resolve(null),
  receipt:({trabajo_id,reserva}={})=>attempted.get(reserva)===trabajo_id?operation('entrega',{trabajo_id,reserva}):Promise.resolve(null)
 };
}
export function createCommercialQa({enabled=false,qaOnly=false,role,assignments,authority,authReady,openTransport,deadline,
 mono=()=>performance.now(),wall=Date.now,report=()=>{},maxCalls=60,timeoutMs=7000,randomId=randomUUID,setIntervalFn=setInterval,clearIntervalFn=clearInterval}={}){
 const counts={calls:0,control:0,business:0};
 const off={start:()=>false,tick:async()=>{},stop:async()=>{},state:()=>[],stopped:()=>true,
  stats:()=>({...counts}),admit:async()=>null,alert:async()=>null,receipt:async()=>null};
 // A disabled adapter has no supervisor, no timers, no transport and ZERO calls.
 if(enabled!==true)return off;
 if(qaOnly!==true||!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>60||!Number.isSafeInteger(timeoutMs)||timeoutMs<20||timeoutMs>7000||
 typeof authority?.control!=='function'||typeof authority?.operation!=='function'||typeof authReady!=='function'||typeof openTransport!=='function'||
 !Number.isFinite(deadline)||deadline<=wall()||deadline-wall()>300000)throw Error('Modo comercial QA cerrado');
 const rooms=new Map();
 const endMono=mono()+deadline-wall();
 let halted=false,supervisor;
 const within=()=>!halted&&wall()<deadline&&mono()<endMono;
 async function call(kind,invoke,externalSignal){
  if(!within()||counts.calls>=maxCalls){
   halted=true;void supervisor?.stop({release:false});return null;
  }
  if(externalSignal?.aborted)return null;
  counts.calls++;counts[kind]++;
  const a=new AbortController();const abort=()=>a.abort();
  externalSignal?.addEventListener('abort',abort,{once:true});
  const raw=Promise.resolve().then(()=>{if(a.signal.aborted)throw Error('solicitud cancelada');return invoke(a.signal);});
  // Room watchdog tracks the raw business promise, not a prematurely resolved timeout.
  // A control timeout closes authority; it never causes an additional query.
  try{return await (kind==='business'?raw:timed(raw,timeoutMs,abort));}
  finally{externalSignal?.removeEventListener('abort',abort);}
 }
 async function coordinate(requests){
  // All per-line pings are local WA probes. Only ONE authority call per batch.
  const prepared=await Promise.all(requests.map(async r=>{
   if(r.accion!=='renovar')return r;
   const room=rooms.get(r.sucursal);
   const health=room&&same(room.scope,r)?await room.probe():{ping_ok:false};
   return {...r,...health};
  }));
  if(!within())return null;
  const response=await call('control',signal=>authority.control(prepared,{signal}));
  if(response===null){halted=true;void supervisor.stop({release:false});return new Map();}
  if(!(response instanceof Map))throw Error('Respuesta de lote inválida');
  const result=new Map(response);
  for(const r of requests){
   const room=rooms.get(r.sucursal),answer=result.get(r.sucursal);
   if(!answer)result.set(r.sucursal,{...r,estado:'deshabilitado'});
   if(room&&same(room.scope,r))room.setControl(answer);
  }
  return result;
 }
 supervisor=createRelevoSupervisor({role,assignments,deadline,mono,wall,setIntervalFn,clearIntervalFn,report,
  coordinate,renewMarginMs:Math.max(12000,timeoutMs*2+2000),createMotor:async args=>{
   const room=createCommercialRoom({...args,allowed:()=>within()&&args.allowed(),authReady,openTransport,report,randomId,timeoutMs,
    business:(scope,name,data,options)=>call('business',signal=>authority.operation(scope,name,data,{signal}),options?.signal)});
   rooms.set(args.assignment.sucursal,room);return room;
  }
 });
 return {start:supervisor.start,tick:supervisor.tick,stop:()=>supervisor.stop(),state:supervisor.state,stopped:supervisor.stopped,
  stats:()=>({...counts}),admit:(s,event)=>rooms.get(s)?.admit(event)??Promise.resolve(null),
  alert:(s,event)=>rooms.get(s)?.alert(event)??Promise.resolve(null),
  receipt:(s,data)=>rooms.get(s)?.receipt(data)??Promise.resolve(null)};
}
