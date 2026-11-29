// Windows enrollment for one branch. The graphical launcher sends the code on
// stdin (never on the command line, in logs or in shared files); the console
// mode is kept only for support.
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {hostname} from 'node:os';
import {readFile,lstat} from 'node:fs/promises';
import {localFile,saveLocalConfig} from './local-config.mjs';
import {newLocalIdentity} from './local-backup.mjs';
import {PROD_URL,TEST_URL} from './config.mjs';

export class PairError extends Error{constructor(motivo,message){super(message);this.motivo=motivo;}}
export function parseWindowsCode(code){
 const match=/^([PT])-([a-f0-9]{64})$/.exec(String(code||'').trim());
 if(!match)throw new PairError('codigo','Código inválido o incompleto.');
 return {entorno:match[1]==='P'?'produccion':'prueba',secret:match[2]};
}
export async function pairWindows(code,name,{loadPublic=()=>readFile(new URL('./local-public-config.json',import.meta.url),'utf8').then(JSON.parse),request=fetch,save=saveLocalConfig,exists=async e=>{try{await lstat(localFile(e));return true;}catch(err){if(err.code!=='ENOENT')throw err;return false;}},identityFactory=newLocalIdentity,machine=hostname}={}){
 const {entorno,secret}=parseWindowsCode(code);
 const config=(await loadPublic())[entorno],expected=entorno==='produccion'?PROD_URL:TEST_URL;
 // The trial edition only carries the Prueba configuration.
 if(!config)throw new PairError('entorno','Este instalador no admite ese entorno.');
 let claims;try{claims=JSON.parse(Buffer.from(config.anonKey.split('.')[1],'base64url').toString());}catch{claims=null;}
 if(config.url!==expected||claims?.role!=='anon'||claims.ref!==new URL(expected).hostname.split('.')[0])throw new PairError('config','Configuración pública de instalador inválida.');
 if(await exists(entorno))throw new PairError('vinculado','Esta PC ya está vinculada a un local en este entorno. No se reemplazó la configuración.');
 const label=(String(name||'').trim()||machine()||'PC').slice(0,80);
 const identity=identityFactory();
 let response;
 try{
  response=await request(config.url+'/rest/v1/rpc/gestlok_chat_wai_respaldo_vincular',{method:'POST',headers:{apikey:config.anonKey,Authorization:'Bearer '+config.anonKey,'Content-Type':'application/json'},body:JSON.stringify({p_codigo:secret,p_token:identity.token,p_publica:identity.publicKey,p_nombre:label}),redirect:'error',signal:AbortSignal.timeout(12000)});
 }catch{throw new PairError('red','No hay conexión con GESTLOK. Revisá internet y probá de nuevo.');}
 const d=response.ok?await response.json().catch(()=>null):null;
 if(d?.error==='equipo_existente')throw new PairError('ocupado','Ya existe un equipo autorizado para este local. Revocá el anterior desde WAI primero.');
 if(!d?.id||!d.sucursal||(d.tipo!==undefined&&d.tipo!=='windows'))throw new PairError('vencido','Código vencido, usado o local no habilitado. Generá otro código desde WAI.');
 if(d.aprobado!==true)throw new PairError('noautorizado','No se confirmó la autorización automática. Revisá el equipo en WAI antes de generar otro código.');
 await save({...config,entorno,local:true,deviceId:d.id,sucursal:d.sucursal,token:identity.token,privateKey:identity.privateKey});
 return entorno;
}

const direct=process.argv[1]&&/local-setup\.mjs$/.test(process.argv[1]);
if(direct&&process.argv[2]==='--stdin'){
 // Bounded JSON from the launcher; only fixed markers are printed.
 try{
  let input='';for await(const chunk of process.stdin){input+=chunk.toString();if(input.length>1024)throw new PairError('codigo','Entrada inválida.');}
  let data;try{data=JSON.parse(input);}catch{throw new PairError('codigo','Entrada inválida.');}
  const e=await pairWindows(data?.codigo,data?.nombre);
  process.stdout.write('GESTLOK_PAIRED:'+e+'\n');
 }catch(e){process.stdout.write('GESTLOK_PAIR_FAILED:'+(e instanceof PairError?e.motivo:'error')+'\n');process.exitCode=1;}
}else if(direct){
 const io=createInterface({input:stdin,output:stdout});
 try{
  console.log('GESTLOK WAI · Servidor de respaldo de tu local (sin acceso global)');
  console.log('Ingresá a WAI → Ajustes → Sincronización y descarga. Generá un código para esta sucursal.');
  const code=(await io.question('Código de vinculación: ')).trim();
  const name=(await io.question('Nombre de esta PC (Enter para '+hostname()+'): ')).trim();
  await pairWindows(code,name);
  console.log('Equipo vinculado y autorizado automáticamente. No requiere aprobación adicional.');
  console.log('Se inicia automáticamente con tu sesión de Windows.');
 }catch(e){console.error(e.message);process.exitCode=1;}
 finally{io.close();}
}
