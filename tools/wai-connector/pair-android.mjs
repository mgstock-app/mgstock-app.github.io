// Android enrollment: the only input channel is stdin, never command-line
// arguments, logs, shared storage or a global server configuration.
import {readFile,lstat} from 'node:fs/promises';
import {localFile,saveLocalConfig} from './local-config.mjs';
import {newLocalIdentity} from './local-backup.mjs';
import {PROD_URL,TEST_URL} from './config.mjs';
export function parseAndroidCode(code){
 const match=/^A([PT])-([a-f0-9]{64})$/.exec(String(code||'').trim());
 if(!match)throw Error('Código Android inválido.');
 return {entorno:match[1]==='P'?'produccion':'prueba',secret:match[2]};
}
export async function pairAndroid(code,name,{loadPublic=()=>readFile(new URL('./local-public-config.json',import.meta.url),'utf8').then(JSON.parse),request=fetch,save=saveLocalConfig,exists=async e=>{try{await lstat(localFile(e));return true;}catch(err){if(err.code!=='ENOENT')throw err;return false;}},identityFactory=newLocalIdentity}={}){
 const {entorno,secret}=parseAndroidCode(code);
 if(await exists(entorno))throw Error('Este teléfono ya está vinculado. No se reemplazó su configuración.');
 const config=(await loadPublic())[entorno],expected=entorno==='produccion'?PROD_URL:TEST_URL;
 if(!config)throw Error('Esta compilación no admite ese entorno.');
 const claims=JSON.parse(Buffer.from(config.anonKey.split('.')[1],'base64url').toString());
 if(config.url!==expected||claims.role!=='anon'||claims.ref!==new URL(expected).hostname.split('.')[0])throw Error('Configuración pública inválida.');
 const identity=identityFactory();
 const response=await request(config.url+'/rest/v1/rpc/gestlok_chat_wai_respaldo_vincular',{
  method:'POST',headers:{apikey:config.anonKey,Authorization:'Bearer '+config.anonKey,'Content-Type':'application/json'},
  body:JSON.stringify({p_codigo:secret,p_token:identity.token,p_publica:identity.publicKey,p_nombre:(String(name||'Android').trim()||'Android').slice(0,80)}),
  redirect:'error',signal:AbortSignal.timeout(12000)
 });
 const d=response.ok?await response.json():null;
 if(d?.tipo!=='android'||!d.id||!d.sucursal)throw Error('Código vencido, usado o teléfono no autorizado.');
 await save({...config,entorno,local:true,deviceId:d.id,sucursal:d.sucursal,token:identity.token,privateKey:identity.privateKey});
 return entorno;
}
// Read a bounded JSON message from the activity; never echo it.
if(process.argv[1]&&new URL(import.meta.url).pathname.endsWith('/pair-android.mjs')&&process.argv[1].endsWith('/pair-android.mjs')){
 try{
  let input='';for await(const chunk of process.stdin){input+=chunk.toString();if(input.length>1024)throw Error('Entrada inválida.');}
  const {codigo,nombre}=JSON.parse(input);const e=await pairAndroid(codigo,nombre);
  process.stdout.write('GESTLOK_PAIRED:'+e+'\n');
 }catch{process.stdout.write('GESTLOK_PAIR_FAILED\n');process.exitCode=1;}
}
