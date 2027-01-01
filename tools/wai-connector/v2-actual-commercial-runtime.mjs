// Draft commercial transport, no automatic installation or activation.
// The commercial server and signed enrollment must be supplied. No legacy adapter.
import{validCommercialJobMedia}from'./v2-commercial-media.mjs';
import {randomUUID} from 'node:crypto';
import {createCommercialSupervisor} from './v2-commercial-supervisor.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const digest=/^[a-f0-9]{64}$/;
const phone=v=>typeof v==='string'?v.replace(/^\+/,''):'';
const validPhone=v=>/^[1-9][0-9]{7,14}$/.test(phone(v));
const same=(s,r)=>['sucursal','linea','equipo','instancia','generacion'].every(k=>s[k]===r?.[k]);
const jobs=new Set(['enlace_web','pedido','aviso_retira','publicidad','texto','nuevo_chat']);
function timed(p,ms,abort){
 let timer;
 return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>{abort?.();reject(Error('Tiempo de control agotado'));},ms);})]).finally(()=>clearTimeout(timer));
}
export function createActualCommercialRoom({assignment,scope,fence,allowed,authReady,openTransport,business,report=()=>{},randomId=randomUUID,timeoutMs=7000}){
 if(!validPhone(assignment.number)||
 !same(scope,{...assignment,generacion:scope.generacion})||!uuid.test(scope.generacion||'')||
 typeof allowed!=='function'||typeof authReady!=='function'||typeof openTransport!=='function'||typeof business!=='function'||
 !Number.isSafeInteger(timeoutMs)||timeoutMs<20||timeoutMs>7000||!['sucursal','linea','equipo','instancia'].every(k=>uuid.test(scope[k]||'')))throw Error('Sala comercial inválida');
 let wa=null,opening=null,physicalStarted=false,openingUncertain=false,closed=false,fatal=false,verified=false,snapshot=null,closing=null,busy=null;
 const pending=new Set(),aborters=new Set(),attempted=new Map();let reserved=null;
 // Per-room serialized work: never overlap a reserved send and a health probe.
 // No new periodic driver. Only an admitted inbound or existing control may claim.
 let lane=Promise.resolve(),probeRequested=false,queuedReceives=0;
 function serial(task){const run=lane.then(task);lane=run.catch(()=>{});return run;}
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
   return openTransport({assignment,scope,canSend:job=>ready()&&fence.canSend(10000)&&reserved!==null&&same(scope,job.scope)&&job.destino===reserved.destino&&job.trabajo_id===reserved.trabajo_id&&job.reserva===reserved.reserva});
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
 function probe(){
  probeRequested=true;
  return serial(probeTransport);
 }
 async function probeTransport(){
  verified=false;snapshot=null;wa?.deactivateReceiver?.();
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
  verified=false;wa?.deactivateReceiver?.();
 }
 async function consume(){
  if(!active())return;
  await ensureTransport();
  if(!active()||!wa||wa.registered!==true)return;
  const ctl=snapshot;snapshot=null;
  if(!ctl||ctl.senal!==true||!same(scope,ctl))return;
  verified=true;probeRequested=false;
  if(wa.activateReceiver&&wa.activateReceiver()!==true){verified=false;closed=true;return;}
  if(ctl.pendiente!==true)return; // no empty-queue polling
  await dispatchBurst();
 }
 // A bounded burst is justified by a successful admission or pending control.
 // A renewal requested meanwhile cuts the burst at the next job boundary.
 async function dispatchBurst(){
  for(let attempt=0;attempt<5&&!probeRequested&&ready()&&fence.canSend(10000);attempt++){
   if(!await dispatchOne())break;
  }
 }
 function receive({evento,contacto,texto,fecha}={}){
  if(!digest.test(evento||'')||!validPhone(contacto)||phone(contacto)===phone(assignment.number)||typeof texto!=='string'||!texto.length||Buffer.byteLength(texto)>4096||!Number.isSafeInteger(fecha)||closed||queuedReceives>=200)return Promise.resolve(null);
  queuedReceives++;
  return serial(async()=>{
   if(probeRequested||!ready())return null; // transport retains unadmitted message for later verified control
   const result=await operation('recibir',{evento,contacto:phone(contacto),texto,fecha});
   // Only the exact server admission creates a reason to claim. Duplicates,
   // excluded, handoff and silent paths do not wake dispatch.
   if(result?.estado==='admitido')await dispatchBurst();
   return result;
  }).finally(()=>{queuedReceives--;});
 }
 async function dispatchOne(){
  const peticion=randomId();
  if(!uuid.test(peticion))return;
  const job=await operation('tomar',{peticion});
  if(job?.estado==='sin_trabajo')return job.mas===true;
  if(job?.estado!=='reservado'||!uuid.test(job.trabajo_id||'')||!uuid.test(job.reserva||'')||
    !jobs.has(job.tipo)||!validPhone(job.destino)||typeof job.texto!=='string'||!job.texto.length||job.texto.length>2048||!validCommercialJobMedia(job,scope.sucursal))return;
  if(attempted.has(job.reserva)||attempted.size>=1000){safeNote('reserva_repetida_o_límite');return;}
  attempted.set(job.reserva,{trabajo_id:job.trabajo_id,registered:false,pending:false,delivered:false});
  const ref={trabajo_id:job.trabajo_id,reserva:job.reserva};
  // Only the exact server reservation can be sent, never own number.
  if(phone(job.destino)===phone(assignment.number)){await operation('resultado',{...ref,estado:'cancelado'});return job.mas===true;}
  if(!ready()||!fence.canSend(10000))return; // old reservation remains uncertain; no blind resend
  let result;
  reserved={...ref,destino:phone(job.destino)};
  try{result=await tracked(signal=>wa.send({destino:phone(job.destino),texto:job.texto,
   trabajo_id:job.trabajo_id,reserva:job.reserva,media:job.media??null,...(job.media!=null||job.interaccion!=null?{tipo:job.tipo}:{}),...(job.interaccion==null?{}:{interaccion:job.interaccion}),signal}));}
  catch{result=null;safeNote('envío_incierto');}
  finally{reserved=null;}
  const recorded=await operation('resultado',{...ref,estado:result?.accepted===true?'enviado':result?.attempted===false?'cancelado':'incierto',...(result?.accepted===true&&job.media?.kind==='carta'&&result.mediaEnviada===true?{media_enviada:true}:{})});
  const pendingReceipt=attempted.get(job.reserva);
  if(result?.accepted===true&&['registrado','ya_registrado'].includes(recorded?.estado)){pendingReceipt.registered=true;if(pendingReceipt.pending&&!pendingReceipt.delivered){pendingReceipt.delivered=true;await operation('entrega',ref);}} 
  if(result?.accepted!==true&&result?.attempted!==false){verified=false;closed=true;return false;}
  return job.mas===true||recorded?.estado==='registrado'&&recorded.mas===true;
 }
 function tick(){
  if(closed)return Promise.resolve();
  if(busy)return busy;
  busy=serial(consume).finally(()=>{busy=null;});return busy;
 }
 function stop(){
  if(closing)return closing;
  closed=true;verified=false;snapshot=null;wa?.deactivateReceiver?.();
  for(const a of aborters)a.abort();
  closing=(async()=>{
   try{
    if(opening){try{const candidate=await timed(opening,timeoutMs);wa??=candidate;}catch{if(physicalStarted&&!wa)return false;}}
    if(openingUncertain)return false;
    if(wa){
     if(typeof wa.close!=='function'||typeof wa.isClosed!=='function')return false;
     const result=await timed(wa.close(),timeoutMs);
     if(result===false||wa.isClosed()!==true)return false;
    }
    await timed(Promise.allSettled([...pending]),timeoutMs);
    return pending.size===0;
   }catch{return false;}
  })();
  return closing;
 }
 return {scope,tick,probe,setControl,stop,stopped:()=>closed,permanentFailure:()=>fatal,
  admit:()=>Promise.resolve(null),
  receive,
  alert:()=>Promise.resolve(null),
  receipt:async({trabajo_id,reserva}={})=>{const r=attempted.get(reserva);if(!r||r.trabajo_id!==trabajo_id||r.delivered)return null;if(!r.registered){r.pending=true;return null;}r.delivered=true;return operation('entrega',{trabajo_id,reserva});}
 };
}
export function createActualCommercialRuntime({enabled=false,authorized=false,role,assignments,authority,authReady,openTransport,deadline,
 mono=()=>performance.now(),wall=Date.now,report=()=>{},maxCalls=6000,timeoutMs=7000,randomId=randomUUID,setIntervalFn=setInterval,clearIntervalFn=clearInterval,deviceLifecycleFactory=null,dynamicRegistry=null,registryViaControl=false,registryIdleMs=120000,authorizationWindow=null,dailyBudget=null}={}){
 const counts={calls:0,control:0,business:0};
 const off={start:()=>false,tick:async()=>{},stop:async()=>{},state:()=>[],stopped:()=>true,
  stats:()=>({...counts}),admit:async()=>null,receive:async()=>null,alert:async()=>null,receipt:async()=>null};
 // A disabled adapter has no supervisor, no timers, no transport and ZERO calls.
 if(enabled!==true)return off;
 if(authorized!==true||!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>6000||!Number.isSafeInteger(timeoutMs)||timeoutMs<20||timeoutMs>7000||
 typeof authority?.control!=='function'||typeof authority?.operation!=='function'||typeof authReady!=='function'||typeof openTransport!=='function'||
 !Number.isFinite(deadline)||deadline<=wall()||deadline-wall()>86400000)throw Error('Modo comercial cerrado');
 const rooms=new Map(),lifecycles=new Map();
 if(registryViaControl===true&&(!dynamicRegistry||!Number.isSafeInteger(registryIdleMs)||registryIdleMs<60000||registryIdleMs>120000))throw Error('Registro por lote inválido');
 if(dynamicRegistry!==null){
  if(role!=='central'||!['reconcile','assignments','stop'].every(k=>typeof dynamicRegistry?.[k]==='function'))throw Error('Registro central inválido');
  assignments=dynamicRegistry.assignments();
 }
 let registryUpdating=false,pendingRegistry=null,lastRegistryControl=-Infinity,lastControlEnd=-Infinity,centralDriver=null,centralBusy=null;
 // The gateway enforces a 3 s minimum. Keep a 4 s local gap, including
 // roster-to-first-lease, and let bounded releases expire rather than burst.
 const controlDue=()=>mono()-lastControlEnd>=4000;
 let appliedAssignments=new Map((assignments??[]).map(a=>[a.sucursal,a]));
 const lifecycleFor=a=>{
  if(deviceLifecycleFactory===null)return null;
  const lifecycle=deviceLifecycleFactory({assignment:a,stopMotor:async()=>{
   const room=rooms.get(a.sucursal);return room?room.stop():true;
  }});
  if(!['initialize','canStart','apply','deny','finishPending'].every(k=>typeof lifecycle?.[k]==='function'))throw Error('Control de equipo incompleto');
  return lifecycle;
 };
 // The opt-in isolated lifecycle adapter has no transport or arbitrary command execution.
 // Real installers must supply persistent per-device state and a fixed local retire adapter.
 if(deviceLifecycleFactory!==null){
  if(typeof deviceLifecycleFactory!=='function')throw Error('Control de equipo inválido');
  for(const a of assignments)lifecycles.set(a.sucursal,lifecycleFor(a));
 }
 const isAllowed=s=>deviceLifecycleFactory===null||lifecycles.get(s)?.canStart()===true;
 const endMono=mono()+deadline-wall();
 let halted=false,supervisor;
 if(authorizationWindow!==null&&(typeof authorizationWindow.within!=='function'||typeof authorizationWindow.deadline!=='function'||authorizationWindow.deadline()!==deadline||!authorizationWindow.within()))throw Error('Ventana de autorización inválida');
 if(dailyBudget!==null&&(typeof dailyBudget.canRequest!=='function'||typeof dailyBudget.stats!=='function'||dailyBudget.stats().maxCalls>maxCalls))throw Error('Presupuesto diario inválido');
 const within=()=>!halted&&(authorizationWindow?authorizationWindow.within():wall()<deadline&&mono()<endMono);
 async function call(kind,invoke,externalSignal){
  if(!within()||(dailyBudget?!dailyBudget.canRequest():counts.calls>=maxCalls)){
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
 async function authorityControl(requests,signal){
  let reply;try{reply=await authority.control(requests,{signal,...(registryViaControl===true?{registryVersion:dynamicRegistry.registryVersion()}: {})});}finally{lastControlEnd=mono();}
  if(registryViaControl!==true)return reply;
  lastRegistryControl=mono();
  if(!reply||!(reply.controles instanceof Map)||!reply.registro)return null;
  // Validate the registry before business permission can be granted. Applying the
  // physical room changes waits until the supervisor finishes the current batch.
  if(!dynamicRegistry.reconcile(reply.registro))return null;
  pendingRegistry=reply.registro;
  const allowed=new Map(dynamicRegistry.assignments().map(a=>[a.sucursal,a]));
  const controls=new Map(reply.controles);
  for(const r of requests){
   const a=allowed.get(r.sucursal),result=controls.get(r.sucursal);
   if(a&&['sucursal','linea','equipo','instancia'].every(k=>a[k]===r[k]))continue;
   const closure={sucursal:r.sucursal,linea:r.linea,equipo:r.equipo,instancia:r.instancia,estado:'deshabilitado'};
   if(result?.estado==='deshabilitado'&&result.retiro&&['sucursal','linea','equipo','instancia'].every(k=>result[k]===r[k]))closure.retiro=result.retiro;
   controls.set(r.sucursal,closure);
  }
  return controls;
 }
 async function coordinate(requests){
  const result=new Map(),selected=[];
  const disabled=r=>({sucursal:r.sucursal,linea:r.linea,equipo:r.equipo,instancia:r.instancia,estado:'deshabilitado'});
  for(const r of requests){
   const lc=lifecycles.get(r.sucursal);
   if(deviceLifecycleFactory!==null&&!lc){result.set(r.sucursal,disabled(r));continue;}
   if(lc){
    if(!await lc.initialize()||!lc.canStart()){
     await lc.finishPending();result.set(r.sucursal,disabled(r));continue;
    }
   }
   selected.push(r);
  }
  if(!selected.length)return result; // persisted OFF: zero network requests
  if(!controlDue()){
   // Release within the same batch is optional; the lease expires on authority.
   // Never risk a 429 or reopen a locally closed socket.
   for(const r of selected)result.set(r.sucursal,disabled(r));return result;
  }
  // All per-line pings are local WA probes. Only ONE authority call per active batch.
  const prepared=await Promise.all(selected.map(async r=>{
   if(r.accion!=='renovar')return r;
   const room=rooms.get(r.sucursal);
   const health=room&&same(room.scope,r)?await room.probe():{ping_ok:false};
   return {...r,...health};
  }));
  if(!within())return null;
  let response;
  try{response=await call('control',signal=>authorityControl(prepared,signal));}
  catch(error){
   // Network failure is not a signed device retirement. Retain the installation,
   // stop this execution and verify again on a future explicit start.
   halted=true;void supervisor.stop({release:false});
   throw error;
  }
  if(response===null){
   halted=true;void supervisor.stop({release:false});return new Map();
  }
  if(!(response instanceof Map)){
   // Network failure is not a signed device retirement. Retain the installation,
   // stop this execution and verify again on a future explicit start.
   halted=true;void supervisor.stop({release:false});
   throw Error('Respuesta de lote inválida');
  }
  for(const r of selected){
   const room=rooms.get(r.sucursal),answer=response.get(r.sucursal),lc=lifecycles.get(r.sucursal);
   const matches=answer&&['sucursal','linea','equipo','instancia'].every(k=>answer[k]===r[k]);
   if(lc&&(!matches||answer.estado==='deshabilitado'||answer.retiro)){
    // Even an invalid retirement command cannot authorize new work. Only a
    // verified signed order may actually request local uninstallation.
    if(matches&&answer.retiro){
     const outcome=await lc.apply(answer.retiro);
     if(outcome?.estado==='rechazado'||lc.canStart())await lc.deny();
     report({sucursal:r.sucursal,stage:'retiro_'+(outcome?.estado??'pendiente')});
    } // A paused shop or absent lease does not revoke the installed device.
    result.set(r.sucursal,disabled(r));
    if(room)room.setControl(null);
    continue;
   }
   result.set(r.sucursal,matches?answer:disabled(r));
   if(room&&same(room.scope,r))room.setControl(matches?answer:null);
  }
  // An unexpected key cannot be silently dropped: existing supervisor rejects ambiguity.
  for(const [k,v] of response)if(!selected.some(r=>r.sucursal===k))result.set(k,v);
  return result;
 }
 supervisor=createCommercialSupervisor({role,assignments,deadline,authorizationWindow,mono,wall,setIntervalFn,clearIntervalFn,report,dynamic:dynamicRegistry!==null,
  coordinate,renewMarginMs:Math.max(12000,timeoutMs*2+2000),createMotor:async args=>{
   const room=createActualCommercialRoom({...args,allowed:()=>within()&&args.allowed()&&isAllowed(args.assignment.sucursal),authReady,openTransport,report,randomId,timeoutMs,
    business:(scope,name,data,options)=>call('business',signal=>authority.operation(scope,name,data,{signal}),options?.signal)});
   rooms.set(args.assignment.sucursal,room);return room;
  }
 });
 // Caller supplies only a registry response already authenticated by the new bridge.
 // No network request here: piggyback the versioned registry on the existing batch.
 async function applyRegistry(snapshot){
  if(!dynamicRegistry||registryUpdating||!within()||supervisor.stopped())return false;
  registryUpdating=true;
  try{
   const delta=dynamicRegistry.reconcile(snapshot);
   if(!delta)return false;
   // Prepare all new lifecycle adapters before the motor can see the assignment.
   const desired=dynamicRegistry.assignments(),staged=new Map(),next=new Map(desired.map(a=>[a.sucursal,a]));
   const same=(a,b)=>!!a&&!!b&&['sucursal','linea','equipo','instancia','number','revision'].every(k=>a[k]===b[k]);
   for(const a of desired)if(deviceLifecycleFactory!==null&&!same(appliedAssignments.get(a.sucursal),a))staged.set(a.sucursal,lifecycleFor(a));
   const ok=await supervisor.reconfigure(desired);
   if(!ok)return false; // an unconfirmed close cannot be replaced
   for(const [s,a] of appliedAssignments)if(!same(a,next.get(s))){rooms.delete(s);lifecycles.delete(s);}
   for(const [s,lc] of staged)lifecycles.set(s,lc);
   appliedAssignments=next;
   return true;
  }finally{registryUpdating=false;}
 }
 async function centralTick(){
  if(!within()||supervisor.stopped()||!supervisor.watchdog())return;
  if(!controlDue())return; // roster was just fetched; no premature lease request
  await supervisor.tick();
  if(!within()||supervisor.stopped())return;
  // If no store has due control, ask only the compact registry once per idle interval.
  if(registryViaControl===true&&!pendingRegistry&&mono()-lastRegistryControl>=registryIdleMs){
   const response=await call('control',signal=>authorityControl([],signal));
   if(response===null||response.size!==0){halted=true;await supervisor.stop({release:false});return;}
  }
  if(pendingRegistry){
   const snapshot=pendingRegistry;pendingRegistry=null;
   if(!await applyRegistry(snapshot)){halted=true;await supervisor.stop({release:false});}
  }
 }
 const tick=()=>{
  if(registryViaControl!==true)return registryUpdating?Promise.resolve():supervisor.tick();
  if(centralBusy)return centralBusy;
  if(registryUpdating)return Promise.resolve();
  centralBusy=centralTick().catch(async()=>{halted=true;await supervisor.stop({release:false});}).finally(()=>{centralBusy=null;});
  return centralBusy;
 };
 function start(){
  if(registryViaControl!==true)return supervisor.start();
  if(centralDriver!==null||supervisor.stopped()||halted)return false;
  centralDriver=setIntervalFn(()=>{if(!supervisor.watchdog()){clearIntervalFn(centralDriver);centralDriver=null;return;}void tick();},1000);
  void tick();return true;
 }
 let stopping=null;
 function stop(){
  if(stopping)return stopping;
  if(centralDriver!==null){clearIntervalFn(centralDriver);centralDriver=null;}
  dynamicRegistry?.stop();
  stopping=(async()=>{try{await supervisor.stop();}finally{halted=true;authority.stop?.();await centralBusy?.catch(()=>{});await authority.drain?.();}})();return stopping;
 }
 return {start,tick,applyRegistry,stop,state:supervisor.state,stopped:supervisor.stopped,
  stats:()=>({...counts}),admit:(s,event)=>rooms.get(s)?.admit(event)??Promise.resolve(null),
  receive:(s,event)=>rooms.get(s)?.receive(event)??Promise.resolve(null),
  alert:(s,event)=>rooms.get(s)?.alert(event)??Promise.resolve(null),
  receipt:(s,data)=>rooms.get(s)?.receipt(data)??Promise.resolve(null)};
}

