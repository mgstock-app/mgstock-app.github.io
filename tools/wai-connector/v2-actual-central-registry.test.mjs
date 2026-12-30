import test from 'node:test';
import assert from 'node:assert/strict';
import {createActualCentralRegistry} from './v2-actual-central-registry.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=n=>({sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),
 number:'12025550'+String(n).padStart(3,'0'),autorizada:true,revocada:false,revision:1});
const r1=row(10),r2=row(20),r3=row(30),r4=row(40),rev={...r2,revocada:true};
test('three stores independent: revoked store excluded without blocking others, new store explicit, stale version denied',()=>{
 const x=createActualCentralRegistry({central:id(99),enabled:true});
 const d=(version,locales)=>x.reconcile({central:id(99),version,locales});
 let a=d(1,[r1,rev,r3]);assert.deepEqual(a.add.map(x=>x.sucursal),[r1.sucursal,r3.sucursal]);
 a=d(2,[r1,rev,r3,r4]);assert.deepEqual(a.add.map(x=>x.sucursal),[r4.sucursal]);assert.equal(a.retain.length,2);
 a=d(3,[{...r1,autorizada:false},rev,r3,r4]);assert.deepEqual(a.remove.map(x=>x.sucursal),[r1.sucursal]);
 assert.equal(d(2,[r1,r2,r3]),null);assert.equal(x.assignments().length,2);
 assert.equal(x.stop().remove.length,2);assert.equal(d(4,[r1,r2,r3]).estado,'apagado');
});
test('wrong central, shared number and unexpected duplicate branch rejected',()=>{
 const x=createActualCentralRegistry({central:id(99),enabled:true});
 assert.equal(x.reconcile({central:id(98),version:1,locales:[r1]}),null);
 assert.equal(x.reconcile({central:id(99),version:1,locales:[r1,r1]}),null);
 assert.equal(x.reconcile({central:id(99),version:1,locales:[r1,{...r3,number:r1.number}]}),null);
 assert.equal(x.assignments().length,0);
});

import {createActualCommercialRuntime} from './v2-actual-commercial-runtime.mjs';
test('three linked synthetic stores use one central batch; revoked store no longer requested, others remain, central OFF zero',async()=>{
 const reg=createActualCentralRegistry({central:id(99),enabled:true});
 reg.reconcile({central:id(99),version:1,locales:[r1,r2,r3]});
 let m=0,w=1700000000000,disabled=false,network=[],closed=new Set();
 const central=createActualCommercialRuntime({enabled:true,authorized:true,role:'central',assignments:reg.assignments(),deadline:w+86400000,
 mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
 authority:{control:async req=>{
  network.push(req.map(r=>r.sucursal));
  return new Map(req.map((r,i)=>[r.sucursal,{...r,estado:disabled&&r.sucursal===r2.sucursal?'deshabilitado':r.accion==='liberar'?'liberado':'titular',
   generacion:id(Number(r.sucursal.slice(-3))+100),senal:r.accion==='renovar',pendiente:false,lease_ms:45000,retry_ms:25000}]));
 },operation:async()=>{throw Error('no business triggered');}},
 openTransport:async({assignment})=>{
  let stopped=false;return {registered:true,isClosed:()=>stopped,probe:async()=>({ok:!stopped,numero:assignment.number}),
   send:async()=>{throw Error('no send');},close:async()=>{stopped=true;closed.add(assignment.sucursal);}};
 }});
 await central.tick();assert.deepEqual(network,[[r1.sucursal,r2.sucursal,r3.sucursal]]);
 disabled=true;m+=20000;w+=20000;await central.tick();assert.ok(closed.has(r2.sucursal));
 assert.equal(central.state().find(s=>s.sucursal===r1.sucursal).titular,true);
 assert.equal(central.state().find(s=>s.sucursal===r3.sucursal).titular,true);
 m+=20000;w+=20000;await central.tick();assert.deepEqual(network.at(-1),[r1.sucursal,r3.sucursal]);
 await central.stop();const previous=network.length;m+=60000;w+=60000;await central.tick();assert.equal(network.length,previous);
});
