// Central PC/Termux keeps its existing configuration outside the program.
import {resolve,join} from 'node:path';
import {loadConfig,defaultConfig} from './config.mjs';
import {supervise} from './engine-supervisor.mjs';
const arg=process.argv[2]||'prueba';
const config=await loadConfig(resolve(['produccion','prueba'].includes(arg)?defaultConfig(arg):arg));
if(arg==='produccion'&&config.entorno!==arg)throw Error('La configuración no es de producción.');
await supervise({root:import.meta.dirname,env:config.entorno,worker:join(import.meta.dirname,'engine-worker.mjs'),args:[config.entorno,arg],foreground:true,log:msg=>console.log('[WAI] '+msg)});
