// Local backups receive only a line-specific encryption key, wrapped to their own
// RSA public key. No centralKey, service role key or other local's credentials.
import {createPublicKey,createPrivateKey,publicEncrypt,privateDecrypt,constants,generateKeyPairSync,randomBytes} from 'node:crypto';
import {lineKey} from './remote-auth.mjs';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const key=/^[a-f0-9]{64}$/;
const options={padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'};
export const newLocalIdentity=()=>({...generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}}),token:randomBytes(32).toString('hex')});
export function wrapLineKey(centralKey,lineId,pem){
 if(!uuid.test(lineId))throw Error('Línea inválida');
 const publicKey=createPublicKey(pem);if(publicKey.asymmetricKeyType!=='rsa'||publicKey.asymmetricKeyDetails.modulusLength!==2048)throw Error('Clave pública inválida');
 return publicEncrypt({key:publicKey,...options},Buffer.from(JSON.stringify({id:lineId,key:lineKey(centralKey,lineId).toString('hex')}))).toString('base64');
}
export function unwrapLineKey(pem,lineId,sobre){
 if(!uuid.test(lineId)||typeof sobre!=='string'||sobre.length!==344)throw Error('Sobre inválido');
 const pk=createPrivateKey(pem);
 const data=JSON.parse(privateDecrypt({key:pk,...options},Buffer.from(sobre,'base64')).toString());
 if(data.id!==lineId||!key.test(data.key))throw Error('Sobre de otra línea');
 return Buffer.from(data.key,'hex');
}
export async function provisionLocalBackups(remote,centralKey,instance){
 const args={p_clave:centralKey,p_instancia:instance};
 const requests=await remote('gestlok_chat_wai_respaldo_provisionar',args);
 if(!Array.isArray(requests))return;
 for(const r of requests){
  if(!uuid.test(r?.dispositivo)||!uuid.test(r?.id))continue;
  try{const sobre=wrapLineKey(centralKey,r.id,r.publica);
   await remote('gestlok_chat_wai_respaldo_provisionar',{...args,p_dispositivo:r.dispositivo,p_id:r.id,p_sobre:sobre});
  }catch{/* Invalid public key or revoked device never interrupts central operation. */}
 }
}
function inventoryKey(value){
 if(typeof value!=='string'||!key.test(value))throw Error('Clave de sesión inválida');
 return Buffer.from(value,'hex');
}
export function decodeCentralInventory(data){
 if(data?.ok!==true||!Array.isArray(data.sessions))return data;
 try{return {...data,sessions:data.sessions.map(s=>({...s,encryptionKey:s.encryption_key==null?undefined:inventoryKey(s.encryption_key)}))};}
 catch{return null;}
}
export function decodeLocalInventory(data,privateKey){
 if(data?.ok!==true||!Array.isArray(data.sessions))return data;
 try{return {...data,sessions:data.sessions.map(s=>({...s,encryptionKey:s.encryption_key==null?unwrapLineKey(privateKey,s.id,s.envelope):inventoryKey(s.encryption_key)}))};}
 catch{return null;}// Fail closed; never start an unverified line.
}
