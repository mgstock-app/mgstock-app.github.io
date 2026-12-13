import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {supervise} from './engine-supervisor.mjs';

test('reinicia el motor base si nunca confirma arranque, sin esperar una actualización',async()=>{
 let running=true,starts=0,kills=0;
 const updater={current:async()=>null,check:async()=>null};
 await supervise({root:'fake',env:'prueba',worker:'fake',available:async()=>running,interval:5,restartDelay:1,readyTimeout:15,updaterFactory:async()=>updater,spawnWorker:()=>{
  const w=new EventEmitter(); w.connected=true;
  let closed=false;const close=()=>{if(closed)return;closed=true;w.connected=false;w.emit('close',0);};
  const n=++starts;
  w.kill=()=>{kills++;close();};
  // Fallback keeps this regression finite against the old implementation.
  if(n===1)setTimeout(close,55);
  if(n===2){setTimeout(()=>w.emit('message',{type:'wai-ready'}),1);setTimeout(()=>{running=false;close();},35);}
  return w;
 }});
 assert.equal(starts,2);assert.equal(kills,1);
});

test('un motor cacheado que no confirma arranque vuelve al código anterior',async()=>{
 const active={digest:'a'.repeat(64),release:10};let running=true,starts=0,kills=0,rolled=0;
 const updater={current:async()=>active,check:async()=>null,rollback:async v=>{assert.equal(v,active);rolled++;return null;}};
 await supervise({root:'fake',env:'prueba',worker:'fake',available:async()=>running,interval:5,restartDelay:1,readyTimeout:15,updaterFactory:async()=>updater,spawnWorker:(_exe,args)=>{
  const w=new EventEmitter();w.connected=true;
  let closed=false;const close=()=>{if(closed)return;closed=true;w.connected=false;w.emit('close',1);};
  const n=++starts;w.kill=()=>{kills++;close();};
  if(n===1){assert.equal(args.at(-1),active.digest);setTimeout(close,55);}
  if(n===2){assert.equal(args.at(-1),'');setTimeout(()=>w.emit('message',{type:'wai-ready'}),1);setTimeout(()=>{running=false;close();},35);}
  return w;
 }});
 assert.equal(starts,2);assert.equal(rolled,1);assert.equal(kills,1);
});
