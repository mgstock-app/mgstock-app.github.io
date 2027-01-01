// Draft commercial central runner. No automatic execution, no old config/session.
// Caller supplies the authorized private configuration, pinned public key and dependencies.
import{join}from'node:path';import{createHash,createPublicKey}from'node:crypto';
import{createActualCentralRegistry}from'./v2-actual-central-registry.mjs';import{createActualCommercialRuntime}from'./v2-actual-commercial-runtime.mjs';import{createWaiHttpCommercialClient}from'./v2-http-client-commercial.mjs';import{createCommercialMediaBudget}from'./v2-commercial-media.mjs';import{createCommercialWaTransport}from'./v2-wa-commercial.mjs';import{pairOnceCommercial}from'./v2-pairing-commercial.mjs';import{createDeviceLifecycle}from'./v2-device-lifecycle.mjs';import{createDeviceStateStore}from'./v2-device-state.mjs';import{localEncryptedAuth}from'./v2-auth-standalone.mjs';import{protectQaDirectory}from'./v2-private-root.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;const TOKEN=/^[a-f0-9]{64}$/;const phone=/^[1-9][0-9]{7,14}$/;
const allowedEndpoint=v=>{try{const u=new URL(v);return u.origin==='https://vgsepaaewbctjsjcpeta.supabase.co'&&u.pathname==='/functions/v1/gestlok-wai-v2/'&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}};
export function validateCommercialConfig(c,{now=Date.now(),allowEndpoint=allowedEndpoint,pinnedKeyHash}={}){
 if(!c||c.version!==2||c.authorized!==true||!['central','pc'].includes(c.role)||!allowEndpoint(c.base)||!Number.isSafeInteger(c.deadline)||c.deadline<=now||c.deadline-now>86400000||!TOKEN.test(pinnedKeyHash||'')||typeof c.publicKey!=='string')throw Error('Configuración comercial no autorizada');
 const key=createPublicKey(c.publicKey);if(key.asymmetricKeyType!=='ed25519'||createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex')!==pinnedKeyHash)throw Error('Firma de controlador no coincide');
 if(c.role==='central'&&(!UUID.test(c.central||'')||!TOKEN.test(c.centralToken||'')||typeof c.centralTicket!=='string'||c.centralTicket.length>800))throw Error('Central no autorizada');
 if(c.role==='pc'&&(!c.device||!['sucursal','linea','equipo','instancia'].every(k=>UUID.test(c.device[k]||''))||!phone.test(c.device.number||'')||!TOKEN.test(c.device.token||'')||typeof c.device.ticket!=='string'||c.device.ticket.length>800))throw Error('PC no autorizada');
 return {...c,key};
}
export async function createCommercialRuntimeDriver({config,root,pinnedKeyHash,fetchFn=fetch,makeSocket,deps,nativeReply=null,pollCapability=null,now=Date.now,mono=()=>performance.now(),allowEndpoint=allowedEndpoint,log=()=>{},localUninstall=async()=>false,disableStartup=async()=>false,openAuth=localEncryptedAuth,setTimer=setInterval,clearTimer=clearInterval,continuityEnabled=false,persistAuthorization=null,dailyBudgetStore=null}={}){
 const c=validateCommercialConfig(config,{now:now(),allowEndpoint,pinnedKeyHash});if(typeof makeSocket!=='function'||!deps||typeof deps.initAuthCreds!=='function')throw Error('Dependencias comerciales incompletas');
 const dir=await protectQaDirectory(root),auths=new Map(),transports=new Map(),pairOrders=new Set();let controller,closed=false,pairTimer=null,pairing=null,pairAbort=null;
 const scopeMatch=s=>c.role==='pc'&&['sucursal','linea','equipo','instancia'].every(k=>c.device[k]===s[k]);
 let continuitySession=null,dailyBudget=null,savedConfig=config;
 if(continuityEnabled===true){const {createDailyBudget}=await import('./v2-continuidad-budget.mjs');if(!dailyBudgetStore)throw Error('Presupuesto diario no autorizado');dailyBudget=await createDailyBudget(dailyBudgetStore);}
 if(continuityEnabled===true){
  const {createContinuitySession}=await import('./v2-continuidad-client.mjs');
  const x=config.continuidad;if(x!=null&&(typeof persistAuthorization!=='function'||Object.keys(x).length!==3||typeof x.credential!=='string'||typeof x.proof!=='string'||!Number.isSafeInteger(x.until)))throw Error('Continuidad no autorizada');
  const central=c.role==='central';
  continuitySession=createContinuitySession({kind:central?'central':'equipo',scope:central?{central:c.central}:c.device,token:central?c.centralToken:c.device.token,ticket:central?c.centralTicket:c.device.ticket,deadline:c.deadline,calendarOnly:x==null,credential:x?.credential,proof:x?.proof,until:x?.until,publicKey:c.key,wall:now,mono,dailyBudget,persist:async change=>{
   if(savedConfig.deadline!==change.oldExpires)return false;
   const next={...savedConfig,deadline:change.deadline,...(central?{centralTicket:change.ticket}:{device:{...savedConfig.device,ticket:change.ticket}})};
   validateCommercialConfig(next,{now:now(),allowEndpoint,pinnedKeyHash});
   if(await persistAuthorization(next,change.oldExpires)!==true)return false;
   savedConfig=next;return true;
  }});
 }
 const deadlineNow=()=>continuitySession?.deadline()??c.deadline;
 const withinAuth=()=>continuitySession?continuitySession.within():now()<c.deadline;
 const client=createWaiHttpCommercialClient({base:c.base,role:c.role,central:c.central,centralToken:c.centralToken,centralTicket:c.centralTicket,fetchFn,continuitySession,dailyBudget,tokenFor:s=>scopeMatch(s)?c.device.token:null,ticketFor:s=>scopeMatch(s)?c.device.ticket:null});
 const mediaBudget=createCommercialMediaBudget({fetchFn,dailyBudget});
 const registry=c.role==='central'?createActualCentralRegistry({central:c.central,enabled:true}):null;
 const authDir=a=>join(dir,'sesion-'+a.sucursal+'-'+a.equipo),storeFor=a=>createDeviceStateStore({directory:dir,sucursal:a.sucursal,equipo:a.equipo});
 const session=a=>openAuth({directory:authDir(a),context:'wai-v2-commercial:'+a.sucursal+':'+a.equipo,deps,onFailure:()=>void stop()});
 async function authReady({assignment:a,scope}){
  if(closed||!client.scopeToken(scope)||!client.scopeTicket(scope))return false;
  if(auths.has(a.sucursal))return true;
  const auth=await session(a);if(auth.state.creds.registered!==true){await auth.close();return false;}auths.set(a.sucursal,auth);return true;
 }
 const lifecycleFactory=({assignment,stopMotor})=>{const store=storeFor(assignment);return createDeviceLifecycle({scope:assignment,publicKey:c.key,load:store.load,save:store.save,stopMotor:async()=>{const result=await stopMotor();if(c.role==='pc')await disableStartup().catch(()=>false);return result;},now,
  // A central slot retirement never uninstalls the whole phone motor or other stores.
  localUninstall:()=>c.role==='pc'?localUninstall(assignment):Promise.resolve(false)});};
 async function openTransport({assignment,scope,canSend}){const auth=auths.get(scope.sucursal);if(!auth||closed)throw Error('Sesión no preparada');transports.set(scope.sucursal,null);const socket=await makeSocket(auth.state);const transport=await createCommercialWaTransport({assignment,scope,socket,auth,authorized:true,canSend,mediaBudget,nativeReply,pollCapability,now,onInbound:x=>controller.receive(scope.sucursal,x),onOverflow:()=>log('recepción saturada; requiere atención'),onDelivery:x=>controller.receipt(scope.sucursal,x)});transports.set(scope.sucursal,transport);return{...transport,close:async()=>{const ok=await transport.close();if(ok){transports.delete(scope.sucursal);auths.delete(scope.sucursal);}return ok;}}}
 controller=createActualCommercialRuntime({enabled:true,authorized:true,role:c.role,assignments:c.role==='pc'?[c.device]:[],authority:client,deadline:c.deadline,authorizationWindow:continuitySession,dailyBudget,mono,wall:now,authReady,openTransport,deviceLifecycleFactory:lifecycleFactory,dynamicRegistry:registry,registryViaControl:c.role==='central',report:x=>log(x.stage),setIntervalFn:setTimer,clearIntervalFn:clearTimer});
 async function drivePairing(){if(continuityEnabled===true||closed||pairing||!registry||!withinAuth())return;const a=registry.pairings().find(x=>x.vence_ms>now()&&!pairOrders.has(x.orden)&&client.scopeToken(x)&&client.scopeTicket(x));if(!a)return;pairOrders.add(a.orden);if(pairOrders.size>30){log('límite de vinculaciones de esta ejecución');return;}if(transports.has(a.sucursal)||controller.state().some(s=>s.sucursal===a.sucursal&&s.titular))return;pairAbort=new AbortController();pairing=(async()=>{let auth;try{const store=storeFor(a);if(await store.load()!==null)return;auth=await session(a);const r=await pairOnceCommercial({assignment:a,scope:a,orden:a.orden,authority:{pair:client.pair},auth,openSocket:makeSocket,deadline:Math.min(a.vence_ms,deadlineNow()),signal:pairAbort.signal,now,provision:()=>store.provision()});log(r.estado);}catch{try{await auth?.close()}catch{}log('vinculación no confirmada');}})().finally(()=>{pairing=null;pairAbort=null;});await pairing;}
 let stopping=null;function stop(){if(stopping)return stopping;closed=true;if(pairTimer!==null){clearTimer(pairTimer);pairTimer=null;}pairAbort?.abort();stopping=(async()=>{await pairing?.catch(()=>{});try{await controller.stop();}finally{client.stop();await client.drain();await mediaBudget.drain();await dailyBudget?.drain();}for(const [s,a]of auths){if(!transports.has(s))await a.close().catch(()=>{});else log('cierre pendiente; no reiniciar');}log('WAI detenido');})();return stopping;}
 return {start(){if(closed||!controller.start())return false;if(registry&&continuityEnabled!==true)pairTimer=setTimer(()=>{if(controller.stopped()||!withinAuth())void stop();else void drivePairing();},1000);return true;},tick:async()=>{await controller.tick();await drivePairing();},stop,authorizationDeadline:deadlineNow,state:controller.state,stats:()=>({...client.stats(),media:mediaBudget.stats()}),stopped:()=>closed||controller.stopped()};
}
