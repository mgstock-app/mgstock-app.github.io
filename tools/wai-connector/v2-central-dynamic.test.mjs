import test from 'node:test';
import assert from 'node:assert/strict';
import {createRelevoSupervisor} from './v2-relevo-supervisor.mjs';
import {createCentralRegistry} from './v2-central-registry.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=n=>({sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),
 number:'12025550'+String(n).padStart(3,'0'),tester:'12025559'+String(n).padStart(3,'0'),autorizada:true,revocada:false,revision:1});
const a=row(10),b=row(20),c=row(30);
test('central: newly authorized local joins existing batch, removed local closes without touching the others',async()=>{
 let m=0,w=100000,opened=[],closed=[],calls=[];
 const reg=createCentralRegistry({central:id(99),enabled:true});
 const sup=createRelevoSupervisor({role:'central',dynamic:true,assignments:[],deadline:w+300000,mono:()=>m,wall:()=>w,
 coordinate:async req=>{calls.push(req.map(x=>x.sucursal));return new Map(req.map(r=>[r.sucursal,{...r,estado:r.accion==='liberar'?'liberado':'titular',
 generacion:id(Number(r.sucursal.slice(-3))+100),lease_ms:45000,retry_ms:25000}]));},
 createMotor:async({assignment,allowed})=>{let stopped=false;opened.push(assignment.sucursal);return {stopped:()=>stopped,
 tick:async()=>assert.equal(allowed(),true),stop:async()=>{stopped=true;closed.push(assignment.sucursal);return true;}};}
 });
 const update=async(version,locales)=>{assert.ok(reg.reconcile({central:id(99),version,locales}));return sup.reconfigure(reg.assignments());};
 await sup.tick();assert.equal(calls.length,0);
 assert.equal(await update(1,[a,b]),true);await sup.tick();assert.equal(calls.length,1);assert.deepEqual(calls[0],[a.sucursal,b.sucursal]);
 m+=20000;w+=20000;assert.equal(await update(2,[a,{...b,revocada:true},c]),true);
 assert.deepEqual(closed,[b.sucursal]);assert.equal(sup.state().find(x=>x.sucursal===a.sucursal).titular,true);
 await sup.tick();assert.deepEqual(calls.at(-1),[a.sucursal,c.sucursal]);assert.equal(opened.filter(x=>x===a.sucursal).length,1);
 await sup.stop({release:false});const n=calls.length;m+=30000;w+=30000;await sup.tick();assert.equal(calls.length,n);
});
test('unconfirmed close blocks replacement for same local, no speculative second socket',async()=>{
 let m=0,w=100000,opens=0;
 const sup=createRelevoSupervisor({role:'central',dynamic:true,assignments:[a],deadline:w+300000,mono:()=>m,wall:()=>w,
 coordinate:async req=>new Map(req.map(x=>[x.sucursal,{...x,estado:'titular',generacion:id(100),lease_ms:45000}])),
 createMotor:async()=>{opens++;return {stopped:()=>false,tick:async()=>{},stop:async()=>false};}});
 await sup.tick();assert.equal(await sup.reconfigure([{...a,instancia:id(77),revision:2}]),false);
 assert.equal(sup.state()[0].blocked,true);m+=20000;w+=20000;await sup.tick();assert.equal(opens,1);
 await sup.stop({release:false});
});

import {createCommercialQa} from './v2-comercial-transport.mjs';
test('commercial QA central accepts authorized roster while running, no reboot or separate query per store',async()=>{
 let m=0,w=100000,calls=[],opened=[],closed=[];
 const reg=createCentralRegistry({central:id(99),enabled:true});
 const controller=createCommercialQa({enabled:true,qaOnly:true,role:'central',dynamicRegistry:reg,assignments:[],deadline:w+300000,
 mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
 authority:{control:async req=>{calls.push(req.map(x=>x.sucursal));return new Map(req.map(x=>[x.sucursal,{...x,estado:'titular',generacion:id(Number(x.sucursal.slice(-3))+100),
 lease_ms:45000,retry_ms:25000,senal:x.accion==='renovar',pendiente:false}]));},operation:async()=>{throw Error('unexpected business');}},
 openTransport:async({assignment})=>{let stopped=false;opened.push(assignment.sucursal);return {registered:true,isClosed:()=>stopped,
 probe:async()=>({ok:!stopped,numero:assignment.number}),send:async()=>{throw Error('unexpected send');},close:async()=>{stopped=true;closed.push(assignment.sucursal);}};}});
 const registry=(version,locales)=>controller.applyRegistry({central:id(99),version,locales});
 await controller.tick();assert.equal(calls.length,0);
 assert.equal(await registry(1,[a,b]),true);await controller.tick();assert.equal(calls.length,1);
 m+=20000;w+=20000;assert.equal(await registry(2,[a,{...b,revocada:true},c]),true);await controller.tick();
 assert.deepEqual(calls.at(-1),[a.sucursal,c.sucursal]);assert.deepEqual(closed,[b.sucursal]);assert.equal(opened.filter(s=>s===a.sucursal).length,1);
 await controller.stop();const n=calls.length;m+=1000;w+=1000;await controller.tick();assert.equal(calls.length,n);
});
test('registry piggybacks on one batch; enabled central idle at 120 s and stopped central stays zero',async()=>{
 let m=0,w=100000,calls=[],version=0,locales=[],open=[];
 const reg=createCentralRegistry({central:id(99),enabled:true});
 const controller=createCommercialQa({enabled:true,qaOnly:true,role:'central',dynamicRegistry:reg,registryViaControl:true,assignments:[],deadline:w+300000,
 mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
 authority:{control:async(req,{registryVersion})=>{
  calls.push({req:req.map(x=>x.sucursal),registryVersion});
  return {registro:registryVersion===version?{central:id(99),version,sin_cambios:true}:{central:id(99),version,locales},
   controles:new Map(req.map(x=>[x.sucursal,{...x,estado:'titular',generacion:id(Number(x.sucursal.slice(-3))+100),lease_ms:45000,retry_ms:25000,senal:x.accion==='renovar',pendiente:false}]))};
 },operation:async()=>{throw Error('unexpected');}},
 openTransport:async({assignment})=>{let stopped=false;open.push(assignment.sucursal);return {registered:true,isClosed:()=>stopped,probe:async()=>({ok:!stopped,numero:assignment.number}),close:async()=>{stopped=true;},send:async()=>{throw Error('unexpected');}};}});
 await controller.tick();assert.equal(calls.length,1);assert.deepEqual(calls[0].req,[]);
 m+=60000;w+=60000;await controller.tick();assert.equal(calls.length,1);
 version=1;locales=[a,b,c];m+=60000;w+=60000;await controller.tick();assert.equal(calls.length,2);
 await controller.tick();assert.equal(calls.length,3);assert.deepEqual(calls.at(-1).req,[a.sucursal,b.sucursal,c.sucursal]);assert.equal(open.length,3);
 m+=20000;w+=20000;await controller.tick();assert.equal(calls.length,4);
 await controller.stop();const n=calls.length;m+=120000;w+=120000;await controller.tick();assert.equal(calls.length,n);
});
