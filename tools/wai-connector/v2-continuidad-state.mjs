// DRAFT private local state. Explicit one-time proof generation, signed permit
// import, and atomic compare-and-store under kernel lock. No network or timers.
import {createHash,randomBytes,randomUUID,verify,createPublicKey} from'node:crypto';
import {open,readFile,lstat,rename,unlink} from'node:fs/promises';
import {constants as FS} from'node:fs';
import {spawn} from'node:child_process';
import {createServer} from'node:net';
import {join,resolve,dirname} from'node:path';
import {initialDailyBudget,validateDailyBudget} from './v2-continuidad-budget.mjs';
import {protectQaDirectory} from'./v2-private-root.mjs';
const HASH=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest=x=>createHash('sha256').update(x).digest('hex');
const equal=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const publicScope=p=>p.kind==='central'?{kind:p.kind,central:p.central}:{kind:p.kind,sucursal:p.sucursal,equipo:p.equipo};
const principal=c=>c?.role==='central'?{kind:'central',central:c.central,token:c.centralToken}:c?.role==='pc'?{kind:'equipo',sucursal:c.device?.sucursal,equipo:c.device?.equipo,token:c.device?.token}:null;
async function privateRead(file){const s=await lstat(file);if(!s.isFile()||s.isSymbolicLink()||s.size>24000||(process.platform!=='win32'&&(s.mode&0o077)))throw Error('Estado privado inválido');return JSON.parse(await readFile(file,'utf8'));}
async function atomic(file,value){
 const raw=JSON.stringify(value);if(Buffer.byteLength(raw)>24000)throw Error('Estado privado inválido');
 const tmp=file+'.'+randomUUID()+'.tmp';let f;try{f=await open(tmp,'wx',0o600);await f.writeFile(raw);await f.sync();await f.close();f=null;await rename(tmp,file);
  if(process.platform!=='win32'){const dir=await open(dirname(file),'r');try{await dir.sync();}finally{await dir.close();}}
 }finally{await f?.close().catch(()=>{});await unlink(tmp).catch(()=>{});}
}
async function kernelLock(root,role){
 if(process.platform==='win32'){
  const pipe='\\\\.\\pipe\\gestlok-wai-continuidad-'+digest(resolve(root).toLowerCase()+'|'+role),server=createServer(s=>s.destroy());
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen({path:pipe,exclusive:true},()=>{server.off('error',fail);ok();});});
  server.unref();return async()=>new Promise((ok,fail)=>server.close(e=>e?fail(e):ok()));
 }
 if(!['android','linux'].includes(process.platform))throw Error('Continuidad local no compatible');
 const path=join(root,'continuidad-'+role+'.kernel.lock'),file=await open(path,FS.O_CREAT|FS.O_RDWR|FS.O_NOFOLLOW,0o600);
 try{
  const a=await file.stat(),b=await lstat(path);if(!a.isFile()||b.isSymbolicLink()||a.ino!==b.ino||a.dev!==b.dev||a.nlink!==1||(a.mode&0o077))throw Error('Bloqueo privado inválido');
  await new Promise((ok,fail)=>{const child=spawn('flock',['-n','-E','75','3'],{shell:false,stdio:['ignore','ignore','ignore',file.fd]});child.once('error',fail);child.once('exit',n=>n===0?ok():fail(Error('Continuidad en uso o bloqueo no comprobado')));});return async()=>file.close();
 }catch(e){await file.close();throw e;}
}
export async function openContinuityState({root,role,publicKey,now=Date.now,lock=kernelLock}={}){
 if(!['central','pc'].includes(role))throw Error('Equipo inválido');
 const key=publicKey?.type==='public'?publicKey:createPublicKey(publicKey);if(key.asymmetricKeyType!=='ed25519')throw Error('Controlador inválido');
 const folder=await protectQaDirectory(root),release=await lock(folder,role),authPath=join(folder,role==='pc'?'autorizacion.pc.private.json':'autorizacion.private.json'),proofPath=join(folder,'continuidad-'+role+'.private.json'),budgetPath=join(folder,'continuidad-'+role+'.budget.json');let closed=false,closing=null;const active=new Set();
 const check=()=>{if(closed)throw Error('Estado cerrado');};
 async function prepare(){
  check();const c=await privateRead(authPath),p=principal(c);if(c.role!==role||!p||!HASH.test(p.token||'')||c.deadline<=now())throw Error('Autorización actual necesaria');
  let stored;try{stored=await privateRead(proofPath);}catch(e){if(e.code!=='ENOENT')throw e;stored={version:1,tokenHash:digest(p.token),proof:randomBytes(32).toString('hex')};await atomic(proofPath,stored);}
  if(stored.version!==1||stored.tokenHash!==digest(p.token)||!HASH.test(stored.proof||''))throw Error('Prueba privada inválida');
  const scope=publicScope(p);if(stored.scope&&!equal(stored.scope,scope))throw Error('Alcance de presupuesto distinto');return {...scope,prueba_hash:digest(stored.proof)};
 }
 async function importBaseline(raw){
  check();const c=await privateRead(authPath),p=principal(c),stored=await privateRead(proofPath),t=now();
  if(c.role!==role||!p||!HASH.test(p.token||'')||stored.version!==1||stored.tokenHash!==digest(p.token)||!HASH.test(stored.proof||'')||c.deadline<=t||stored.budgetInitialized===true||c.continuidad!=null)throw Error('Presupuesto inicial no autorizado');
  const x={v:raw?.v,kind:raw?.kind,...(p.kind==='central'?{central:raw?.central}:{sucursal:raw?.sucursal,equipo:raw?.equipo}),tokenHash:raw?.tokenHash,proofHash:raw?.proofHash,day:raw?.day,issued:raw?.issued};
  const day=typeof x.day==='string'?Date.parse(x.day+'T00:00:00Z'):NaN;
  if(!raw||Object.keys(raw).length!==Object.keys(x).length+1||x.v!==1||x.kind!==p.kind||p.kind==='central'&&x.central!==p.central||p.kind==='equipo'&&(x.sucursal!==p.sucursal||x.equipo!==p.equipo)||x.tokenHash!==digest(p.token)||x.proofHash!==digest(stored.proof)||!Number.isSafeInteger(x.issued)||x.issued>t+2000||t-x.issued>300000||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==x.day||day>x.issued||x.issued-day>=86400000||t-day>=86400000||!(/^[A-Za-z0-9_-]{86}$/.test(raw.firma||'')))throw Error('Presupuesto inicial inválido');
  if(!verify(null,Buffer.from('WAI_V2_CONTINUIDAD_BASELINE\0'+JSON.stringify(x)),key,Buffer.from(raw.firma,'base64url')))throw Error('Firma de presupuesto inválida');
  // Existing budget is never replaced, even with another valid baseline.
  try{await lstat(budgetPath);throw Error('Presupuesto ya existe');}catch(e){if(e.code!=='ENOENT')throw e;}
  // Write marker FIRST; if installation dies before budget commit, recovery
  // fails closed rather than resetting. An administrator must investigate.
  const scope=publicScope(p);await atomic(proofPath,{...stored,scope,budgetInitialized:true});
  await atomic(budgetPath,initialDailyBudget(x.day));return true;
 }
 async function importPermit(raw){
  check();const c=await privateRead(authPath),p=principal(c),stored=await privateRead(proofPath),t=now();if(c.role!==role||!p||!HASH.test(p.token||'')||stored.version!==1||stored.tokenHash!==digest(p.token)||!HASH.test(stored.proof||'')||c.deadline<=t)throw Error('Permiso no autorizado');
  const x={v:raw?.v,kind:raw?.kind,...(p.kind==='central'?{central:raw?.central}:{sucursal:raw?.sucursal,equipo:raw?.equipo}),permiso:raw?.permiso,epoca:raw?.epoca,tokenHash:raw?.tokenHash,proofHash:raw?.proofHash,credential:raw?.credential,expires:raw?.expires,issued:raw?.issued};
  if(!raw||Object.keys(raw).length!==Object.keys(x).length+1||x.v!==1||x.kind!==p.kind||p.kind==='central'&&x.central!==p.central||p.kind==='equipo'&&(x.sucursal!==p.sucursal||x.equipo!==p.equipo)||!UUID.test(x.permiso||'')||!UUID.test(x.epoca||'')||x.tokenHash!==digest(p.token)||x.proofHash!==digest(stored.proof)||typeof x.credential!=='string'||x.credential.length>1400||!Number.isSafeInteger(x.expires)||!Number.isSafeInteger(x.issued)||x.issued>t+2000||x.expires<=t||x.expires-x.issued>30*86400000||!(/^[A-Za-z0-9_-]{86}$/.test(raw.firma||'')))throw Error('Permiso no autorizado');
  if(!verify(null,Buffer.from('WAI_V2_CONTINUIDAD_PERMISO\0'+JSON.stringify(x)),key,Buffer.from(raw.firma,'base64url')))throw Error('Firma de continuidad inválida');
  // The ordinary authorization and its current deadline stay exactly intact.
  if(stored.budgetInitialized!==true)throw Error('Presupuesto inicial firmado necesario');
  await loadBudget();
  await atomic(authPath,{...c,continuidad:{credential:x.credential,proof:stored.proof,until:x.expires}});
  return {permiso:x.permiso,expires:x.expires};
 }
 async function persist(next,oldExpires){
  check();const old=await privateRead(authPath),before=principal(old),after=principal(next),t=now();
  if(!before||!after||old.role!==role||!equal(before,after)||!equal(old.continuidad,next.continuidad)||old.deadline!==oldExpires||old.deadline<=t||next.deadline<=old.deadline||next.deadline-t>86400000)return false;
  const expected={...old,deadline:next.deadline,...(role==='central'?{centralTicket:next.centralTicket}:{device:{...old.device,ticket:next.device?.ticket}})};
  if(!equal(next,expected))return false;
  const ticket=role==='central'?next.centralTicket:next.device?.ticket;if(typeof ticket!=='string'||ticket.length>800)return false;
  await atomic(authPath,next);return true;
 }
 function track(fn){return (...args)=>{check();const p=fn(...args);active.add(p);void p.then(()=>active.delete(p),()=>active.delete(p));return p;};}
 function close(){if(closing)return closing;closed=true;closing=(async()=>{while(active.size)await Promise.allSettled([...active]);await release();})();return closing;}
 async function loadBudget(){check();const c=await privateRead(authPath),p=principal(c),stored=await privateRead(proofPath);if(!p||c.role!==role||stored.version!==1||stored.budgetInitialized!==true||stored.tokenHash!==digest(p.token))throw Error('Presupuesto inicial no autorizado');const scope=publicScope(p);if(!equal(stored.scope,scope))throw Error('Alcance de presupuesto distinto');return validateDailyBudget(await privateRead(budgetPath));}
 async function saveBudget(next){check();await atomic(budgetPath,validateDailyBudget(next));return true;}
 return {prepare:track(prepare),importBaseline:track(importBaseline),importPermit:track(importPermit),persist:track(persist),loadBudget:track(loadBudget),saveBudget:track(saveBudget),close};
}
