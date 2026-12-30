// Local, one-store WhatsApp QA lab. Database in RAM, no Supabase URL or calls.
// Deliberately separate from commercial runtime; no activation or invocation by installer.
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {randomUUID,randomBytes,generateKeyPairSync,createHash} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {createWaiQaHttp,createQaHttpRateGate} from './v2-http-qa.mjs';
import {createWaiHttpQaClient} from './v2-http-client-qa.mjs';
import {createRuntimeQa} from './v2-runtime-qa.mjs';
import {pairOnceQa} from './v2-pairing-qa.mjs';
import {localEncryptedAuth} from './v2-auth-standalone.mjs';
import {createDeviceStateStore} from './v2-device-state.mjs';
import {protectQaDirectory} from './v2-private-root.mjs';
const S='gestlok_chat_private',BASE='https://qa.invalid/';
const sqlFiles=['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-central-registry-contract.sql','wai-v2-producer-qa-contract.sql','wai-v2-gateway-qa.sql','wai-v2-pairing-qa.sql'];
const number=v=>typeof v==='string'&&/^[1-9][0-9]{7,14}$/.test(v);
export function makeLocalLabConfig(numberLocal,tester,randomId=randomUUID,secret=()=>randomBytes(32).toString('hex')){
 if(!number(numberLocal)||!number(tester)||numberLocal===tester)throw Error('Se requieren dos números distintos en formato internacional');
 const a={sucursal:randomId(),linea:randomId(),equipo:randomId(),instancia:randomId(),number:numberLocal,tester,token:secret()};
 return {version:1,qaOnly:true,role:'central',central:randomId(),centralToken:secret(),devices:[a]};
}
async function setupDb(db,c,{prepared=false,deadline}={}){
 const a=c.devices[0];await db.exec('create schema '+S+';create role anon;create role authenticated;create role service_role;');
 for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
 await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
 for(const f of sqlFiles)await db.exec(await readFile(new URL(f,import.meta.url),'utf8'));
 const q=(s,p=[])=>db.query(s,p),val=async(s,p=[])=> (await q(s,p)).rows[0].v;
 await q('insert into '+S+'.wai_v2_relevo_lineas values($1,$2,true)',[a.sucursal,a.linea]);
 await q('insert into '+S+".wai_v2_relevo_equipos values($1,$2,'central',encode(sha256(convert_to($3,'UTF8')),'hex'),true,$4)",[a.sucursal,a.equipo,a.token,prepared]);
 await q('select '+S+'.wai_v2_comercial_config_local($1,$2,$3,$4,case when $4 then to_timestamp($5::double precision/1000) else null end)',[a.sucursal,a.linea,a.number,prepared,deadline]);
 await q('insert into '+S+'.wai_v2_policy_qa_local values($1,$2,true,$3,$4,$5,$6)',[a.sucursal,a.tester,
  'PRUEBA WAI Web (sin pedido real): https://example.com/','PRUEBA WAI. Para realizar tu pedido simulado: https://example.com/pedido-prueba','PRUEBA Aviso Retira','PRUEBA Publicidad']);
 await q('insert into '+S+'.wai_v2_policy_qa_contacto(sucursal_id) values($1)',[a.sucursal]);
 await q('insert into '+S+".wai_v2_centrales values($1,encode(sha256(convert_to($2,'UTF8')),'hex'),true,0)",[c.central,c.centralToken]);
 if(prepared){
  await q('select '+S+'.wai_v2_central_asignar($1,$2,$3,$4,$5,$6,$7,true,true)',[c.central,a.sucursal,a.equipo,a.instancia,a.linea,a.number,a.tester]);
  await q('select '+S+'.wai_v2_comercial_config_global(true,to_timestamp($1::double precision/1000))',[deadline]);
 }
 await q('update '+S+'.wai_v2_gateway_qa set sucursal_id=$1,equipo_id=$2,central_id=$3,desde=clock_timestamp(),hasta=to_timestamp($4::double precision/1000) where id',[a.sucursal,a.equipo,c.central,deadline]);
 return {
  centralControl:(k,t,v,req)=>val('select public.gestlok_chat_wai_v2_qa_gateway_central($1,$2,$3,$4::jsonb) v',[k,t,v,JSON.stringify(req)]),
  deviceControl:req=>val('select public.gestlok_chat_wai_v2_qa_gateway_equipo($1::jsonb) v',[JSON.stringify(req)]),
  operation:(s,t,n,d)=>val('select public.gestlok_chat_wai_v2_qa_gateway_operacion($1,$2,$3,$4,$5,$6,$7,$8::jsonb) v',[s.sucursal,s.linea,s.equipo,s.instancia,s.generacion,t,n,JSON.stringify(d)]),
  pair:(s,t,ac,o,n)=>val('select public.gestlok_chat_wai_v2_qa_gateway_parear($1,$2,$3,$4,$5,$6,$7,$8) v',[s.sucursal,s.linea,s.equipo,s.instancia,t,ac,o,n]),
  confirm:async()=>false,requestRetirement:async()=>null
 };
}
export async function createLocalLab({db,config,prepared=false,deadline=Date.now()+240000}={}){
 if(!config||config.qaOnly!==true||config.role!=='central'||config.devices?.length!==1||deadline<=Date.now()||deadline-Date.now()>300000)throw Error('Laboratorio no autorizado');
 const a=config.devices[0];if(!number(a.number)||!number(a.tester)||a.number===a.tester)throw Error('Número inválido');
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const adapter=await setupDb(db,config,{prepared,deadline});
 const handle=createWaiQaHttp({privateKey,rateGate:createQaHttpRateGate(),authenticateAdmin:async()=>null,authorizeAdmin:async()=>false,db:adapter});
 const c={...config,base:BASE,deadline,publicKey:publicKey.export({type:'spki',format:'pem'}),publicKeySha256:createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex')};
 // All "HTTP" is in-process; reject any non-synthetic URL before the handler.
 let calls=0;
 const fetchFn=(url,options)=>{if(new URL(url).origin!=='https://qa.invalid')throw Error('Red prohibida');calls++;return handle(new Request(url,options));};
 return {config:c,fetchFn,stats:()=>({solicitudesLocales:calls,consultasSupabase:0}),close:()=>db.close()};
}
async function main(){
 const mode=process.argv[2];
 if(mode==='--estado'){console.log('Laboratorio WAI inactivo. 0 consultas Supabase.');return;}
 if(!['--vincular-local-qa','--probar-local-qa'].includes(mode))throw Error('Acción no autorizada');
 const input=createInterface({input:process.stdin,output:process.stdout});
 let config,root;
 try{
  const ok=await input.question('Ensayo aislado: solo responde al número tester, máximo 4 minutos. Escribí SI para continuar: ');
  if(ok.trim()!=='SI'){console.log('Cancelado.');return;}
  root=await protectQaDirectory(join(homedir(),'.gestlok-wai-v2-lab'));
  const f=join(root,'lab.private.json');
  if(mode==='--vincular-local-qa'){
   let exists=false;try{await lstat(f);exists=true;}catch(e){if(e.code!=='ENOENT')throw e;}if(exists)throw Error('Laboratorio existente, no se reemplaza');
   const local=(await input.question('Número del WhatsApp exclusivo de ensayo (internacional, sin +): ')).trim();
   const tester=(await input.question('Número tester autorizado (internacional, sin +): ')).trim();
   config=makeLocalLabConfig(local,tester);await writeFile(f,JSON.stringify(config),{flag:'wx',mode:0o600});
  }else{
   const st=await lstat(f);if(!st.isFile()||st.isSymbolicLink()||st.size>10000||(process.platform!=='win32'&&(st.mode&0o077)))throw Error('Config local inválida');config=JSON.parse(await readFile(f,'utf8'));
  }
 }finally{input.close();}
 if(!config)return;
 const {PGlite}=await import('@electric-sql/pglite');
 const lib=await import('@whiskeysockets/baileys'),pino=(await import('pino')).default;
 const deps={initAuthCreds:lib.initAuthCreds,BufferJSON:lib.BufferJSON,proto:lib.proto};
 const makeSocket=async auth=>lib.default({auth,logger:pino({level:'silent'}),browser:lib.Browsers.appropriate('Chrome'),markOnlineOnConnect:false,syncFullHistory:false,
 shouldSyncHistoryMessage:()=>false,shouldIgnoreJid:jid=>typeof jid==='string'&&/@(?:g\.us|broadcast|newsletter)$/.test(jid),connectTimeoutMs:15000,defaultQueryTimeoutMs:7000});
 const db=new PGlite();let lab,runtime,timer;
 try{
  const a=config.devices[0],store=createDeviceStateStore({directory:root,sucursal:a.sucursal,equipo:a.equipo});
  const prepared=mode==='--probar-local-qa';
  if(prepared&&(await store.load())?.estado!=='activo')throw Error('Falta vinculación local autorizada');
  lab=await createLocalLab({db,config,prepared});
  if(!prepared){
   const auth=await localEncryptedAuth({directory:join(root,'sesion-'+a.sucursal+'-'+a.equipo),context:'wai-v2:'+a.sucursal+':'+a.equipo,deps});
   const qr=(await import('./v2-qr.cjs')).default;
   const client=createWaiHttpQaClient({base:BASE,role:'pc',tokenFor:()=>a.token,fetchFn:lab.fetchFn,maxCalls:3});
   const result=await pairOnceQa({assignment:a,scope:a,authority:client,auth,deadline:lab.config.deadline,openSocket:makeSocket,
    onQr:value=>{const q=qr(0,'M');q.addData(value);q.make();console.log('QR exclusivo del laboratorio; no compartir.');console.log('\x1b[37m\x1b[40m'+q.createASCII(1,4)+'\x1b[0m');},
    provision:()=>store.provision()});
   console.log('Resultado vinculación:',result.estado,lab.stats());return;
  }
  runtime=await createRuntimeQa({config:lab.config,root,deps,makeSocket,fetchFn:lab.fetchFn,allowEndpoint:v=>v===BASE,log:stage=>console.log('[LAB WAI]',stage)});
  console.log('LAB WAI. Enviá desde el número tester: Hola y el pedido. Respuesta ficticia, no genera venta.');
  await new Promise(resolveDone=>{
   const finish=()=>{clearInterval(timer);void runtime.stop().then(resolveDone).catch(resolveDone);};
   process.once('SIGINT',finish);process.once('SIGTERM',finish);
   timer=setInterval(()=>{if(runtime.stopped()||Date.now()>=lab.config.deadline)finish();},500);
   if(!runtime.start())finish();
  });
  console.log('LAB terminado.',lab.stats(),runtime.stats());
 }finally{if(timer)clearInterval(timer);await runtime?.stop();if(lab)await lab.close();else await db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('Laboratorio cancelado. No activar WAI producción.');process.exitCode=1;});
