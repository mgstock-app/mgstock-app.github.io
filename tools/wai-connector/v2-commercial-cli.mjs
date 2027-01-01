// Commercial central installer entry. Preparation never makes a network call.
// Release pin remains null in draft; no start until signed production release is assembled.
import{readFile,lstat,writeFile,rename}from'node:fs/promises';import{spawn}from'node:child_process';import{join,resolve,dirname}from'node:path';import{homedir}from'node:os';import{pathToFileURL,fileURLToPath}from'node:url';import{randomUUID,randomBytes,createHash}from'node:crypto';import{createInterface}from'node:readline/promises';import{protectQaDirectory}from'./v2-private-root.mjs';import{createCommercialRuntimeDriver,validateCommercialConfig}from'./v2-runtime-commercial.mjs';import{localEncryptedAuth}from'./v2-auth-standalone.mjs';import{createDeviceStateStore}from'./v2-device-state.mjs';import{createWaiHttpCommercialClient}from'./v2-http-client-commercial.mjs';import{pairOnceCommercial}from'./v2-pairing-commercial.mjs';import{makeWindowsCommercialRetireAdapter,manageCommercialStartup}from'./v2-windows-commercial-retire.mjs';
const base='https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-wai-v2/';
const fixedRoot=()=>process.platform==='win32'?join(process.env.LOCALAPPDATA,'GESTLOK-WAI-V2-COMERCIAL-State'):join(homedir(),'.gestlok-wai-v2-comercial-state');
async function readPrivate(p){const s=await lstat(p);if(!s.isFile()||s.isSymbolicLink()||s.size>24000||(process.platform!=='win32'&&(s.mode&0o077)))throw Error('Archivo privado inválido');return JSON.parse(await readFile(p,'utf8'));}
async function atomicPrivate(p,value){const tmp=p+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});await rename(tmp,p);}
export async function prepareCommercialCentral(root){const dir=await protectQaDirectory(root),path=join(dir,'central.private.json');let state;try{state=await readPrivate(path)}catch(e){if(e.code!=='ENOENT')throw e;state={version:2,central:randomUUID(),centralToken:randomBytes(32).toString('hex')};await writeFile(path,JSON.stringify(state),{flag:'wx',mode:0o600});}if(state.version!==2||!/^[a-f0-9]{64}$/.test(state.centralToken||'')||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(state.central||''))throw Error('Estado inválido');return{central:state.central,hash:createHash('sha256').update(state.centralToken).digest('hex')};}
export async function prepareCommercialPc(root){const dir=await protectQaDirectory(root),path=join(dir,'pc.private.json');let state;try{state=await readPrivate(path)}catch(e){if(e.code!=='ENOENT')throw e;state={version:2,equipo:randomUUID(),instancia:randomUUID(),token:randomBytes(32).toString('hex')};await writeFile(path,JSON.stringify(state),{flag:'wx',mode:0o600});}if(state.version!==2||!/^[a-f0-9]{64}$/.test(state.token||'')||!['equipo','instancia'].every(k=>/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(state[k]||'')))throw Error('Estado inválido');return{equipo:state.equipo,instancia:state.instancia,hash:createHash('sha256').update(state.token).digest('hex')};}
async function manifest(){const x=JSON.parse(await readFile(join(dirname(fileURLToPath(import.meta.url)),'v2-commercial-release.json'),'utf8'));if(x?.ready!==true||!/^[a-f0-9]{64}$/.test(x.controllerKeySha256||'')||x.endpoint!==base)throw Error('Versión comercial no publicada');return x;}
// libsignal can log SessionEntry objects including private ratchet keys.
// Silence dependency console methods in the standalone motor, preserving only our own controlled status output.
export function privateMotorConsole(target=console){
 const status=target.log.bind(target),failure=target.error.bind(target);
 for(const name of ['log','info','warn','error','debug','dir','trace','table','assert','group','groupCollapsed','groupEnd'])target[name]=()=>{};
 return {status,failure};
}
// The native release is explicit; never auto-upgrade or silently downgrade.
export async function loadCommercialWaLibrary(release,loader=name=>import(name)){
 const native=release?.nativeButtons===true,lib=await loader(native?'baileys':'@whiskeysockets/baileys');
 if(typeof lib.default!=='function'||typeof lib.initAuthCreds!=='function'||typeof lib.fetchLatestWaWebVersion!=='function'||typeof lib.Browsers?.appropriate!=='function'||!lib.BufferJSON||!lib.proto||(native&&typeof lib.getInteractiveResponse!=='function'))throw Error('Biblioteca WhatsApp incompatible');
 const pollMenus=release?.pollMenus===true;if(pollMenus&&(!native||typeof lib.decryptPollVote!=='function'||typeof lib.generateMessageIDV2!=='function'))throw Error('Biblioteca de votaciones incompatible');
 return {lib,nativeReply:native&&!pollMenus?lib.getInteractiveResponse:null,...(pollMenus?{pollCapability:{decryptVote:lib.decryptPollVote,newMessageId:()=>lib.generateMessageIDV2()}}:{})};
}
// Resolve the live WhatsApp Web version lazily, per process. No Supabase calls,
// no background version polling, no fallback to the incompatible bundled version.
export function createVersionedWaSocket({lib,pino,now=Date.now,log=()=>{}}){
 let cached=null, until=0, pending=null, retryAt=0;
 async function resolveVersion(){
  if(cached&&now()<until)return [...cached];
  if(pending)return pending;
  if(now()<retryAt)throw Error('Versión WhatsApp no disponible; esperá antes de reintentar');
  pending=(async()=>{
   try{
    const r=await lib.fetchLatestWaWebVersion({signal:AbortSignal.timeout(8000)});
    if(r?.isLatest!==true||!Array.isArray(r.version)||r.version.length!==3||!r.version.every(n=>Number.isSafeInteger(n)&&n>0)||r.version[0]!==2||r.version[1]!==3000)throw Error('Versión WhatsApp no confirmada');
    cached=[...r.version];until=now()+1800000;return [...cached];
   }catch{retryAt=now()+60000;log('versión WhatsApp no confirmada; no se abrió conexión');throw Error('Versión WhatsApp no confirmada');}
  })().finally(()=>{pending=null;});
  return pending;
 }
 return async auth=>{
  const version=await resolveVersion();
  const socket=lib.default({version,auth,logger:pino({level:'silent'}),browser:lib.Browsers.appropriate('Chrome'),markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false,shouldIgnoreJid:jid=>typeof jid==='string'&&/@(?:g\.us|broadcast|newsletter)$/.test(jid),connectTimeoutMs:15000,defaultQueryTimeoutMs:7000});
  const closed=u=>{if(u?.connection!=='close')return;const code=u.lastDisconnect?.error?.output?.statusCode;socket.ev.off?.('connection.update',closed);if(Number.isInteger(code))log('WhatsApp desconectado ('+code+')');if(code===405){cached=null;until=0;retryAt=now()+60000;}};
  socket.ev.on('connection.update',closed);return socket;
 };
}
// Explicit administrative recovery: use one authenticated registry read, verify
// the exact local pairing, never start a socket or restore a signed retirement.
export async function recoverCentralControl({config,root,sucursal,equipo,deps,fetchFn=fetch}){
 const valid=x=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x||'');
 if(config.role!=='central'||!valid(sucursal)||!valid(equipo))throw Error('Recuperación de central inválida');
 const store=createDeviceStateStore({directory:root,sucursal,equipo}),old=await store.load();
 if(!old||old.estado!=='apagado'||old.secuencia!==0||old.orden!==null)throw Error('Estado no recuperable');
 const http=createWaiHttpCommercialClient({base:config.base,role:'central',central:config.central,centralToken:config.centralToken,centralTicket:config.centralTicket,maxCalls:1,fetchFn});
 let auth;try{
  const out=await http.control([],{registryVersion:-1,signal:AbortSignal.timeout(7000)});
  const rows=out?.registro?.locales;
  if(out?.registro?.central!==config.central||!(out.controles instanceof Map)||out.controles.size!==0||!Array.isArray(rows))throw Error('No se pudo validar central');
  const r=rows.find(a=>a.sucursal===sucursal&&a.equipo===equipo);
  if(!r||r.revocada!==false||r.autorizada!==false||!http.scopeTicket(r)||!http.scopeToken(r)||!/^[1-9][0-9]{7,14}$/.test(r.number||''))throw Error('Equipo no autorizado o negocio activo');
  auth=await localEncryptedAuth({directory:join(root,'sesion-'+sucursal+'-'+equipo),context:'wai-v2-commercial:'+sucursal+':'+equipo,deps});
  const num=/^([1-9][0-9]{7,14})(?::\d+)?@s\.whatsapp\.net$/.exec(auth.state.creds.me?.id||'')?.[1];
  if(auth.state.creds.registered!==true||num!==r.number)throw Error('Vinculación previa no comprobada');
  await auth.close();auth=null;return await store.recoverUnsignedStop({confirmed:true});
 }finally{await auth?.close();http.stop();}
}
// No implicit retry; an encrypted one-time request can start only after exact local
// persisted credentials, verified by the caller, and a fresh server confirmation.
// First opt-in release is upgrade-only; do not consume a link intent, start QR,
 // claim server activation or recover through an unmetered one-shot client.
export function assertContinuityUpgradeAction(release,flag){
 if(release?.continuityEnabled===true&&['--asistente-pc','--conectar-pc','--enlace-pc','--vincular-pc','--reanudar-pc','--recuperar-central'].includes(flag))throw Error('Continuidad QA solo admite equipos ya vinculados y preparados');
 return true;
}
export async function claimPcStart({linkIntent,config,store,readPairedNumber,activation,persist,now=Date.now}){
 if(!linkIntent||!['qr-auto','manual'].includes(linkIntent.modo)||linkIntent.vence<=now()||config.role!=='pc'||(await store.load())?.estado!=='activo'||await readPairedNumber()!==config.device.number)return false;
 try{const x=await activation.pair(config.device,'activar',{orden:linkIntent.orden,signal:AbortSignal.timeout(7000)});if(x?.estado!=='activado')return false;await persist();return true;}finally{activation.stop();}
}
async function main(){let flag=process.argv[2],linkIntent=null;
 if(flag==='--asistente-pc'||flag==='--detener-asistente-pc'){
  if(process.platform!=='win32'||process.argv.length!==3)throw Error('Asistente Windows inválido');
  const root=await protectQaDirectory(fixedRoot()),bridge=await import('./v2-pc-asistente.mjs');
  if(flag==='--detener-asistente-pc'){await bridge.stopPcAssistant(root);return;}
  assertContinuityUpgradeAction(await manifest(),flag);
  const server=await bridge.startPcAssistant({root,identity:()=>prepareCommercialPc(root),launch:uri=>spawn(process.execPath,[fileURLToPath(import.meta.url),'--enlace-pc',uri],{shell:false,windowsHide:true,stdio:'ignore'})});
  process.once('SIGTERM',()=>void server.close());process.once('SIGINT',()=>void server.close());return;
 }

 if(flag==='--conectar-pc'||flag==='--enlace-pc'){
  if(process.platform!=='win32'||process.argv.length!==(flag==='--enlace-pc'?4:3))throw Error('Vinculación Windows inválida');
  const release=await manifest();assertContinuityUpgradeAction(release,flag);const link=await import('./v2-pc-enlace.mjs'),root=await protectQaDirectory(fixedRoot());
  const intent=flag==='--enlace-pc'?link.parsePcProtocol(process.argv[3]):{tipo:'preparar',local:''};
  if(intent.tipo==='preparar'){
   const identity=await prepareCommercialPc(root),url=await link.preparePcLink({root,identity,local:intent.local});
   const systemRoot=process.env.SystemRoot;if(!systemRoot)throw Error('Windows no disponible');
   const child=spawn(join(systemRoot,'explorer.exe'),[url],{shell:false,detached:true,stdio:'ignore',windowsHide:true});
   await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail)});child.unref();return;
  }
  const identity=await prepareCommercialPc(root);
  linkIntent=await link.consumePcLink({root,payload:intent.payload,identity});flag=linkIntent.modo==='manual'?'--reanudar-pc':'--vincular-pc';
 }
if(['--preparar-continuidad-central','--preparar-continuidad-pc','--autorizar-continuidad-central','--autorizar-continuidad-pc','--autorizar-presupuesto-central','--autorizar-presupuesto-pc'].includes(flag)){
 const release=await manifest();if(release.continuityEnabled!==true||process.argv.length!==3)throw Error('Continuidad no publicada');
 const root=await protectQaDirectory(fixedRoot()),role=flag.endsWith('-pc')?'pc':'central',authPath=join(root,role==='pc'?'autorizacion.pc.private.json':'autorizacion.private.json');
 const config=await readPrivate(authPath);validateCommercialConfig(config,{pinnedKeyHash:release.controllerKeySha256});
 const {openContinuityState}=await import('./v2-continuidad-state.mjs'),state=await openContinuityState({root,role,publicKey:config.publicKey});
 try{if(flag.startsWith('--preparar')){console.log('Código público de continuidad, no activa WhatsApp:');console.log(JSON.stringify(await state.prepare()));return;}
 const rl=createInterface({input:process.stdin,output:process.stdout});try{const baseline=flag.startsWith('--autorizar-presupuesto'),raw=JSON.parse(await rl.question(baseline?'Pegá solo la constancia de presupuesto inicial del panel y presioná Enter: ':'Pegá solo el permiso de continuidad emitido por el panel y presioná Enter: '));if(baseline){await state.importBaseline(raw);console.log('Presupuesto inicial confirmado; no inicia WhatsApp.');}else{await state.importPermit(raw);console.log('Continuidad autorizada; no inicia WhatsApp.');}}finally{rl.close();}
 }finally{await state.close();}return;
 }
if(flag==='--estado'){console.log('WAI V2 COMERCIAL: preparado, sin consultas ni inicio automático.');return;}if(flag==='--preparar-central'){const x=await prepareCommercialCentral(fixedRoot());console.log('Código público de inscripción (no contiene la clave privada):');console.log(JSON.stringify(x));return;}if(flag==='--preparar-pc'||flag==='--preparar-pc-interactivo'){console.log('Código público de la PC:');console.log(JSON.stringify(await prepareCommercialPc(fixedRoot())));if(flag==='--preparar-pc-interactivo'){const rl=createInterface({input:process.stdin,output:process.stdout});try{await rl.question('Copiá el código en Sincronización de WAI. Presioná Enter para cerrar.');}finally{rl.close();}}return;}if(!['--autorizar-central','--ejecutar-central','--recuperar-central','--autorizar-pc','--vincular-pc','--reanudar-pc','--ejecutar-pc','--activar-inicio-pc','--desactivar-inicio-pc'].includes(flag))throw Error('Usá una acción explícita de WAI');if(flag==='--reanudar-pc'&&linkIntent?.modo!=='manual')throw Error('Arranque no autorizado');const release=await manifest();assertContinuityUpgradeAction(release,flag);const root=await protectQaDirectory(fixedRoot()),pc=flag.endsWith('-pc'),state=await readPrivate(join(root,pc?'pc.private.json':'central.private.json'));const authPath=join(root,pc?'autorizacion.pc.private.json':'autorizacion.private.json');
 if(flag==='--autorizar-central'||flag==='--autorizar-pc'){const rl=createInterface({input:process.stdin,output:process.stdout});try{const value=JSON.parse(await rl.question('Pegá únicamente la autorización emitida por tu panel de WAI y presioná Enter: '));if(typeof value.ticket!=='string'||!Number.isSafeInteger(value.expires)||value.expires<=Date.now()||value.expires-Date.now()>86400000||typeof value.publicKey!=='string')throw Error('Autorización inválida');let config;
 if(pc){if(value.equipo!==state.equipo||value.instancia!==state.instancia)throw Error('PC distinta');config={version:2,authorized:true,role:'pc',base,deadline:value.expires,publicKey:value.publicKey,device:{sucursal:value.sucursal,linea:value.linea,equipo:state.equipo,instancia:state.instancia,number:value.number,token:state.token,ticket:value.ticket}};}
 else{if(value.central!==state.central)throw Error('Central distinta');config={version:2,authorized:true,role:'central',base,central:state.central,centralToken:state.centralToken,centralTicket:value.ticket,deadline:value.expires,publicKey:value.publicKey};}
 validateCommercialConfig(config,{pinnedKeyHash:release.controllerKeySha256});
 let guard=null;try{if(release.continuityEnabled===true){const {openContinuityState}=await import('./v2-continuidad-state.mjs');guard=await openContinuityState({root,role:pc?'pc':'central',publicKey:config.publicKey});}await atomicPrivate(authPath,config);}finally{await guard?.close();}
 console.log('Equipo autorizado, todavía apagado.');}finally{rl.close()}return;}

 const value=linkIntent?.authorization;const config=linkIntent?{version:2,authorized:true,role:'pc',base,deadline:value.expires,publicKey:value.publicKey,device:{sucursal:value.sucursal,linea:value.linea,equipo:state.equipo,instancia:state.instancia,number:value.number,token:state.token,ticket:value.ticket}}:await readPrivate(authPath);validateCommercialConfig(config,{pinnedKeyHash:release.controllerKeySha256});const store=pc?createDeviceStateStore({directory:root,sucursal:config.device.sucursal,equipo:config.device.equipo}):null;
 let continuityState=null,keepState=false;
 try{
 if(release.continuityEnabled===true){const {openContinuityState}=await import('./v2-continuidad-state.mjs');continuityState=await openContinuityState({root,role:pc?'pc':'central',publicKey:config.publicKey});if(!linkIntent&&JSON.stringify(await readPrivate(authPath))!==JSON.stringify(config))throw Error('Autorización modificada');if(flag!=='--desactivar-inicio-pc')await continuityState.loadBudget();}
 if(flag==='--desactivar-inicio-pc'){await manageCommercialStartup(false);return;}if(flag==='--activar-inicio-pc'){if((await store.load())?.estado!=='activo')throw Error('PC sin vincular');await manageCommercialStartup(true);console.log('Inicio automático autorizado para WAI PC.');return;}
 if(['--ejecutar-pc','--reanudar-pc'].includes(flag)&&(await store.load())?.estado!=='activo')throw Error('PC sin permiso local');
 const {status}=privateMotorConsole();const {lib,nativeReply,pollCapability}=await loadCommercialWaLibrary(release),pino=(await import('pino')).default;const deps={initAuthCreds:lib.initAuthCreds,BufferJSON:lib.BufferJSON,proto:lib.proto};if(flag==='--recuperar-central'){if(process.argv.length!==5)throw Error('Indicá sucursal y equipo');await recoverCentralControl({config,root,sucursal:process.argv[3],equipo:process.argv[4],deps});status('Control local recuperado. WhatsApp continúa apagado.');return;}const makeSocket=createVersionedWaSocket({lib,pino,log:stage=>status('[WAI]',stage)});if(flag==='--vincular-pc'){
  if(await store.load()!==null)throw Error('Estado de PC ya existente');let orden=linkIntent?.orden;if(!orden){const rl=createInterface({input:process.stdin,output:process.stdout});try{orden=(await rl.question('Pegá el identificador de vinculación mostrado en el panel: ')).trim();}finally{rl.close()}}
  const a=config.device,auth=await localEncryptedAuth({directory:join(root,'sesion-'+a.sucursal+'-'+a.equipo),context:'wai-v2-commercial:'+a.sucursal+':'+a.equipo,deps});const cli=createWaiHttpCommercialClient({base,role:'pc',tokenFor:()=>a.token,ticketFor:()=>a.ticket,maxCalls:8});const result=await pairOnceCommercial({assignment:a,scope:a,orden,authority:cli,auth,openSocket:makeSocket,deadline:Math.min(Date.now()+300000,config.deadline,linkIntent?.vence??Infinity),provision:async()=>{if(process.platform==='win32'){const path=join(process.env.LOCALAPPDATA,'GESTLOK-WAI-V2-COMERCIAL','unins000.exe');await writeFile(join(root,'uninstaller.sha256'),createHash('sha256').update(await readFile(path)).digest('hex')+'\n',{mode:0o600});}if(linkIntent)await atomicPrivate(authPath,config);await store.provision();}});status('Vinculación PC:',result.estado);if(result.estado!=='vinculado_no_activo'||linkIntent?.modo!=='qr-auto')return;
 }
 if(linkIntent&&['qr-auto','manual'].includes(linkIntent.modo)){
  // A fresh authenticated server grant and saved WhatsApp identity are required;
  // do not reuse a revoked/deleted installation or start on a failed pairing.
  const a=config.device,activation=createWaiHttpCommercialClient({base,role:'pc',tokenFor:()=>a.token,ticketFor:()=>a.ticket,maxCalls:1});
  const ok=await claimPcStart({linkIntent,config,store,activation,persist:()=>atomicPrivate(authPath,config),readPairedNumber:async()=>{
    const auth=await localEncryptedAuth({directory:join(root,'sesion-'+a.sucursal+'-'+a.equipo),context:'wai-v2-commercial:'+a.sucursal+':'+a.equipo,deps});
    try{return auth.state.creds.registered===true?/^([1-9][0-9]{7,14})(?::\d+)?@s\.whatsapp\.net$/.exec(auth.state.creds.me?.id||'')?.[1]:null;}finally{await auth.close();}
  }});if(!ok)throw Error('Arranque no autorizado');
 }

 const r=await createCommercialRuntimeDriver({config,root,pinnedKeyHash:release.controllerKeySha256,deps,makeSocket,nativeReply,pollCapability,localUninstall:makeWindowsCommercialRetireAdapter(),disableStartup:()=>manageCommercialStartup(false),continuityEnabled:release.continuityEnabled===true,persistAuthorization:continuityState?(next,old)=>continuityState.persist(next,old):null,dailyBudgetStore:continuityState?{load:continuityState.loadBudget,save:continuityState.saveBudget}:null,log:stage=>status('[WAI]',stage)});let timer=null,stopping=null;function stop(){if(stopping)return stopping;if(timer!==null){clearInterval(timer);timer=null;}stopping=(async()=>{try{await r.stop();status('WAI apagado.',JSON.stringify(r.stats()));}finally{await continuityState?.close();}})();return stopping;}process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());if(!r.start())throw Error('No se inició WAI');keepState=true;timer=setInterval(()=>{if(r.stopped()||Date.now()>=r.authorizationDeadline()||(pc&&r.state().length===1&&r.state().every(s=>s.blocked&&!s.motor)))void stop()},1000);
 }finally{if(!keepState)await continuityState?.close();}}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{process.stderr.write('WAI comercial no autorizado o no publicado. No se inició.\n');process.exitCode=1;});
