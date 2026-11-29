// Keep a second kernel lock in the actual connector: if the supervisor is
// killed independently, its surviving connector cannot be started twice.
import {engineEntry} from './auto-update.mjs';
import {pathToFileURL} from 'node:url';
import {access} from 'node:fs/promises';
import {localRoot,localFile} from './local-config.mjs';
import {acquireProcessLock} from './process-lock.mjs';
const env=process.argv[2];
if(!['produccion','prueba'].includes(env))process.exit(0);
try{await access(localFile(env));}catch{process.exit(0);}
const release=await acquireProcessLock(localRoot(env),'worker');
if(!release)process.exit(0);
process.argv[2]='local:'+env;
// The connector owns SIGINT/SIGTERM and releases its server lease. The OS
// releases this lock when the process exits, including sudden power loss.
await import(pathToFileURL(engineEntry(import.meta.dirname,env,process.argv[3])).href);
