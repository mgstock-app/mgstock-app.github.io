// Persistent state of the new WAI device only. No network or credentials.
// The installed runner chooses an app-owned directory; never accept a directory from a remote command.
import {mkdir,lstat,open,readFile,rename,unlink,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const states=new Set(['activo','apagado','retiro_pendiente','retirado','cierre_pendiente']);
const valid=s=>s&&states.has(s.estado)&&Number.isSafeInteger(s.secuencia)&&s.secuencia>=0&&(s.orden===null||UUID.test(s.orden||''));
const normalize=s=>({estado:s.estado,secuencia:s.secuencia,orden:s.orden});
export function createDeviceStateStore({directory,sucursal,equipo}={}){
 if(typeof directory!=='string'||!directory||!UUID.test(sucursal||'')||!UUID.test(equipo||''))throw Error('Estado local inválido');
 const base=resolve(directory),path=join(base,'wai-v2-'+sucursal+'-'+equipo+'.json');
 let serial=Promise.resolve();
 const run=f=>{const result=serial.then(f);serial=result.catch(()=>{});return result;};
 async function root(){
  await mkdir(base,{recursive:true,mode:0o700});
  const st=await lstat(base);
  const actual=await realpath(base);
  const samePath=process.platform==='win32'?actual.toLowerCase()===base.toLowerCase():actual===base;
  if(st.isSymbolicLink()||!st.isDirectory()||!samePath)throw Error('Directorio no autorizado');
 }
 async function read(){
  await root();
  try{
   const st=await lstat(path);if(st.isSymbolicLink()||!st.isFile()||st.size>4096)throw Error('Estado local inválido');
   const x=JSON.parse(await readFile(path,'utf8'));
   if(x.version!==1||x.sucursal!==sucursal||x.equipo!==equipo||!valid(x))throw Error('Estado local inválido');
   return normalize(x);
  }catch(e){if(e.code==='ENOENT')return null;throw e;}
 }
 function record(value){return JSON.stringify({version:1,sucursal,equipo,...normalize(value)})+'\n';}
 async function write(value){
  const temp=join(base,'.wai-temp-'+randomUUID());
  let h;
  try{
   h=await open(temp,'wx',0o600);await h.writeFile(record(value),'utf8');await h.sync();await h.close();h=null;
   await rename(temp,path);
  }finally{if(h)await h.close().catch(()=>{});await unlink(temp).catch(()=>{});}
 }
 // Provisioning must be a deliberate new-device enrollment only. No automatic recovery
 // from damaged state or an old revoked identity, and no path received from a server.
 function provision(){return run(async()=>{
  await root();const h=await open(path,'wx',0o600);
  try{await h.writeFile(record({estado:'activo',secuencia:0,orden:null}),'utf8');await h.sync();}
  finally{await h.close();}
  return true;
 });}
 function load(){return run(read);}
 function save(value){return run(async()=>{
  if(!valid(value)||value.estado==='activo')throw Error('No se puede reactivar un equipo automáticamente');
  const old=await read();if(!old||value.secuencia<old.secuencia||(old.estado==='retirado'&&value.estado!=='retirado')||
   (old.estado==='retiro_pendiente'&&!['retiro_pendiente','retirado'].includes(value.estado)))throw Error('Transición local inválida');
  if(value.secuencia===old.secuencia&&value.orden!==old.orden)throw Error('Orden local inválida');
  await write(value);return true;
 });}
 // Explicit recovery of the unsigned local stop caused by the former transient
 // error path. Caller must have freshly checked server authorization and paired auth.
 function recoverUnsignedStop({confirmed=false}={}){return run(async()=>{
  const old=await read();
  if(confirmed!==true||!old||old.estado!=='apagado'||old.secuencia!==0||old.orden!==null)throw Error('Estado no recuperable');
  await write({estado:'activo',secuencia:0,orden:null});return true;
 });}
 return {load,save,provision,recoverUnsignedStop};
}
