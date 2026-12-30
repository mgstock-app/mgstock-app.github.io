// Explicit pre-paired QA driver; no automatic start, QR, legacy files or production command.
// The gateway enforces a separate narrow five-minute device window, even for a forged config.
import {readFile,lstat,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash,createPublicKey} from 'node:crypto';
import {createCentralRegistry} from './v2-central-registry.mjs';
import {createCommercialQa} from './v2-comercial-transport.mjs';
import {createWaiHttpQaClient} from './v2-http-client-qa.mjs';
import {createQaWaTransport} from './v2-wa-transport.mjs';
import {createDeviceLifecycle} from './v2-device-lifecycle.mjs';
import {createDeviceStateStore} from './v2-device-state.mjs';
import {localEncryptedAuth} from './v2-auth-standalone.mjs';
import {protectQaDirectory} from './v2-private-root.mjs';
import {makeWindowsQaRetireAdapter} from './v2-windows-retire-adapter.mjs';
import {pairOnceQa} from './v2-pairing-qa.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const TOKEN=/^[a-f0-9]{64}$/;
const phone=/^[1-9][0-9]{7,14}$/;
const validId=x=>typeof x==='string'&&UUID.test(x);
const same=(a,b)=>['sucursal','linea','equipo','instancia'].every(k=>a[k]===b[k]);
const validAssignment=a=>a&&['sucursal','linea','equipo','instancia'].every(k=>validId(a[k]))&&phone.test(a.number||'')&&phone.test(a.tester||'')&&a.number!==a.tester&&TOKEN.test(a.token||'');
const allowedQaEndpoint=v=>{
 try{const u=new URL(v);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9]+\.supabase\.co$/.test(u.hostname)&&
   u.hostname!=='vgsepaaewbctjsjcpeta.supabase.co'&&u.pathname==='/functions/v1/gestlok-wai-v2-qa/'&&!u.search&&!u.hash;
 }catch{return false;}
};
export function validateRuntimeQaConfig(c,{now=Date.now(),allowEndpoint=allowedQaEndpoint}={}){
 if(!c||c.version!==1||c.qaOnly!==true||!['central','pc'].includes(c.role)||!allowEndpoint(c.base)||
 !Number.isSafeInteger(c.deadline)||c.deadline<=now||c.deadline-now>300000||
 !Array.isArray(c.devices)||c.devices.length!==1||!c.devices.every(validAssignment)||
 (c.role==='central'&&(!validId(c.central)||!TOKEN.test(c.centralToken||'')))||
 typeof c.publicKey!=='string'||typeof c.publicKeySha256!=='string'||!TOKEN.test(c.publicKeySha256))throw Error('Ensayo aislado no autorizado');
 const key=createPublicKey(c.publicKey);
 if(key.asymmetricKeyType!=='ed25519'||createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex')!==c.publicKeySha256)throw Error('Firma de controlador inválida');
 return {...c,key,devices:c.devices.map(a=>({...a}))};
}
function fixedDirectory(){return process.platform==='win32'?join(process.env.LOCALAPPDATA,'GESTLOK-WAI-V2-QA-State'):join(homedir(),'.gestlok-wai-v2-qa-state');}
async function readExplicitConfig(root){
 const file=join(root,'config.qa.private.json'),st=await lstat(file);
 if(!st.isFile()||st.isSymbolicLink()||st.size>16000||(process.platform!=='win32'&&(st.mode&0o077)))throw Error('Archivo QA inválido');
 return JSON.parse(await readFile(file,'utf8'));
}
export async function createRuntimeQa({config,root,fetchFn=fetch,makeSocket,deps,now=Date.now,mono=()=>performance.now(),log=()=>{},allowEndpoint=allowedQaEndpoint,localUninstall=async()=>false}={}){
 const c=validateRuntimeQaConfig(config,{now:now(),allowEndpoint});
 if(typeof makeSocket!=='function'||!deps||typeof deps.initAuthCreds!=='function')throw Error('Dependencias QA incompletas');
 const dir=await protectQaDirectory(root);
 const devices=new Map(c.devices.map(a=>[a.sucursal,a])),auths=new Map(),openTransports=new Map();
 let controller,closed=false;
 const client=createWaiHttpQaClient({base:c.base,role:c.role,central:c.central,centralToken:c.centralToken,
  fetchFn,tokenFor:s=>{const a=devices.get(s.sucursal);return a&&same(a,s)?a.token:null;}});
 const registry=c.role==='central'?createCentralRegistry({central:c.central,enabled:true}):null;
 const authDir=a=>join(dir,'sesion-'+a.sucursal+'-'+a.equipo);
 async function authReady({assignment,scope}){
  const a=devices.get(assignment.sucursal);if(closed||!a||!same(a,scope))return false;
  if(auths.has(a.sucursal))return true;
  const auth=await localEncryptedAuth({directory:authDir(a),context:'wai-v2:'+a.sucursal+':'+a.equipo,deps,onFailure:()=>void stop()});
  if(auth.state.creds.registered!==true){await auth.close();return false;} // QR is a separate explicitly authorized step
  auths.set(a.sucursal,auth);return true;
 }
 const factory=({assignment,stopMotor})=>{
  const store=createDeviceStateStore({directory:dir,sucursal:assignment.sucursal,equipo:assignment.equipo});
  return createDeviceLifecycle({scope:assignment,publicKey:c.key,load:store.load,save:store.save,stopMotor,
   localUninstall:()=>localUninstall(assignment),now});
 };
 async function openTransport({assignment,scope}){
  const auth=auths.get(assignment.sucursal);if(!auth||closed)throw Error('Sesión no preparada');
  // If socket construction is uncertain, retain the local lock and never reopen automatically.
  openTransports.set(assignment.sucursal,null);
  const socket=await makeSocket(auth.state);
  const transport=await createQaWaTransport({assignment,scope,socket,auth,now,
   onInbound:x=>controller.receive(assignment.sucursal,x),onDelivery:x=>controller.receipt(assignment.sucursal,x)});
  openTransports.set(assignment.sucursal,transport);
  const close=transport.close;
  return {...transport,close:async()=>{const ok=await close();if(ok===true){openTransports.delete(assignment.sucursal);auths.delete(assignment.sucursal);}return ok;}};

 }
 controller=createCommercialQa({enabled:true,qaOnly:true,role:c.role,assignments:c.role==='pc'?c.devices:[],
  dynamicRegistry:registry,registryViaControl:c.role==='central',deadline:c.deadline,mono,wall:now,authority:client,
  authReady,openTransport,deviceLifecycleFactory:factory,report:x=>log(x.stage)});
 async function stop(){
  if(closed)return;closed=true;await controller.stop();client.stop();
  for(const [s,a] of auths){if(!openTransports.has(s))await a.close().catch(()=>{});else log('cierre local pendiente; no reiniciar');}
  log('QA detenido');
 }
 return {start:controller.start,tick:controller.tick,stop,state:controller.state,stats:client.stats,stopped:()=>closed||controller.stopped()};
}
async function main(){
 const flag=process.argv[2];
 if(flag==='--estado'){console.log('WAI V2 QA PREPARADO NO ACTIVO. No se realizaron consultas.');return;}
 if(!['--ejecutar-qa','--vincular-qa'].includes(flag))throw Error('Se requiere una autorización aislada explícita de QA');
 const root=await protectQaDirectory(fixedDirectory()),config=await readExplicitConfig(root);
 const checked=validateRuntimeQaConfig(config);
 const lib=await import('@whiskeysockets/baileys'),pino=(await import('pino')).default;
 const deps={initAuthCreds:lib.initAuthCreds,BufferJSON:lib.BufferJSON,proto:lib.proto};
 const makeSocket=async auth=>lib.default({auth,logger:pino({level:'silent'}),browser:lib.Browsers.appropriate('Chrome'),
  markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false,shouldIgnoreJid:jid=>typeof jid==='string'&&/@(?:g\.us|broadcast|newsletter)$/.test(jid),
  connectTimeoutMs:15000,defaultQueryTimeoutMs:7000});
 if(flag==='--vincular-qa'){
  // Explicit distinct pairing operation, not even reachable on ordinary --estado or --ejecutar-qa.
  const a=checked.devices[0],store=createDeviceStateStore({directory:root,sucursal:a.sucursal,equipo:a.equipo});
  if(await store.load()!==null)throw Error('El equipo ya tiene estado local; no se reemplaza');
  const client=createWaiHttpQaClient({base:checked.base,role:'pc',tokenFor:s=>same(a,s)?a.token:null,maxCalls:3});
  const auth=await localEncryptedAuth({directory:join(root,'sesion-'+a.sucursal+'-'+a.equipo),context:'wai-v2:'+a.sucursal+':'+a.equipo,deps});
  const qr=(await import('./v2-qr.cjs')).default;
  const result=await pairOnceQa({assignment:a,scope:a,authority:client,auth,openSocket:makeSocket,deadline:checked.deadline,
   onQr:value=>{const q=qr(0,'M');q.addData(value);q.make();console.log('Escaneá únicamente con el WhatsApp autorizado. No compartas el QR.');console.log('\x1b[37m\x1b[40m'+q.createASCII(1,4)+'\x1b[0m');},
   provision:async()=>{
    if(process.platform==='win32'){
     const app=join(process.env.LOCALAPPDATA,'GESTLOK-WAI-V2-QA');
     if(resolve(process.execPath).toLowerCase()!==resolve(join(app,'node.exe')).toLowerCase())throw Error('Instalación QA no verificada');
     const uninstaller=join(app,'unins000.exe'),st=await lstat(uninstaller);
     if(!st.isFile()||st.isSymbolicLink())throw Error('Desinstalador no verificado');
     await writeFile(join(root,'uninstaller.sha256'),createHash('sha256').update(await readFile(uninstaller)).digest('hex')+'\n',{mode:0o600});
    }
    await store.provision();
   }});
  console.log('Vinculación QA:',result.estado,'; motor no activo');return;
 }
 const runtime=await createRuntimeQa({config,root,deps,makeSocket,localUninstall:makeWindowsQaRetireAdapter(),log:stage=>console.log('[WAI v2 QA]',stage)});
 let timer=null;const end=async()=>{if(timer!==null)clearInterval(timer);await runtime.stop();console.log('QA terminado',JSON.stringify(runtime.stats()));};
 process.once('SIGINT',()=>void end());process.once('SIGTERM',()=>void end());
 timer=setInterval(()=>{if(runtime.stopped()||Date.now()>=config.deadline||runtime.state().length>0&&runtime.state().every(x=>x.blocked)&&config.role==='pc')void end();},1000);
 if(!runtime.start())await end();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('WAI v2 QA no autorizado o no preparado. No iniciar.');process.exitCode=1;});
