import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {hostname} from 'node:os';
import {readFile,lstat} from 'node:fs/promises';
import {localFile,saveLocalConfig} from './local-config.mjs';
import {newLocalIdentity} from './local-backup.mjs';
import {PROD_URL,TEST_URL} from './config.mjs';
const io=createInterface({input:stdin,output:stdout});
try{
 console.log('GESTLOK WAI · Servidor de respaldo de tu local (sin acceso global)');
 console.log('Ingresá a WAI → Ajustes → Servidor y vinculación. Generá un código para esta sucursal.');
 const code=(await io.question('Código de vinculación: ')).trim();
 if(!/^[PT]-[a-f0-9]{64}$/.test(code))throw Error('Código inválido o incompleto.');
 const entorno=code.startsWith('P-')?'produccion':'prueba';
 try{await lstat(localFile(entorno));throw Error('Esta PC ya está vinculada a un local en este entorno. No se reemplazó la configuración.');}catch(e){if(e.code!=='ENOENT')throw e;}
 const config=JSON.parse(await readFile(new URL('./local-public-config.json',import.meta.url),'utf8'))[entorno];
 const expected=entorno==='produccion'?PROD_URL:TEST_URL;
 const claims=JSON.parse(Buffer.from(config.anonKey.split('.')[1],'base64url').toString());
 if(config.url!==expected||claims.role!=='anon'||claims.ref!==new URL(expected).hostname.split('.')[0])throw Error('Configuración pública de instalador inválida.');
 const name=(await io.question('Nombre de esta PC (Enter para '+hostname()+'): ')).trim()||hostname();
 const identity=newLocalIdentity();
 const res=await fetch(config.url+'/rest/v1/rpc/gestlok_chat_wai_respaldo_vincular',{method:'POST',headers:{apikey:config.anonKey,Authorization:'Bearer '+config.anonKey,'Content-Type':'application/json'},body:JSON.stringify({p_codigo:code.slice(2),p_token:identity.token,p_publica:identity.publicKey,p_nombre:name.slice(0,80)}),redirect:'error',signal:AbortSignal.timeout(12000)});
 const d=res.ok?await res.json():null;
 if(!d?.id||!d.sucursal)throw Error('Código vencido, usado o local no habilitado. Generá otro código desde WAI.');
 await saveLocalConfig({...config,entorno,local:true,deviceId:d.id,sucursal:d.sucursal,token:identity.token,privateKey:identity.privateKey});
 console.log('Equipo registrado; queda en espera de aprobación de la administradora.');
 console.log('Se inicia automáticamente con tu sesión de Windows. No cierres ni apagues el equipo si debe servir de respaldo.');
}catch(e){console.error(e.message);process.exitCode=1;}
finally{io.close();}
