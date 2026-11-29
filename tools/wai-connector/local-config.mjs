import {lstat,readFile,writeFile,rename} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createPrivateKey} from 'node:crypto';
import {PROD_URL,TEST_URL,protectDirectory} from './config.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const environment=e=>{if(!['produccion','prueba'].includes(e))throw Error('Entorno inválido');return e;};
export const localRoot=e=>join(homedir(),'.gestlok-wai-local-'+environment(e));
export const localFile=e=>join(localRoot(e),'equipo.private.json');
export function validateLocalConfig(c){
 const entorno=environment(c?.entorno),url=entorno==='produccion'?PROD_URL:TEST_URL;
 if(c.url!==url||c.centralKey!==undefined||c.central!==undefined||c.sessions!==undefined||c.local!==true)throw Error('Configuración local inválida');
 let claims;try{claims=JSON.parse(Buffer.from(c.anonKey.split('.')[1],'base64url').toString());}catch{throw Error('Clave pública inválida');}
 if(claims.role!=='anon'||claims.ref!==new URL(url).hostname.split('.')[0])throw Error('Solo se admite la clave pública');
 if(!uuid.test(c.deviceId)||!uuid.test(c.sucursal)||!/^[a-f0-9]{64}$/.test(c.token||''))throw Error('Equipo no vinculado');
 const pk=createPrivateKey(c.privateKey);if(pk.asymmetricKeyType!=='rsa'||pk.asymmetricKeyDetails.modulusLength!==2048)throw Error('Llave privada inválida');
 return {entorno,url,anonKey:c.anonKey,local:true,deviceId:c.deviceId,sucursal:c.sucursal,token:c.token,privateKey:c.privateKey,enableTestMessages:true};
}
export async function saveLocalConfig(c){
 const checked=validateLocalConfig(c),root=await protectDirectory(localRoot(c.entorno)),dest=localFile(c.entorno),tmp=join(root,randomUUID()+'.tmp');
 // No overwrite of a previously paired machine.
 try{await lstat(dest);throw Error('Ya existe un equipo vinculado. Revocalo antes de volver a instalar.');}catch(e){if(e.code!=='ENOENT')throw e;}
 await writeFile(tmp,JSON.stringify(checked),{flag:'wx',mode:0o600});await rename(tmp,dest);return dest;
}
export async function loadLocalConfig(e){
 const root=await protectDirectory(localRoot(e)),file=join(root,'equipo.private.json'),s=await lstat(file);
 if(!s.isFile()||s.isSymbolicLink()||(process.platform!=='win32'&&(s.mode&0o077)))throw Error('Archivo privado inválido');
 return validateLocalConfig(JSON.parse(await readFile(file,'utf8')));
}
