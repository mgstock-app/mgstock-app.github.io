// Explicit one-off commercial QA runner. Not a production installer or auto-updater.
// The independent server window and one authorized instance must be armed by administration.
import {homedir} from 'node:os';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import makeWASocket,{initAuthCreds,BufferJSON,proto,Browsers,fetchLatestWaWebVersion,generateMessageIDV2} from '@whiskeysockets/baileys';
import pino from 'pino';
import {loadConfig,PROD_URL,createPilotBudget,protectDirectory} from './config.mjs';
import {localEncryptedAuth} from './v2-auth.mjs';
import {createFreshEngine} from './v2-engine.mjs';
import {createMenuImageCache,createPilotImageLoader} from './menu-media.mjs';
import {phoneKey} from './session.mjs';
import qrcode from './v2-qr.cjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function validatePilot(config,{line,number,tester,instance,deadline},now=Date.now()){
 if(config?.entorno!=='produccion'||config.url!==PROD_URL||config.central!==true||config.testOnly!==false||!uuid.test(line)||!uuid.test(instance)||!phoneKey(number)||!phoneKey(tester)||phoneKey(number)===phoneKey(tester)||!Number.isFinite(deadline)||deadline<=now||deadline-now>300000)throw Error('Ensayo no autorizado');
}
export function drawQr(value){
 const q=qrcode(0,'M');q.addData(value);q.make();
 // Explicit black/white, quiet zone four modules; one printed cell per module pair.
 return '\x1b[37m\x1b[40m'+q.createASCII(1,4)+'\x1b[0m';
}
export function signalV4(call,line,key,args){
 return call('gestlok_chat_wai_senal_ligera_v4',{...args,p_id:line,p_clave:key,p_capacidad:'manual_imagen_v1'});
}
async function main(){
 const [flag,file,line,number,tester,instance,until]=process.argv.slice(2);
 if(flag!=='--piloto-unico'||!file)throw Error('Se requiere autorización de ensayo');
 const config=await loadConfig(file),deadline=Date.parse(until);
 validatePilot(config,{line,number,tester,instance,deadline});
 const base=await protectDirectory(join(homedir(),'.gestlok-wai-v2-pilotos'));
 const budget=createPilotBudget({maxCalls:59,maxTotalCalls:59,maxWindowBytes:1024*1024,maxTotalBytes:1024*1024});
 let engine,timer,cutoff,key=null,stopping=false,owned=false,calls=0,bytes=0,reason='fin',auth;
 const media=createPilotImageLoader({maxBytes:512*1024,maxDownloads:1,allowed:()=>!stopping&&Date.now()<deadline});
 const summary=()=>console.log('[WAI v2] FIN | RPC '+calls+' / 60 | bytes de respuesta '+bytes+' | imagen descargas '+media.stats().downloads+' / 1 · bytes '+media.stats().bytes+' / 524288 | autenticación Supabase 0 | '+reason);
 async function end(why='fin'){
  if(stopping)return;stopping=true;reason=why;clearInterval(timer);clearTimeout(cutoff);
  const stopped=engine?.stop(); // Disable receipt and send immediately, before cutoff RPC.
  // Last request reserved for the authenticated server-side kill switch.
  if(owned&&Date.now()<deadline){try{await call('gestlok_chat_wai_central_sync',{p_clave:config.centralKey,p_instancia:instance,p_accion:'detener_consumo_v3'},true);}catch{}}
  try{await stopped;}finally{summary();}
 }
 const call=async(name,args,kill=false)=>{
  if(!kill&&(stopping||Date.now()>=deadline))throw Error('Ventana cerrada');
  const ticket=kill?null:budget.begin();if(!kill&&!ticket){void end('límite RPC');throw Error('Límite QA');}
  calls++;
  const res=await fetch(new URL('/rest/v1/rpc/'+name,config.url),{method:'POST',headers:{apikey:config.anonKey,Authorization:'Bearer '+config.anonKey,'Content-Type':'application/json'},body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(7000)});
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;bytes+=value.byteLength;if(bytes>1024*1024){void end('límite bytes');throw Error('Respuesta excede límite');}chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(ticket&&budget.finish(ticket,size)){void end('límite bytes');throw Error('Límite QA');}
  if(!res.ok)throw Error('Control remoto no disponible');
  console.log('[WAI v2] RPC '+calls+' / 60 · '+name+(args.p_accion?' / '+args.p_accion:'')+' · '+size+' bytes');
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 };
 const pilotDir=join(base,instance);await mkdir(pilotDir,{mode:0o700});
 auth=await localEncryptedAuth({directory:pilotDir,context:'piloto:'+line+':'+instance,deps:{initAuthCreds,BufferJSON,proto},onFailure:()=>void end('auth local')});
 try{
  engine=createFreshEngine({lineId:line,number,allowedTester:tester,deadline,auth,newMessageId:generateMessageIDV2,report:stage=>console.log('[WAI v2]',stage),
   onQr:qr=>{console.log('Escaneá con WhatsApp del local → Dispositivos vinculados. No compartas este QR.');console.log(drawQr(qr));},
   menuImage:createMenuImageCache({environment:'produccion',loader:media.load,maxEntries:1,maxBytes:512*1024}),lease:async()=>{
    const result=await call('gestlok_chat_wai_central_sync',{p_clave:config.centralKey,p_instancia:instance,p_accion:'sincronizar_v3'});
    if(result?.sessions?.length===1&&result.sessions[0].id===line&&phoneKey(result.sessions[0].number)===phoneKey(number)&&/^[a-f0-9]{64}$/.test(result.sessions[0].key||'')){key=result.sessions[0].key;owned=true;}else key=null;
    return key?result:null;
   },signal:args=>signalV4(call,line,key,args),rpc:(name,args)=>call(name,{p_id:line,p_clave:key,...args}),
   openSocket:async state=>{
    const ver=await fetchLatestWaWebVersion({signal:AbortSignal.timeout(4000)}).catch(()=>null);
    if(stopping||Date.now()>=deadline)throw Error('Ventana cerrada');
    return makeWASocket({auth:state,logger:pino({level:'silent'}),browser:Browsers.appropriate('Chrome'),...(ver?.version?{version:ver.version}:{}),markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false,shouldIgnoreJid:jid=>typeof jid==='string'&&/@(?:g\.us|broadcast|newsletter)$/.test(jid),connectTimeoutMs:15000,defaultQueryTimeoutMs:10000});
   }});
  timer=setInterval(()=>{if(engine.stopped())void end('motor detenido');else void engine.tick();},25000);
  cutoff=setTimeout(()=>void end('ventana vencida'),Math.max(0,deadline-Date.now()));
  process.once('SIGINT',()=>void end('detención manual'));process.once('SIGTERM',()=>void end('detención manual'));
  await engine.tick();if(engine.stopped())await end('motor detenido');
 }catch(e){await auth.close();await end('error');throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('[WAI v2] Ensayo cancelado. Revisar configuración y ventana.');process.exitCode=1;});
