import makeWASocket,{useMultiFileAuthState,DisconnectReason,Browsers,generateMessageIDV2,decryptPollVote,downloadMediaMessage,initAuthCreds,BufferJSON,proto} from '@whiskeysockets/baileys';
import * as baileys from '@whiskeysockets/baileys';
import pino from 'pino';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createSession,phoneKey,createWaiMonitor,createPairingVersion,createWaiReceiveDiagnostics,createWaiStartupBufferGuard} from './session.mjs';
import {createCentral} from './central.mjs';
import {multiPilotTransport} from './multi-pilot.mjs';
import {createPollStore} from './poll-store.mjs';
import {createMenuImageCache} from './menu-media.mjs';
import {loadConfig,defaultConfig,protectDirectory,privateRoot,PRODUCTION_PILOT,pilotDeadline,pilotScheduledStart,createPilotBudget} from './config.mjs';
import {createRemoteStore,useRemoteAuthState} from './remote-auth.mjs';
import {loadLocalConfig,localRoot,startLocalStatus} from './local-config.mjs';
import {provisionLocalBackups,decodeLocalInventory,decodeCentralInventory} from './local-backup.mjs';

// Historic central launchers (including the pinned Termux starter) still work.
// The supervised worker always has IPC; only a direct central launch delegates.
if(!process.send&&!/^local:/.test(process.argv[2]||'')){
 await import('./engine-service.mjs');process.exit(0);
}
process.umask(0o077);
// INICIAR-WAI.cmd → Prueba · INICIAR-WAI-PRODUCCION.cmd → gestlok.com.ar. También acepta la ruta de un JSON importado.
const arg=process.argv[2];
const localMode=/^local:(produccion|prueba)$/.exec(arg||'');
// The obsolete local/respaldo worker is retired, including old trial installers.
// Stay idle and acknowledge the official updater: exiting immediately would make
// its legacy supervisor restart endlessly. Never load a legacy profile, open a
// socket, start telemetry or query Supabase. The new v2 engine is independent.
if(localMode){
 console.log('GESTLOK WAI · respaldo anterior retirado. Instalación y datos conservados.');
 const idleLegacy=setInterval(()=>{},60000);
 const stopLegacy=code=>{clearInterval(idleLegacy);process.exit(code);};
 const signalLegacy=()=>stopLegacy(0),updateLegacy=msg=>{if(msg?.type==='wai-update')stopLegacy(75);};
 process.on('SIGINT',signalLegacy);process.on('SIGTERM',signalLegacy);
 if(process.send){process.on('message',updateLegacy);process.send({type:'wai-ready'},()=>{});}
 await new Promise(()=>{});
}
const configFile=resolve(arg==='produccion'?defaultConfig('produccion'):!arg||arg==='prueba'?defaultConfig('prueba'):arg);
const config=localMode?await loadLocalConfig(localMode[1]):await loadConfig(configFile);
// Pausa de producción solicitada: no iniciar sockets, telemetría, inventario ni RPC.
// Mantener el worker listo para recibir futuras actualizaciones del supervisor.
// La configuración y los directorios de credenciales quedan intactos.
const productionCentral=config.entorno==='produccion'&&config.central&&!config.local;
let productionDeadline=productionCentral?pilotDeadline(PRODUCTION_PILOT):0;
const scheduledPilotStart=productionCentral?pilotScheduledStart(PRODUCTION_PILOT):0;
if(config.entorno==='produccion'&&!productionDeadline){
 console.log('GESTLOK WAI · producción en pausa. Datos y vinculación conservados.');
 const idleTimer=setInterval(()=>{},60000);let startTimer;
 const stopPaused=code=>{clearInterval(idleTimer);if(startTimer)clearTimeout(startTimer);process.exit(code);};
 const signalPaused=()=>stopPaused(0),messagePaused=msg=>{if(msg?.type==='wai-update')stopPaused(75);};
 process.on('SIGINT',signalPaused);process.on('SIGTERM',signalPaused);
 if(process.send){process.on('message',messagePaused);process.send({type:'wai-ready'},()=>{});}
 if(scheduledPilotStart){
  // Keep the same supervised process and private session; do not restart or
  // issue requests before the exact server-authorized start time.
  await new Promise(resolve=>{startTimer=setTimeout(resolve,Math.max(0,scheduledPilotStart-Date.now()));});
  productionDeadline=pilotDeadline(PRODUCTION_PILOT);
  if(productionDeadline){
   clearInterval(idleTimer);process.off('SIGINT',signalPaused);process.off('SIGTERM',signalPaused);
   if(process.send)process.off('message',messagePaused);
  }else await new Promise(()=>{});
 }else await new Promise(()=>{});
}
if(localMode&&process.platform==='win32')startLocalStatus(config);
if(arg==='produccion'&&config.entorno!=='produccion')throw Error('La configuración importada no es de producción.');
const root=await protectDirectory(config.local?localRoot(config.entorno):privateRoot(config.entorno));
const url=new URL(config.url);
const telemetry=createWaiMonitor({environment:config.entorno,role:config.local?'local':config.central?'central':'standalone'});
const monitor=telemetry.report;
const loadCachedMenuImage=createMenuImageCache({environment:config.entorno});
const pairingVersion=createPairingVersion({lookup:baileys.fetchLatestWaWebVersion});
// Leave one of the 100 attempts available for the authenticated cutoff RPC.
const requestBudget=productionDeadline?createPilotBudget({maxCalls:99,maxTotalCalls:99,maxWindowBytes:2*1024*1024,maxTotalBytes:2*1024*1024}):null;
async function remote(name,args,bypassBudget=false){
 if(requestBudget&&!bypassBudget&&productionStopped)throw Error('Piloto WAI detenido para proteger el consumo');
 const ticket=requestBudget&&!bypassBudget?requestBudget.begin():null;
 if(requestBudget&&!bypassBudget&&!ticket){void stopForBudget();throw Error('Piloto WAI detenido para proteger el consumo');}
 const started=Date.now();
 try{const r=await fetch(new URL('/rest/v1/rpc/'+name,url),{method:'POST',headers:{apikey:config.anonKey,Authorization:'Bearer '+config.anonKey,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(7000),redirect:'error'});
 if(!r.ok){if(r.status>=500||r.status===429)monitor('control_unavailable');else if(r.status===401||r.status===403)monitor('control_rejected');throw Object.assign(Error('Control remoto no disponible'),{status:r.status});}
 if(ticket){const raw=await r.text();if(requestBudget.finish(ticket,Buffer.byteLength(raw,'utf8')))void stopForBudget();return JSON.parse(raw);}
 return await r.json();
 }catch(error){if(error?.message!=='Control remoto no disponible')monitor('control_unavailable');throw error;}
 finally{if(Date.now()-started>4000)monitor('control_slow');}
}
// Version the inventory separately: existing installations still receive
// the legacy window while the updated motor can track a larger authorized set.
const rpc=async(s,name,args)=>{
 const payload={p_id:s.id,p_clave:s.key,...args};
 if(name==='gestlok_chat_wai_ensayos_autorizados'){
  try{return await remote(name+'_v2',payload);}
  catch(error){if(error?.status!==404)throw error;}
 }
 return remote(name,payload);
};
// Bounded media stream, not a public image URL. Do not request view-once
// media or re-upload old messages. The server rechecks file signature.
async function receiveAuthorizedImage(message,metadata){
 const mime=metadata?.mimetype;
 const max=2*1024*1024;
 if(!['image/jpeg','image/png','image/webp'].includes(mime)||Number(metadata.fileLength)>max)return null;
 // The proto may carry a URL: allow only WhatsApp's HTTPS media hosts.
 if(metadata.url){
  try{const u=new URL(metadata.url);if(u.protocol!=='https:'||u.username||u.password||u.port&&!['443'].includes(u.port)||!u.hostname.endsWith('.whatsapp.net'))return null;}catch{return null;}
 }
 if(metadata.directPath&&(!metadata.directPath.startsWith('/')||metadata.directPath.startsWith('//')||/[\\\x00-\x20]/.test(metadata.directPath)))return null;
 const stream=await downloadMediaMessage(message,'stream',{options:{signal:AbortSignal.timeout(12000),redirect:'error'}},undefined);
 const chunks=[];let size=0;const timer=setTimeout(()=>stream.destroy(Error('Tiempo de descarga vencido')),12000);
 try{
  for await(const chunk of stream){size+=chunk.length;if(size>max){stream.destroy();return null;}chunks.push(Buffer.from(chunk));}
  if(size<12)return null;
  const bytes=Buffer.concat(chunks,size);
  if(metadata.fileSha256&&!createHash('sha256').update(bytes).digest().equals(Buffer.from(metadata.fileSha256)))return null;
  const actual=bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))?'image/jpeg':bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png':bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'?'image/webp':null;
  return actual===mime?{mime,base64:bytes.toString('base64')}:null;
 }finally{clearTimeout(timer);}
}
function transportFor(s){
 let requestedVersion=null;
 // Preserve recent upserts while WhatsApp reconnects and WAI verifies the line.
 const pendingUpserts=[];
 let pendingMessageCount=0;
 return async({reset,revision,onEvent})=>{
  const path=join(root,s.id);
  await mkdir(path,{recursive:true,mode:0o700});
  const pointer=join(path,'active-directory');
  let sub;
  try{sub=(await readFile(pointer,'utf8')).trim();}catch(e){if(e.code!=='ENOENT')throw e;}
  if(reset||!sub){
   sub=randomUUID();
   await writeFile(pointer,sub,{mode:0o600});
  }
  if(!/^[a-f0-9-]{36}$/.test(sub))throw Error('Directorio de sesión inválido');
  const privateDir=join(path,sub);
  await protectDirectory(privateDir);
  // Servidor central: la sesión vive cifrada en GESTLOK, así la PC y el teléfono de respaldo
  // usan la misma vinculación (solo el equipo con el turno puede usarla).
  let closeOnAuthFailure=null;
  const qa=createWaiReceiveDiagnostics({enabled:productionCentral,log:m=>console.log(m)});
   const remoteStore=(config.central||config.local)?createRemoteStore({hintDir:productionCentral&&!reset?privateDir:null,diagnostic:qa.mark,onUnavailable:()=>{if(closeOnAuthFailure)closeOnAuthFailure();},call:(accion,args)=>remote('gestlok_chat_wai_auth',{p_clave:config.local?config.token:config.centralKey,p_instancia:instance,p_id:s.id,p_accion:accion,...args}),lineId:s.id,centralKey:config.centralKey,encryptionKey:s.encryptionKey}):null;
  if(reset){pendingUpserts.length=0;pendingMessageCount=0;}
  if(remoteStore&&reset)await remoteStore.clear();
  const {state,saveCreds,flush}=remoteStore?await useRemoteAuthState(remoteStore,{deps:{initAuthCreds,BufferJSON,proto},batchKeys:productionCentral,legacyDir:reset||config.local?null:privateDir,logger:m=>console.log('[WAI '+s.id.slice(0,8)+'] '+m)}):await useMultiFileAuthState(privateDir);
  const initial=!productionCentral&&config.enableTestMessages===true&&revision?await rpc(s,'gestlok_chat_wai_ensayos_autorizados',{p_revision:revision,p_activo:false}).catch(()=>null):null;
  const initialGrants=initial?.ensayos||[];
  // Preparar el almacenamiento ANTES de abrir el socket: no perder QR, creds.update ni open mientras se espera una RPC.
  const pollStore=productionCentral?null:createPollStore(privateDir,{kv:remoteStore?.kv('poll')});if(pollStore)await pollStore.prune();
  // Saved sessions also need the current Web protocol when reopening a socket.
  requestedVersion=await pairingVersion()??requestedVersion;
  const version=requestedVersion;
  const sock=makeWASocket({auth:state,logger:pino(productionCentral?{level:'warn',hooks:{logMethod:args=>qa.library(args)}}:{level:'silent'}),browser:Browsers.appropriate('Chrome'),...(version?{version:[...version]}:{}),
    markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false,
    shouldIgnoreJid:jid=>typeof jid==='string'&&(jid.endsWith('@g.us')||jid.endsWith('@broadcast')||jid.endsWith('@newsletter')),
    connectTimeoutMs:15000,defaultQueryTimeoutMs:15000});
  let updating=false,ended=false,verified=false,save=Promise.resolve(),closing=null;
  const pilot=config.enableTestMessages===true?multiPilotTransport({monitor,diagnostic:qa.mark,rpc:(name,args)=>rpc(s,name,args),socket:sock,active:()=>!updating&&!ended&&verified,initialGrants,initialOpen:(config.central||config.local)&&initial?.recepcion_entrante===true,initialRevision:revision,centralAllowed:config.central===true||config.local===true,pollStore,menuImage:loadCachedMenuImage,receiveImage:productionCentral?null:receiveAuthorizedImage,lightweight:productionCentral,immediate:true,decryptVote:productionCentral?null:decryptPollVote,ownJids:()=>[sock.user?.id,sock.user?.lid,state.creds.me?.id,state.creds.me?.lid],newMessageId:()=>generateMessageIDV2(sock.user?.id),logger:m=>console.log('[WAI '+s.id.slice(0,8)+'] '+m)}):null;
  let receptionReady=false,drainingUpserts=false;
  const startupBuffer=createWaiStartupBufferGuard({enabled:productionCentral,events:sock.ev,wire:sock.ws,
   active:()=>!ended&&verified&&!updating&&receptionReady&&sock.ws.isOpen,diagnostic:qa.mark});

  const receiveUpsert=event=>{
   if(ended||!['notify','append'].includes(event?.type))return;
   qa.mark('upsert',event?.messages?.length||0);qa.mark(event.type==='notify'?'upsert_notify':'upsert_append',event?.messages?.length||0);
   if(receptionReady&&verified&&!updating&&!drainingUpserts&&!pendingUpserts.length){qa.mark('upsert_dispatched',event.messages?.length||0);return pilot.receive(event);}
   const cutoff=Date.now()/1000-(productionCentral?690:90);
   const messages=(event.messages??[]).filter(message=>Number.isFinite(Number(message?.messageTimestamp))&&Number(message.messageTimestamp)>=cutoff).slice(-200);
   if(!messages.length)return;
   while(pendingMessageCount+messages.length>200)pendingMessageCount-=pendingUpserts.shift().messages.length;
   qa.mark('upsert_buffered',messages.length);pendingUpserts.push({type:event.type,messages});
   pendingMessageCount+=messages.length;
  };
  const pilotTick=async(revision,snapshot)=>{
   if(!pilot||!await pilot.tick(revision,productionCentral?(snapshot??null):undefined)){receptionReady=false;startupBuffer.ready(false);qa.mark('snapshot_denied');return;}
   receptionReady=true;qa.mark('snapshot_ready');startupBuffer.ready();
   drainingUpserts=true;
   try{
    while(!ended&&verified&&!updating&&pendingUpserts.length){
     const event=pendingUpserts.shift();
     pendingMessageCount-=event.messages.length;
     // In lightweight mode, the verified snapshot provides server time;
     // the worker rejects old events before any admission or send.
     const messages=productionCentral?event.messages:event.messages.filter(message=>Number(message.messageTimestamp)>=Date.now()/1000-90);
     if(messages.length){qa.mark('upsert_dispatched',messages.length);await pilot.receive({...event,messages});}
    }
   }finally{drainingUpserts=false;}
  };
  if(pilot){sock.ev.on('messages.upsert',receiveUpsert);sock.ev.on('messages.update',pilot.receipt);if(!productionCentral){sock.ev.on('contacts.upsert',pilot.contacts);sock.ev.on('contacts.update',pilot.contacts);}}
  // Manual outbox wake is separate from verified connection/lease heartbeats.
  const pendingTimer=pilot&&!productionCentral?setInterval(()=>void pilot.checkPending(),1250):null;
  pendingTimer?.unref?.();
  const close=()=>{
   if(closing)return closing;
   ended=true;verified=false;startupBuffer.stop();if(pendingTimer)clearInterval(pendingTimer);pilot?.reset();
   closing=Promise.resolve().then(async()=>{
    try{sock.end(undefined);}finally{await save.catch(()=>{});await flush?.().catch(()=>{});qa.flush(true);}
   });
   return closing;
  };
  closeOnAuthFailure=()=>{if(!ended){monitor('credentials_save_failed');onEvent({type:'close',retryable:false});void close().catch(()=>{});}};
  sock.ev.on('creds.update',()=>{if(!ended)save=save.then(saveCreds).catch(()=>{monitor('credentials_save_failed');onEvent({type:'close',retryable:false});void close().catch(()=>{});});});
  sock.ev.on('connection.update',update=>{
    if(ended)return;
    if(update.receivedPendingNotifications===true){qa.mark('pending_notifications');startupBuffer.completed();}
    if(update.qr)onEvent({type:'qr',qr:update.qr});
    if(update.connection==='open'){
      qa.mark('socket_open');
      const jid=sock.user?.id||state.creds.me?.id||'';
      const match=/^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(jid);
      verified=!!match&&phoneKey('+'+match[1])===phoneKey(s.number);
      if(verified)startupBuffer.open();
      onEvent({type:'open',number:match?'+'+match[1]:null});
    }
    if(update.connection==='close'){
      verified=false;pilot?.reset();
      const status=update.lastDisconnect?.error?.output?.statusCode;
      if(status!==DisconnectReason.restartRequired){
       // Never log raw WhatsApp errors, QR data, phone numbers or credentials.
       console.log('[WAI] Conexión WhatsApp cerrada · código '+(Number.isInteger(status)&&status>=100&&status<=599?status:'no disponible'));
       if(!state.creds.registered)monitor('whatsapp_connect_failed');
      }
      // Transport failures can close without a status code. Only reuse an
      // already registered session in that case, with the normal retry delay.
      const transientStatus=[DisconnectReason.connectionClosed,DisconnectReason.connectionLost,
        DisconnectReason.timedOut,DisconnectReason.restartRequired,503].includes(status);
      const retryable=transientStatus||(status==null&&state.creds.registered===true);
      onEvent({type:'close',retryable,restartRequired:status===DisconnectReason.restartRequired,loggedOut:status===DisconnectReason.loggedOut});void close().catch(()=>{});
    }
  });
  // Test the authenticated WhatsApp Web transport, not only the Node process or a cached open event.
  const verify=async()=>{
   const active=()=>!ended&&verified&&sock.ws.isOpen;
   if(active()){
    try{
     // A single request can wait for a late reply on the same socket.
     const r=await sock.query({tag:'iq',attrs:{to:'s.whatsapp.net',type:'get',xmlns:'w:p'},content:[{tag:'ping',attrs:{}}]},12000);
     if(active()&&r?.tag==='iq'&&r.attrs?.type==='result')return true;
    }catch{
     // The session controller handles repeated failures and closed sockets.
    }
   }
   receptionReady=false;startupBuffer.ready(false);
   return false;
  };
  return {close,verify,pilotTick,idle:()=>!pilot||pilot.idle(),pauseForUpdate:()=>{updating=true;}};
 };
}
const log=msg=>console.log(config.local?'[WAI Local] '+msg:'[WAI Central] '+msg);
const create=s=>createSession({monitor,id:s.id,number:s.number,immediate:true,transport:transportFor(s),logger:m=>console.log('[WAI '+s.id.slice(0,8)+'] '+m),exchange:report=>rpc(s,productionCentral?'gestlok_chat_wai_senal_ligera_v3':'gestlok_chat_wai_senal_v2',report)});
const instance=randomUUID();
let provisionAt=0,productionStopped=false;
const localInventory=async action=>{
 // Defense in depth: even if a future startup path reaches this function,
 // production backup is parked until a separately reviewed authorization.
 // Never call the historical sync/release endpoint, even at shutdown.
 if(config.entorno==='produccion')return null;
 return decodeLocalInventory(await remote('gestlok_chat_wai_respaldo_sync',{p_token:config.token,p_instancia:instance,p_accion:action==='sincronizar'?'sincronizar_v2':action}),config.privateKey);
};
const centralInventory=async action=>{
 const call=p_accion=>remote('gestlok_chat_wai_central_sync',{p_clave:config.centralKey,p_instancia:instance,p_accion});
 if(productionDeadline&&productionStopped)return null;
 if(action!=='sincronizar')return call(action);
 const result=productionDeadline?await call('sincronizar_v3'):(await call('sincronizar_v2')??await call('sincronizar'));
 // A definitive server-side revocation parks the worker until a reviewed update.
 if(productionDeadline&&result===null)productionStopped=true;
 // Provisioning must not block the five-second heartbeat or the existing commercial lines.
 if(!productionDeadline&&action==='sincronizar'&&result?.ok&&Date.now()>=provisionAt){provisionAt=Date.now()+30000;void provisionLocalBackups(remote,config.centralKey,instance).catch(()=>{});}
 return decodeCentralInventory(result);
};
const central=(config.central||config.local)?createCentral({monitor,inventory:config.local?localInventory:centralInventory,cede:config.local?undefined:id=>centralInventory('ceder:'+id),create,log}):null;
const sessions=central?[]:config.sessions.map(create);
let budgetStopping=false;
async function stopForBudget(){
 if(!requestBudget||budgetStopping)return;
 budgetStopping=true;productionStopped=true;
 console.log('[WAI] Piloto detenido por límite de solicitudes o datos, sin tocar GESTLOK gestión.');
 // One authenticated cutoff RPC, exempt from the local guard. If unavailable,
 // close locally anyway; the lease expires and the server deadline remains.
 try{await remote('gestlok_chat_wai_central_sync',{p_clave:config.centralKey,p_instancia:instance,p_accion:'detener_consumo_v3'},true);}catch{}
 finally{await central?.close().catch(()=>{});}
}

if(config.local){
 console.log('GESTLOK WAI · Conector de la sucursal · '+config.entorno+' · esperando autorización o turno.');
}else if(config.entorno==='produccion'){
 console.log('GESTLOK WAI · PRODUCCIÓN (gestlok.com.ar) · servidor central · altas, pausas y QR desde el panel.');
 console.log('Conexión no oficial de WhatsApp: cada dueño aceptó el riesgo de restricción antes de vincular. Dejá esta PC encendida y con internet.');
}else{
 console.log('GESTLOK WAI · PRUEBA · '+(central?'servidor central de ensayo · altas automáticas':sessions.length+' sesiones de ensayo')+'. Mensajes de prueba: '+(config.enableTestMessages===true?'según autorización':'desactivados'));
 console.log('La conexión no oficial puede ocasionar restricciones. Usá solo líneas de ensayo autorizadas.');
}
const tick=async()=>{if(productionDeadline&&Date.now()>=productionDeadline){void stop(75);return;}if(productionStopped)return;try{if(central){await central.tick();if(!stopping&&!productionStopped)telemetry.heartbeat();}else await Promise.allSettled(sessions.map(s=>s.tick()));}catch{monitor('inventory_unavailable');}};
let stopping=false,updateRequested=false;
// One 25-second control + combined verified signal per line stays within the
// 45-second lease, with margin for network delay. Incoming messages wake independently.
const timer=setInterval(()=>void tick(),productionCentral?25000:8000);
async function stop(code=0){
 if(stopping)return;stopping=true;clearInterval(timer);clearInterval(updateTimer);
 if(central)await central.close();else await Promise.allSettled(sessions.map(s=>s.close()));
 process.exit(code);
}
function tryUpdate(){
 if(!updateRequested||stopping)return;
 if(central){if(!central.prepareUpdate())return;}
 else{if(!sessions.every(s=>s.idle()))return;for(const s of sessions)s.pauseForUpdate();}
 // No new claims after this synchronous pause. Existing jobs have already drained.
 void stop(75);
}
const updateTimer=setInterval(tryUpdate,500);
updateTimer.unref();
if(process.send){
 process.on('message',msg=>{if(msg?.type==='wai-update'){updateRequested=true;tryUpdate();}});
 // The worker loaded its config and initialized its engine; this is not a WhatsApp delivery confirmation.
 process.send({type:'wai-ready'},()=>{});
}
process.on('SIGINT',()=>void stop());process.on('SIGTERM',()=>void stop());
await tick();
