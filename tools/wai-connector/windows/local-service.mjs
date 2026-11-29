// Single supervisor per Windows user/environment; only local private config.
import {spawn} from 'node:child_process';
import {access} from 'node:fs/promises';
import {join} from 'node:path';
import {localRoot,localFile} from './local-config.mjs';
import {protectDirectory} from './config.mjs';
import {acquireProcessLock} from './process-lock.mjs';
const env=process.argv[2];
if(!['produccion','prueba'].includes(env))process.exit(0);
const file=localFile(env);
try{await access(file);}catch{process.exit(0);}
const dir=await protectDirectory(localRoot(env));
const release=await acquireProcessLock(dir,'supervisor');
if(!release)process.exit(0);
// Old worker.lock files are deliberately ignored: a crash used to leave
// them empty or pointing to a reused PID and block all future startups.
let child,stopped=false,timer,wake;
const stop=()=>{stopped=true;child?.kill();clearTimeout(timer);wake?.();};
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
try{
 while(!stopped){
  try{await access(file);}catch{break;}
  await new Promise(resolve=>{
   child=spawn(process.execPath,[join(import.meta.dirname,'local-worker.mjs'),env],{windowsHide:true,stdio:'ignore'});
   // close fires after exit/error (including a failed spawn).
   child.once('error',()=>{});
   child.once('close',()=>{child=null;resolve();});
  });
  if(!stopped)await new Promise(r=>{wake=r;timer=setTimeout(r,10000);});
 }
}finally{stop();await release();}
