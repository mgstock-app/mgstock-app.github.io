// New connector only. Encrypted device-local session; no remote-auth import or RPC.
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {open,readFile,rename,unlink,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {protectQaDirectory as protectDirectory} from './v2-private-root.mjs';
const MAX=32*1024*1024;
const MAGIC=Buffer.from('WAIV2\x01');
async function privateFile(path) {
 const m=await lstat(path);
 if(!m.isFile()||m.isSymbolicLink()||m.size>MAX||process.platform!=='win32'&&(m.mode&0o077))throw Error('Archivo privado WAI v2 inválido');
 return readFile(path);
}
async function atomic(path,bytes){
 const tmp=path+'.'+randomUUID()+'.tmp';
 const f=await open(tmp,'wx',0o600);
 try{await f.writeFile(bytes);await f.sync();await f.close();await rename(tmp,path);}
 catch(e){await f.close().catch(()=>{});await unlink(tmp).catch(()=>{});throw e;}
}
function encode(key,context,plain){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(context));
 const content=Buffer.concat([c.update(plain),c.final()]);
 return Buffer.concat([MAGIC,iv,c.getAuthTag(),content]);
}
function decode(key,context,raw){
 if(raw.length<MAGIC.length+28||!raw.subarray(0,MAGIC.length).equals(MAGIC))throw Error('Formato de sesión inválido');
 const i=MAGIC.length,d=createDecipheriv('aes-256-gcm',key,raw.subarray(i,i+12));
 d.setAAD(Buffer.from(context));d.setAuthTag(raw.subarray(i+12,i+28));
 return Buffer.concat([d.update(raw.subarray(i+28)),d.final()]);
}
export async function localEncryptedAuth({directory,context,deps,onFailure=()=>{}}){
 await protectDirectory(directory);
 const lockPath=join(directory,'engine.lock'),keyPath=join(directory,'device.key'),sessionPath=join(directory,'session.enc');
 // Never automatically steal a lock: after abnormal shutdown an operator checks the old process.
 let lock=await open(lockPath,'wx',0o600);
 let failed=false,closed=false,tail=Promise.resolve(),key,state,records=new Map();
 const release=async()=>{if(closed)return;closed=true;try{await tail;}finally{await lock.close();await unlink(lockPath);}};
 try{
  await lock.writeFile(String(process.pid));await lock.sync();
  let raw;try{raw=await privateFile(sessionPath);}catch(e){if(e.code!=='ENOENT')throw e;}
  try{key=await privateFile(keyPath);}catch(e){
   if(e.code!=='ENOENT'||raw)throw e;
   key=randomBytes(32);await atomic(keyPath,key);
  }
  if(key.length!==32)throw Error('Clave local inválida');
  const saved=raw?JSON.parse(decode(key,context,raw).toString('utf8'),deps.BufferJSON.reviver):null;
  if(saved&&(!saved.creds||!Array.isArray(saved.keys)))throw Error('Sesión cifrada inválida');
  if(saved)records=new Map(saved.keys);
  const persist=()=>{
   const plain=Buffer.from(JSON.stringify({creds:state.creds,keys:[...records]},deps.BufferJSON.replacer));
   if(plain.length>MAX-100)throw Error('Sesión excede límite local');
   return atomic(sessionPath,encode(key,context,plain));
  };
  const serialize=work=>{
   const job=tail.then(async()=>{if(failed||closed)throw Error('Sesión local cerrada');await work();await persist();});
   tail=job.catch(()=>{if(!failed){failed=true;onFailure();}});
   return job;
  };
  const index=(type,id)=>JSON.stringify([type,id]);
  state={creds:saved?.creds??deps.initAuthCreds(),keys:{
   get:async(type,ids)=>{await tail;if(failed||closed)throw Error('Sesión local cerrada');
    return Object.fromEntries(ids.map(id=>{let v=records.get(index(type,id));if(type==='app-state-sync-key'&&v)v=deps.proto.Message.AppStateSyncKeyData.fromObject(v);return [id,v];}));},
   // Candidate 7.3 key-store enumeration, local only; no records or creds leave device.
   listIds:async function*(type){await tail;if(failed||closed)throw Error('Sesión local cerrada');for(const k of records.keys()){const [t,id]=JSON.parse(k);if(t===type)yield id;}},
   list:async function*(type){await tail;if(failed||closed)throw Error('Sesión local cerrada');for(const [k,value] of records){const [t,id]=JSON.parse(k);if(t===type)yield [id,type==='app-state-sync-key'&&value?deps.proto.Message.AppStateSyncKeyData.fromObject(value):value];}},
   set:data=>serialize(()=>{for(const [type,items] of Object.entries(data))for(const [id,value] of Object.entries(items)){const k=index(type,id);if(value==null)records.delete(k);else records.set(k,value);}})
  }};
  // Persist the fresh credentials before opening any socket.
  if(!raw)await persist();
  return {state,saveCreds:()=>serialize(()=>{}),flush:async()=>{await tail;if(failed)throw Error('Error al guardar sesión local');},close:async()=>{await tail;await release();}};
 }catch(e){await release();throw e;}
}
