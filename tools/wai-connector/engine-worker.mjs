import {engineEntry} from './auto-update.mjs';
import {pathToFileURL} from 'node:url';
const env=process.argv[2],arg=process.argv[3],version=process.argv[4];
process.argv[2]=arg;
await import(pathToFileURL(engineEntry(import.meta.dirname,env,version)).href);
