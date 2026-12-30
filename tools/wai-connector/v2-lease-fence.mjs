// Draft QA transport guard. Does not open sockets, fetch, register or invoke legacy APIs.
// A new generation requires a new guard after the previous socket has fully closed.
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function createLeaseFence({mono=()=>performance.now(),wall=Date.now,onStop=()=>{},marginMs=15000}={}){
 if(!Number.isSafeInteger(marginMs)||marginMs<10000||marginMs>=45000)throw Error('Margen de seguridad inválido');
 let pending=null,current=null,closed=false,stopPromise=null,releasePromise=null,lastGeneration=null;
 function stop(reason='turno perdido'){
  if(stopPromise)return stopPromise;
  // Invalidate synchronously; callers may no longer dispatch, including during close.
  lastGeneration=current?.generacion??lastGeneration;closed=true;pending=null;current=null;
  stopPromise=Promise.resolve().then(()=>onStop(reason)).then(()=>true,()=>false);
  return stopPromise;
 }
 function remaining(){
  if(closed||!current)return 0;
  const remaining=Math.min(current.untilMono-mono(),current.untilWall-wall());
  if(remaining<=0){void stop('turno vencido');return 0;}
  return remaining;
 }
 function begin(){
  if(closed||pending)return null;
  if(current&&!remaining())return null;
  pending=Object.freeze({startMono:mono(),startWall:wall(),generacion:current?.generacion??null});
  return pending;
 }
 function accept(request,response){
  if(closed||!request||pending!==request)return false;
  pending=null;
  if(current&&!remaining())return false;
  if(response?.estado==='espera'&&!current)return false; // passive standby: no socket to stop
  if(response?.estado!=='titular'||!uuid.test(response.generacion||'')||
    !Number.isSafeInteger(response.lease_ms)||response.lease_ms>45000||response.lease_ms<=marginMs||
    (current&&response.generacion!==current.generacion)){
   void stop('turno rechazado');return false;
  }
  const duration=response.lease_ms-marginMs;
  // Start of request, not its receipt: network delay must shorten usable local time.
  current={generacion:response.generacion,untilMono:request.startMono+duration,untilWall:request.startWall+duration};
  return remaining()>0;
 }
 function fail(request){if(pending!==request)return;pending=null;if(current)void stop('control sin respuesta');}
 // Every RPC and physical send must call this; callers are responsible for bounding send time
 // below the reserved interval and cancelling transport if the watchdog expires.
 function canSend(minRemainingMs=10000){return Number.isSafeInteger(minRemainingMs)&&minRemainingMs>=0&&remaining()>minRemainingMs;}
 // Called on cede, shutdown or stop. A lost local acknowledgment cannot be interpreted as release.
 function relinquish(release){
  if(releasePromise)return releasePromise;
  const generacion=current?.generacion??lastGeneration;
  if(!generacion)return Promise.resolve(false);
  releasePromise=(async()=>{if(!(await stop('ceder')))return false;
   try{const result=await release(generacion);return result?.estado==='liberado';}catch{return false;}
  })();
  return releasePromise;
 }
 function check(){return remaining()>0;}
 return {begin,accept,fail,canSend,check,remainingMs:remaining,stop,relinquish,closed:()=>closed};
}

