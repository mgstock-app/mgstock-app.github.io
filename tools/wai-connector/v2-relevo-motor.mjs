// Draft adapter around the #862 v2 engine; no network defaults and no QR.
import {createFreshEngine} from './v2-engine.mjs';
import {phoneKey} from './session.mjs';
const operations=new Map([
 ['gestlok_chat_wai_piloto_motor','trabajo'],['gestlok_chat_wai_admitir_entrada','entrada'],['gestlok_chat_wai_aviso_humano','alerta']
]);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function bounded(p,ms){
 let timer;
 return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Cierre sin confirmación')),ms);})]).finally(()=>clearTimeout(timer));
}
export async function createRelevoMotor({assignment,scope,fence,deadline,allowed,authFactory,openSocket,transport,newMessageId=()=>null,report=()=>{},wall=Date.now,closeTimeoutMs=10000}){
 if(typeof authFactory!=='function'||typeof openSocket!=='function'||typeof transport?.signal!=='function'||typeof transport?.business!=='function'||
 typeof allowed!=='function'||!Number.isFinite(deadline)||deadline<=wall()||deadline-wall()>300000||
 !Number.isFinite(closeTimeoutMs)||closeTimeoutMs<20||closeTimeoutMs>15000||
 !phoneKey(assignment.number)||!phoneKey(assignment.tester)||phoneKey(assignment.number)===phoneKey(assignment.tester)||
 !scope||scope.sucursal!==assignment.sucursal||scope.linea!==assignment.linea||scope.equipo!==assignment.equipo||scope.instancia!==assignment.instancia||
 !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(scope.generacion||''))throw Error('Motor QA inválido');
 const auth=await authFactory(assignment);
 if(auth?.state?.creds?.registered!==true){await auth?.close?.();throw Error('Vinculación previa requerida, sin QR automático');}
 if(!allowed()||!fence.check()){await auth.close();throw Error('Turno no vigente');}
 const currentScope=Object.freeze({...scope});
 let shutdown=false,closingPromise=null,engine,fatal=false;
 const active=()=>!shutdown&&allowed()&&fence.check();
 const rawSockets=new Set(),closes=new Map(),pending=new Set();
 function tracked(call){
  let promise;
  try{promise=Promise.resolve(call());}catch(e){promise=Promise.reject(e);}
  pending.add(promise);
  const remove=()=>pending.delete(promise);
  void promise.then(remove,remove);
  return promise;
 }
 function closeTransport(raw){
  if(closes.has(raw))return closes.get(raw);
  // Baileys end() is async; engine.disconnect() does not await it. This additional barrier
  // waits until the underlying websocket confirms CLOSED, not only "isOpen=false".
  const done=bounded((async()=>{
   await raw.end(undefined);
   const start=performance.now();
   while(raw.ws?.isClosed!==true&&performance.now()-start<closeTimeoutMs)await delay(20);
   if(raw.ws?.isClosed!==true)throw Error('Socket no confirmó cierre');
   rawSockets.delete(raw);
  })(),closeTimeoutMs+25);
  closes.set(raw,done);
  void done.catch(()=>{}); // engine may call end() without awaiting; stop() checks the outcome
  return done;
 }
 const protectedOpen=state=>tracked(async()=>{
  if(!active())throw Error('Turno cerrado');
  // A reconnect cannot open while any previous physical socket is still closing.
  await Promise.all([...closes.values()]);
  if(rawSockets.size)throw Error('Socket anterior no cerrado');
  if(!active())throw Error('Turno cerrado');
  const raw=await openSocket(state);
  if(raw&&typeof raw==='object')rawSockets.add(raw);
  if(typeof raw?.end!=='function'||typeof raw?.sendMessage!=='function'||typeof raw?.ws?.isClosed!=='boolean'){
   if(typeof raw?.end==='function')void closeTransport(raw);
   throw Error('Transporte sin confirmación de cierre');
  }
  if(!active()){await closeTransport(raw);throw Error('Turno cerrado');}
  return new Proxy(raw,{get(target,key){
   if(key==='end')return ()=>{void closeTransport(target);};
   if(key==='sendMessage')return (...args)=>{
    if(!active()||!fence.canSend(10000))return Promise.reject(Error('Margen de envío agotado'));
    return tracked(()=>target.sendMessage(...args));
   };
   if(key==='query')return (...args)=>{
    if(!active()||!fence.canSend(7000))return Promise.reject(Error('Margen de ping agotado'));
    return tracked(()=>target.query(...args));
   };
   if(key==='resyncAppState')return undefined; // never start legacy sync
   const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
  }});
 });
 try{
  engine=createFreshEngine({
   lineId:assignment.linea,number:assignment.number,allowedTester:assignment.tester,deadline,now:wall,auth,
   // Pure in-memory snapshot of supervisor's batch lease. No extra lease RPC from engine events.
   lease:async()=>{
    const remaining=Math.floor(fence.remainingMs()/1000);
    if(!active()||remaining<=1)return null;
    return {ok:true,sessions:[{id:assignment.linea,number:assignment.number}],lease_seconds:Math.min(45,remaining)};
   },
   signal:args=>{
    // Pre-linked devices only. Never expose QR to the coordinator.
    if(!active()||args?.p_qr||!fence.canSend(7000))return Promise.resolve(null);
    return tracked(()=>transport.signal(currentScope,{...args,p_qr:null}));
   },
   rpc:(name,args)=>{
    const operation=operations.get(name);
    if(!operation||!active()||!fence.canSend(7000))return Promise.resolve(null);
    // The production counterpart MUST fence generation/scope in the same database transaction.
    return tracked(()=>transport.business(currentScope,operation,args));
   },
   openSocket:protectedOpen,
   // Handover QA is text-only. Image budget remains in #862; future shared
   // supervisor budget must span generations and devices before enabling media here.
   menuImage:async()=>{throw Error('Imágenes deshabilitadas en ensayo de relevo');},newMessageId,
   onQr:()=>{fatal=true;shutdown=true;report('vinculación_previa_requerida');void engine.stop();},
   report:stage=>{if(['sesion_revocada','numero_incorrecto','auth_local_error','qr_nuevo'].includes(stage))fatal=true;report(stage);}
  });
 }catch(e){await auth.close();throw e;}
 function stop(){
  if(closingPromise)return closingPromise;
  shutdown=true;
  closingPromise=(async()=>{
   try{
    // Immediately block new business dispatch, wait engine closure + all physical closes.
    await bounded(engine.stop(),closeTimeoutMs);
    await bounded(Promise.all([...rawSockets].map(closeTransport)),closeTimeoutMs+25);
    // A pending constructor can complete after stop; it self-closes and must settle first.
    await bounded(Promise.allSettled([...pending]),closeTimeoutMs+25);
    await bounded(Promise.all([...closes.values()]),closeTimeoutMs+25);
    return rawSockets.size===0&&pending.size===0;
   }catch{return false;}
  })();
  return closingPromise;
 }
 return {tick:()=>engine.tick(),stop,stopped:()=>shutdown||engine.stopped(),permanentFailure:()=>fatal,idle:()=>engine.idle()&&pending.size===0};
}
