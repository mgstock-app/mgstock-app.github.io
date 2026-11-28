// A single supervisor per Windows user/environment. It never loads central config.
import {spawn} from 'node:child_process';
import {open,readFile,unlink,access} from 'node:fs/promises';
import {join} from 'node:path';
import {localRoot,localFile} from './local-config.mjs';
import {protectDirectory} from './config.mjs';
const env=process.argv[2];
if(!['produccion','prueba'].includes(env))process.exit(0);
const file=localFile(env);
try{await access(file);}catch{process.exit(0);}
const dir=await protectDirectory(localRoot(env)),lock=join(dir,'worker.lock');
let handle;
for(let tries=0;tries<2;tries++){
 try{handle=await open(lock,'wx',0o600);await handle.writeFile(String(process.pid));break;}
 catch(e){
  if(e.code!=='EEXIST')throw e;
  let old;try{old=Number(await readFile(lock,'utf8'));if(!Number.isSafeInteger(old)||old<=0)process.exit(0);process.kill(old,0);process.exit(0);}
  catch(err){if(err.code!=='ESRCH')process.exit(0);await unlink(lock).catch(()=>{});}
 }
}
if(!handle)process.exit(0);
let child,stopped=false;
const end=async()=>{if(stopped)return;stopped=true;child?.kill();await handle.close();await unlink(lock).catch(()=>{});};
process.on('SIGINT',()=>void end());process.on('SIGTERM',()=>void end());
try{
 while(!stopped){
  try{await access(file);}catch{break;}
  await new Promise(resolve=>{
   child=spawn(process.execPath,[join(import.meta.dirname,'connector.mjs'),'local:'+env],{windowsHide:true,stdio:'ignore'});
   child.once('exit',resolve);child.once('error',resolve);
  });
  if(!stopped)await new Promise(r=>setTimeout(r,10000));
 }
}finally{await end();}
