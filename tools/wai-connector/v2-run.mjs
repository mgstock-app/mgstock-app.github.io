// Explicit QA-only entry point. NOT referenced by any production launcher or updater.
import {randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import makeWASocket,{initAuthCreds,BufferJSON,proto,Browsers,fetchLatestWaWebVersion,generateMessageIDV2} from '@whiskeysockets/baileys';
import pino from 'pino';
import {loadConfig,TEST_URL,createPilotBudget,protectDirectory} from './config.mjs';
import {localEncryptedAuth} from './v2-auth.mjs';
import {createFreshEngine} from './v2-engine.mjs';
import {createMenuImageCache} from './menu-media.mjs';
import {phoneKey} from './session.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function checkQa(config,line,number,minutes,flag){
 if(flag!=='--ensayo'||config?.entorno!=='prueba'||config.url!==TEST_URL||config.central!==true||config.testOnly!==true||config.enableTestMessages!==true||!uuid.test(line)||!phoneKey(number)||!Number.isInteger(minutes)||minutes<1||minutes>5)throw Error('Solo se admite una línea de Gestlok Prueba, con ventana de 1–5 minutos. Producción no habilitada.');
}
async function main(){
 const [flag,file,line,number,duration]=process.argv.slice(2);
 if(!file)throw Error('Uso: node v2-run.mjs --ensayo CONFIG_PRIVADA LINE_ID NUMERO MINUTOS');
 const config=await loadConfig(file),minutes=Number(duration);
 checkQa(config,line,number,minutes,flag);
 const started=Date.now(),deadline=started+minutes*60000,instance=randomUUID(),budget=createPilotBudget({maxCalls:60,maxTotalCalls:60,maxWindowBytes:1024*1024,maxTotalBytes:1024*1024});
 const base=await protectDirectory(join(homedir(),'.gestlok-wai-v2-prueba'));
 let engine,timer,cutoff,key=null,stopping=false;
 async function end(){if(stopping)return;stopping=true;clearInterval(timer);clearTimeout(cutoff);await engine?.stop();console.log('[WAI v2] Ensayo detenido. El turno del servidor vence automáticamente.');}
 const auth=await localEncryptedAuth({directory:join(base,line),context:'prueba:'+line,deps:{initAuthCreds,BufferJSON,proto},onFailure:()=>void end()});
 const call=async(name,args)=>{
  if(stopping||Date.now()>=deadline)throw Error('Ventana cerrada');
  const ticket=budget.begin();if(!ticket){void end();throw Error('Límite QA');}
  const res=await fetch(new URL('/rest/v1/rpc/'+name,config.url),{method:'POST',headers:{apikey:config.anonKey,Authorization:'Bearer '+config.anonKey,'Content-Type':'application/json'},body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Error('Control remoto no disponible');
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024*1024){void end();throw Error('Respuesta excede límite');}chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(budget.finish(ticket,size)){void end();throw Error('Límite QA');}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 };
 try{
  engine=createFreshEngine({lineId:line,number,deadline,auth,newMessageId:generateMessageIDV2,report:stage=>console.log('[WAI v2]',stage),menuImage:createMenuImageCache({environment:'prueba'}),lease:async()=>{
   const result=await call('gestlok_chat_wai_central_sync',{p_clave:config.centralKey,p_instancia:instance,p_accion:'sincronizar_v2'});
   if(result?.sessions?.length===1&&result.sessions[0].id===line&&/^[a-f0-9]{64}$/.test(result.sessions[0].key||''))key=result.sessions[0].key;else key=null;
   return key?result:null;
  },signal:args=>call('gestlok_chat_wai_senal_ligera_v3',{p_id:line,p_clave:key,...args}),rpc:(name,args)=>call(name,{p_id:line,p_clave:key,...args}),
  openSocket:async state=>{
   const ver=await fetchLatestWaWebVersion({signal:AbortSignal.timeout(4000)}).catch(()=>null);
   if(stopping||Date.now()>=deadline)throw Error('Ventana cerrada');
   return makeWASocket({auth:state,logger:pino({level:'silent'}),browser:Browsers.appropriate('Chrome'),...(ver?.version?{version:ver.version}:{}),markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false,shouldIgnoreJid:jid=>typeof jid==='string'&&/@(?:g\.us|broadcast|newsletter)$/.test(jid),connectTimeoutMs:15000,defaultQueryTimeoutMs:10000});
  }});
  timer=setInterval(()=>{if(engine.stopped())void end();else void engine.tick();},25000);
  cutoff=setTimeout(()=>void end(),Math.max(0,deadline-Date.now()));
  process.once('SIGINT',()=>void end());process.once('SIGTERM',()=>void end());
  await engine.tick();if(engine.stopped())await end();
 }catch(e){await auth.close();throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('[WAI v2] No se pudo iniciar el ensayo. Revisar configuración privada y autorización.');process.exitCode=1;});
