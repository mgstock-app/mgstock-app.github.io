// Stable updater: only versioned engine source from the official HTTPS publication.
// No credentials, user settings, runtime, dependencies or launchers in the bundle.
import {createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,rename,rm,lstat,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export const ENGINE_FILES=Object.freeze(['central.mjs','config.mjs','connector.mjs','local-backup.mjs','local-config.mjs','menu-media.mjs','multi-pilot.mjs','pilot.mjs','poll-store.mjs','remote-auth.mjs','session.mjs']);
export const UPDATE_URL='https://gestlok.com.ar/chat/wai/engine-update.json';
const LIMIT=1024*1024,hash=v=>createHash('sha256').update(v).digest('hex');
const isHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const isRelease=n=>Number.isSafeInteger(n)&&n>0;
const digest=(lock,files)=>hash(JSON.stringify([lock,ENGINE_FILES.map(name=>[name,files[name]])]));
const normalize=s=>s.replace(/\r\n/g,'\n');
async function readSources(root){return Object.fromEntries(await Promise.all(ENGINE_FILES.map(async name=>[name,normalize(await readFile(join(root,name),'utf8'))])));}
export async function buildBundle(root,release,revision=release){
 if(!isRelease(release)||!isRelease(revision))throw Error('Versión de publicación inválida');
 const lock=hash(normalize(await readFile(join(root,'package-lock.json'),'utf8'))),files=await readSources(root);
 return {protocol:1,release,revision,lock,digest:digest(lock,files),files};
}
export function validBundle(value,lock){
 const f=value?.files;
 if(value?.protocol!==1||!isRelease(value.release)||!isRelease(value.revision)||!isHash(value.digest)||value.lock!==lock||!isHash(lock)||!f||typeof f!=='object'||Object.keys(f).length!==ENGINE_FILES.length)return false;
 if(!ENGINE_FILES.every(n=>Object.hasOwn(f,n)&&typeof f[n]==='string'&&f[n].length>0))return false;
 return Buffer.byteLength(JSON.stringify(f))<=LIMIT&&digest(lock,f)===value.digest;
}
function envDir(root,env){if(!['produccion','prueba'].includes(env))throw Error('Entorno inválido');return join(root,'.wai-engine',env);}
export function engineEntry(root,env,version){
 if(!version)return join(root,'connector.mjs');
 if(!isHash(version))throw Error('Versión inválida');
 return join(envDir(root,env),version,'connector.mjs');
}
async function safeDir(dir){await mkdir(dir,{recursive:true,mode:0o700});const s=await lstat(dir);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Directorio de actualización inválido');}
async function fetchBundle(fetcher,etag){
 const r=await fetcher(UPDATE_URL,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{'Accept':'application/json',...(etag?{'If-None-Match':etag}:{})}});
 if(r.status===304)return null;
 if(!r.ok||!r.body||Number(r.headers.get('content-length'))>LIMIT)throw Error('Publicación no disponible');
 const reader=r.body.getReader();let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>LIMIT)throw Error('Publicación demasiado grande');chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});}
 return {bundle:JSON.parse(Buffer.concat(chunks,size).toString('utf8')),etag:r.headers.get('etag')};
}
export async function createUpdater({root,env,fetcher=fetch,log=()=>{},checkSource=path=>exec(process.execPath,['--check',path],{windowsHide:true,timeout:10000})}){
 const baseline=await buildBundle(root,1),dir=envDir(root,env),stateFile=join(dir,'state.json');
 await safeDir(join(root,'.wai-engine'));await safeDir(dir);
 let minimum=0;
 try{const v=Number(await readFile(join(root,'engine-baseline.txt'),'utf8'));if(isRelease(v))minimum=v;}catch{}
 const initial={baseline:baseline.digest,active:null,previous:null,seen:0};
 const ref=v=>v&&isHash(v.digest)&&isRelease(v.release)?{digest:v.digest,release:v.release}:null;
 let state=initial,etag=null;
 try{const s=JSON.parse(await readFile(stateFile,'utf8'));if(s.baseline===baseline.digest&&Number.isSafeInteger(s.seen)&&s.seen>=0)state={...initial,active:ref(s.active),previous:ref(s.previous),seen:s.seen};}catch{}
 async function persist(next){
  const tmp=join(dir,'.state-'+randomUUID());
  try{await writeFile(tmp,JSON.stringify(next),{mode:0o600,flag:'wx'});await rename(tmp,stateFile);state=next;}
  finally{await rm(tmp,{force:true}).catch(()=>{});}
 }
 async function verified(v){
  if(!v)return false;
  try{
   const path=join(dir,v.digest);const s=await lstat(path);if(!s.isDirectory()||s.isSymbolicLink())return false;
   for(const n of ENGINE_FILES){const f=await lstat(join(path,n));if(!f.isFile()||f.isSymbolicLink()||f.size>LIMIT)return false;}
   return digest(baseline.lock,await readSources(path))===v.digest;
  }catch{return false;}
 }
 async function current(){
  if(await verified(state.active))return state.active;
  if(state.active){const previous=await verified(state.previous)?state.previous:null;await persist({...state,active:previous,previous:null});return previous;}
  return null;
 }
 async function check(){
  const result=await fetchBundle(fetcher,etag);if(!result)return null;
  const b=result.bundle;
  if(!validBundle(b,baseline.lock))return null;
  if(b.release<=state.seen||b.revision<minimum){etag=result.etag;return null;}
  if(b.digest===(state.active?.digest??baseline.digest)){await persist({...state,seen:b.release});etag=result.etag;return null;}
  const candidate=ref(b),target=join(dir,b.digest);
  if(!await verified(candidate)){
   const stage=join(dir,'.stage-'+randomUUID());await safeDir(stage);
   try{
    for(const name of ENGINE_FILES)await writeFile(join(stage,name),b.files[name],{mode:0o600,flag:'wx'});
    await Promise.all(ENGINE_FILES.map(name=>checkSource(join(stage,name))));
    // Only replace an invalid cache of this exact hash, never the running engine.
    if(state.active?.digest===candidate.digest||state.previous?.digest===candidate.digest)throw Error('Motor en uso');
    await rm(target,{recursive:true,force:true});
    await rename(stage,target);
   }finally{await rm(stage,{recursive:true,force:true}).catch(()=>{});}
  }
  if(!await verified(candidate))throw Error('Motor no verificado');
  etag=result.etag;return candidate;
 }
 async function prune(extra=null){
  const keep=new Set([state.active?.digest,state.previous?.digest,extra?.digest]);
  for(const name of await readdir(dir))if(isHash(name)&&!keep.has(name))await rm(join(dir,name),{recursive:true,force:true}).catch(()=>{});
 }
 async function commit(v){if(!await verified(v))throw Error('Motor no verificado');await persist({...state,active:v,previous:state.active,seen:Math.max(state.seen,v.release)});await prune();}
 async function reject(v){await persist({...state,seen:Math.max(state.seen,v.release)});await prune();log('Actualización no aplicada. Se conserva la versión anterior.');}
 async function rollback(v){const previous=await verified(state.previous)?state.previous:null;await persist({...state,active:previous,previous:null,seen:Math.max(state.seen,v.release)});await prune();log('Motor anterior recuperado automáticamente.');return previous;}
 return {current,check,commit,reject,rollback,baseline:baseline.digest};
}
