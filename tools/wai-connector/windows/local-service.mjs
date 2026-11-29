// Single supervisor per Windows user/environment; only local private config.
import {supervise} from './engine-supervisor.mjs';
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
try{
 await supervise({root:import.meta.dirname,env,worker:join(import.meta.dirname,'local-worker.mjs'),available:async()=>{try{await access(file);return true;}catch{return false;}}});
}finally{await release();}
