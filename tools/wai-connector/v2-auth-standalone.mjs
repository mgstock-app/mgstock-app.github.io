// New connector only. Encrypted device-local session; no remote-auth import or RPC.
import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {constants as FS} from 'node:fs';
import {open,readFile,rename,unlink,lstat,link} from 'node:fs/promises';
import {join,resolve} from 'node:path';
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
// The kernel owns exclusivity, so a power failure cannot leave a permanent
// lock. Keep the private on-disk marker for compatibility with old releases
// (which exclusively create engine.lock). Never remove an active legacy lock.
const MARKER_FORMAT='wai-v2-kernel-lock-v1';
function lockAddress(directory){
 const id=createHash('sha256').update(resolve(directory).toLowerCase()).digest('hex');
 return '\\\\.\\pipe\\gestlok-wai-v2-auth-'+id;
}
async function acquireKernelLock(directory){
 if(process.platform==='win32'){
  const server=createServer(socket=>socket.destroy());
  await new Promise((ok,fail)=>{
   server.once('error',fail);
   server.listen({path:lockAddress(directory),exclusive:true},()=>{server.off('error',fail);ok();});
  });
  server.unref();let released=false;
  return async()=>{if(released)return;released=true;await new Promise((ok,fail)=>server.close(e=>e?fail(e):ok()));};
 }
 // util-linux flock on an inherited descriptor locks the same open-file
 // description held by this process. The helper exits immediately; no
 // daemon, polling, socket, or network. The OS releases on parent death.
 if(process.platform!=='linux'&&process.platform!=='android')throw Error('Plataforma no compatible con la exclusión de sesión WAI');
 const path=join(directory,'engine.kernel.lock');
 const file=await open(path,FS.O_CREAT|FS.O_RDWR|FS.O_NOFOLLOW,0o600);
 try{
  const st=await file.stat(),entry=await lstat(path);
  if(!st.isFile()||entry.isSymbolicLink()||st.dev!==entry.dev||st.ino!==entry.ino||(st.mode&0o077)||st.nlink!==1)throw Error('Bloqueo de kernel privado inválido');
  await new Promise((ok,fail)=>{
   const child=spawn('flock',['-n','-E','75','3'],{shell:false,stdio:['ignore','ignore','ignore',file.fd]});
   child.once('error',fail);child.once('exit',code=>{
    if(code===0)ok();else if(code===75)fail(Object.assign(Error('Sesión WAI en uso'),{code:'EADDRINUSE'}));else fail(Error('Bloqueo de kernel no comprobado'));
   });
  });
  // Keep the inode: unlinking it would allow another process to lock a
  // different inode while we still own the original file description.
  let released=false;return async()=>{if(released)return;released=true;await file.close();};
 }catch(e){await file.close();throw e;}
}
function legacyProcessAbsent(pid){
 if(!Number.isSafeInteger(pid)||pid<1||pid>0x7fffffff)return false;
 try{process.kill(pid,0);return false;}catch(e){return e.code==='ESRCH';}
}
export async function acquireSessionLock(directory){
 // Preserve existing behavior on development platforms without either
 // validated kernel mechanism. There is no automatic stale-lock recovery
 // on those platforms; Android/Linux and Windows get the new behavior.
 if(!['win32','linux','android'].includes(process.platform)){
  const path=join(directory,'engine.lock'),file=await open(path,'wx',0o600);
  try{await file.writeFile(String(process.pid));await file.sync();}
  catch(e){await file.close();await unlink(path).catch(()=>{});throw e;}
  let released=false;return async()=>{if(released)return;released=true;await file.close();await unlink(path);};
 }
 const kernelRelease=await acquireKernelLock(directory),path=join(directory,'engine.lock');
 let markerCreated=false;
 const tmp=path+'.'+randomUUID()+'.tmp';
 try{
  try{
   const st=await lstat(path);
   if(!st.isFile()||st.isSymbolicLink()||st.size>256||(process.platform!=='win32'&&(st.mode&0o077)))throw Error('Bloqueo privado WAI inválido');
   const raw=(await readFile(path,'utf8')).trim();
   let old;try{old=JSON.parse(raw);}catch{}
   // A marker from this implementation is stale only if the same kernel
   // lock is acquired. Old versions stored the numeric PID only; if the
   // PID exists, cannot be inspected, or the marker is corrupt, fail closed.
   const ours=old&&typeof old==='object'&&old.formato===MARKER_FORMAT&&Number.isSafeInteger(old.pid)&&old.pid>0;
   const legacy=/^[1-9][0-9]*$/.test(raw)&&legacyProcessAbsent(Number(raw));
   if(!ours&&!legacy)throw Error('Sesión WAI en uso o bloqueo antiguo no verificable');
   await unlink(path);
  }catch(e){if(e.code!=='ENOENT')throw e;}
  // Old processes might race after deleting a stale marker. Exclusive
  // creation means either the old or new process wins, never both.
  // Write a complete marker before exposing it. A crash before link()
  // leaves only a harmless private temp file; link cannot overwrite an
  // old process's lock.
  const markerFile=await open(tmp,'wx',0o600);
  try{await markerFile.writeFile(JSON.stringify({formato:MARKER_FORMAT,pid:process.pid}));await markerFile.sync();}finally{await markerFile.close();}
  await link(tmp,path);markerCreated=true;await unlink(tmp);
  let released=false;
  return async()=>{
   if(released)return;released=true;
   try{await unlink(path);}finally{await kernelRelease();}
  };
 }catch(e){
  try{await unlink(tmp).catch(()=>{});if(markerCreated)await unlink(path).catch(()=>{});}finally{await kernelRelease();}
  throw e;
 }
}
export async function localEncryptedAuth({directory,context,deps,onFailure=()=>{}}){
 await protectDirectory(directory);
 const keyPath=join(directory,'device.key'),sessionPath=join(directory,'session.enc');
 const unlock=await acquireSessionLock(directory);
 let failed=false,closed=false,tail=Promise.resolve(),key,state,records=new Map();
 const release=async()=>{if(closed)return;closed=true;try{await tail;}finally{await unlock();}};
 try{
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
