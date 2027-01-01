// Draft commercial supervisor: no endpoint, credentials, service or automatic launch.
// Supplied coordinator must be a new scoped batch transport, not legacy WAI RPCs.
import {createLeaseFence} from './v2-lease-fence.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const scopeOf=a=>({sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia});
export function createCommercialSupervisor({role,assignments,coordinate,createMotor,deadline,mono=()=>performance.now(),wall=Date.now,report=()=>{},setIntervalFn=setInterval,clearIntervalFn=clearInterval,renewMarginMs=12000,fenceMarginMs=12000,dynamic=false,authorizationWindow=null}){
 if(!['central','pc'].includes(role)||(dynamic===true&&role!=='central')||!Array.isArray(assignments)||assignments.length<(dynamic===true?0:1)||assignments.length>30||
 (role==='pc'&&assignments.length!==1)||typeof coordinate!=='function'||typeof createMotor!=='function'||
 !Number.isFinite(deadline)||deadline<=wall()||deadline-wall()>86400000||!Number.isSafeInteger(renewMarginMs)||renewMarginMs<12000||renewMarginMs>20000||!Number.isSafeInteger(fenceMarginMs)||fenceMarginMs<12000||fenceMarginMs>15000)throw Error('Supervisor comercial inválido');
 if(new Set(assignments.map(a=>a.sucursal)).size!==assignments.length||new Set(assignments.map(a=>a.linea)).size!==assignments.length||
 assignments.some(a=>!Object.values(scopeOf(a)).every(v=>uuid.test(v||''))||!/^[1-9][0-9]{7,14}$/.test(a.number||'')))throw Error('Asignación comercial inválida');
 const makeSlot=a=>({a:Object.freeze({...a}),fence:null,motor:null,starting:null,closing:null,generacion:null,due:mono(),blocked:false,removing:false,errors:0});
 const slots=new Map(assignments.map(a=>[a.sucursal,makeSlot(a)]));
 if(authorizationWindow!==null&&(typeof authorizationWindow.within!=='function'||typeof authorizationWindow.deadline!=='function'||authorizationWindow.deadline()!==deadline||!authorizationWindow.within()))throw Error('Ventana de autorización inválida');
 const deadlineMono=mono()+Math.max(0,deadline-wall());
 const withinWindow=()=>authorizationWindow?authorizationWindow.within():wall()<deadline&&mono()<deadlineMono;
 let stopped=false,busy=null,stopping=null,driver=null,reconfiguring=null;
 const note=(s,stage)=>report({sucursal:s.a.sucursal,stage});
 function fenceFor(s){
  return createLeaseFence({mono,wall,marginMs:fenceMarginMs,onStop:async()=>{
   // This is a barrier: a slow constructor and its eventual socket must close before release.
   const motor=s.motor??await s.starting;
   if(motor&&await motor.stop()!==true)throw Error('Cierre de motor no comprobado');
   s.motor=null;
  }});
 }
 function request(s,accion,generacion=null){return {...scopeOf(s.a),accion,generacion};}
 function retry(s,ms=25000){s.due=mono()+Math.max(5000,Math.min(120000,Number.isFinite(ms)?ms:25000));}
 function backoff(s){retry(s,Math.min(120000,25000*2**Math.min(s.errors++,3)));}
 async function stopSlot(s,reason,{permanent=false}={}){
  if(s.closing){await s.closing;return null;}
  s.closing=(async()=>{
   const generation=s.generacion;
   const closed=await s.fence?.stop(reason);
   if(closed!==true&&s.fence){s.blocked=true;note(s,'cierre_no_confirmado');return null;}
   s.fence=null;s.motor=null;s.starting=null;s.generacion=null;
   s.blocked||=permanent;
   note(s,'motor_cerrado');
   return generation?request(s,'liberar',generation):null;
  })();
  try{return await s.closing;}finally{s.closing=null;}
 }
 async function releaseBatch(releases){
  if(!releases.length||!withinWindow())return;
  // Same batching interface as lease renewal; one central call for any number of handoffs.
  // A failed release must simply expire on the authority; never force a different generation.
  try{await coordinate(releases);}catch{/* remotely timed out; no retry storm */}
 }
 async function run(){
  if(stopped)return;
  if(!withinWindow()){await stop({release:false});return;}
  const requests=[],releases=[],pending=new Map();
  for(const s of slots.values()){
   if(s.blocked||s.removing)continue;
   const leaseAlive=s.generacion?s.fence?.check():false;
   if(s.generacion&&(!leaseAlive||s.motor?.stopped())){
    const permanent=s.motor?.permanentFailure?.()===true||(leaseAlive&&s.motor?.stopped()&&typeof s.motor.permanentFailure!=='function');
    const rel=await stopSlot(s,'motor detenido',{permanent});
    // A locally expired turn is never extended or immediately retried.
    if(rel)releases.push(rel);
    backoff(s);
    continue;
   }
   if(s.due>mono())continue;
   s.fence??=fenceFor(s);
   const ticket=s.fence.begin();
   if(!ticket)continue;
   pending.set(s.a.sucursal,{s,ticket});
   requests.push(request(s,s.generacion?'renovar':'solicitar',s.generacion));
  }
  if(!requests.length){await releaseBatch(releases);return;}
  let responses;
  try{responses=await coordinate(requests);}
  catch{
   // One failed batch: invalidate active turns immediately, no extra calls while offline.
   for(const {s,ticket} of pending.values()){
    s.fence?.fail(ticket);
    if(s.generacion)await stopSlot(s,'sin control remoto');
    backoff(s);
   }
   return;
  }
  if(stopped)return;
  if(!withinWindow()){await stop({release:false});return;}
  // Coordinator returns keyed responses, never an ordered list of ambiguous lines.
  if(!(responses instanceof Map)||[...responses.keys()].some(k=>!pending.has(k))){
   // Malformed batch is indistinguishable from failed coordination.
   for(const {s,ticket} of pending.values()){
    s.fence?.fail(ticket);
    if(s.generacion)await stopSlot(s,'control inválido');
    backoff(s);
   }
   return;
  }
  for(const [key,{s,ticket}] of pending){
   if(stopped)break;
   if(s.removing)continue;
   const envelope=responses.get(key);
   const response=envelope&&Object.entries(scopeOf(s.a)).every(([k,v])=>envelope[k]===v)?envelope:null;
   const owned=!!s.generacion;
   if(!s.fence.accept(ticket,response)){
    if(owned){
     const permanent=response?.estado==='deshabilitado'||s.motor?.permanentFailure?.()===true;
     const rel=await stopSlot(s,response?.estado==='ceder'?'ceder':'control denegado',{permanent});
     if(rel&&['ceder','cerrar'].includes(response?.estado))releases.push(rel);
    }else if(s.fence.closed()){
     // No socket was ever opened; discard the failed guard, retry conservatively.
     await stopSlot(s,'autorización denegada',{permanent:response?.estado==='deshabilitado'});
    }
    if(response?.estado==='espera'||response?.estado==='ceder')retry(s,response.retry_ms??25000);else backoff(s);
    continue;
   }
   s.generacion=response.generacion;s.errors=0;
   if(!s.fence.canSend(10000)){retry(s,5000);continue;}
   if(!s.motor){
    const scope={...scopeOf(s.a),generacion:s.generacion};
    s.starting=Promise.resolve().then(()=>createMotor({assignment:s.a,scope,fence:s.fence,deadline:authorizationWindow?.deadline()??deadline,allowed:()=>!stopped&&!s.removing&&!s.blocked&&withinWindow()}));
    try{
     const motor=await s.starting;
     if(!motor||typeof motor.tick!=='function'||typeof motor.stop!=='function'||typeof motor.stopped!=='function')throw Error('Motor inválido');
     s.motor=motor;
    }catch{
     // No valid pairing / constructor: do not keep reserving this local.
     s.starting=null;
     const rel=await stopSlot(s,'motor no preparado',{permanent:true});if(rel)releases.push(rel);
     continue;
    }finally{s.starting=null;}
   }
   if(stopped||s.removing||!s.fence?.check())continue;
   try{await s.motor.tick();}
   catch{
    const rel=await stopSlot(s,'motor no disponible',{permanent:true});if(rel)releases.push(rel);
    continue;
   }
   if(s.motor?.stopped()){
    const permanent=s.motor.permanentFailure?.()!==false;
    const rel=await stopSlot(s,'motor detenido',{permanent});if(rel)releases.push(rel);
    if(!permanent)backoff(s);
    continue;
   }
   // Keep margin for sends; one combined lease and signal control.
   retry(s,Math.min(response.retry_ms??25000,s.fence.remainingMs()-renewMarginMs));
  }
  await releaseBatch(releases);
 }
 // Local-only watchdog must run even when a batch/operation is stuck.
 function watchdog(){
  if(stopped)return false;
  if(!withinWindow()){void stop({release:false});return false;}
  for(const s of slots.values())if(s.generacion&&s.fence&&!s.fence.check())void s.fence.stop('turno vencido');
  return true;
 }
 function tick(){
  if(!watchdog())return Promise.resolve();
  if(reconfiguring)return reconfiguring;
  if(busy)return busy;
  busy=run().finally(()=>{busy=null;});
  return busy;
 }
 function start(){
  if(stopped||driver!==null)return false;
  // Explicit opt-in only; no service, startup or timer when module is imported/created.
  driver=setIntervalFn(()=>{if(watchdog())void tick().catch(()=>{void stop({release:false});});},1000);
  void tick().catch(()=>{void stop({release:false});});
  return true;
 }
 function stop({release=true}={}){
  if(stopping)return stopping;
  stopped=true;
  if(driver!==null){clearIntervalFn(driver);driver=null;}
  stopping=(async()=>{
   // Invalidate all fences synchronously before waiting for slow transports.
   for(const s of slots.values())if(s.fence)void s.fence.stop('fin');
   const releases=(await Promise.all([...slots.values()].map(s=>stopSlot(s,'fin')))).filter(Boolean);
   if(release&&withinWindow())await releaseBatch(releases);
  })();
  return stopping;
 }
 // A versioned, authenticated registry is validated by the caller before invoking this.
 // Reconfigure only the central, never a PC. Existing unchanged rooms keep their lease.
 function reconfigure(next){
  if(dynamic!==true||stopped||reconfiguring||!Array.isArray(next)||next.length>30||
   new Set(next.map(a=>a?.sucursal)).size!==next.length||new Set(next.map(a=>a?.linea)).size!==next.length||
   next.some(a=>!a||!Object.values(scopeOf(a)).every(v=>uuid.test(v||''))||!/^[1-9][0-9]{7,14}$/.test(a.number||'')))return Promise.resolve(false);
  const desired=new Map(next.map(a=>[a.sucursal,a]));
  const same=(a,b)=>['sucursal','linea','equipo','instancia','number','revision'].every(k=>a[k]===b[k]);
  // Invalidate business permission for just the removed/changed rooms before waiting for
  // an in-flight batch. Never release a stale generation; allow its server lease to expire.
  const remove=[...slots.values()].filter(s=>!desired.has(s.a.sucursal)||!same(s.a,desired.get(s.a.sucursal)));
  for(const s of remove)s.removing=true;
  reconfiguring=(async()=>{
   if(busy)try{await busy;}catch{}
   if(stopped||!withinWindow())return false;
   let complete=true;
   for(const s of remove){
    await stopSlot(s,'registro actualizado',{permanent:true});
    if(s.fence||s.motor||s.starting){complete=false;continue;}
    slots.delete(s.a.sucursal);
   }
   if(stopped||!complete)return false;
   for(const [k,a] of desired)if(!slots.has(k))slots.set(k,makeSlot(a));
   return complete;
  })().finally(()=>{reconfiguring=null;});
  return reconfiguring;
 }
 function state(){return [...slots.values()].map(s=>({sucursal:s.a.sucursal,titular:!!s.generacion&&s.fence?.check()===true,blocked:s.blocked,motor:!!s.motor}));}
 return {tick,start,watchdog,stop,state,reconfigure,stopped:()=>stopped};
}

